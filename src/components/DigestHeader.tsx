"use client";

import Link from "next/link";
import { Bookmark } from "lucide-react";
import useSWR from "swr";
import { ReasonLegend } from "./ReasonLegend";

const sessionFetcher = (url: string) =>
  fetch(url).then((res) => res.json() as Promise<{ authenticated: boolean }>);

interface DigestHeaderProps {
  date: string;
  total: number;
}

export function DigestHeader({ date, total }: DigestHeaderProps) {
  // Admin affordance stays hidden until the session check says otherwise, so
  // visitors never see it flash before the fetch completes.
  const { data: session } = useSWR<{ authenticated: boolean }>(
    "/api/auth/session",
    sessionFetcher,
  );
  const authenticated = session?.authenticated === true;

  const formattedDate = date
    ? new Date(date + "T00:00:00").toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      })
    : "";

  return (
    <header className="mb-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            CurateAI
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {formattedDate && `${formattedDate} · `}
            {total} items
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ReasonLegend />
          {authenticated && (
            <Link
              href="/admin"
              className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            >
              Admin
            </Link>
          )}
          <Link
            href="/saved"
            aria-label="Saved"
            title="Saved"
            className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-2 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
          >
            <Bookmark className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </header>
  );
}
