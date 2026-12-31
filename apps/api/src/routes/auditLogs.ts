import { Hono } from "hono";
import type { AppEnv } from "../types";
import { roleGuard } from "../middleware/roleGuard";
import { getFacultyScopes } from "../lib/allocations";
import { auditLogQuerySchema } from "../schemas/attendance";

const auditLogs = new Hono<AppEnv>();
auditLogs.use("*", roleGuard("SUPER_ADMIN", "ADMIN", "CLASS_ADMIN", "FACULTY"));

auditLogs.get("/", async (c) => {
  const query = auditLogQuerySchema.parse({
    studentId: c.req.query("studentId"),
    sectionId: c.req.query("sectionId"),
    subjectId: c.req.query("subjectId"),
    dateFrom: c.req.query("dateFrom"),
    dateTo: c.req.query("dateTo"),
  });
  const prisma = c.get("prisma");
  const user = c.get("user");

  const scopes = await getFacultyScopes(prisma, user);
  const allowedSectionIds = scopes === null ? null : [...new Set(scopes.map((s) => s.sectionId))];
  if (allowedSectionIds && allowedSectionIds.length === 0) return c.json([]);
  if (allowedSectionIds && query.sectionId && !allowedSectionIds.includes(query.sectionId)) {
    return c.json({ error: "You do not have access to this batch's audit logs" }, 403);
  }

  const rawLogs = await prisma.auditLog.findMany({
    include: {
      attendance: {
        include: {
          student: true,
          subject: true,
          section: { include: { semester: { include: { academicYear: true } } } },
        },
      },
      changedBy: { select: { name: true, email: true } },
    },
    orderBy: { changedAt: "desc" },
    take: 500,
  });

  const fromDate = query.dateFrom ? new Date(`${query.dateFrom}T00:00:00.000Z`) : null;
  const toDate = query.dateTo ? new Date(`${query.dateTo}T00:00:00.000Z`) : null;

  const logs = rawLogs.filter((log: any) => {
    const att = log.attendance;
    if (!att) return false;
    if (att.section?.semester?.academicYear?.organizationId !== user.organizationId) return false;
    if (allowedSectionIds && !allowedSectionIds.includes(att.sectionId)) return false;
    if (query.sectionId && att.sectionId !== query.sectionId) return false;
    if (query.studentId && att.studentId !== query.studentId) return false;
    if (query.subjectId && att.subjectId !== query.subjectId) return false;
    if (fromDate && att.date < fromDate) return false;
    if (toDate && att.date > toDate) return false;
    return true;
  });

  return c.json(logs);
});

export default auditLogs;
