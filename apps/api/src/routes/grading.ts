import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types";
import { roleGuard } from "../middleware/roleGuard";
import { getOrgGradeBands } from "../lib/grading";

const grading = new Hono<AppEnv>();
const canManage = roleGuard("SUPER_ADMIN", "ADMIN");

const bandSchema = z.object({
  label: z.string().trim().min(1).max(10),
  minPct: z.number().min(0).max(100),
  maxPct: z.number().min(0).max(100),
  gpa: z.number().min(0).max(10),
  isPassing: z.boolean(),
  sortOrder: z.number().int().optional(),
});

const replaceBandsSchema = z.object({
  bands: z.array(bandSchema).min(1).max(20),
});

grading.get("/", async (c) => {
  const prisma = c.get("prisma");
  const user = c.get("user");
  const bands = await getOrgGradeBands(prisma, user.organizationId);
  return c.json({ bands });
});

grading.put("/", canManage, async (c) => {
  const body = replaceBandsSchema.parse(await c.req.json());
  const prisma = c.get("prisma");
  const user = c.get("user");

  const sorted = [...body.bands].sort((a, b) => b.minPct - a.minPct);

  await prisma.gradeBand.deleteMany({ where: { organizationId: user.organizationId } });
  await prisma.$transaction(
    sorted.map((b, idx) =>
      prisma.gradeBand.create({
        data: {
          organizationId: user.organizationId,
          label: b.label,
          minPct: b.minPct,
          maxPct: b.maxPct,
          gpa: b.gpa,
          isPassing: b.isPassing,
          sortOrder: b.sortOrder ?? idx + 1,
        },
      })
    )
  );

  const saved = await getOrgGradeBands(prisma, user.organizationId);
  return c.json({ bands: saved });
});

export default grading;
