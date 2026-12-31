"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authApi, ApiError } from "@/lib/api";
import { useAuthStore, decodeClaims } from "@/store/authStore";
import { PasswordInput } from "@/components/PasswordInput";
import { homeFor } from "@/components/AppShell";

export default function LoginPage() {
  const router = useRouter();
  const setToken = useAuthStore((s) => s.setToken);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await authApi.login(email.trim(), password);
      if (res.requiresPasswordChange) {
        router.push(`/first-login?email=${encodeURIComponent(email.trim())}`);
        return;
      }
      if (res.token) {
        const claims = decodeClaims(res.token);
        if (!claims || !["SUPER_ADMIN", "ADMIN", "CLASS_ADMIN", "FACULTY"].includes(claims.role)) {
          setError("Access restricted to Admin and Class Teachers only.");
          return;
        }
        setToken(res.token);
        router.push(homeFor(claims.role));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-5 rounded-xl border bg-white p-6 shadow-sm">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
            SRIHER • SRET — AIML
          </p>
          <h1 className="text-xl font-semibold text-slate-900">
            Attendance &amp; Performance Portal
          </h1>
          <p className="text-xs text-slate-500">
            Restricted to <strong>Admin</strong> and <strong>Class Teachers</strong> (Batches 1 &amp; 2).
          </p>
        </div>

        <div className="space-y-1">
          <label className="text-sm font-medium text-slate-700">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            placeholder="admin@school.edu"
          />
        </div>

        <div className="space-y-1">
          <label className="text-sm font-medium text-slate-700">Password</label>
          <PasswordInput value={password} onChange={setPassword} required />
        </div>

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-md bg-slate-900 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? "Signing in…" : "Sign in"}
        </button>

        <p className="text-center text-xs text-slate-400">
          Credentials are issued to authorized staff only. Contact the department admin for access.
        </p>
      </form>
    </div>
  );
}
