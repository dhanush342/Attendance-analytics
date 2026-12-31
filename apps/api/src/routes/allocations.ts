import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import type { AppEnv } from "../types";
import { roleGuard } from "../middleware/roleGuard";

const allocations = new Hono<AppEnv>();
const canManage = roleGuard("SUPER_ADMIN", "ADMIN");
const canView = roleGuard("SUPER_ADMIN", "ADMIN", "CLASS_ADMIN", "FACULTY");

const createAllocationSchema = z.object({
  sectionId: z.string().min(1),
  subjectId: z.string().min(1),
  facultyId: z.string().min(1),
  isClassTeacher: z.boolean().optional(),
});

allocations.get("/", canView, async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const sectionId = c.req.query("sectionId");
  const semesterId = c.req.query("semesterId");

  const rows = await prisma.teacherAllocation.findMany({
    where: {
      section: {
        semester: { academicYear: { organizationId: user.organizationId } },
        ...(semesterId ? { semesterId } : {}),
      },
      ...(sectionId ? { sectionId } : {}),
    },
    include: {
      section: { select: { id: true, name: true, semesterId: true, departmentId: true } },
      subject: { select: { id: true, code: true, name: true } },
      faculty: { select: { id: true, employeeId: true, name: true } },
    },
    orderBy: [{ section: { name: "asc" } }, { subject: { name: "asc" } }],
  });

  return c.json(rows);
});

allocations.get("/my", roleGuard("FACULTY", "SUPER_ADMIN", "ADMIN", "CLASS_ADMIN"), async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");

  if (user.role !== "FACULTY") {
    const sections = await prisma.section.findMany({
      where: { semester: { academicYear: { organizationId: user.organizationId }, status: "ACTIVE" } },
      include: { department: { select: { code: true, name: true } } },
    });
    return c.json({ isAdmin: true, allocations: [], sections });
  }

  const faculty = await prisma.faculty.findUnique({ where: { userId: user.sub } });
  if (!faculty) return c.json({ isAdmin: false, allocations: [] });

  const rows = await prisma.teacherAllocation.findMany({
    where: { facultyId: faculty.id },
    include: {
      section: { select: { id: true, name: true, semesterId: true } },
      subject: { select: { id: true, code: true, name: true } },
    },
  });

  return c.json({ isAdmin: false, allocations: rows });
});

allocations.post("/", canManage, async (c) => {
  const body = createAllocationSchema.parse(await c.req.json());
  const prisma = c.get("prisma");
  const user = c.get("user");

  const section = await prisma.section.findFirst({
    where: { id: body.sectionId, semester: { academicYear: { organizationId: user.organizationId } } },
  });
  if (!section) throw new HTTPException(404, { message: "Section not found" });

  const created = await prisma.teacherAllocation.upsert({
    where: {
      sectionId_subjectId_facultyId: {
        sectionId: body.sectionId,
        subjectId: body.subjectId,
        facultyId: body.facultyId,
      },
    },
    update: { isClassTeacher: body.isClassTeacher ?? false },
    create: {
      sectionId: body.sectionId,
      subjectId: body.subjectId,
      facultyId: body.facultyId,
      isClassTeacher: body.isClassTeacher ?? false,
    },
    include: {
      section: { select: { id: true, name: true, semesterId: true } },
      subject: { select: { id: true, code: true, name: true } },
      faculty: { select: { id: true, employeeId: true, name: true } },
    },
  });

  return c.json(created, 201);
});

allocations.delete("/:id", canManage, async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await prisma.teacherAllocation.findFirst({
    where: { id, section: { semester: { academicYear: { organizationId: user.organizationId } } } },
  });
  if (!existing) throw new HTTPException(404, { message: "Allocation not found" });

  await prisma.teacherAllocation.delete({ where: { id } });
  return c.json({ deleted: true });
});

export default allocations;
