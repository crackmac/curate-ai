import { afterEach, describe, expect, it, vi } from "vitest";
import { blueskyAdapter } from "./bluesky";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("blueskyAdapter errors", () => {
  it("reports an actionable error for an unresolvable actor", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          {
            error: "InvalidRequest",
            message: 'Unable to resolve handle "nope"',
          },
          400,
        ),
      ),
    );

    const promise = blueskyAdapter.fetch({ actor: "nope" });
    await expect(promise).rejects.toThrow(
      "BlueSky author feed error: 400",
    );
    await expect(promise).rejects.toThrow("InvalidRequest");
    await expect(promise).rejects.toThrow("Unable to resolve handle");
    await expect(promise).rejects.toThrow("actor handle");
  });

  it("reports an actionable error for a bad search query", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          { error: "InvalidRequest", message: "Bad query syntax" },
          400,
        ),
      ),
    );

    const promise = blueskyAdapter.fetch({ searchQuery: "bad query" });
    await expect(promise).rejects.toThrow("BlueSky search error: 400");
    await expect(promise).rejects.toThrow("Bad query syntax");
    await expect(promise).rejects.toThrow("search query");
  });

  it("degrades to the status-only message for a non-JSON 400", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>bad request</html>", { status: 400 })),
    );

    const promise = blueskyAdapter.fetch({ actor: "nope" });
    await expect(promise).rejects.toThrow(
      "BlueSky author feed error: 400",
    );
    await expect(promise).rejects.not.toThrow(/SyntaxError|Unexpected token/);
  });

  it("does not read the body for non-400 statuses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>", { status: 500 })),
    );

    await expect(
      blueskyAdapter.fetch({ actor: "nope" }),
    ).rejects.toThrow("BlueSky author feed error: 500");
  });
});

describe("blueskyAdapter mapping", () => {
  it("maps a 200 author feed to a social content item", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          feed: [
            {
              post: {
                uri: "at://did:plc:abc/app.bsky.feed.post/xyz",
                cid: "cid-1",
                author: { handle: "alice.test", displayName: "Alice" },
                record: {
                  text: "Hello Bluesky",
                  createdAt: "2026-01-01T00:00:00Z",
                },
              },
            },
          ],
        }),
      ),
    );

    const items = await blueskyAdapter.fetch({ actor: "@alice.test" });

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      externalId: "cid-1",
      type: "social",
      title: "Hello Bluesky",
      url: "https://bsky.app/profile/alice.test/post/xyz",
      author: "Alice",
    });
  });
});