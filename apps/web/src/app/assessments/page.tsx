"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/AppShell";
import { PageHeader, Card, CardTitle, Button, Input, Select, Field, Alert, Spinner } from "@/components/ui";
import {
  assessmentApi,
  semesterApi,
  sectionApi,
  subjectApi,
  saveBlob,
  ApiError,
  type MarkStatus,
} from "@/lib/api";
import { useToken } from "@/lib/hooks";

type DraftRow = {
  studentId: string;
  rollNo: string;
  name: string;
  status: MarkStatus;
  marksObtained: string;
  remarks: string;
  pct: number | null;
  grade: string | null;
};

export default function AssessmentsPage() {
  const token = useToken();
  const qc = useQueryClient();

  const [selectedId, setSelectedId] = useState<string>("");
  const [sectionId, setSectionId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [name, setName] = useState("");
  const [maxMarks, setMaxMarks] = useState("100");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [draft, setDraft] = useState<DraftRow[]>([]);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  const semesters = useQuery({ queryKey: ["semesters"], queryFn: () => semesterApi.list(token!), enabled: !!token });
  const activeSemester = semesters.data?.find((s) => s.status === "ACTIVE") ?? semesters.data?.[0];

  const sections = useQuery({
    queryKey: ["sections", activeSemester?.id],
    queryFn: () => sectionApi.list(token!, activeSemester?.id),
    enabled: !!token && !!activeSemester,
  });
  const subjects = useQuery({ queryKey: ["subjects"], queryFn: () => subjectApi.list(token!), enabled: !!token });

  const assessments = useQuery({
    queryKey: ["assessments", activeSemester?.id],
    queryFn: () => assessmentApi.list(token!, { semesterId: activeSemester?.id }),
    enabled: !!token && !!activeSemester,
  });

  const marksQuery = useQuery({
    queryKey: ["assessment-marks", selectedId],
    queryFn: () => assessmentApi.getMarks(token!, selectedId),
    enabled: !!token && !!selectedId,
  });

  useEffect(() => {
    if (marksQuery.data?.students) {
      setDraft(
        marksQuery.data.students.map((s) => ({
          studentId: s.studentId,
          rollNo: s.rollNo,
          name: s.name,
          status: s.status,
          marksObtained: s.marksObtained !== null ? String(s.marksObtained) : "",
          remarks: s.remarks ?? "",
          pct: s.pct,
          grade: s.grade,
        }))
      );
      setMsg(null);
      setReason("");
    }
  }, [marksQuery.data]);

  const createAssessment = useMutation({
    mutationFn: () =>
      assessmentApi.create(token!, {
        semesterId: activeSemester!.id,
        sectionId,
        subjectId,
        name,
        maxMarks: Number(maxMarks),
        date,
      }),
    onSuccess: (created) => {
      setName("");
      setSelectedId(created.id);
      setMsg({ tone: "green", text: `Created "${created.name}".` });
      qc.invalidateQueries({ queryKey: ["assessments"] });
    },
    onError: (err) => setMsg({ tone: "red", text: err instanceof ApiError ? err.message : "Could not create assessment" }),
  });

  const saveMarks = useMutation({
    mutationFn: () =>
      assessmentApi.saveMarks(token!, selectedId, {
        reason: reason.trim() || undefined,
        records: draft.map((r) => ({
          studentId: r.studentId,
          status: r.status,
          marksObtained: r.status === "GRADED" && r.marksObtained !== "" ? Number(r.marksObtained) : null,
          remarks: r.remarks || null,
        })),
      }),
    onSuccess: (res) => {
      setMsg({
        tone: "green",
        text: `Saved ${res.saved} mark(s)${res.alertsSent ? ` • ${res.alertsSent} low-score alert(s) sent` : ""}.`,
      });
      setReason("");
      qc.invalidateQueries({ queryKey: ["assessment-marks", selectedId] });
      qc.invalidateQueries({ queryKey: ["assessments"] });
    },
    onError: (err) => setMsg({ tone: "red", text: err instanceof ApiError ? err.message : "Could not save marks" }),
  });

  const toggleLock = useMutation({
    mutationFn: (lock: boolean) => assessmentApi.setLock(token!, selectedId, lock),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["assessment-marks", selectedId] }),
  });

  const handleExport = async (format: "csv" | "xlsx") => {
    const res = await assessmentApi.exportMarks(token!, selectedId, format);
    saveBlob(res.blob, res.filename);
  };

  return (
    <AppShell>
      <PageHeader
        title="Assessments & Marks"
        subtitle="Create exams, enter or update student marks, track absences/exemptions, and export sheets"
      />

      <Card className="mb-6">
        <CardTitle>Create assessment</CardTitle>
        <div className="mt-4 grid gap-4 sm:grid-cols-5">
          <Field label="Section">
            <Select value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
              <option value="">Select…</option>
              {sections.data?.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Subject">
            <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              <option value="">Select…</option>
              {subjects.data?.map((s) => (
                <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Unit Test 2" />
          </Field>
          <Field label="Max marks">
            <Input type="number" value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} />
          </Field>
          <Field label="Date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <Button
          className="mt-4"
          disabled={!activeSemester || !sectionId || !subjectId || !name || !maxMarks || createAssessment.isPending}
          onClick={() => createAssessment.mutate()}
        >
          {createAssessment.isPending ? "Creating…" : "Create assessment"}
        </Button>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardTitle>Assessments</CardTitle>
          {assessments.isLoading ? (
            <div className="mt-4"><Spinner /></div>
          ) : !assessments.data?.length ? (
            <p className="mt-4 text-sm text-slate-500">No assessments yet.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {assessments.data.map((a) => (
                <button
                  key={a.id}
                  onClick={() => setSelectedId(a.id)}
                  className={`w-full rounded-lg border p-3 text-left text-sm transition ${
                    selectedId === a.id
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between font-medium">
                    <span>{a.name}</span>
                    {a.isLocked && <span className="text-[11px] opacity-80">🔒</span>}
                  </div>
                  <div className={`mt-1 text-xs ${selectedId === a.id ? "text-slate-200" : "text-slate-500"}`}>
                    {a.subject.code} • {a.section.name} • Max {a.maxMarks} • {a.date}
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-2">
          {!selectedId ? (
            <p className="text-sm text-slate-500">Select an assessment on the left to enter or review marks.</p>
          ) : marksQuery.isLoading || !marksQuery.data ? (
            <Spinner />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>{marksQuery.data.assessment.name}</CardTitle>
                  <p className="text-xs text-slate-500">
                    {marksQuery.data.assessment.subject.name} • {marksQuery.data.assessment.section.name} • Max{" "}
                    {marksQuery.data.assessment.maxMarks}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => handleExport("csv")}>CSV</Button>
                  <Button variant="secondary" onClick={() => handleExport("xlsx")}>XLSX</Button>
                  <Button
                    variant="secondary"
                    onClick={() => toggleLock.mutate(!marksQuery.data.assessment.isLocked)}
                  >
                    {marksQuery.data.assessment.isLocked ? "Unlock" : "Lock"}
                  </Button>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Roll</th>
                      <th className="py-2 pr-3">Student</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Marks</th>
                      <th className="py-2 pr-3">Grade</th>
                      <th className="py-2">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {draft.map((row, idx) => (
                      <tr key={row.studentId}>
                        <td className="py-2 pr-3 font-mono text-xs">{row.rollNo}</td>
                        <td className="py-2 pr-3">{row.name}</td>
                        <td className="py-2 pr-3">
                          <Select
                            value={row.status}
                            className="w-28"
                            onChange={(e) => {
                              const next = e.target.value as MarkStatus;
                              setDraft((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, status: next } : r))
                              );
                            }}
                          >
                            <option value="GRADED">Graded</option>
                            <option value="ABSENT">Absent</option>
                            <option value="EXEMPT">Exempt</option>
                          </Select>
                        </td>
                        <td className="py-2 pr-3">
                          <Input
                            type="number"
                            disabled={row.status !== "GRADED"}
                            value={row.marksObtained}
                            className="w-20"
                            onChange={(e) =>
                              setDraft((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, marksObtained: e.target.value } : r))
                              )
                            }
                          />
                        </td>
                        <td className="py-2 pr-3 text-xs font-medium">
                          {row.grade ?? "—"} {row.pct !== null ? `(${row.pct}%)` : ""}
                        </td>
                        <td className="py-2">
                          <Input
                            value={row.remarks}
                            placeholder="Optional remark"
                            onChange={(e) =>
                              setDraft((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, remarks: e.target.value } : r))
                              )
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4">
                <Field label="Reason for changes (required when editing existing marks)">
                  <Input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. Rechecked question 4 totaling"
                  />
                </Field>
              </div>

              {msg && (
                <div className="mt-3">
                  <Alert tone={msg.tone === "green" ? "green" : undefined}>{msg.text}</Alert>
                </div>
              )}

              <Button
                className="mt-4"
                onClick={() => saveMarks.mutate()}
                disabled={saveMarks.isPending}
              >
                {saveMarks.isPending ? "Saving…" : "Save marks"}
              </Button>
            </>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
