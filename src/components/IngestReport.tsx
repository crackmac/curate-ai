"use client";

import { ChevronDown, ChevronRight } from "lucide-react";

export interface IngestResult {
  ingested: number;
  errors: string[];
  skipped: string[];
  empty: string[];
}

export function IngestReport({
  result,
  show,
  onToggle,
}: {
  result: IngestResult;
  show: boolean;
  onToggle: () => void;
}) {
  const { ingested, errors, skipped, empty } = result;
  const hasIssues = errors.length > 0 || skipped.length > 0 || empty.length > 0;

  return (
    <div
      className={`mt-4 rounded-lg border px-3 py-2 text-sm ${
        errors.length > 0
          ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
          : hasIssues
            ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300"
            : "border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950 dark:text-green-300"
      }`}
    >
      <button
        onClick={onToggle}
        disabled={!hasIssues}
        className="flex w-full items-center gap-1 text-left font-medium disabled:cursor-default"
      >
        {hasIssues &&
          (show ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          ))}
        <span>
          Fetched {ingested} items · {errors.length} errors · {skipped.length}{" "}
          skipped · {empty.length} empty
        </span>
      </button>

      {show && hasIssues && (
        <div className="mt-2 space-y-2">
          {errors.length > 0 && (
            <div>
              <p className="font-semibold">Errors</p>
              <ul className="list-disc pl-5">
                {errors.map((e, i) => (
                  <li key={i} className="break-words">
                    {e}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {skipped.length > 0 && (
            <div>
              <p className="font-semibold">Skipped</p>
              <ul className="list-disc pl-5">
                {skipped.map((s, i) => (
                  <li key={i} className="break-words">
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {empty.length > 0 && (
            <div>
              <p className="font-semibold">Returned no items</p>
              <ul className="list-disc pl-5">
                {empty.map((s, i) => (
                  <li key={i} className="break-words">
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
