"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/AppShell";
import { PageHeader, Card, CardTitle, Button, Input, Alert, Spinner } from "@/components/ui";
import { gradingApi, ApiError, type GradeBand } from "@/lib/api";
import { useToken } from "@/lib/hooks";

export default function GradingRulesPage() {
  const token = useToken();
  const qc = useQueryClient();
  const [bands, setBands] = useState<GradeBand[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const query = useQuery({
    queryKey: ["grading"],
    queryFn: () => gradingApi.get(token!),
    enabled: !!token,
  });

  useEffect(() => {
    if (query.data?.bands && bands.length === 0) setBands(query.data.bands);
  }, [query.data, bands.length]);

  const save = useMutation({
    mutationFn: () => gradingApi.save(token!, bands),
    onSuccess: (res) => {
      setBands(res.bands);
      setSaved(true);
      setError(null);
      qc.invalidateQueries({ queryKey: ["grading"] });
    },
    onError: (err) => {
      setSaved(false);
      setError(err instanceof ApiError ? err.message : "Could not save grading rules");
    },
  });

  const update = (idx: number, patch: Partial<GradeBand>) => {
    setSaved(false);
    setBands((prev) => prev.map((b, i) => (i === idx ? { ...b, ...patch } : b)));
  };

  return (
    <AppShell>
      <PageHeader
        title="Grading Rules"
        subtitle="Configure percentage-to-grade bands, GPA points, and pass/fail boundaries"
      />

      <Card>
        <div className="flex items-center justify-between">
          <CardTitle>Grade bands</CardTitle>
          <Button
            variant="secondary"
            onClick={() =>
              setBands((prev) => [
                ...prev,
                { label: "", minPct: 0, maxPct: 0, gpa: 0, isPassing: true },
              ])
            }
          >
            + Add band
          </Button>
        </div>

        {query.isLoading ? (
          <div className="mt-4"><Spinner /></div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Grade</th>
                  <th className="py-2 pr-3">Min %</th>
                  <th className="py-2 pr-3">Max %</th>
                  <th className="py-2 pr-3">GPA</th>
                  <th className="py-2 pr-3">Passing</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {bands.map((b, idx) => (
                  <tr key={idx}>
                    <td className="py-2 pr-3">
                      <Input
                        value={b.label}
                        onChange={(e) => update(idx, { label: e.target.value })}
                        className="w-20"
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <Input
                        type="number"
                        step="0.01"
                        value={b.minPct}
                        onChange={(e) => update(idx, { minPct: Number(e.target.value) })}
                        className="w-24"
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <Input
                        type="number"
                        step="0.01"
                        value={b.maxPct}
                        onChange={(e) => update(idx, { maxPct: Number(e.target.value) })}
                        className="w-24"
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <Input
                        type="number"
                        step="0.1"
                        value={b.gpa}
                        onChange={(e) => update(idx, { gpa: Number(e.target.value) })}
                        className="w-20"
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="checkbox"
                        checked={b.isPassing}
                        onChange={(e) => update(idx, { isPassing: e.target.checked })}
                      />
                    </td>
                    <td className="py-2 text-right">
                      <button
                        className="text-xs text-red-600 hover:underline"
                        onClick={() => setBands((prev) => prev.filter((_, i) => i !== idx))}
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

        {error && <div className="mt-4"><Alert>{error}</Alert></div>}
        {saved && <div className="mt-4"><Alert tone="green">Grading rules saved.</Alert></div>}

        <Button onClick={() => save.mutate()} disabled={save.isPending} className="mt-4">
          {save.isPending ? "Saving…" : "Save grading rules"}
        </Button>
      </Card>
    </AppShell>
  );
}
