export type ErrorCategory = "rateLimited" | "notFound" | "parse" | "other";
export type ErrorSummary = Record<ErrorCategory, number>;
export const ERROR_CATEGORIES: readonly ErrorCategory[] = [
  "rateLimited",
  "notFound",
  "parse",
  "other",
];

/**
 * Lower-cased substrings of the parse failures rss-parser 3.13.0 / sax 1.6.1 can raise
 * from parseString, grouped by message family. Bare words ("tag", "entity",
 * "attribute") deliberately cover several sax strings each; over-matching only
 * affects a count.
 */
const PARSE_ERROR_MARKERS: readonly string[] = [
  "unable to parse xml", // rss-parser: body is not XML
  "feed not recognized as rss", // rss-parser: neither RSS 2 nor RSS 1/Atom
  "rss version not recognized", // rss-parser: "default RSS version not recognized."
  "tag", // sax: Unclosed root tag / Weird empty close tag. / Unexpected close tag /
  //      Unmatched closing tag / Non-whitespace before first tag. /
  //      Invalid character in tag name / Invalid tagname in closing tag(.)
  //      / Invalid characters in closing tag
  "entity", // sax: Invalid character entity / Invalid character in entity name
  "attribute", // sax: Invalid attribute name / Attribute without value /
  //      No whitespace between attributes
  "text data outside of root node", // sax
  "unencoded <", // sax: Unencoded <
  "malformed comment", // sax
  "unexpected end", // sax: end() in a non-text state
  "invalid code point", // sax: RangeError("Invalid code point: <n>")
];

/** Status token first: every adapter embeds the HTTP status in its message. */
export function classifyError(message: string): ErrorCategory {
  // A BlueSky 400 is a source-configuration error, even when the XRPC message
  // says "Profile not found" (or contains other status-like text).
  if (/^BlueSky (?:search|author feed) error: 400 — /.test(message)) {
    return "other";
  }
  if (/\b429\b|rate.?limit/i.test(message)) return "rateLimited";
  if (/\b404\b|not found/i.test(message)) return "notFound";
  const lowercased = message.toLowerCase();
  if (PARSE_ERROR_MARKERS.some((marker) => lowercased.includes(marker))) {
    return "parse";
  }
  return "other";
}

export function summarizeErrors(messages: readonly string[]): ErrorSummary {
  const summary = Object.fromEntries(
    ERROR_CATEGORIES.map((category) => [category, 0]),
  ) as ErrorSummary;
  for (const message of messages) summary[classifyError(message)] += 1;
  return summary;
}

/** One greppable line per Ingest Run, key=value like the [curate] lines. */
export function formatIngestLog(result: {
  category: string | null;
  ingested: number;
  skipped: number;
  empty: number;
  errorSummary: ErrorSummary;
}): string {
  const summary = result.errorSummary;
  return (
    `[ingest] category=${result.category ?? "all"} ingested=${result.ingested} skipped=${result.skipped} empty=${result.empty} ` +
    `errors=${summary.rateLimited + summary.notFound + summary.parse + summary.other} rate_limited=${summary.rateLimited} not_found=${summary.notFound} parse=${summary.parse} other=${summary.other}`
  );
}