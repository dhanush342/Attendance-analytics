import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "../types";
import { roleGuard } from "../middleware/roleGuard";
import { getFacultyScopes } from "../lib/allocations";
import { resolveAccessibleStudent } from "../lib/studentAccess";
import { getSettings } from "../lib/settings";
import { getOrgGradeBands, resolveGrade, computePointsWeightedPct, computeRiskLevel } from "../lib/grading";
import { isPresentStatus, COUNTS_FOR_ATTENDANCE } from "../lib/calculators";
import { buildXlsx, rowsToCsv } from "../lib/xlsx";

const progressReport = new Hono<AppEnv>();
const canViewReport = roleGuard("SUPER_ADMIN", "ADMIN", "CLASS_ADMIN", "FACULTY");

async function assertTeacherCanViewStudent(prisma: any, user: any, student: any) {
  const scopes = await getFacultyScopes(prisma, user);
  if (scopes !== null && !scopes.some((s) => s.sectionId === student.sectionId)) {
    throw new HTTPException(403, {
      message: "You do not have access to students outside your assigned batch",
    });
  }
}

/** Lists linked children for a PARENT user (powers the child switcher in the UI). */
progressReport.get("/children", roleGuard("PARENT"), async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const links = await prisma.parentStudent.findMany({
    where: { parentUserId: user.sub },
    include: {
      student: {
        include: {
          section: { include: { semester: true, department: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return c.json(
    links.map((l: any) => ({
      studentId: l.student.id,
      rollNo: l.student.rollNo,
      name: l.student.name,
      relationship: l.relationship,
      sectionName: l.student.section.name,
      semesterId: l.student.section.semesterId,
      semesterName: l.student.section.semester.name,
    }))
  );
});

async function buildReport(prisma: any, organizationId: string, student: any, semesterId: string) {
  const [settings, bands, attendanceRows, allSubjects, assessments] = await Promise.all([
    getSettings(prisma, organizationId),
    getOrgGradeBands(prisma, organizationId),
    prisma.attendance.groupBy({
      by: ["subjectId", "status"],
      where: { studentId: student.id, semesterId, ...COUNTS_FOR_ATTENDANCE },
      _count: { _all: true },
    }),
    prisma.subject.findMany({
      where: { departmentId: student.section.departmentId },
      select: { id: true, code: true, name: true },
    }),
    prisma.assessment.findMany({
      where: { semesterId, sectionId: student.sectionId },
      include: {
        subject: { select: { id: true, code: true, name: true } },
        marks: { where: { studentId: student.id } },
      },
      orderBy: [{ subject: { name: "asc" } }, { date: "asc" }],
    }),
  ]);

  // Attendance per subject & overall (from SQL groupBy)
  const subjectInfo = new Map<string, { code: string; name: string }>(
    allSubjects.map((s: any) => [s.id, { code: s.code, name: s.name }])
  );
  let attPresent = 0;
  let attTotal = 0;
  const attBySubject = new Map<string, { present: number; total: number; late: number; name: string; code: string }>();
  for (const r of attendanceRows) {
    const n = r._count._all;
    const info = subjectInfo.get(r.subjectId) ?? { code: "", name: "" };
    attTotal += n;
    const present = isPresentStatus(r.status);
    if (present) attPresent += n;
    const cur = attBySubject.get(r.subjectId) ?? {
      present: 0,
      total: 0,
      late: 0,
      name: info.name,
      code: info.code,
    };
    cur.total += n;
    if (present) cur.present += n;
    if (r.status === "LATE") cur.late += n;
    attBySubject.set(r.subjectId, cur);
  }

  // Group assessments by subject
  const subjMap = new Map<string, { subjectId: string; code: string; name: string; assessments: any[] }>();
  for (const asm of assessments) {
    const cur = subjMap.get(asm.subjectId) ?? {
      subjectId: asm.subject.id,
      code: asm.subject.code,
      name: asm.subject.name,
      assessments: [] as any[],
    };
    const m = asm.marks[0] ?? null;
    cur.assessments.push({
      assessmentId: asm.id,
      name: asm.name,
      date: asm.date.toISOString().slice(0, 10),
      maxMarks: asm.maxMarks,
      marksObtained: m?.marksObtained ?? null,
      status: m?.status ?? "UNGRADED",
      remarks: m?.remarks ?? null,
    });
    subjMap.set(asm.subjectId, cur);
  }

  // Ensure subjects with attendance only also appear
  for (const [subId, att] of attBySubject) {
    if (!subjMap.has(subId)) {
      subjMap.set(subId, { subjectId: subId, code: att.code, name: att.name, assessments: [] });
    }
  }

  let overallObtained = 0;
  let overallMax = 0;
  let gpaSum = 0;
  let gpaCount = 0;

  const subjects = [...subjMap.values()].map((s) => {
    const att = attBySubject.get(s.subjectId) ?? { present: 0, total: 0, late: 0 };
    const perf = computePointsWeightedPct(
      s.assessments.map((a) => ({ marksObtained: a.marksObtained, status: a.status, maxMarks: a.maxMarks }))
    );
    overallObtained += perf.obtained;
    overallMax += perf.max;
    const grade = perf.pct !== null ? resolveGrade(perf.pct, bands) : null;
    if (grade) {
      gpaSum += grade.gpa;
      gpaCount++;
    }
    const remarks = s.assessments.map((a) => a.remarks).filter(Boolean);

    return {
      subjectId: s.subjectId,
      code: s.code,
      name: s.name,
      attendancePct: att.total > 0 ? Number(((att.present / att.total) * 100).toFixed(2)) : null,
      attendancePresent: att.present,
      attendanceTotal: att.total,
      pointsObtained: perf.obtained,
      pointsMax: perf.max,
      scorePct: perf.pct,
      grade: grade?.label ?? "N/A",
      gpa: grade?.gpa ?? null,
      isPassing: grade?.isPassing ?? true,
      assessments: s.assessments,
      latestRemark: remarks[remarks.length - 1] ?? null,
    };
  });

  const overallAttendancePct = attTotal > 0 ? Number(((attPresent / attTotal) * 100).toFixed(2)) : null;
  const overallPerformancePct = overallMax > 0 ? Number(((overallObtained / overallMax) * 100).toFixed(2)) : null;
  const overallGrade = overallPerformancePct !== null ? resolveGrade(overallPerformancePct, bands) : null;
  const avgGpa = gpaCount > 0 ? Number((gpaSum / gpaCount).toFixed(2)) : 0;

  return {
    student: {
      id: student.id,
      rollNo: student.rollNo,
      name: student.name,
      email: student.user.email,
      sectionName: student.section.name,
      departmentName: student.section.department.name,
      semesterName: student.section.semester.name,
      semesterId: student.section.semesterId,
    },
    thresholds: {
      minAttendancePct: settings.minAttendancePct,
      minPerformancePct: settings.minPerformancePct,
      warningPerformancePct: settings.warningPerformancePct,
    },
    summary: {
      attendancePct: overallAttendancePct,
      attendancePresent: attPresent,
      attendanceTotal: attTotal,
      performancePct: overallPerformancePct,
      pointsObtained: Number(overallObtained.toFixed(2)),
      pointsMax: Number(overallMax.toFixed(2)),
      overallGrade: overallGrade?.label ?? "N/A",
      gpa: avgGpa,
      isPassing: overallGrade?.isPassing ?? true,
      attendanceRisk: computeRiskLevel(overallAttendancePct, settings.minAttendancePct, settings.minAttendancePct + 5),
      performanceRisk: computeRiskLevel(overallPerformancePct, settings.minPerformancePct, settings.warningPerformancePct),
    },
    subjects,
    gradeBands: bands,
    generatedAt: new Date().toISOString(),
  };
}

progressReport.get("/", canViewReport, async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const requestedStudentId = c.req.query("studentId");
  const student = await resolveAccessibleStudent(prisma, user, requestedStudentId);
  await assertTeacherCanViewStudent(prisma, user, student);
  const semesterId = c.req.query("semesterId") || student.section.semesterId;

  const report = await buildReport(prisma, user.organizationId, student, semesterId);
  return c.json(report);
});

progressReport.get("/export", canViewReport, async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const requestedStudentId = c.req.query("studentId");
  const format = c.req.query("format") === "xlsx" ? "xlsx" : "csv";
  const student = await resolveAccessibleStudent(prisma, user, requestedStudentId);
  await assertTeacherCanViewStudent(prisma, user, student);
  const semesterId = c.req.query("semesterId") || student.section.semesterId;

  const report = await buildReport(prisma, user.organizationId, student, semesterId);

  const header = ["subjectCode", "subjectName", "attendancePct", "pointsObtained", "pointsMax", "scorePct", "grade", "gpa", "remark"];
  const rows = report.subjects.map((s: any) => [
    s.code,
    s.name,
    s.attendancePct ?? "",
    s.pointsObtained,
    s.pointsMax,
    s.scorePct ?? "",
    s.grade,
    s.gpa ?? "",
    s.latestRemark ?? "",
  ]);

  const filename = `progress-report-${student.rollNo}.${format}`;
  const body = format === "xlsx" ? buildXlsx(header, rows) : rowsToCsv(header, rows);

  return new Response(body as BodyInit, {
    headers: {
      "Content-Type":
        format === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Row-Count": String(rows.length),
    },
  });
});

export default progressReport;
