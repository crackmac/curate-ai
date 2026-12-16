export type AdminOperation = "ingest" | "curate";

export const ALL_CATEGORIES = "all";

/** Preserves the pre-#23 header semantics: empty/all means the unscoped run. */
export function adminOperationUrl(
  operation: AdminOperation,
  category: string,
): string {
  const base = operation === "ingest" ? "/api/ingest" : "/api/curate";
  return category && category !== ALL_CATEGORIES
    ? `${base}?category=${encodeURIComponent(category)}`
    : base;
}
