import { Hono } from "hono";
import type { AppEnv } from "../types";
import { roleGuard } from "../middleware/roleGuard";
import { getFacultyScopes } from "../lib/allocations";
import { assertSemesterInOrg } from "../lib/semesterGuard";
import { getSettings } from "../lib/settings";
import { getOrgGradeBands, resolveGrade, computePointsWeightedPct, computeRiskLevel } from "../lib/grading";
import { isPresentStatus, COUNTS_FOR_ATTENDANCE } from "../lib/calculators";
import { buildXlsx, rowsToCsv } from "../lib/xlsx";

const academicAnalytics = new Hono<AppEnv>();
const canView = roleGuard("SUPER_ADMIN", "ADMIN", "CLASS_ADMIN", "FACULTY");

async function resolveSectionFilter(prisma: any, user: any, requestedSectionId?: string): Promise<string[] | undefined> {
  const scopes = await getFacultyScopes(prisma, user);
  if (scopes === null) return requestedSectionId ? [requestedSectionId] : undefined;
  const allowed = [...new Set(scopes.map((s) => s.sectionId))];
  if (requestedSectionId) return allowed.includes(requestedSectionId) ? [requestedSectionId] : [];
  return allowed;
}

async function buildStudentMatrix(prisma: any, organizationId: string, semesterId: string, sectionIds?: string[]) {
  if (sectionIds && sectionIds.length === 0) {
    const [settings, bands] = await Promise.all([
      getSettings(prisma, organizationId),
      getOrgGradeBands(prisma, organizationId),
    ]);
    return { settings, bands, assessments: [], rows: [] };
  }
  const secFilter = sectionIds ? { in: sectionIds } : undefined;
  const [settings, bands, students, attendances, assessments] = await Promise.all([
    getSettings(prisma, organizationId),
    getOrgGradeBands(prisma, organizationId),
    prisma.student.findMany({
      where: {
        status: "ACTIVE",
        section: { semesterId, ...(secFilter ? { id: secFilter } : {}) },
      },
      include: { section: { select: { id: true, name: true } } },
      orderBy: { rollNo: "asc" },
    }),
    prisma.attendance.groupBy({
      by: ["studentId", "status"],
      where: {
        semesterId,
        ...COUNTS_FOR_ATTENDANCE,
        ...(secFilter ? { sectionId: secFilter } : {}),
      },
      _count: { _all: true },
    }),
    prisma.assessment.findMany({
      where: { semesterId, ...(secFilter ? { sectionId: secFilter } : {}) },
      include: {
        subject: { select: { id: true, code: true, name: true } },
        marks: true,
      },
      orderBy: { date: "asc" },
    }),
  ]);

  const attByStudent = new Map<string, { present: number; total: number }>();
  for (const a of attendances) {
    const n = a._count._all;
    const cur = attByStudent.get(a.studentId) ?? { present: 0, total: 0 };
    cur.total += n;
    if (isPresentStatus(a.status)) cur.present += n;
    attByStudent.set(a.studentId, cur);
  }

  const marksByStudent = new Map<string, { marksObtained: number | null; status: string; maxMarks: number }[]>();
  for (const asm of assessments) {
    for (const m of asm.marks) {
      const list = marksByStudent.get(m.studentId) ?? [];
      list.push({ marksObtained: m.marksObtained, status: m.status, maxMarks: asm.maxMarks });
      marksByStudent.set(m.studentId, list);
    }
  }

  const rows = students.map((s: any) => {
    const att = attByStudent.get(s.id) ?? { present: 0, total: 0 };
    const attendancePct = att.total > 0 ? Number(((att.present / att.total) * 100).toFixed(2)) : null;

    const perf = computePointsWeightedPct(marksByStudent.get(s.id) ?? []);
    const grade = perf.pct !== null ? resolveGrade(perf.pct, bands) : null;

    const attendanceRisk = computeRiskLevel(attendancePct, settings.minAttendancePct, settings.minAttendancePct + 5);
    const performanceRisk = computeRiskLevel(perf.pct, settings.minPerformancePct, settings.warningPerformancePct);

    const overallRisk =
      attendanceRisk === "CRITICAL" || performanceRisk === "CRITICAL"
        ? "CRITICAL"
        : attendanceRisk === "WARNING" || performanceRisk === "WARNING"
        ? "WARNING"
        : "SAFE";

    return {
      studentId: s.id,
      rollNo: s.rollNo,
      name: s.name,
      sectionId: s.section.id,
      sectionName: s.section.name,
      attendancePct,
      attendancePresent: att.present,
      attendanceTotal: att.total,
      performancePct: perf.pct,
      pointsObtained: perf.obtained,
      pointsMax: perf.max,
      grade: grade?.label ?? "N/A",
      gpa: grade?.gpa ?? 0,
      isPassing: grade?.isPassing ?? true,
      attendanceRisk,
      performanceRisk,
      overallRisk,
    };
  });

  return { settings, bands, assessments, rows };
}

academicAnalytics.get("/overview", canView, async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const semesterId = c.req.query("semesterId");
  const sectionId = c.req.query("sectionId") || undefined;
  if (!semesterId) return c.json({ error: "semesterId is required" }, 400);

  await assertSemesterInOrg(prisma, semesterId, user.organizationId);
  const sectionIds = await resolveSectionFilter(prisma, user, sectionId);
  const { settings, bands, assessments, rows } = await buildStudentMatrix(prisma, user.organizationId, semesterId, sectionIds);

  const gradedStudents = rows.filter((r: any) => r.performancePct !== null);
  const avgPerformancePct =
    gradedStudents.length > 0
      ? Number((gradedStudents.reduce((acc: number, r: any) => acc + r.performancePct, 0) / gradedStudents.length).toFixed(2))
      : 0;
  const passRate =
    gradedStudents.length > 0
      ? Number(((gradedStudents.filter((r: any) => r.isPassing).length / gradedStudents.length) * 100).toFixed(2))
      : 0;

  // Grade distribution
  const distMap = new Map<string, number>();
  for (const b of bands) distMap.set(b.label, 0);
  for (const r of gradedStudents) {
    distMap.set(r.grade, (distMap.get(r.grade) ?? 0) + 1);
  }
  const gradeDistribution = [...bands]
    .sort((a, b) => b.minPct - a.minPct)
    .map((b) => ({ label: b.label, count: distMap.get(b.label) ?? 0, isPassing: b.isPassing }));

  // Subject averages
  const subjMap = new Map<string, { subjectId: string; code: string; name: string; obtained: number; max: number }>();
  for (const asm of assessments) {
    const cur = subjMap.get(asm.subjectId) ?? {
      subjectId: asm.subject.id,
      code: asm.subject.code,
      name: asm.subject.name,
      obtained: 0,
      max: 0,
    };
    const agg = computePointsWeightedPct(
      asm.marks.map((m: any) => ({ marksObtained: m.marksObtained, status: m.status, maxMarks: asm.maxMarks }))
    );
    cur.obtained += agg.obtained;
    cur.max += agg.max;
    subjMap.set(asm.subjectId, cur);
  }
  const subjectPerformance = [...subjMap.values()].map((s) => ({
    subjectId: s.subjectId,
    code: s.code,
    name: s.name,
    avgPct: s.max > 0 ? Number(((s.obtained / s.max) * 100).toFixed(2)) : 0,
    grade: s.max > 0 ? resolveGrade((s.obtained / s.max) * 100, bands).label : "N/A",
  }));

  // Assessment trend
  const assessmentTrend = assessments.map((asm: any) => {
    const agg = computePointsWeightedPct(
      asm.marks.map((m: any) => ({ marksObtained: m.marksObtained, status: m.status, maxMarks: asm.maxMarks }))
    );
    return {
      assessmentId: asm.id,
      name: asm.name,
      subject: asm.subject.code,
      date: asm.date.toISOString().slice(0, 10),
      avgPct: agg.pct ?? 0,
    };
  });

  return c.json({
    thresholds: {
      minAttendancePct: settings.minAttendancePct,
      minPerformancePct: settings.minPerformancePct,
      warningPerformancePct: settings.warningPerformancePct,
    },
    totals: {
      students: rows.length,
      assessments: assessments.length,
      avgPerformancePct,
      passRate,
      atRiskCount: rows.filter((r: any) => r.overallRisk !== "SAFE").length,
      criticalCount: rows.filter((r: any) => r.overallRisk === "CRITICAL").length,
    },
    gradeDistribution,
    subjectPerformance,
    assessmentTrend,
  });
});

academicAnalytics.get("/at-risk", canView, async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const semesterId = c.req.query("semesterId");
  const sectionId = c.req.query("sectionId") || undefined;
  const includeAll = c.req.query("all") === "true";
  if (!semesterId) return c.json({ error: "semesterId is required" }, 400);

  await assertSemesterInOrg(prisma, semesterId, user.organizationId);
  const sectionIds = await resolveSectionFilter(prisma, user, sectionId);
  const { settings, rows } = await buildStudentMatrix(prisma, user.organizationId, semesterId, sectionIds);

  const filtered = includeAll ? rows : rows.filter((r: any) => r.overallRisk !== "SAFE");
  const weight: Record<string, number> = { CRITICAL: 0, WARNING: 1, SAFE: 2 };
  filtered.sort((a: any, b: any) => weight[a.overallRisk] - weight[b.overallRisk] || (a.performancePct ?? 100) - (b.performancePct ?? 100));

  return c.json({
    thresholds: {
      minAttendancePct: settings.minAttendancePct,
      minPerformancePct: settings.minPerformancePct,
      warningPerformancePct: settings.warningPerformancePct,
    },
    students: filtered,
  });
});

academicAnalytics.get("/export", canView, async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const semesterId = c.req.query("semesterId");
  const sectionId = c.req.query("sectionId") || undefined;
  const format = c.req.query("format") === "xlsx" ? "xlsx" : "csv";
  if (!semesterId) return c.json({ error: "semesterId is required" }, 400);

  await assertSemesterInOrg(prisma, semesterId, user.organizationId);
  const sectionIds = await resolveSectionFilter(prisma, user, sectionId);
  const { rows } = await buildStudentMatrix(prisma, user.organizationId, semesterId, sectionIds);

  const header = [
    "rollNo",
    "studentName",
    "section",
    "attendancePct",
    "performancePct",
    "pointsObtained",
    "pointsMax",
    "grade",
    "gpa",
    "attendanceRisk",
    "performanceRisk",
    "overallRisk",
  ];
  const data = rows.map((r: any) => [
    r.rollNo,
    r.name,
    r.sectionName,
    r.attendancePct ?? "",
    r.performancePct ?? "",
    r.pointsObtained,
    r.pointsMax,
    r.grade,
    r.gpa,
    r.attendanceRisk,
    r.performanceRisk,
    r.overallRisk,
  ]);

  const filename = `academic-summary-${new Date().toISOString().slice(0, 10)}.${format}`;
  const body = format === "xlsx" ? buildXlsx(header, data) : rowsToCsv(header, data);

  return new Response(body as BodyInit, {
    headers: {
      "Content-Type":
        format === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Row-Count": String(data.length),
    },
  });
});

export default academicAnalytics;
