import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { retryDelayMs, youtubeAdapter } from "./youtube";

const originalApiKey = process.env.YOUTUBE_API_KEY;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function playlistItem(videoId: string) {
  return {
    snippet: {
      resourceId: { videoId },
      title: `Title ${videoId}`,
      description: "A description",
      channelTitle: "A channel",
      publishedAt: "2026-01-01T00:00:00Z",
      thumbnails: { medium: { url: "https://img.example/medium.jpg" } },
    },
  };
}

function videoDetails(videoId: string) {
  return {
    id: videoId,
    contentDetails: { duration: "PT2M" },
    statistics: { viewCount: "100", likeCount: "5" },
  };
}

function expectOnlyYouTubeApiEndpoints(fetchMock: ReturnType<typeof vi.fn>) {
  const urls = fetchMock.mock.calls.map(([input]) => String(input));
  expect(urls.length).toBeGreaterThan(0);
  for (const url of urls) {
    expect(url).toMatch(
      /googleapis\.com\/youtube\/v3\/(channels|playlistItems|videos)\?/,
    );
    expect(url).not.toContain("/search");
  }
}

beforeEach(() => {
  process.env.YOUTUBE_API_KEY = "test-key";
});

afterEach(() => {
  if (originalApiKey === undefined) delete process.env.YOUTUBE_API_KEY;
  else process.env.YOUTUBE_API_KEY = originalApiKey;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("retryDelayMs", () => {
  it.each([200, 400, 403])("does not retry HTTP %i", (status) => {
    expect(retryDelayMs(status, null, 1)).toBeNull();
  });

  it("uses fixed backoff for 429 without Retry-After", () => {
    expect(retryDelayMs(429, null, 1)).toBe(2000);
    expect(retryDelayMs(429, null, 2)).toBe(4000);
  });

  it("uses fixed backoff for 5xx", () => {
    expect(retryDelayMs(500, null, 3)).toBe(6000);
    expect(retryDelayMs(503, null, 1)).toBe(2000);
  });

  it("honors delta-seconds Retry-After", () => {
    expect(retryDelayMs(429, "7", 1)).toBe(7000);
    expect(retryDelayMs(503, "7", 1)).toBe(7000);
  });

  it("caps Retry-After at 30 seconds", () => {
    expect(retryDelayMs(429, "3600", 1)).toBe(30_000);
  });

  it.each(["abc", "0", "1.5", null])(
    "falls back to fixed backoff for Retry-After %j",
    (header) => {
      expect(retryDelayMs(429, header, 2)).toBe(4000);
    },
  );

  it("does not parse an HTTP-date Retry-After", () => {
    const httpDate = "Wed, 21 Oct 2026 07:28:00 GMT";
    expect(retryDelayMs(429, httpDate, 1)).toBe(2000);
    expect(retryDelayMs(503, httpDate, 1)).toBe(2000);
  });
});

describe("youtubeAdapter retry behavior", () => {
  it("retries playlistItems after a 429 honoring Retry-After", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("", {
          status: 429,
          headers: { "retry-after": "1" },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ items: [playlistItem("v1")] }))
      .mockResolvedValueOnce(jsonResponse({ items: [videoDetails("v1")] }));
    vi.stubGlobal("fetch", fetchMock);

    const pending = youtubeAdapter.fetch({ channelId: "UC123" });
    await vi.advanceTimersByTimeAsync(0); // let the 429 schedule its retry
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    const items = await pending;
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[1][0])).toContain("/playlistItems?");
    expect(String(fetchMock.mock.calls[2][0])).toContain("/videos?");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      externalId: "v1",
      type: "video",
      metadata: { duration: "PT2M", viewCount: 100, likeCount: 5 },
    });
    expectOnlyYouTubeApiEndpoints(fetchMock);
  });

  it("retries video details after a transient 5xx", async () => {
    vi.useFakeTimers();
    let videosCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/playlistItems?")) {
        return jsonResponse({ items: [playlistItem("v1")] });
      }
      if (url.includes("/videos?")) {
        videosCalls += 1;
        return videosCalls === 1
          ? new Response("", { status: 503 })
          : jsonResponse({ items: [videoDetails("v1")] });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const pending = youtubeAdapter.fetch({ channelId: "UC123" });
    await vi.runAllTimersAsync();
    const items = await pending;

    expect(videosCalls).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/playlistItems?");
    expect(String(fetchMock.mock.calls[1][0])).toContain("/videos?");
    expect(String(fetchMock.mock.calls[2][0])).toContain("/videos?");
    expect(items[0]).toMatchObject({
      externalId: "v1",
      metadata: { duration: "PT2M", viewCount: 100, likeCount: 5 },
    });
    expectOnlyYouTubeApiEndpoints(fetchMock);
  });

  it("retries channel resolution after a 503", async () => {
    vi.useFakeTimers();
    let channelCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/channels?")) {
        channelCalls += 1;
        return channelCalls === 1
          ? new Response("", { status: 503 })
          : jsonResponse({ items: [{ id: "UC123" }] });
      }
      if (url.includes("/playlistItems?")) {
        return jsonResponse({ items: [playlistItem("v1")] });
      }
      if (url.includes("/videos?")) {
        return jsonResponse({ items: [videoDetails("v1")] });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const pending = youtubeAdapter.fetch({ channelId: "@somehandle" });
    await vi.runAllTimersAsync();
    const items = await pending;

    expect(channelCalls).toBe(2);
    expect(items).toHaveLength(1);
    expectOnlyYouTubeApiEndpoints(fetchMock);
  });

  it.each([
    ["forHandle", "@somehandle", "forHandle=somehandle"],
    [
      "forUsername via /user/",
      "https://www.youtube.com/user/someuser",
      "forUsername=someuser",
    ],
    [
      "forUsername via /c/",
      "https://www.youtube.com/c/somechannel",
      "forUsername=somechannel",
    ],
  ])(
    "preserves the terminal status after exhausted %s retries",
    async (_label, input, query) => {
      vi.useFakeTimers();
      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        void input;
        return new Response("", { status: 429 });
      });
      vi.stubGlobal("fetch", fetchMock);

      const pending = youtubeAdapter.fetch({ channelId: input });
      const assertion = expect(pending).rejects.toThrow(
        `Could not resolve channel: ${input} (YouTube API status 429)`,
      );
      await vi.runAllTimersAsync();
      await assertion;

      expect(fetchMock).toHaveBeenCalledTimes(3);
      for (const [url] of fetchMock.mock.calls) {
        expect(String(url)).toContain("/channels?");
        expect(String(url)).toContain(query);
      }
      expectOnlyYouTubeApiEndpoints(fetchMock);
    },
  );

  it("preserves a non-retryable 404 from channel resolution", async () => {
    const fetchMock = vi.fn(async () => new Response("", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      youtubeAdapter.fetch({ channelId: "@missing" }),
    ).rejects.toThrow(
      "Could not resolve channel: @missing (YouTube API status 404)",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expectOnlyYouTubeApiEndpoints(fetchMock);
  });

  it("keeps the plain message when a successful response has no match", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ items: [] }));
    vi.stubGlobal("fetch", fetchMock);

    const promise = youtubeAdapter.fetch({ channelId: "@missing" });
    await expect(promise).rejects.toThrow(
      "Could not resolve channel: @missing",
    );
    await expect(promise).rejects.not.toThrow("YouTube API status");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expectOnlyYouTubeApiEndpoints(fetchMock);
  });

  it("does not retry a non-transient 400", async () => {
    const fetchMock = vi.fn(async () => new Response("", { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      youtubeAdapter.fetch({ channelId: "UC123" }),
    ).rejects.toThrow("YouTube uploads error: 400");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expectOnlyYouTubeApiEndpoints(fetchMock);
  });

  it("stops after three attempts on repeated 429", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => new Response("", { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);

    const pending = youtubeAdapter.fetch({ channelId: "UC123" });
    const assertion = expect(pending).rejects.toThrow(
      "YouTube uploads error: 429",
    );
    await vi.runAllTimersAsync();
    await assertion;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expectOnlyYouTubeApiEndpoints(fetchMock);
  });

  it("does not retry a network failure", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      youtubeAdapter.fetch({ channelId: "UC123" }),
    ).rejects.toThrow("fetch failed");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expectOnlyYouTubeApiEndpoints(fetchMock);
  });
});