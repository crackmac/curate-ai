import "server-only";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  adminPassword,
  issueAdminToken,
  sessionTtlHours,
  signingKey,
  verifyAdminToken,
} from "./auth-core";
import { assertSameOrigin, isSafeMethod, requestShapeError, routeAccess } from "./access";

// Server-only auth wiring: the one auth module allowed to touch `next/headers`.

export async function getAdminSession(): Promise<boolean> {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  const password = adminPassword();
  if (!password) return false;
  return verifyAdminToken(token, signingKey(password));
}

/** `null` when the request carries a valid admin session, else the 401 response. */
export async function requireAdminOr401(): Promise<NextResponse | null> {
  return (await getAdminSession())
    ? null
    : NextResponse.json({ error: "unauthorized" }, { status: 401 });
}

export async function setAdminSessionCookie(): Promise<void> {
  const password = adminPassword();
  if (!password) throw new Error("ADMIN_PASSWORD is not configured");
  const ttlHours = sessionTtlHours();
  const token = issueAdminToken(signingKey(password), Date.now(), ttlHours);
  (await cookies()).set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ttlHours * 60 * 60,
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const store = await cookies();
  if (store.has(ADMIN_SESSION_COOKIE)) store.delete(ADMIN_SESSION_COOKIE);
}

export type RouteHandlerContext = { params: Promise<Record<string, string | string[]>> };

/**
 * Wraps a route handler with the access policy for its route and method:
 * same-origin and request-shape guards on every mutation, then a session check
 * when the route is admin-only. Next's route `context` passes through untouched.
 */
export function withRouteAccess<C = RouteHandlerContext>(
  handler: (request: NextRequest, context: C) => Promise<Response>,
): (request: NextRequest, context: C) => Promise<Response> {
  return async (request, context) => {
    const method = request.method.toUpperCase();
    const { pathname } = new URL(request.url);

    if (!isSafeMethod(method) && !assertSameOrigin(request.headers)) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }

    const shapeStatus = requestShapeError(method, pathname, request.headers.get("content-type"));
    if (shapeStatus) {
      return NextResponse.json({ error: "unsupported media type" }, { status: shapeStatus });
    }

    if (routeAccess(method, pathname) === "admin") {
      const denied = await requireAdminOr401();
      if (denied) return denied;
    }

    return handler(request, context);
  };
}
