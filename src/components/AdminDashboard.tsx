"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, LogOut, RefreshCw, Sparkles } from "lucide-react";
import { useSWRConfig } from "swr";
import { CategoryManager } from "@/components/CategoryManager";
import { IngestReport, type IngestResult } from "@/components/IngestReport";
import { SourceManager } from "@/components/SourceManager";
import { TopicManager } from "@/components/TopicManager";
import { TopicScoreChart } from "@/components/TopicScoreChart";
import { useCategories } from "@/hooks/useCategories";
import { adminOperationUrl, ALL_CATEGORIES } from "@/lib/admin-operations";

export function AdminDashboard() {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const { categories, isLoading } = useCategories();
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const [ingesting, setIngesting] = useState(false);
  const [curating, setCurating] = useState(false);
  const [ingestResult, setIngestResult] = useState<IngestResult | null>(null);
  const [showDetail, setShowDetail] = useState(false);

  useEffect(() => {
    if (
      !isLoading &&
      category !== ALL_CATEGORIES &&
      !categories.some((c) => c.slug === category)
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- a category deleted via CategoryManager must not leave Refresh/Curate pointed at a stale slug.
      setCategory(ALL_CATEGORIES);
    }
  }, [categories, category, isLoading]);

  const handleLogout = async () => {
    const res = await fetch("/api/auth/logout", { method: "POST" });
    if (!res.ok) return;
    // DigestHeader is unmounted here, so write the public session cache
    // explicitly before navigating back to it.
    await mutate(
      "/api/auth/session",
      { authenticated: false },
      { revalidate: false },
    );
    router.replace("/");
    router.refresh();
  };

  const handleIngest = async () => {
    setIngesting(true);
    try {
      const res = await fetch(adminOperationUrl("ingest", category), {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setIngestResult({
          ingested: 0,
          errors: [data.error ?? "ingest request failed"],
          skipped: [],
          empty: [],
        });
      } else {
        setIngestResult({
          ingested: data.ingested ?? 0,
          errors: data.errors ?? [],
          skipped: data.skipped ?? [],
          empty: data.empty ?? [],
        });
      }
    } catch (err) {
      setIngestResult({
        ingested: 0,
        errors: [err instanceof Error ? err.message : "network error"],
        skipped: [],
        empty: [],
      });
    } finally {
      setIngesting(false);
    }
  };

  const handleCurate = async () => {
    setCurating(true);
    try {
      await fetch(adminOperationUrl("curate", category), { method: "POST" });
    } finally {
      setCurating(false);
    }
  };

  return (
    <div>
      <div className="mb-8 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            aria-label="Back to digest"
            className="rounded-full p-2 hover:bg-gray-200 dark:hover:bg-gray-800 transition-colors"
          >
            <ArrowLeft className="h-5 w-5 text-gray-600 dark:text-gray-400" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              Admin
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Digest operations and settings
            </p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="flex items-center gap-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
        >
          <LogOut className="h-4 w-4" />
          Log out
        </button>
      </div>

      <section className="mb-10">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
          Digest operations
        </h2>
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
              Category
            </span>
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              disabled={ingesting || curating}
              className="w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-3 py-2 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
            >
              {[
                { slug: ALL_CATEGORIES, name: "All categories" },
                ...categories,
              ].map((option) => (
                <option key={option.slug} value={option.slug}>
                  {option.name}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={handleIngest}
              disabled={ingesting || curating}
              className="flex items-center gap-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${ingesting ? "animate-spin" : ""}`}
              />
              {ingesting ? "Fetching..." : "Refresh"}
            </button>
            <button
              onClick={handleCurate}
              disabled={ingesting || curating}
              className="flex items-center gap-2 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950 px-3 py-2 text-sm text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900 transition-colors disabled:opacity-50"
            >
              <Sparkles
                className={`h-4 w-4 ${curating ? "animate-pulse" : ""}`}
              />
              {curating ? "Curating..." : "Curate"}
            </button>
          </div>
          {ingestResult && (
            <IngestReport
              result={ingestResult}
              show={showDetail}
              onToggle={() => setShowDetail((s) => !s)}
            />
          )}
        </div>
      </section>

      <section className="mb-10">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
          Your Topics
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
          Topics steer ranking — items matching them are scored higher during
          curation.
        </p>
        <TopicManager />
      </section>

      <section className="mb-10">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
          Topic Affinity
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
          How closely each topic matches your recent activity, ranked highest
          first.
        </p>
        <TopicScoreChart />
      </section>

      <section className="mb-10">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
          Categories
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
          Categories group your sources into separate digest tabs, each with
          its own ingest and curate cadence.
        </p>
        <CategoryManager />
      </section>

      <section>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
          Content Sources
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
          Toggle sources on or off to customize your digest. Add custom
          sources like RSS feeds, subreddits, YouTube channels, or BlueSky
          accounts.
        </p>
        <SourceManager />
      </section>
    </div>
  );
}
