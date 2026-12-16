import { describe, it, expect } from "vitest";
import { stripHtml, extractImageFromContent, authorFromEntry } from "./rss";

describe("stripHtml", () => {
  it("removes tags and collapses whitespace", () => {
    expect(stripHtml("<p>Hello   <b>world</b></p>\n<span>!</span>")).toBe(
      "Hello world !"
    );
  });

  it("returns empty string for empty input", () => {
    expect(stripHtml("")).toBe("");
  });
});

describe("extractImageFromContent", () => {
  it("returns undefined when there is no img", () => {
    expect(extractImageFromContent("<p>no image here</p>")).toBeUndefined();
  });

  it("extracts a plain image src", () => {
    expect(
      extractImageFromContent('<img src="https://example.com/a.jpg"> text')
    ).toBe("https://example.com/a.jpg");
  });

  // Regression: feed content is HTML-escaped, so &amp; in signed Reddit image
  // URLs must be decoded or the query string (and signature) is corrupted.
  it("decodes &amp; entities so signed URLs stay valid", () => {
    const html =
      '<img src="https://external-preview.redd.it/x.png?width=640&amp;crop=smart&amp;s=abc123">';
    expect(extractImageFromContent(html)).toBe(
      "https://external-preview.redd.it/x.png?width=640&crop=smart&s=abc123"
    );
  });
});

describe("authorFromEntry", () => {
  // Regression (#16): the GCP blog feed wraps bylines in a structured Atom
  // <author> block. rss-parser leaves it as a nested object and xml2js 0.5
  // gives it a null prototype, so passing it through as `author` crashed
  // drizzle's insert ("Cannot read properties of null (reading
  // 'constructor')") and failed the whole Source ingest.
  it("extracts the name from a structured Atom author block", () => {
    const structuredAuthor = Object.create(null);
    structuredAuthor.$ = { "xmlns:author": "http://www.w3.org/2005/Atom" };
    structuredAuthor.name = ["Chris Hein"];
    structuredAuthor.title = ["Technical Director/Field CTO"];
    expect(authorFromEntry({ creator: structuredAuthor })).toBe("Chris Hein");
  });

  it("returns a text byline unchanged", () => {
    expect(
      authorFromEntry({ creator: "AWS Staff", "dc:creator": "ignored" })
    ).toBe("AWS Staff");
  });

  it("falls back to dc:creator when creator holds no usable name", () => {
    const structuredAuthor = Object.create(null);
    structuredAuthor.name = [];
    expect(
      authorFromEntry({ creator: structuredAuthor, "dc:creator": "Fallback" })
    ).toBe("Fallback");
  });

  it("returns undefined when there is no author", () => {
    expect(authorFromEntry({})).toBeUndefined();
  });
});
