import Parser from "rss-parser";
import type { SourceAdapter, RawContentItem, SourceConfig } from "./types";

const parser = new Parser();
const FETCH_TIMEOUT_MS = 20000;

export const rssAdapter: SourceAdapter = {
  id: "rss",

  async fetch(config: SourceConfig): Promise<RawContentItem[]> {
    const feedUrl = config.feedUrl;
    if (!feedUrl) return [];

    // fetch, not parser.parseURL: some CDNs (DeepMind's) send gzip unasked,
    // which parseURL's raw http client can't decode.
    const res = await fetch(feedUrl, {
      headers: {
        "User-Agent": "CurateAI/1.0",
        Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Status code ${res.status}`);
    const body = await res.text();
    // ESPN's bot protection answers datacenter IPs with an empty 202.
    if (!body.trim()) throw new Error(`Empty feed response (status ${res.status})`);
    const feed = await parser.parseString(body);
    const items: RawContentItem[] = [];

    for (const entry of feed.items.slice(0, 25)) {
      const item = entryToContentItem(entry, feed.title);
      if (item) items.push(item);
    }

    return items;
  },
};

export function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

// xml2js 0.5 builds every node with Object.create(null), and rss-parser only
// unwraps text nodes, so on pathological feeds any parsed field can survive
// as a null-prototype object. Truthiness guards pass objects, and drizzle's
// entity-kind check (Object.getPrototypeOf(value).constructor) then crashes
// with "Cannot read properties of null (reading 'constructor')", failing the
// whole Source ingest (#16). Reduce every scalar to plain text (#31).
export function textOf(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

// Feeds usually carry a text byline (<dc:creator>Author</dc:creator>), but
// some (Google's cloud blog) use a structured Atom block:
// <author><name>Author</name><title>…</title></author>. rss-parser maps
// <author> to entry.creator and only unwraps text nodes, so the structured
// block stays a nested object. xml2js 0.5 builds every node with
// Object.create(null), and drizzle's entity-kind check
// (Object.getPrototypeOf(value).constructor) crashes on null-prototype
// objects with "Cannot read properties of null (reading 'constructor')",
// failing the whole Source ingest. Reduce author to plain text here (#16).
export function authorFromEntry(
  entry: { creator?: unknown; "dc:creator"?: unknown }
): string | undefined {
  for (const raw of [entry.creator, entry["dc:creator"]]) {
    if (typeof raw === "string" && raw) return raw;
    if (raw && typeof raw === "object") {
      const name = (raw as { name?: unknown }).name;
      const first = Array.isArray(name) ? name[0] : name;
      if (typeof first === "string" && first) return first;
    }
  }
  return undefined;
}

// rss-parser types parsed scalars as strings, but xml2js can leave
// null-prototype objects behind (#16), so accept unknown and reduce via
// textOf.
type FeedEntry = {
  guid?: unknown;
  title?: unknown;
  link?: unknown;
  contentSnippet?: unknown;
  content?: unknown;
  isoDate?: unknown;
  pubDate?: unknown;
  creator?: unknown;
  "dc:creator"?: unknown;
  categories?: unknown;
};

// Maps one parsed feed entry to a RawContentItem, reducing every scalar
// through textOf so object-typed fields degrade to undefined instead of
// crashing drizzle's entity-kind check (#16, #31). Returns undefined when
// title or link reduce to no text: without both, the entry has nothing
// usable to identify or open it by.
export function entryToContentItem(
  entry: FeedEntry,
  feedTitle: unknown,
): RawContentItem | undefined {
  const title = textOf(entry.title);
  const link = textOf(entry.link);
  if (!title || !link) return undefined;

  return {
    externalId: textOf(entry.guid) || link,
    type: "article",
    title,
    summary: stripHtml(
      textOf(entry.contentSnippet) || textOf(entry.content) || ""
    ).slice(0, 300),
    url: link,
    author: authorFromEntry(entry),
    thumbnailUrl: extractImageFromContent(textOf(entry.content) || ""),
    publishedAt: textOf(entry.isoDate) || textOf(entry.pubDate),
    metadata: {
      feedTitle: textOf(feedTitle) || "",
      categories: entry.categories || [],
    },
  };
}

export function extractImageFromContent(html: string): string | undefined {
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/);
  return match ? decodeHtmlEntities(match[1]) : undefined;
}

// Feed content is HTML-escaped, so extracted URLs keep entities like &amp;.
// Left as-is they corrupt query strings (e.g. Reddit's signed image params),
// producing broken images. Decode the common ones back.
function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#x2F;/gi, "/")
    .replace(/&amp;/g, "&");
}
