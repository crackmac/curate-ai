import { describe, it, expect } from "vitest";
import {
  stripHtml,
  extractImageFromContent,
  authorFromEntry,
  textOf,
  entryToContentItem,
} from "./rss";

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

describe("textOf", () => {
  it("returns a non-empty string unchanged", () => {
    expect(textOf("guid-1")).toBe("guid-1");
  });

  it("reduces everything else to undefined without throwing", () => {
    const attributeOnlyNode = Object.create(null);
    attributeOnlyNode.$ = { isPermaLink: "false" };
    expect(textOf(attributeOnlyNode)).toBeUndefined();
    expect(textOf("")).toBeUndefined();
    expect(textOf(undefined)).toBeUndefined();
    expect(textOf(42)).toBeUndefined();
    expect(textOf(["a"])).toBeUndefined();
  });
});

describe("entryToContentItem", () => {
  // Regression (#31): xml2js 0.5 gives every node a null prototype and
  // rss-parser only unwraps text nodes, so attribute-only <guid>, a
  // structured <link>, or an object pubDate survive parsing. The old
  // truthiness guards passed them through and drizzle's entity-kind check
  // crashed the whole Source ingest with "Cannot read properties of null
  // (reading 'constructor')" (#16).
  it("falls back to the link string when guid is an object", () => {
    const guid = Object.create(null);
    guid.$ = { isPermaLink: "false" };
    const item = entryToContentItem(
      { guid, title: "Post", link: "https://example.com/a" },
      "Feed"
    );
    expect(item?.externalId).toBe("https://example.com/a");
    expect(item?.title).toBe("Post");
    expect(item?.url).toBe("https://example.com/a");
  });

  it("drops entries whose title or link reduce to no text", () => {
    const structuredLink = Object.create(null);
    structuredLink.$ = { href: "https://example.com/a" };
    const structuredTitle = Object.create(null);
    structuredTitle.$ = { type: "html" };
    expect(
      entryToContentItem({ title: "Post", link: structuredLink }, "Feed")
    ).toBeUndefined();
    expect(
      entryToContentItem({ title: structuredTitle, link: "https://example.com/a" }, "Feed")
    ).toBeUndefined();
  });

  it("falls back from an object isoDate to a string pubDate", () => {
    const isoDate = Object.create(null);
    isoDate._ = "parsed to an object somehow";
    const item = entryToContentItem(
      {
        title: "Post",
        link: "https://example.com/a",
        isoDate,
        pubDate: "Mon, 16 Dec 2026 00:00:00 GMT",
      },
      Object.create(null)
    );
    expect(item?.publishedAt).toBe("Mon, 16 Dec 2026 00:00:00 GMT");
    // Object feed.title reduces to the empty-string default, not an object.
    expect(item?.metadata.feedTitle).toBe("");
  });

  it("reduces object content without throwing and keeps string fields intact", () => {
    const structuredContent = Object.create(null);
    structuredContent.$ = { type: "html" };
    structuredContent._ = "<p>never unwrapped</p>";
    const item = entryToContentItem(
      { title: "Post", link: "https://example.com/a", content: structuredContent },
      "Feed"
    );
    expect(item?.summary).toBe("");
    expect(item?.thumbnailUrl).toBeUndefined();
  });

  it("keeps a normal all-string entry byte-identical", () => {
    const item = entryToContentItem(
      {
        guid: "https://example.com/a",
        title: "Post",
        link: "https://example.com/a",
        contentSnippet: "<p>Hello world</p>",
        isoDate: "2026-12-16T00:00:00.000Z",
        creator: "Byline",
        categories: ["tech"],
      },
      "Feed"
    );
    expect(item).toEqual({
      externalId: "https://example.com/a",
      type: "article",
      title: "Post",
      summary: "Hello world",
      url: "https://example.com/a",
      author: "Byline",
      thumbnailUrl: undefined,
      publishedAt: "2026-12-16T00:00:00.000Z",
      metadata: { feedTitle: "Feed", categories: ["tech"] },
    });
  });
});
