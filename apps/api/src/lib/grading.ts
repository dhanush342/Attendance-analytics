export type GradeBandDef = {
  id?: string;
  label: string;
  minPct: number;
  maxPct: number;
  gpa: number;
  isPassing: boolean;
  sortOrder: number;
};

export const DEFAULT_GRADE_BANDS: GradeBandDef[] = [
  { label: "O", minPct: 90, maxPct: 100, gpa: 10.0, isPassing: true, sortOrder: 1 },
  { label: "A+", minPct: 80, maxPct: 89.99, gpa: 9.0, isPassing: true, sortOrder: 2 },
  { label: "A", minPct: 70, maxPct: 79.99, gpa: 8.0, isPassing: true, sortOrder: 3 },
  { label: "B+", minPct: 60, maxPct: 69.99, gpa: 7.0, isPassing: true, sortOrder: 4 },
  { label: "B", minPct: 50, maxPct: 59.99, gpa: 6.0, isPassing: true, sortOrder: 5 },
  { label: "RA", minPct: 0, maxPct: 49.99, gpa: 0.0, isPassing: false, sortOrder: 6 },
];

export async function getOrgGradeBands(prisma: any, organizationId: string): Promise<GradeBandDef[]> {
  const rows = await prisma.gradeBand.findMany({
    where: { organizationId },
    orderBy: { minPct: "desc" },
  });
  return rows.length > 0 ? rows : DEFAULT_GRADE_BANDS;
}

export function resolveGrade(pct: number, bands: GradeBandDef[]): { label: string; gpa: number; isPassing: boolean } {
  const sorted = [...bands].sort((a, b) => b.minPct - a.minPct);
  const clamped = Math.max(0, Math.min(100, pct));
  const match = sorted.find((b) => clamped >= b.minPct && clamped <= b.maxPct + 0.01) ?? sorted[sorted.length - 1];
  if (!match) return { label: "N/A", gpa: 0, isPassing: false };
  return { label: match.label, gpa: match.gpa, isPassing: match.isPassing };
}

export type MarkPoint = {
  marksObtained: number | null;
  status: string;
  maxMarks: number;
};

/**
 * Total points obtained ÷ total max marks (points-weighted).
 * EXEMPT marks are excluded from both numerator and denominator.
 * ABSENT marks contribute 0 out of maxMarks.
 */
export function computePointsWeightedPct(marks: MarkPoint[]): { obtained: number; max: number; pct: number | null } {
  let obtained = 0;
  let max = 0;
  for (const m of marks) {
    if (m.status === "EXEMPT") continue;
    if (m.status === "ABSENT") {
      max += m.maxMarks;
      continue;
    }
    if (m.marksObtained !== null && m.marksObtained !== undefined) {
      obtained += m.marksObtained;
      max += m.maxMarks;
    }
  }
  return {
    obtained: Number(obtained.toFixed(2)),
    max: Number(max.toFixed(2)),
    pct: max > 0 ? Number(((obtained / max) * 100).toFixed(2)) : null,
  };
}

export type RiskLevel = "SAFE" | "WARNING" | "CRITICAL";

export function computeRiskLevel(pct: number | null, minPct: number, warningPct?: number): RiskLevel {
  if (pct === null) return "SAFE";
  const warn = warningPct ?? minPct + 10;
  if (pct < minPct) return "CRITICAL";
  if (pct < warn) return "WARNING";
  return "SAFE";
}
