import { describe, expect, it } from "vitest";
import {
  ERROR_CATEGORIES,
  classifyError,
  formatIngestLog,
  summarizeErrors,
} from "./ingest-errors";

describe("classifyError", () => {
  it.each([
    "Status code 429",
    "YouTube uploads error: 429",
    "BlueSky search error: 429",
    "HN API error: 429",
    "Rate limit exceeded",
    "Could not resolve channel: @nope (YouTube API status 429)",
  ])("classifies %j as rateLimited", (message) => {
    expect(classifyError(message)).toBe("rateLimited");
  });

  it.each([
    "Status code 404",
    "BlueSky author feed error: 404",
    "Not Found",
    "Could not resolve channel: @nope (YouTube API status 404)",
  ])("classifies %j as notFound", (message) => {
    expect(classifyError(message)).toBe("notFound");
  });

  // One row per failure string verified in rss-parser 3.13.0 and sax 1.6.1.
  it.each([
    // rss-parser parseString
    "Unable to parse XML.",
    "Feed not recognized as RSS 1 or 2.",
    "default RSS version not recognized.",
    // sax strict failures
    "Unclosed root tag",
    "Weird empty close tag.",
    "Unexpected close tag",
    "Unmatched closing tag: entry",
    "Invalid character entity",
    "Non-whitespace before first tag.",
    "Invalid character in tag name",
    "Invalid tagname in closing tag.",
    "Invalid tagname in closing tag",
    "Invalid characters in closing tag",
    "Invalid attribute name",
    "Attribute without value",
    "No whitespace between attributes",
    "Invalid character in entity name",
    "Text data outside of root node.",
    "Unencoded <",
    "Malformed comment",
    "Unexpected end",
    "Invalid code point: 1114112",
    // Full error strings captured from the installed sax 1.6.1: strict-fail
    // and Unexpected end carry line/column/char suffixes; a RangeError is
    // fully qualified by its constructor name.
    "Unclosed root tag\nLine: 0\nColumn: 3\nChar: ",
    "Unexpected end\nLine: 0\nColumn: 8\nChar: ",
    "RangeError: Invalid code point: 1114112",
  ])("classifies %j as parse", (message) => {
    expect(classifyError(message)).toBe("parse");
  });

  it.each([
    "fetch failed",
    "TimeoutError: The operation was aborted due to timeout",
    "Empty feed response (status 202)",
    "Status code 403",
    "YOUTUBE_API_KEY is required",
    "Could not resolve channel: @nope",
    "unknown error",
    "BlueSky author feed error: 400 — InvalidRequest: Profile not found — check this Source's Bluesky actor handle",
    "BlueSky author feed error: 400 — check this Source's Bluesky actor handle",
    "BlueSky search error: 400 — InvalidRequest: Profile not found — check this Source's Bluesky search query",
  ])("classifies %j as other", (message) => {
    expect(classifyError(message)).toBe("other");
  });

  it("gives HTTP status precedence over parse markers", () => {
    expect(classifyError("429 while parsing XML")).toBe("rateLimited");
    expect(classifyError("Status code 404: Unencoded <")).toBe("notFound");
  });
});

describe("summarizeErrors", () => {
  it("returns all zeros for no messages", () => {
    expect(summarizeErrors([])).toEqual({
      rateLimited: 0,
      notFound: 0,
      parse: 0,
      other: 0,
    });
  });

  it("tallies each category and sums to the input length", () => {
    const messages = [
      "Status code 429",
      "Status code 404",
      "Unable to parse XML.",
      "fetch failed",
      "HN API error: 429",
    ];
    const summary = summarizeErrors(messages);

    expect(summary).toEqual({
      rateLimited: 2,
      notFound: 1,
      parse: 1,
      other: 1,
    });
    expect(
      summary.rateLimited + summary.notFound + summary.parse + summary.other,
    ).toBe(messages.length);
  });

  it("uses ERROR_CATEGORIES order for keys", () => {
    expect(Object.keys(summarizeErrors([]))).toEqual([...ERROR_CATEGORIES]);
  });
});

describe("formatIngestLog", () => {
  it("formats one key=value line per Ingest Run", () => {
    expect(
      formatIngestLog({
        category: "tech",
        ingested: 12,
        skipped: 0,
        empty: 1,
        errorSummary: { rateLimited: 1, notFound: 1, parse: 0, other: 1 },
      }),
    ).toBe(
      "[ingest] category=tech ingested=12 skipped=0 empty=1 errors=3 rate_limited=1 not_found=1 parse=0 other=1",
    );
  });

  it("renders a null category as all", () => {
    expect(
      formatIngestLog({
        category: null,
        ingested: 0,
        skipped: 0,
        empty: 0,
        errorSummary: { rateLimited: 0, notFound: 0, parse: 0, other: 0 },
      }),
    ).toBe(
      "[ingest] category=all ingested=0 skipped=0 empty=0 errors=0 rate_limited=0 not_found=0 parse=0 other=0",
    );
  });
});