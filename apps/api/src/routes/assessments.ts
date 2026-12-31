import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import type { AppEnv } from "../types";
import { roleGuard } from "../middleware/roleGuard";
import { assertSemesterInOrg } from "../lib/semesterGuard";
import { assertCanTeachSectionSubject, getFacultyScopes } from "../lib/allocations";
import { getSettings } from "../lib/settings";
import { getOrgGradeBands, resolveGrade } from "../lib/grading";
import { buildXlsx, rowsToCsv } from "../lib/xlsx";

const assessments = new Hono<AppEnv>();
const canTeach = roleGuard("SUPER_ADMIN", "ADMIN", "CLASS_ADMIN", "FACULTY");

const createSchema = z.object({
  semesterId: z.string().min(1),
  sectionId: z.string().min(1),
  subjectId: z.string().min(1),
  name: z.string().trim().min(1).max(100),
  maxMarks: z.number().positive().max(1000),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const updateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  maxMarks: z.number().positive().max(1000).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const saveMarksSchema = z.object({
  reason: z.string().trim().max(300).optional(),
  records: z
    .array(
      z.object({
        studentId: z.string().min(1),
        status: z.enum(["GRADED", "ABSENT", "EXEMPT"]),
        marksObtained: z.number().min(0).nullable().optional(),
        remarks: z.string().trim().max(500).nullable().optional(),
      })
    )
    .min(1),
});

assessments.get("/", canTeach, async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const semesterId = c.req.query("semesterId");
  const sectionId = c.req.query("sectionId");
  const subjectId = c.req.query("subjectId");

  const scopes = await getFacultyScopes(prisma, user);
  const rows = await prisma.assessment.findMany({
    where: {
      semester: { academicYear: { organizationId: user.organizationId } },
      ...(semesterId ? { semesterId } : {}),
      ...(sectionId ? { sectionId } : {}),
      ...(subjectId ? { subjectId } : {}),
    },
    include: {
      section: { select: { id: true, name: true } },
      subject: { select: { id: true, code: true, name: true } },
      _count: { select: { marks: true } },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });

  const filtered =
    scopes === null
      ? rows
      : rows.filter((r: any) =>
          scopes.some((s) => s.sectionId === r.sectionId && s.subjectId === r.subjectId)
        );

  return c.json(
    filtered.map((r: any) => ({
      id: r.id,
      semesterId: r.semesterId,
      sectionId: r.sectionId,
      subjectId: r.subjectId,
      name: r.name,
      maxMarks: r.maxMarks,
      date: r.date.toISOString().slice(0, 10),
      isLocked: r.isLocked,
      marksCount: r._count.marks,
      section: r.section,
      subject: r.subject,
    }))
  );
});

assessments.post("/", canTeach, async (c) => {
  const body = createSchema.parse(await c.req.json());
  const prisma = c.get("prisma");
  const user = c.get("user");

  await assertSemesterInOrg(prisma, body.semesterId, user.organizationId);
  await assertCanTeachSectionSubject(prisma, user, body.sectionId, body.subjectId);

  const created = await prisma.assessment.create({
    data: {
      semesterId: body.semesterId,
      sectionId: body.sectionId,
      subjectId: body.subjectId,
      name: body.name,
      maxMarks: body.maxMarks,
      date: new Date(`${body.date}T00:00:00.000Z`),
      createdById: user.sub,
    },
    include: {
      section: { select: { id: true, name: true } },
      subject: { select: { id: true, code: true, name: true } },
    },
  });

  return c.json(
    {
      ...created,
      date: created.date.toISOString().slice(0, 10),
      marksCount: 0,
    },
    201
  );
});

assessments.put("/:id", canTeach, async (c) => {
  const body = updateSchema.parse(await c.req.json());
  const prisma = c.get("prisma");
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await prisma.assessment.findFirst({
    where: { id, semester: { academicYear: { organizationId: user.organizationId } } },
  });
  if (!existing) throw new HTTPException(404, { message: "Assessment not found" });
  await assertCanTeachSectionSubject(prisma, user, existing.sectionId, existing.subjectId);
  if (existing.isLocked && !["SUPER_ADMIN", "ADMIN"].includes(user.role)) {
    throw new HTTPException(403, { message: "Assessment is locked" });
  }

  const updated = await prisma.assessment.update({
    where: { id },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.maxMarks !== undefined ? { maxMarks: body.maxMarks } : {}),
      ...(body.date !== undefined ? { date: new Date(`${body.date}T00:00:00.000Z`) } : {}),
    },
  });
  return c.json({ ...updated, date: updated.date.toISOString().slice(0, 10) });
});

assessments.post("/:id/lock", canTeach, async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const id = c.req.param("id");
  const body = z.object({ isLocked: z.boolean() }).parse(await c.req.json());

  const existing = await prisma.assessment.findFirst({
    where: { id, semester: { academicYear: { organizationId: user.organizationId } } },
  });
  if (!existing) throw new HTTPException(404, { message: "Assessment not found" });
  await assertCanTeachSectionSubject(prisma, user, existing.sectionId, existing.subjectId);

  if (!body.isLocked && !["SUPER_ADMIN", "ADMIN"].includes(user.role)) {
    throw new HTTPException(403, { message: "Only admins can unlock an assessment" });
  }

  const updated = await prisma.assessment.update({
    where: { id },
    data: { isLocked: body.isLocked },
  });
  return c.json({ id: updated.id, isLocked: updated.isLocked });
});

assessments.delete("/:id", roleGuard("SUPER_ADMIN", "ADMIN"), async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const id = c.req.param("id");
  const existing = await prisma.assessment.findFirst({
    where: { id, semester: { academicYear: { organizationId: user.organizationId } } },
  });
  if (!existing) throw new HTTPException(404, { message: "Assessment not found" });
  await prisma.assessment.delete({ where: { id } });
  return c.json({ deleted: true });
});

assessments.get("/:id/marks", canTeach, async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const id = c.req.param("id");

  const assessment = await prisma.assessment.findFirst({
    where: { id, semester: { academicYear: { organizationId: user.organizationId } } },
    include: {
      section: { select: { id: true, name: true } },
      subject: { select: { id: true, code: true, name: true } },
    },
  });
  if (!assessment) throw new HTTPException(404, { message: "Assessment not found" });
  await assertCanTeachSectionSubject(prisma, user, assessment.sectionId, assessment.subjectId);

  const [students, marks, bands] = await Promise.all([
    prisma.student.findMany({
      where: { sectionId: assessment.sectionId, status: "ACTIVE" },
      select: { id: true, rollNo: true, name: true },
      orderBy: { rollNo: "asc" },
    }),
    prisma.assessmentMark.findMany({
      where: { assessmentId: id },
    }),
    getOrgGradeBands(prisma, user.organizationId),
  ]);

  const byStudent = new Map<string, any>(marks.map((m: any) => [m.studentId, m]));

  return c.json({
    assessment: {
      ...assessment,
      date: assessment.date.toISOString().slice(0, 10),
    },
    students: students.map((s: any) => {
      const m = byStudent.get(s.id);
      const pct =
        m && m.status === "GRADED" && m.marksObtained !== null
          ? Number(((m.marksObtained / assessment.maxMarks) * 100).toFixed(2))
          : m && m.status === "ABSENT"
          ? 0
          : null;
      const grade = pct !== null ? resolveGrade(pct, bands) : null;
      return {
        studentId: s.id,
        rollNo: s.rollNo,
        name: s.name,
        markId: m?.id ?? null,
        marksObtained: m?.marksObtained ?? null,
        status: m?.status ?? "GRADED",
        remarks: m?.remarks ?? "",
        pct,
        grade: grade?.label ?? null,
      };
    }),
  });
});

assessments.post("/:id/marks", canTeach, async (c) => {
  const body = saveMarksSchema.parse(await c.req.json());
  const prisma = c.get("prisma");
  const user = c.get("user");
  const id = c.req.param("id");

  const assessment = await prisma.assessment.findFirst({
    where: { id, semester: { academicYear: { organizationId: user.organizationId } } },
    include: { subject: { select: { name: true } } },
  });
  if (!assessment) throw new HTTPException(404, { message: "Assessment not found" });
  await assertCanTeachSectionSubject(prisma, user, assessment.sectionId, assessment.subjectId);
  if (assessment.isLocked && !["SUPER_ADMIN", "ADMIN"].includes(user.role)) {
    throw new HTTPException(403, { message: "Assessment is locked — unlock before editing marks" });
  }

  for (const r of body.records) {
    if (r.status === "GRADED" && r.marksObtained !== null && r.marksObtained !== undefined) {
      if (r.marksObtained > assessment.maxMarks) {
        throw new HTTPException(400, {
          message: `Marks (${r.marksObtained}) cannot exceed maxMarks (${assessment.maxMarks})`,
        });
      }
    }
  }

  const existingMarks = await prisma.assessmentMark.findMany({
    where: { assessmentId: id },
  });
  const existingByStudent = new Map<string, any>(existingMarks.map((m: any) => [m.studentId, m]));

  // Require a reason when modifying an already-recorded mark
  const hasModification = body.records.some((r) => {
    const prev = existingByStudent.get(r.studentId);
    if (!prev) return false;
    const nextMarks = r.status === "GRADED" ? (r.marksObtained ?? null) : null;
    return prev.marksObtained !== nextMarks || prev.status !== r.status;
  });
  if (hasModification && (!body.reason || !body.reason.trim())) {
    throw new HTTPException(400, {
      message: "A reason is required when modifying existing marks (recorded in audit log)",
    });
  }

  const settings = await getSettings(prisma, user.organizationId);
  const students = await prisma.student.findMany({
    where: { id: { in: body.records.map((r) => r.studentId) } },
    select: { id: true, userId: true, name: true },
  });
  const studentMap = new Map<string, any>(students.map((s: any) => [s.id, s]));

  let saved = 0;
  let alertsSent = 0;

  for (const r of body.records) {
    const prev = existingByStudent.get(r.studentId);
    const nextMarks = r.status === "GRADED" ? (r.marksObtained ?? null) : null;
    const remarks = r.remarks ?? null;

    if (!prev) {
      if (r.status === "GRADED" && nextMarks === null) continue; // skip blank untouched rows
      await prisma.assessmentMark.create({
        data: {
          assessmentId: id,
          studentId: r.studentId,
          marksObtained: nextMarks,
          status: r.status,
          remarks,
          updatedById: user.sub,
        },
      });
      saved++;
    } else {
      const changed = prev.marksObtained !== nextMarks || prev.status !== r.status;
      await prisma.assessmentMark.update({
        where: { id: prev.id },
        data: {
          marksObtained: nextMarks,
          status: r.status,
          remarks,
          updatedById: user.sub,
        },
      });
      if (changed) {
        await prisma.markAuditLog.create({
          data: {
            assessmentMarkId: prev.id,
            oldMarks: prev.marksObtained,
            newMarks: nextMarks,
            oldStatus: prev.status,
            newStatus: r.status,
            reason: body.reason!.trim(),
            changedById: user.sub,
          },
        });
      }
      saved++;
    }

    // Immediate low-performance alert when a student scores below minPerformancePct
    const stu = studentMap.get(r.studentId);
    if (stu && r.status === "GRADED" && nextMarks !== null) {
      const pct = (nextMarks / assessment.maxMarks) * 100;
      if (pct < settings.minPerformancePct) {
        await prisma.notification.create({
          data: {
            userId: stu.userId,
            type: "RISK_ALERT",
            title: `Low score in ${assessment.subject.name}`,
            message: `You scored ${nextMarks}/${assessment.maxMarks} (${pct.toFixed(1)}%) on ${assessment.name}, below the ${settings.minPerformancePct}% threshold.`,
          },
        });
        alertsSent++;
      }
    }
  }

  return c.json({ saved, alertsSent });
});

assessments.get("/:id/audit-logs", canTeach, async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const id = c.req.param("id");

  const assessment = await prisma.assessment.findFirst({
    where: { id, semester: { academicYear: { organizationId: user.organizationId } } },
  });
  if (!assessment) throw new HTTPException(404, { message: "Assessment not found" });

  const logs = await prisma.markAuditLog.findMany({
    where: { assessmentMark: { assessmentId: id } },
    include: {
      changedBy: { select: { name: true, email: true } },
      assessmentMark: {
        include: { student: { select: { rollNo: true, name: true } } },
      },
    },
    orderBy: { changedAt: "desc" },
  });

  return c.json(logs);
});

assessments.get("/:id/export", canTeach, async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const id = c.req.param("id");
  const format = c.req.query("format") === "xlsx" ? "xlsx" : "csv";

  const assessment = await prisma.assessment.findFirst({
    where: { id, semester: { academicYear: { organizationId: user.organizationId } } },
    include: {
      section: { select: { name: true } },
      subject: { select: { code: true, name: true } },
    },
  });
  if (!assessment) throw new HTTPException(404, { message: "Assessment not found" });
  await assertCanTeachSectionSubject(prisma, user, assessment.sectionId, assessment.subjectId);

  const [students, marks, bands] = await Promise.all([
    prisma.student.findMany({
      where: { sectionId: assessment.sectionId, status: "ACTIVE" },
      orderBy: { rollNo: "asc" },
    }),
    prisma.assessmentMark.findMany({ where: { assessmentId: id } }),
    getOrgGradeBands(prisma, user.organizationId),
  ]);
  const byStudent = new Map<string, any>(marks.map((m: any) => [m.studentId, m]));

  const header = ["rollNo", "studentName", "assessment", "subject", "status", "marksObtained", "maxMarks", "pct", "grade", "remarks"];
  const rows = students.map((s: any) => {
    const m = byStudent.get(s.id);
    const pct =
      m && m.status === "GRADED" && m.marksObtained !== null
        ? Number(((m.marksObtained / assessment.maxMarks) * 100).toFixed(2))
        : m && m.status === "ABSENT"
        ? 0
        : "";
    const grade = typeof pct === "number" ? resolveGrade(pct, bands).label : "";
    return [
      s.rollNo,
      s.name,
      assessment.name,
      assessment.subject.name,
      m?.status ?? "UNGRADED",
      m?.marksObtained ?? "",
      assessment.maxMarks,
      pct,
      grade,
      m?.remarks ?? "",
    ];
  });

  const safeName = assessment.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const filename = `marks-${safeName}.${format}`;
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

export default assessments;
