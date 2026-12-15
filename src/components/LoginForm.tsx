"use client";

import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { useState } from "react";

const WEAK_PASSWORD_REDIRECT_DELAY_MS = 4000;

export function LoginForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.status === 401) {
        setError("Incorrect password.");
        return;
      }
      if (res.status === 429) {
        setError("Too many attempts. Try again in a few minutes.");
        return;
      }
      if (!res.ok) {
        setError("Login failed.");
        return;
      }

      // A weak ADMIN_PASSWORD is a deployment problem the admin should see,
      // so the warning stays up briefly before the redirect.
      const data = (await res.json().catch(() => ({}))) as { warning?: string | null };
      if (data.warning) {
        setNotice(data.warning);
        setTimeout(() => router.push("/settings"), WEAK_PASSWORD_REDIRECT_DELAY_MS);
        return;
      }
      router.push("/settings");
    } catch {
      setError("Network error. Try again.");
    } finally {
      setPending(false);
      setPassword("");
    }
  };

  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 shadow-sm">
      <div className="flex items-center gap-2 mb-1">
        <Lock className="h-5 w-5 text-gray-400" />
        <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">
          Admin sign-in
        </h1>
      </div>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
        Settings and curation tools are limited to the site admin.
      </p>

      {notice && (
        <p
          role="status"
          className="mb-4 rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950 px-3 py-2 text-sm text-amber-800 dark:text-amber-300"
        >
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950 px-3 py-2 text-sm text-red-800 dark:text-red-300"
        >
          {error}
        </p>
      )}

      <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
            Password
          </span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            autoFocus
            required
            className="w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-3 py-2 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </label>
        <button
          type="submit"
          disabled={pending || password.length === 0 || notice !== null}
          className="w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {pending ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </div>
  );
}
