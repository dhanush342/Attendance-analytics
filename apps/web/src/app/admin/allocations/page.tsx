"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/AppShell";
import { PageHeader, Card, CardTitle, Button, Select, Field, Alert, Spinner } from "@/components/ui";
import {
  allocationApi,
  semesterApi,
  sectionApi,
  subjectApi,
  facultyApi,
  ApiError,
} from "@/lib/api";
import { useToken } from "@/lib/hooks";

export default function AllocationsPage() {
  const token = useToken();
  const qc = useQueryClient();
  const [sectionId, setSectionId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [facultyId, setFacultyId] = useState("");
  const [isClassTeacher, setIsClassTeacher] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const semesters = useQuery({ queryKey: ["semesters"], queryFn: () => semesterApi.list(token!), enabled: !!token });
  const activeSemester = semesters.data?.find((s) => s.status === "ACTIVE") ?? semesters.data?.[0];

  const sections = useQuery({
    queryKey: ["sections", activeSemester?.id],
    queryFn: () => sectionApi.list(token!, activeSemester?.id),
    enabled: !!token && !!activeSemester,
  });
  const subjects = useQuery({ queryKey: ["subjects"], queryFn: () => subjectApi.list(token!), enabled: !!token });
  const faculty = useQuery({ queryKey: ["faculty"], queryFn: () => facultyApi.list(token!), enabled: !!token });
  const allocations = useQuery({
    queryKey: ["allocations", activeSemester?.id],
    queryFn: () => allocationApi.list(token!, { semesterId: activeSemester?.id }),
    enabled: !!token && !!activeSemester,
  });

  const create = useMutation({
    mutationFn: () => allocationApi.create(token!, { sectionId, subjectId, facultyId, isClassTeacher }),
    onSuccess: () => {
      setError(null);
      setIsClassTeacher(false);
      qc.invalidateQueries({ queryKey: ["allocations"] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Could not save allocation"),
  });

  const remove = useMutation({
    mutationFn: (id: string) => allocationApi.remove(token!, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["allocations"] }),
  });

  return (
    <AppShell>
      <PageHeader
        title="Teacher Allocations"
        subtitle="Assign teachers to sections and subjects so they can capture attendance and enter marks"
      />

      <Card className="mb-6">
        <CardTitle>Add allocation</CardTitle>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field label="Section">
            <Select value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
              <option value="">Select section…</option>
              {sections.data?.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Subject">
            <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              <option value="">Select subject…</option>
              {subjects.data?.map((s) => (
                <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Teacher">
            <Select value={facultyId} onChange={(e) => setFacultyId(e.target.value)}>
              <option value="">Select teacher…</option>
              {faculty.data?.map((f) => (
                <option key={f.id} value={f.id}>{f.name} ({f.employeeId})</option>
              ))}
            </Select>
          </Field>
        </div>

        <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={isClassTeacher}
            onChange={(e) => setIsClassTeacher(e.target.checked)}
          />
          Class teacher (homeroom lead)
        </label>

        {error && <div className="mt-3"><Alert>{error}</Alert></div>}

        <Button
          className="mt-4"
          disabled={!sectionId || !subjectId || !facultyId || create.isPending}
          onClick={() => create.mutate()}
        >
          {create.isPending ? "Saving…" : "Assign teacher"}
        </Button>
      </Card>

      <Card>
        <CardTitle>Current allocations</CardTitle>
        {allocations.isLoading ? (
          <div className="mt-4"><Spinner /></div>
        ) : !allocations.data?.length ? (
          <p className="mt-4 text-sm text-slate-500">No teacher allocations yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Section</th>
                  <th className="py-2 pr-4">Subject</th>
                  <th className="py-2 pr-4">Teacher</th>
                  <th className="py-2 pr-4">Role</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {allocations.data.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 pr-4 font-medium">{a.section.name}</td>
                    <td className="py-2.5 pr-4">{a.subject.code} — {a.subject.name}</td>
                    <td className="py-2.5 pr-4">{a.faculty.name}</td>
                    <td className="py-2.5 pr-4">
                      {a.isClassTeacher ? (
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                          Class Teacher
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">Subject Teacher</span>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        className="text-xs text-red-600 hover:underline"
                        onClick={() => remove.mutate(a.id)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </AppShell>
  );
}
