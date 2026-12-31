import { HTTPException } from "hono/http-exception";
import type { JwtPayload } from "../types";

/**
 * Resolves the Student record the current user is allowed to view.
 * - STUDENT: always their own record.
 * - PARENT: verifies the ParentStudent link (defaults to first child if studentId omitted).
 * - Staff (ADMIN / SUPER_ADMIN / CLASS_ADMIN / FACULTY): requires studentId and checks org.
 */
export async function resolveAccessibleStudent(
  prisma: any,
  user: JwtPayload,
  requestedStudentId?: string | null
) {
  if (user.role === "STUDENT") {
    const student = await prisma.student.findUnique({
      where: { userId: user.sub },
      include: { section: { include: { semester: true, department: true } }, user: { select: { email: true } } },
    });
    if (!student) throw new HTTPException(404, { message: "No student profile linked to this account" });
    return student;
  }

  if (user.role === "PARENT") {
    const links = await prisma.parentStudent.findMany({
      where: { parentUserId: user.sub },
      include: {
        student: {
          include: { section: { include: { semester: true, department: true } }, user: { select: { email: true } } },
        },
      },
      orderBy: { createdAt: "asc" },
    });
    if (links.length === 0) throw new HTTPException(404, { message: "No students linked to this parent account" });
    if (!requestedStudentId) return links[0].student;
    const match = links.find((l: any) => l.studentId === requestedStudentId);
    if (!match) throw new HTTPException(403, { message: "You do not have access to this student" });
    return match.student;
  }

  if (!requestedStudentId) {
    throw new HTTPException(400, { message: "studentId query parameter is required" });
  }
  const student = await prisma.student.findFirst({
    where: {
      id: requestedStudentId,
      section: { semester: { academicYear: { organizationId: user.organizationId } } },
    },
    include: { section: { include: { semester: true, department: true } }, user: { select: { email: true } } },
  });
  if (!student) throw new HTTPException(404, { message: "Student not found" });
  return student;
}
