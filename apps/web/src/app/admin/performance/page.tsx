"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { AppShell } from "@/components/AppShell";
import { PageHeader, Card, CardTitle, Button, Select, Field, Spinner } from "@/components/ui";
import { academicAnalyticsApi, semesterApi, sectionApi, saveBlob } from "@/lib/api";
import { useToken } from "@/lib/hooks";

const RISK_STYLE: Record<string, string> = {
  CRITICAL: "bg-red-100 text-red-800",
  WARNING: "bg-amber-100 text-amber-800",
  SAFE: "bg-emerald-100 text-emerald-800",
};

export default function PerformanceDashboardPage() {
  const token = useToken();
  const [sectionId, setSectionId] = useState("");
  const [showAll, setShowAll] = useState(false);

  const semesters = useQuery({ queryKey: ["semesters"], queryFn: () => semesterApi.list(token!), enabled: !!token });
  const activeSemester = semesters.data?.find((s) => s.status === "ACTIVE") ?? semesters.data?.[0];

  const sections = useQuery({
    queryKey: ["sections", activeSemester?.id],
    queryFn: () => sectionApi.list(token!, activeSemester?.id),
    enabled: !!token && !!activeSemester,
  });

  const overview = useQuery({
    queryKey: ["academic-overview", activeSemester?.id, sectionId],
    queryFn: () => academicAnalyticsApi.overview(token!, activeSemester!.id, sectionId || undefined),
    enabled: !!token && !!activeSemester,
  });

  const atRisk = useQuery({
    queryKey: ["academic-at-risk", activeSemester?.id, sectionId, showAll],
    queryFn: () => academicAnalyticsApi.atRisk(token!, activeSemester!.id, sectionId || undefined, showAll),
    enabled: !!token && !!activeSemester,
  });

  const handleExport = async (format: "csv" | "xlsx") => {
    if (!activeSemester) return;
    const res = await academicAnalyticsApi.exportSummary(token!, activeSemester.id, sectionId || undefined, format);
    saveBlob(res.blob, res.filename);
  };

  return (
    <AppShell>
      <PageHeader
        title="Performance & At-Risk Analytics"
        subtitle="Class-level assessment trends, grade distribution, and students needing attention"
      />

      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="w-60">
          <Field label="Filter by section">
            <Select value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
              <option value="">All sections</option>
              {sections.data?.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => handleExport("csv")}>Export CSV</Button>
          <Button variant="secondary" onClick={() => handleExport("xlsx")}>Export XLSX</Button>
        </div>
      </div>

      {overview.isLoading || !overview.data ? (
        <Card><Spinner /></Card>
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-4">
            <Card>
              <p className="text-xs uppercase text-slate-500">Average Score</p>
              <p className="mt-1 text-2xl font-bold">{overview.data.totals.avgPerformancePct}%</p>
            </Card>
            <Card>
              <p className="text-xs uppercase text-slate-500">Pass Rate</p>
              <p className="mt-1 text-2xl font-bold">{overview.data.totals.passRate}%</p>
            </Card>
            <Card>
              <p className="text-xs uppercase text-slate-500">At-Risk Students</p>
              <p className="mt-1 text-2xl font-bold text-amber-600">{overview.data.totals.atRiskCount}</p>
            </Card>
            <Card>
              <p className="text-xs uppercase text-slate-500">Critical Risk</p>
              <p className="mt-1 text-2xl font-bold text-red-600">{overview.data.totals.criticalCount}</p>
            </Card>
          </div>

          <div className="mb-6 grid gap-6 lg:grid-cols-2">
            <Card>
              <CardTitle>Subject Averages (%)</CardTitle>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.data.subjectPerformance}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="code" />
                    <YAxis domain={[0, 100]} />
                    <Tooltip />
                    <Bar dataKey="avgPct" fill="#0f172a" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card>
              <CardTitle>Grade Distribution</CardTitle>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.data.gradeDistribution}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="label" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>{showAll ? "All Students Summary" : "Students Needing Attention"}</CardTitle>
                <p className="text-xs text-slate-500">
                  Thresholds: Attendance ≥ {overview.data.thresholds.minAttendancePct}% • Performance ≥{" "}
                  {overview.data.thresholds.minPerformancePct}% (Warning &lt;{" "}
                  {overview.data.thresholds.warningPerformancePct}%)
                </p>
              </div>
              <Button variant="secondary" onClick={() => setShowAll((v) => !v)}>
                {showAll ? "Show at-risk only" : "Show all students"}
              </Button>
            </div>

            {atRisk.isLoading ? (
              <div className="mt-4"><Spinner /></div>
            ) : !atRisk.data?.students.length ? (
              <p className="mt-4 text-sm text-slate-500">No students flagged under current thresholds.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Roll</th>
                      <th className="py-2 pr-3">Student</th>
                      <th className="py-2 pr-3">Section</th>
                      <th className="py-2 pr-3">Attendance</th>
                      <th className="py-2 pr-3">Score</th>
                      <th className="py-2 pr-3">Grade</th>
                      <th className="py-2 pr-3">Risk</th>
                      <th className="py-2 text-right">Report</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {atRisk.data.students.map((s) => (
                      <tr key={s.studentId}>
                        <td className="py-2.5 pr-3 font-mono text-xs">{s.rollNo}</td>
                        <td className="py-2.5 pr-3 font-medium">{s.name}</td>
                        <td className="py-2.5 pr-3">{s.sectionName}</td>
                        <td className="py-2.5 pr-3">{s.attendancePct ?? "—"}%</td>
                        <td className="py-2.5 pr-3">{s.performancePct ?? "—"}%</td>
                        <td className="py-2.5 pr-3 font-semibold">{s.grade}</td>
                        <td className="py-2.5 pr-3">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${RISK_STYLE[s.overallRisk]}`}>
                            {s.overallRisk}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          <Link
                            href={`/student/progress-report?studentId=${s.studentId}`}
                            className="text-xs text-indigo-600 hover:underline"
                          >
                            View report
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </AppShell>
  );
}
