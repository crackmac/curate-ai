import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  HTTP_METHODS,
  LOGIN_LIMITER_MAX_KEYS,
  LOGIN_MAX_FAILURES,
  LOGIN_WINDOW_MS,
  PUBLIC_ROUTE_METHODS,
  UNKNOWN_CLIENT_KEY,
  assertSameOrigin,
  createLoginLimiter,
  getLoginLimiter,
  isBodylessRequest,
  loginLimiterKey,
  requestShapeError,
  routeAccess,
  validateRequestShape,
  type FailureWindow,
  type HttpMethod,
  type RouteAccess,
} from "./access";

// --- §1 target matrix: the access decision for every route and method ------

interface ExpectedMethod {
  access: RouteAccess;
  bodyless?: boolean;
}

type ExpectedRoute = Partial<Record<HttpMethod, ExpectedMethod>>;

const MATRIX: Record<string, ExpectedRoute> = {
  "/api/content": { GET: { access: "public" } },
  "/api/saved": { GET: { access: "public" } },
  "/api/interact": { POST: { access: "public" } },
  "/api/categories": {
    GET: { access: "public" },
    POST: { access: "admin" },
    PATCH: { access: "admin" },
    DELETE: { access: "admin", bodyless: true },
  },
  "/api/sources": {
    GET: { access: "admin" },
    POST: { access: "admin" },
    PUT: { access: "admin" },
    PATCH: { access: "admin" },
    DELETE: { access: "admin", bodyless: true },
  },
  "/api/preferences": {
    GET: { access: "admin" },
    PUT: { access: "admin" },
  },
  "/api/preferences/topic-scores": { GET: { access: "admin" } },
  "/api/ingest": { POST: { access: "admin", bodyless: true } },
  "/api/curate": { POST: { access: "admin", bodyless: true } },
  "/api/auth/login": { POST: { access: "public" } },
  "/api/auth/logout": { POST: { access: "public", bodyless: true } },
  "/api/auth/session": { GET: { access: "public" } },
};

function matrixEntries(): Array<[route: string, method: HttpMethod, expected: ExpectedMethod]> {
  return Object.entries(MATRIX).flatMap(([route, methods]) =>
    Object.entries(methods).map(
      ([method, expected]) => [route, method as HttpMethod, expected] as [string, HttpMethod, ExpectedMethod],
    ),
  );
}

describe("routeAccess decision matrix", () => {
  it.each(matrixEntries().map(([route, method]) => [method, route]))(
    "classifies %s %s as the matrix says",
    (method, route) => {
      const expected = MATRIX[route][method as HttpMethod]!;
      expect(routeAccess(method as string, route)).toBe(expected.access);
    },
  );

  it("lists exactly the public methods of the matrix, nothing stale", () => {
    const publicRoutes = Object.entries(PUBLIC_ROUTE_METHODS).flatMap(([route, methods]) =>
      methods.map((method) => `${method} ${route}`),
    );
    const matrixPublic = matrixEntries()
      .filter(([, , expected]) => expected.access === "public")
      .map(([route, method]) => `${method} ${route}`);
    expect(publicRoutes.sort()).toEqual(matrixPublic.sort());
  });

  it("defaults to admin for unlisted routes and methods (fail-closed)", () => {
    expect(routeAccess("POST", "/api/nonexistent")).toBe("admin");
    expect(routeAccess("GET", "/api/auth/login")).toBe("admin");
    expect(routeAccess("GET", "/api/auth/logout")).toBe("admin");
    expect(routeAccess("POST", "/api/auth/session")).toBe("admin");
    expect(routeAccess("DELETE", "/api/content")).toBe("admin");
    expect(routeAccess("PATCH", "/api/categories")).toBe("admin");
    expect(routeAccess("PUT", "/api/saved")).toBe("admin");
  });

  it("matches methods case-insensitively and ignores a trailing slash", () => {
    expect(routeAccess("get", "/api/content")).toBe("public");
    expect(routeAccess("GET", "/api/content/")).toBe("public");
    expect(routeAccess("post", "/api/curate/")).toBe("admin");
  });
});

// --- fs coverage: every route file, every exported method ------------------

const API_ROOT = fileURLToPath(new URL("../app/api", import.meta.url));

function routeFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const full = path.join(directory, entry);
    return statSync(full).isDirectory() ? routeFiles(full) : entry === "route.ts" ? [full] : [];
  });
}

function routePathOf(file: string): string {
  return `/api/${path.relative(API_ROOT, path.dirname(file)).split(path.sep).join("/")}`;
}

const EXPORT_PATTERN = /^export\s+(?:async\s+)?(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)/gm;
const EXPORT_LIST_PATTERN = /^export\s*(?:\{|\*|default\b)/m;
const KNOWN_SEGMENT_CONFIG_EXPORTS = new Set([
  "dynamic",
  "dynamicParams",
  "revalidate",
  "fetchCache",
  "runtime",
  "maxDuration",
  "preferredRegion",
  "generateStaticParams",
  "config",
]);

function exportedNames(source: string): string[] {
  return [...source.matchAll(EXPORT_PATTERN)].map((match) => match[1]);
}

describe("route files under src/app/api", () => {
  const files = routeFiles(API_ROOT);

  it("are exactly the routes of the matrix", () => {
    const routes = files.map(routePathOf).sort();
    expect(routes).toEqual(Object.keys(MATRIX).sort());
    expect(routes.length).toBeGreaterThan(0);
  });

  describe.each(files.map((file) => [routePathOf(file), file] as const))("%s", (_route, file) => {
    const source = readFileSync(file, "utf8");

    it("exports only HTTP methods or Next segment config", () => {
      expect(source).not.toMatch(EXPORT_LIST_PATTERN);
      for (const name of exportedNames(source)) {
        expect(HTTP_METHODS.includes(name as HttpMethod) || KNOWN_SEGMENT_CONFIG_EXPORTS.has(name)).toBe(true);
      }
    });

    it("imports withRouteAccess from the server auth module", () => {
      expect(source).toMatch(/from\s+["']@\/lib\/auth["']/);
    });

    it("wraps every exported method with withRouteAccess", () => {
      const methods = exportedNames(source).filter((name) => HTTP_METHODS.includes(name as HttpMethod));
      expect(methods.length).toBeGreaterThan(0);
      for (const method of methods) {
        const wrapped = new RegExp(`^export const ${method} = withRouteAccess\\(`, "m");
        expect(source, `${method} in ${routePathOf(file)}`).toMatch(wrapped);
      }
    });

    it("exports exactly the methods the matrix classifies for it", () => {
      const methods = exportedNames(source).filter((name) => HTTP_METHODS.includes(name as HttpMethod)).sort();
      const expected = Object.keys(MATRIX[routePathOf(file)]).sort();
      expect(methods).toEqual(expected);
    });
  });
});

describe("bodyless requests", () => {
  it.each(matrixEntries().map(([route, method]) => [method, route]))(
    "knows whether %s %s carries a body",
    (method, route) => {
      const expected = MATRIX[route][method as HttpMethod]!;
      expect(isBodylessRequest(method as string, route)).toBe(expected.bodyless ?? false);
    },
  );

  it("treats unlisted mutations as body-bearing", () => {
    expect(isBodylessRequest("POST", "/api/nonexistent")).toBe(false);
  });
});

// --- same-origin check ------------------------------------------------------

function headersWith(init: Record<string, string>) {
  return new Headers({ host: "digest.example.com", ...init });
}

describe("assertSameOrigin", () => {
  it("accepts same-origin and none Fetch Metadata", () => {
    expect(assertSameOrigin(headersWith({ "sec-fetch-site": "same-origin" }))).toBe(true);
    expect(
      assertSameOrigin(
        headersWith({ "sec-fetch-site": "same-origin", origin: "https://digest.example.com" }),
      ),
    ).toBe(true);
    expect(assertSameOrigin(headersWith({ "sec-fetch-site": "none" }))).toBe(true);
  });

  it("rejects cross-site with no Origin header", () => {
    expect(assertSameOrigin(headersWith({ "sec-fetch-site": "cross-site" }))).toBe(false);
  });

  it("rejects cross-site even with an Origin matching the host", () => {
    expect(
      assertSameOrigin(
        headersWith({ "sec-fetch-site": "cross-site", origin: "https://digest.example.com" }),
      ),
    ).toBe(false);
  });

  it("falls back to Origin against Host without Fetch Metadata", () => {
    expect(assertSameOrigin(headersWith({ origin: "https://digest.example.com" }))).toBe(true);
    expect(assertSameOrigin(headersWith({ origin: "https://evil.example.net" }))).toBe(false);
    expect(assertSameOrigin(headersWith({ origin: "https://digest.example.com:8443" }))).toBe(false);
    expect(assertSameOrigin(headersWith({ origin: "null" }))).toBe(false);
  });

  it("requires a matching Origin when only same-site is claimed", () => {
    expect(
      assertSameOrigin(
        headersWith({ "sec-fetch-site": "same-site", origin: "https://digest.example.com" }),
      ),
    ).toBe(true);
    expect(
      assertSameOrigin(
        headersWith({ "sec-fetch-site": "same-site", origin: "https://other.example.com" }),
      ),
    ).toBe(false);
    expect(assertSameOrigin(headersWith({ "sec-fetch-site": "same-site" }))).toBe(false);
  });

  it("accepts requests carrying neither header (non-browser clients)", () => {
    expect(assertSameOrigin(headersWith({}))).toBe(true);
  });

  it("reads headers case-insensitively", () => {
    const headers = new Headers({ Host: "digest.example.com", "Sec-Fetch-Site": "CROSS-SITE" });
    expect(assertSameOrigin(headers)).toBe(false);
  });
});

// --- request shape ----------------------------------------------------------

describe("validateRequestShape", () => {
  it("lets bodyless requests omit Content-Type", () => {
    expect(validateRequestShape(true, undefined)).toBeNull();
    expect(validateRequestShape(true, null)).toBeNull();
    expect(validateRequestShape(true, "")).toBeNull();
  });

  it.each([
    "text/plain",
    "application/x-www-form-urlencoded",
    "multipart/form-data; boundary=----x",
    "TEXT/PLAIN",
    "text/plain; charset=utf-8",
  ])("rejects form-capable media type %s with 415", (contentType) => {
    expect(validateRequestShape(true, contentType)).toBe(415);
    expect(validateRequestShape(false, contentType)).toBe(415);
  });

  it("lets bodyless requests send JSON", () => {
    expect(validateRequestShape(true, "application/json")).toBeNull();
    expect(validateRequestShape(true, "application/json; charset=utf-8")).toBeNull();
  });

  it("requires a JSON media type on body-bearing requests", () => {
    expect(validateRequestShape(false, undefined)).toBe(415);
    expect(validateRequestShape(false, "application/json")).toBeNull();
    expect(validateRequestShape(false, "application/json; charset=utf-8")).toBeNull();
    expect(validateRequestShape(false, "APPLICATION/JSON ; charset=UTF-8")).toBeNull();
    expect(validateRequestShape(false, "application/json+extra")).toBe(415);
    expect(validateRequestShape(false, "application/vnd.api+json")).toBe(415);
    expect(validateRequestShape(false, "application/octet-stream")).toBe(415);
    expect(validateRequestShape(false, "application/json-x")).toBe(415);
  });
});

describe("requestShapeError", () => {
  it("never rejects a safe method for its Content-Type", () => {
    expect(requestShapeError("GET", "/api/content", null)).toBeNull();
    expect(requestShapeError("GET", "/api/categories", "text/plain")).toBeNull();
    expect(requestShapeError("HEAD", "/api/saved", "multipart/form-data")).toBeNull();
    expect(requestShapeError("OPTIONS", "/api/sources", null)).toBeNull();
  });

  it.each([
    ["POST", "/api/ingest"],
    ["POST", "/api/curate"],
    ["POST", "/api/auth/logout"],
    ["DELETE", "/api/categories"],
    ["DELETE", "/api/sources"],
  ])("accepts the bodyless mutation %s %s without a Content-Type", (method, route) => {
    expect(requestShapeError(method, route, null)).toBeNull();
    expect(requestShapeError(method, route, "application/json")).toBeNull();
    expect(requestShapeError(method, route, "application/x-www-form-urlencoded")).toBe(415);
  });

  it.each([
    ["POST", "/api/interact"],
    ["POST", "/api/categories"],
    ["PATCH", "/api/categories"],
    ["POST", "/api/sources"],
    ["PUT", "/api/sources"],
    ["PATCH", "/api/sources"],
    ["PUT", "/api/preferences"],
    ["POST", "/api/auth/login"],
  ])("requires JSON on the body-bearing mutation %s %s", (method, route) => {
    expect(requestShapeError(method, route, "application/json")).toBeNull();
    expect(requestShapeError(method, route, "application/json; charset=utf-8")).toBeNull();
    expect(requestShapeError(method, route, null)).toBe(415);
    expect(requestShapeError(method, route, "text/plain")).toBe(415);
  });

  it("requires JSON on unlisted mutations", () => {
    expect(requestShapeError("POST", "/api/nonexistent", null)).toBe(415);
    expect(requestShapeError("POST", "/api/nonexistent", "application/json")).toBeNull();
  });
});

// --- login limiter ----------------------------------------------------------

describe("createLoginLimiter", () => {
  function limiterStartingAt(start: number) {
    let now = start;
    const store = new Map<string, FailureWindow>();
    const limiter = createLoginLimiter({ now: () => now, store });
    return { limiter, store, advance: (ms: number) => (now += ms) };
  }

  it("blocks after five failures inside the window and reports Retry-After", () => {
    const { limiter } = limiterStartingAt(0);
    for (let i = 1; i < LOGIN_MAX_FAILURES; i++) {
      limiter.recordFailure("client");
      expect(limiter.isBlocked("client")).toBe(false);
    }
    limiter.recordFailure("client");
    expect(limiter.isBlocked("client")).toBe(true);
    expect(limiter.retryAfterSeconds("client")).toBe(LOGIN_WINDOW_MS / 1000);
    expect(limiter.retryAfterSeconds("other")).toBe(0);
  });

  it("does not count attempts made while blocked", () => {
    const { limiter, store } = limiterStartingAt(0);
    for (let i = 0; i < LOGIN_MAX_FAILURES; i++) limiter.recordFailure("client");
    for (let i = 0; i < 10; i++) limiter.recordFailure("client");
    expect(store.get("client")?.count).toBe(LOGIN_MAX_FAILURES);
  });

  it("resets a key on success", () => {
    const { limiter, store } = limiterStartingAt(0);
    for (let i = 0; i < LOGIN_MAX_FAILURES - 1; i++) limiter.recordFailure("client");
    limiter.reset("client");
    expect(store.has("client")).toBe(false);
    expect(limiter.isBlocked("client")).toBe(false);
    expect(limiter.retryAfterSeconds("client")).toBe(0);
  });

  it("forgets failures once the window has expired", () => {
    const { limiter, store, advance } = limiterStartingAt(0);
    for (let i = 0; i < LOGIN_MAX_FAILURES; i++) limiter.recordFailure("client");
    expect(limiter.isBlocked("client")).toBe(true);

    advance(LOGIN_WINDOW_MS - 1);
    expect(limiter.isBlocked("client")).toBe(true);
    advance(1);
    expect(limiter.isBlocked("client")).toBe(false);
    expect(store.has("client")).toBe(false);

    limiter.recordFailure("client");
    expect(store.get("client")?.count).toBe(1);
  });

  it("prunes expired windows when recording a failure", () => {
    const { limiter, store, advance } = limiterStartingAt(0);
    limiter.recordFailure("stale");
    advance(LOGIN_WINDOW_MS + 1);
    limiter.recordFailure("fresh");
    expect(store.has("stale")).toBe(false);
    expect([...store.keys()]).toEqual(["fresh"]);
  });

  it("evicts the oldest window once the key cap is reached", () => {
    const { limiter, store, advance } = limiterStartingAt(0);
    for (let i = 0; i < LOGIN_LIMITER_MAX_KEYS; i++) {
      advance(1);
      limiter.recordFailure(`ip-${i}`);
    }
    expect(store.size).toBe(LOGIN_LIMITER_MAX_KEYS);

    advance(1);
    limiter.recordFailure("newcomer");
    expect(store.size).toBe(LOGIN_LIMITER_MAX_KEYS);
    expect(store.has("ip-0")).toBe(false);
    expect(store.has("newcomer")).toBe(true);
    expect(store.has(`ip-${LOGIN_LIMITER_MAX_KEYS - 1}`)).toBe(true);
  });

  it("keeps separate buckets per key", () => {
    const { limiter } = limiterStartingAt(0);
    for (let i = 0; i < LOGIN_MAX_FAILURES; i++) limiter.recordFailure("1.1.1.1");
    expect(limiter.isBlocked("1.1.1.1")).toBe(true);
    expect(limiter.isBlocked("2.2.2.2")).toBe(false);
  });
});

describe("loginLimiterKey", () => {
  it("keys on Fly-Client-IP when present", () => {
    expect(loginLimiterKey(new Headers({ "fly-client-ip": " 203.0.113.7 " }))).toBe("203.0.113.7");
  });

  it("never trusts x-forwarded-for", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" });
    expect(loginLimiterKey(headers)).toBe(UNKNOWN_CLIENT_KEY);
    const spoofed = new Headers({ "x-forwarded-for": "a", "fly-client-ip": "b" });
    expect(loginLimiterKey(spoofed)).toBe("b");
  });

  it("shares one bucket between requests without Fly-Client-IP", () => {
    expect(UNKNOWN_CLIENT_KEY).toBe("unknown");
    const store = new Map<string, FailureWindow>();
    const limiter = createLoginLimiter({ now: () => 0, store });
    const withoutHeader = () => loginLimiterKey(new Headers());
    for (let i = 0; i < LOGIN_MAX_FAILURES - 1; i++) limiter.recordFailure(withoutHeader());
    limiter.recordFailure(loginLimiterKey(new Headers({ "user-agent": "curl" })));
    expect(limiter.isBlocked(withoutHeader())).toBe(true);
  });
});

describe("getLoginLimiter", () => {
  it("hands out one process-wide limiter", () => {
    expect(getLoginLimiter()).toBe(getLoginLimiter());
  });
});
