"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/AppShell";
import { PageHeader, Card, CardTitle, Button, Select, Field, Spinner } from "@/components/ui";
import { progressReportApi, studentApiAdmin, saveBlob } from "@/lib/api";
import { useToken } from "@/lib/hooks";
import { useClaims } from "@/store/authStore";

const RISK_STYLE: Record<string, string> = {
  CRITICAL: "bg-red-100 text-red-800",
  WARNING: "bg-amber-100 text-amber-800",
  SAFE: "bg-emerald-100 text-emerald-800",
};

function ProgressReportContent() {
  const token = useToken();
  const claims = useClaims();
  const searchParams = useSearchParams();
  const queryStudentId = searchParams.get("studentId") ?? undefined;
  const isParent = claims?.role === "PARENT";

  const [selectedChildId, setSelectedChildId] = useState<string | undefined>(queryStudentId);

  const children = useQuery({
    queryKey: ["parent-children"],
    queryFn: () => progressReportApi.children(token!),
    enabled: !!token && isParent,
  });

  const staffStudents = useQuery({
    queryKey: ["students"],
    queryFn: () => studentApiAdmin.list(token!),
    enabled: !!token && !isParent,
  });

  useEffect(() => {
    if (isParent && !selectedChildId && children.data?.length) {
      setSelectedChildId(children.data[0].studentId);
    } else if (!isParent && !selectedChildId && staffStudents.data?.length) {
      setSelectedChildId(staffStudents.data[0].id);
    }
  }, [isParent, selectedChildId, children.data, staffStudents.data]);

  const activeStudentId = selectedChildId;

  const report = useQuery({
    queryKey: ["progress-report", activeStudentId],
    queryFn: () => progressReportApi.get(token!, { studentId: activeStudentId }),
    enabled: !!token && !!activeStudentId,
  });

  const handleExport = async (format: "csv" | "xlsx") => {
    const res = await progressReportApi.export(token!, { studentId: activeStudentId, format });
    saveBlob(res.blob, res.filename);
  };

  return (
    <AppShell>
      <div className="print:hidden">
        <PageHeader
          title="Student Progress Report"
          subtitle="Combined attendance, assessment scores, grades, GPA, and teacher remarks"
        />

        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          {isParent && children.data && children.data.length > 0 ? (
            <div className="w-72">
              <Field label="Select child">
                <Select
                  value={selectedChildId ?? ""}
                  onChange={(e) => setSelectedChildId(e.target.value)}
                >
                  {children.data.map((c) => (
                    <option key={c.studentId} value={c.studentId}>
                      {c.name} ({c.rollNo} — {c.sectionName})
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          ) : !isParent && staffStudents.data && staffStudents.data.length > 0 ? (
            <div className="w-80">
              <Field label="Select student">
                <Select
                  value={selectedChildId ?? ""}
                  onChange={(e) => setSelectedChildId(e.target.value)}
                >
                  {staffStudents.data.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.rollNo} — {s.name} ({s.section?.name ?? "Batch"})
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          ) : <div />}

          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => window.print()}>Print / PDF</Button>
            <Button variant="secondary" onClick={() => handleExport("csv")}>Export CSV</Button>
            <Button variant="secondary" onClick={() => handleExport("xlsx")}>Export XLSX</Button>
          </div>
        </div>
      </div>

      {report.isLoading || !report.data ? (
        <Card><Spinner /></Card>
      ) : (
        <div className="space-y-6">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">{report.data.student.name}</h2>
                <p className="text-sm text-slate-600">
                  Roll No: <span className="font-mono">{report.data.student.rollNo}</span> •{" "}
                  {report.data.student.sectionName} • {report.data.student.departmentName}
                </p>
                <p className="text-xs text-slate-500">{report.data.student.semesterName}</p>
              </div>
              <div className="flex gap-2">
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${RISK_STYLE[report.data.summary.attendanceRisk]}`}>
                  Attendance: {report.data.summary.attendanceRisk}
                </span>
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${RISK_STYLE[report.data.summary.performanceRisk]}`}>
                  Performance: {report.data.summary.performanceRisk}
                </span>
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-4">
              <div>
                <p className="text-xs uppercase text-slate-500">Attendance</p>
                <p className="text-2xl font-bold">{report.data.summary.attendancePct ?? "—"}%</p>
                <p className="text-xs text-slate-500">
                  {report.data.summary.attendancePresent} / {report.data.summary.attendanceTotal} periods
                </p>
              </div>
              <div>
                <p className="text-xs uppercase text-slate-500">Overall Score</p>
                <p className="text-2xl font-bold">{report.data.summary.performancePct ?? "—"}%</p>
                <p className="text-xs text-slate-500">
                  {report.data.summary.pointsObtained} / {report.data.summary.pointsMax} pts
                </p>
              </div>
              <div>
                <p className="text-xs uppercase text-slate-500">Overall Grade</p>
                <p className="text-2xl font-bold">{report.data.summary.overallGrade}</p>
                <p className="text-xs text-slate-500">
                  {report.data.summary.isPassing ? "Passing" : "Needs Support"}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase text-slate-500">GPA</p>
                <p className="text-2xl font-bold">{report.data.summary.gpa.toFixed(2)}</p>
              </div>
            </div>
          </Card>

          <Card>
            <CardTitle>Subject Breakdown</CardTitle>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Subject</th>
                    <th className="py-2 pr-3">Attendance</th>
                    <th className="py-2 pr-3">Points</th>
                    <th className="py-2 pr-3">Score %</th>
                    <th className="py-2 pr-3">Grade</th>
                    <th className="py-2 pr-3">GPA</th>
                    <th className="py-2">Latest Remark</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {report.data.subjects.map((s) => (
                    <tr key={s.subjectId}>
                      <td className="py-3 pr-3">
                        <div className="font-medium">{s.name}</div>
                        <div className="text-xs text-slate-500">{s.code}</div>
                      </td>
                      <td className="py-3 pr-3">{s.attendancePct ?? "—"}%</td>
                      <td className="py-3 pr-3">{s.pointsObtained} / {s.pointsMax}</td>
                      <td className="py-3 pr-3 font-medium">{s.scorePct ?? "—"}%</td>
                      <td className="py-3 pr-3 font-bold">{s.grade}</td>
                      <td className="py-3 pr-3">{s.gpa?.toFixed(1) ?? "—"}</td>
                      <td className="py-3 text-xs text-slate-600">{s.latestRemark ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <CardTitle>Assessment Details</CardTitle>
            <div className="mt-4 space-y-4">
              {report.data.subjects.map((s) => (
                <div key={s.subjectId} className="rounded-lg border p-3">
                  <p className="font-medium text-slate-900">{s.code} — {s.name}</p>
                  {s.assessments.length === 0 ? (
                    <p className="mt-1 text-xs text-slate-500">No assessments recorded.</p>
                  ) : (
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {s.assessments.map((a) => (
                        <div key={a.assessmentId} className="flex items-center justify-between rounded bg-slate-50 px-3 py-2 text-xs">
                          <div>
                            <p className="font-medium">{a.name}</p>
                            <p className="text-slate-500">{a.date}</p>
                          </div>
                          <div className="text-right font-semibold">
                            {a.status === "GRADED" && a.marksObtained !== null
                              ? `${a.marksObtained} / ${a.maxMarks}`
                              : a.status}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </AppShell>
  );
}

export default function ProgressReportPage() {
  return (
    <Suspense fallback={<AppShell><Card><Spinner /></Card></AppShell>}>
      <ProgressReportContent />
    </Suspense>
  );
}
