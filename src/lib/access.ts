// Pure route-access policy and request-shape guards: no `next/*` imports so the
// Vitest suites can exercise every decision. The server wrapper that applies
// these to a request lives in `auth.ts`.

export type RouteAccess = "public" | "admin";

export const HTTP_METHODS = [
  "GET",
  "HEAD",
  "OPTIONS",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

const SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Every method that is reachable without an admin session. Anything not listed
 * here is admin-only (fail-closed), so a new route is private until classified.
 */
export const PUBLIC_ROUTE_METHODS: Readonly<Record<string, readonly string[]>> = Object.freeze(
  {
    "/api/content": ["GET"],
    "/api/saved": ["GET"],
    "/api/interact": ["POST"],
    "/api/categories": ["GET"],
    "/api/auth/login": ["POST"],
    "/api/auth/logout": ["POST"],
    "/api/auth/session": ["GET"],
  },
);

/**
 * Mutations that carry no request body (query parameters or nothing at all), so
 * they accept a request with no Content-Type header. Every other mutation must
 * be JSON, which a cross-site HTML form cannot send.
 */
const BODYLESS_MUTATIONS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  "/api/categories": ["DELETE"],
  "/api/sources": ["DELETE"],
  "/api/ingest": ["POST"],
  "/api/curate": ["POST"],
  "/api/auth/logout": ["POST"],
});

export function isSafeMethod(method: string): boolean {
  return SAFE_METHODS.has(method.toUpperCase());
}

export function normalizePathname(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

function tableLists(
  table: Readonly<Record<string, readonly string[]>>,
  method: string,
  pathname: string,
): boolean {
  return table[normalizePathname(pathname)]?.includes(method.toUpperCase()) ?? false;
}

export function routeAccess(method: string, pathname: string): RouteAccess {
  return tableLists(PUBLIC_ROUTE_METHODS, method, pathname) ? "public" : "admin";
}

export function isBodylessRequest(method: string, pathname: string): boolean {
  return tableLists(BODYLESS_MUTATIONS, method, pathname);
}

const UNSUPPORTED_MEDIA_TYPE = 415 as const;

/** Media types an HTML form can produce, and so a CSRF attack can send. */
const FORM_CAPABLE_MEDIA_TYPES: ReadonlySet<string> = new Set([
  "application/x-www-form-urlencoded",
  "multipart/form-data",
  "text/plain",
]);

function mediaTypeEssence(contentType: string): string {
  return contentType.split(";")[0].trim().toLowerCase();
}

/**
 * `415` when the declared media type can't be accepted, else `null`. Bodyless
 * requests may omit Content-Type; body-bearing requests must be JSON
 * (parameters such as `; charset=utf-8` are fine). Form-capable media types
 * are refused either way.
 */
export function validateRequestShape(isBodyless: boolean, contentType?: string | null): 415 | null {
  if (contentType === undefined || contentType === null || contentType.trim() === "") {
    return isBodyless ? null : UNSUPPORTED_MEDIA_TYPE;
  }
  const essence = mediaTypeEssence(contentType);
  if (FORM_CAPABLE_MEDIA_TYPES.has(essence)) return UNSUPPORTED_MEDIA_TYPE;
  if (!isBodyless && essence !== "application/json") return UNSUPPORTED_MEDIA_TYPE;
  return null;
}

/**
 * Shape check for one request. Safe methods are exempt: they carry no body to
 * smuggle, and a missing Content-Type on a GET is never an error.
 */
export function requestShapeError(
  method: string,
  pathname: string,
  contentType: string | null,
): 415 | null {
  if (isSafeMethod(method)) return null;
  return validateRequestShape(isBodylessRequest(method, pathname), contentType);
}

function originHost(origin: string): string | null {
  try {
    return new URL(origin).host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Same-origin check for mutations. Fetch Metadata (`Sec-Fetch-Site`) is the
 * primary signal; `Origin` against `Host` covers browsers without it. Requests
 * carrying neither header come from a non-browser client such as curl, which
 * is not subject to CSRF, so they pass. Both headers are spoofable by
 * non-browsers; the SameSite=Lax session cookie remains the primary control.
 */
export function assertSameOrigin(headers: Headers): boolean {
  const fetchSite = headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite === "same-origin" || fetchSite === "none") return true;
  if (fetchSite === "cross-site") return false;

  const origin = headers.get("origin");
  if (origin === null) return fetchSite === undefined;
  const host = headers.get("host")?.toLowerCase();
  return host !== undefined && originHost(origin) === host;
}

// --- Login limiter ----------------------------------------------------------

export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LIMITER_MAX_KEYS = 10_000;
/** Bucket shared by every request without a `Fly-Client-IP` header. */
export const UNKNOWN_CLIENT_KEY = "unknown";

export interface FailureWindow {
  count: number;
  startedAt: number;
}

export interface LoginLimiter {
  isBlocked(key: string): boolean;
  retryAfterSeconds(key: string): number;
  /** Counts a 401. Blocked keys stay as they are: 429-rejected attempts don't count. */
  recordFailure(key: string): void;
  reset(key: string): void;
}

export interface LoginLimiterOptions {
  now?: () => number;
  store?: Map<string, FailureWindow>;
}

/**
 * Fixed-window limiter: at most `LOGIN_MAX_FAILURES` failures per key per
 * window. The store is bounded; expired windows are pruned on every write and
 * the oldest window is evicted once the cap is still reached.
 */
export function createLoginLimiter(options: LoginLimiterOptions = {}): LoginLimiter {
  const now = options.now ?? Date.now;
  const store = options.store ?? new Map<string, FailureWindow>();

  function isExpired(window: FailureWindow): boolean {
    return now() - window.startedAt >= LOGIN_WINDOW_MS;
  }

  function liveWindow(key: string): FailureWindow | undefined {
    const window = store.get(key);
    if (window === undefined) return undefined;
    if (isExpired(window)) {
      store.delete(key);
      return undefined;
    }
    return window;
  }

  function pruneExpired(): void {
    for (const [key, window] of store) {
      if (isExpired(window)) store.delete(key);
    }
  }

  function isBlocked(key: string): boolean {
    return (liveWindow(key)?.count ?? 0) >= LOGIN_MAX_FAILURES;
  }

  function recordFailure(key: string): void {
    pruneExpired();
    if (isBlocked(key)) return;

    let window = liveWindow(key);
    if (window === undefined) {
      if (store.size >= LOGIN_LIMITER_MAX_KEYS) {
        const oldestKey = store.keys().next().value;
        if (oldestKey !== undefined) store.delete(oldestKey);
      }
      window = { count: 0, startedAt: now() };
      store.set(key, window);
    }
    window.count += 1;
  }

  function retryAfterSeconds(key: string): number {
    const window = liveWindow(key);
    if (!window || window.count < LOGIN_MAX_FAILURES) return 0;
    const remainingMs = window.startedAt + LOGIN_WINDOW_MS - now();
    return Math.max(1, Math.ceil(remainingMs / 1000));
  }

  return { isBlocked, retryAfterSeconds, recordFailure, reset: (key) => store.delete(key) };
}

/** `Fly-Client-IP` identifies the client; `x-forwarded-for` is never trusted. */
export function loginLimiterKey(headers: Headers): string {
  const clientIp = headers.get("fly-client-ip")?.trim();
  return clientIp ? clientIp : UNKNOWN_CLIENT_KEY;
}

declare global {
  var __curateLoginLimiter: LoginLimiter | undefined;
}

/** Process-wide limiter, shared across module instances via `globalThis`. */
export function getLoginLimiter(): LoginLimiter {
  if (!globalThis.__curateLoginLimiter) {
    globalThis.__curateLoginLimiter = createLoginLimiter();
  }
  return globalThis.__curateLoginLimiter;
}
