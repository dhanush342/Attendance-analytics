import { HTTPException } from "hono/http-exception";
import type { JwtPayload } from "../types";

/**
 * Checks whether a user can mark/edit attendance or manage assessments for a given
 * (sectionId, subjectId). Admins/Class Admins always pass (org check still enforced
 * by caller). Faculty must be assigned via TeacherAllocation OR the Timetable.
 */
export async function assertCanTeachSectionSubject(
  prisma: any,
  user: JwtPayload,
  sectionId: string,
  subjectId: string
): Promise<void> {
  if (["SUPER_ADMIN", "ADMIN", "CLASS_ADMIN"].includes(user.role)) return;
  if (user.role !== "FACULTY") {
    throw new HTTPException(403, { message: "Insufficient role for this action" });
  }

  const faculty = await prisma.faculty.findUnique({ where: { userId: user.sub } });
  if (!faculty) throw new HTTPException(403, { message: "No faculty profile linked to this account" });

  const [alloc, tt] = await Promise.all([
    prisma.teacherAllocation.findFirst({
      where: { facultyId: faculty.id, sectionId, subjectId },
      select: { id: true },
    }),
    prisma.timetable.findFirst({
      where: { facultyId: faculty.id, sectionId, subjectId },
      select: { id: true },
    }),
  ]);

  if (!alloc && !tt) {
    throw new HTTPException(403, { message: "You are not allocated to this section and subject" });
  }
}

/** Returns the set of (sectionId, subjectId) pairs allocated to a faculty user. */
export async function getFacultyScopes(
  prisma: any,
  user: JwtPayload
): Promise<{ sectionId: string; subjectId: string }[] | null> {
  if (["SUPER_ADMIN", "ADMIN", "CLASS_ADMIN"].includes(user.role)) return null; // unrestricted within org
  if (user.role !== "FACULTY") return [];

  const faculty = await prisma.faculty.findUnique({ where: { userId: user.sub } });
  if (!faculty) return [];

  const [allocs, tts] = await Promise.all([
    prisma.teacherAllocation.findMany({
      where: { facultyId: faculty.id },
      select: { sectionId: true, subjectId: true },
    }),
    prisma.timetable.findMany({
      where: { facultyId: faculty.id },
      select: { sectionId: true, subjectId: true },
    }),
  ]);

  const seen = new Set<string>();
  const out: { sectionId: string; subjectId: string }[] = [];
  for (const row of [...allocs, ...tts]) {
    const k = `${row.sectionId}|${row.subjectId}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push({ sectionId: row.sectionId, subjectId: row.subjectId });
    }
  }
  return out;
}
