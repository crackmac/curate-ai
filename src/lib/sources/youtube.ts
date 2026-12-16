import type { SourceAdapter, RawContentItem, SourceConfig } from "./types";

const YOUTUBE_API = "https://www.googleapis.com/youtube/v3";

interface YouTubePlaylistItem {
  snippet: {
    resourceId: { videoId: string };
    title: string;
    description: string;
    channelTitle: string;
    publishedAt: string;
    thumbnails: {
      medium?: { url: string };
      high?: { url: string };
    };
  };
}

interface YouTubeVideoItem {
  id: string;
  contentDetails: {
    duration: string;
  };
  statistics: {
    viewCount: string;
    likeCount?: string;
  };
}

const MAX_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 2_000;
// Serial Ingest Run: never let one server-supplied wait stall every later Source.
const MAX_RETRY_DELAY_MS = 30_000;

/**
 * Ms to wait before retrying an HTTP 429/5xx response, or null when the status is
 * not transient. Only delta-seconds Retry-After is honored; an HTTP-date value is
 * not parsed (Number() gives NaN) and falls back to the fixed backoff.
 */
export function retryDelayMs(
  status: number,
  retryAfterHeader: string | null,
  attempt: number,
): number | null {
  if (status !== 429 && status < 500) return null;
  const retryAfterSeconds = Number(retryAfterHeader);
  if (Number.isInteger(retryAfterSeconds) && retryAfterSeconds > 0) {
    return Math.min(MAX_RETRY_DELAY_MS, retryAfterSeconds * 1_000);
  }
  return RETRY_BASE_DELAY_MS * attempt;
}

/**
 * Retries transient HTTP responses only: a fetch() that rejects (network
 * failure, timeout) propagates from the first attempt unchanged.
 */
async function fetchYouTubeJson(url: string): Promise<Response> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const res = await fetch(url);
    if (res.ok) return res;
    const delayMs = retryDelayMs(
      res.status,
      res.headers.get("retry-after"),
      attempt,
    );
    if (delayMs === null || attempt === MAX_ATTEMPTS) return res;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  throw new Error("unreachable"); // satisfies the return type; loop always returns
}

async function resolveChannelId(input: string, apiKey: string): Promise<string | null> {
  if (input.startsWith("UC") && !input.includes("/")) return input;

  // Preserve the last terminal HTTP failure: returning null here would hide
  // an exhausted 429/404 behind the generic "no matching channel" message.
  let terminalErrorStatus: number | null = null;

  const handleMatch = input.match(/@([\w.-]+)/);
  if (handleMatch) {
    const res = await fetchYouTubeJson(
      `${YOUTUBE_API}/channels?` +
        new URLSearchParams({
          key: apiKey,
          forHandle: handleMatch[1],
          part: "id",
        })
    );
    if (res.ok) {
      const data = await res.json();
      if (data.items?.[0]?.id) return data.items[0].id;
    } else {
      terminalErrorStatus = res.status;
    }
  }

  const usernameMatch = input.match(/\/(?:c|user)\/([\w.-]+)/);
  if (usernameMatch) {
    const res = await fetchYouTubeJson(
      `${YOUTUBE_API}/channels?` +
        new URLSearchParams({
          key: apiKey,
          forUsername: usernameMatch[1],
          part: "id",
        })
    );
    if (res.ok) {
      const data = await res.json();
      if (data.items?.[0]?.id) return data.items[0].id;
    } else {
      terminalErrorStatus = res.status;
    }
  }

  if (terminalErrorStatus !== null) {
    throw new Error(
      `Could not resolve channel: ${input} (YouTube API status ${terminalErrorStatus})`,
    );
  }
  return null;
}

export const youtubeAdapter: SourceAdapter = {
  id: "youtube",

  async fetch(config: SourceConfig): Promise<RawContentItem[]> {
    const apiKey = process.env.YOUTUBE_API_KEY;
    if (!apiKey) throw new Error("YOUTUBE_API_KEY is required");

    const rawChannelId = config.channelId as string | undefined;
    if (!rawChannelId) return [];

    const channelId = await resolveChannelId(rawChannelId, apiKey);
    if (!channelId) throw new Error(`Could not resolve channel: ${rawChannelId}`);

    // The channel's uploads playlist (UC… → UU…), newest first. Costs 1 quota
    // unit vs search's 100, which exhausted the 10k/day quota across channels.
    const uploadsRes = await fetchYouTubeJson(
      `${YOUTUBE_API}/playlistItems?` +
        new URLSearchParams({
          key: apiKey,
          playlistId: uploadsPlaylistId(channelId),
          part: "snippet",
          maxResults: "10",
        })
    );

    if (!uploadsRes.ok)
      throw new Error(`YouTube uploads error: ${uploadsRes.status}`);

    const uploadsData = await uploadsRes.json();
    const searchItems: YouTubePlaylistItem[] = uploadsData.items || [];

    if (searchItems.length === 0) return [];

    const videoIds = searchItems
      .map((item) => item.snippet.resourceId.videoId)
      .join(",");
    const detailsRes = await fetchYouTubeJson(
      `${YOUTUBE_API}/videos?` +
        new URLSearchParams({
          key: apiKey,
          id: videoIds,
          part: "contentDetails,statistics",
        })
    );

    const detailsData = detailsRes.ok ? await detailsRes.json() : { items: [] };
    const detailsMap = new Map<string, YouTubeVideoItem>();
    for (const item of detailsData.items || []) {
      detailsMap.set(item.id, item);
    }

    const items: RawContentItem[] = [];

    for (const item of searchItems) {
      const videoId = item.snippet.resourceId.videoId;
      const details = detailsMap.get(videoId);
      const duration = details?.contentDetails?.duration || "";
      const isShort = isShortVideo(duration);

      items.push({
        externalId: videoId,
        type: isShort ? "short" : "video",
        title: decodeHtmlEntities(item.snippet.title),
        summary: item.snippet.description.slice(0, 300) || undefined,
        url: `https://www.youtube.com/watch?v=${videoId}`,
        author: item.snippet.channelTitle,
        thumbnailUrl:
          item.snippet.thumbnails.high?.url ||
          item.snippet.thumbnails.medium?.url,
        publishedAt: item.snippet.publishedAt,
        metadata: {
          channelId,
          duration,
          viewCount: parseInt(details?.statistics?.viewCount || "0", 10),
          likeCount: parseInt(details?.statistics?.likeCount || "0", 10),
          isShort,
        },
      });
    }

    return items;
  },
};

function uploadsPlaylistId(channelId: string): string {
  return "UU" + channelId.slice(2);
}

function isShortVideo(isoDuration: string): boolean {
  const match = isoDuration.match(/PT(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return false;
  const minutes = parseInt(match[1] || "0", 10);
  const seconds = parseInt(match[2] || "0", 10);
  return minutes === 0 && seconds <= 60;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}
