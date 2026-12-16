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
      if (!entry.title || !entry.link) continue;

      items.push({
        externalId: entry.guid || entry.link,
        type: "article",
        title: entry.title,
        summary: stripHtml(entry.contentSnippet || entry.content || "").slice(
          0,
          300
        ),
        url: entry.link,
        author: authorFromEntry(entry),
        thumbnailUrl: extractImageFromContent(entry.content || ""),
        publishedAt: entry.isoDate || entry.pubDate || undefined,
        metadata: {
          feedTitle: feed.title || "",
          categories: entry.categories || [],
        },
      });
    }

    return items;
  },
};

export function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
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
