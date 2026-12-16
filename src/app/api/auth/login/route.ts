import { NextResponse, type NextRequest } from "next/server";
import { withRouteAccess, setAdminSessionCookie } from "@/lib/auth";
import { adminPassword, passwordWarning, verifyPassword } from "@/lib/auth-core";
import { getLoginLimiter, loginLimiterKey } from "@/lib/access";

const MAX_BODY_BYTES = 1024;

type BodyRead = { ok: true; value: unknown } | { ok: false; status: 400 | 413 };

/** Reads at most `maxBytes` of the body as JSON, never buffering more. */
async function readJsonBody(request: Request, maxBytes: number): Promise<BodyRead> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (declaredLength > maxBytes) return { ok: false, status: 413 };

  const reader = request.body?.getReader();
  if (!reader) return { ok: false, status: 400 };

  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      return { ok: false, status: 413 };
    }
    chunks.push(value);
  }

  try {
    return { ok: true, value: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
  } catch {
    return { ok: false, status: 400 };
  }
}

export const POST = withRouteAccess(async (request: NextRequest) => {
  const limiter = getLoginLimiter();
  const limiterKey = loginLimiterKey(request.headers);
  if (limiter.isBlocked(limiterKey)) {
    return NextResponse.json(
      { error: "too many attempts" },
      { status: 429, headers: { "Retry-After": String(limiter.retryAfterSeconds(limiterKey)) } },
    );
  }

  // Unconfigured admin auth rejects every login before reading anything.
  const password = adminPassword();
  if (!password) return NextResponse.json({ error: "invalid password" }, { status: 401 });

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  if (!body.ok) {
    return NextResponse.json(
      { error: body.status === 413 ? "payload too large" : "invalid JSON body" },
      { status: body.status },
    );
  }

  const supplied =
    typeof body.value === "object" && body.value !== null
      ? (body.value as { password?: unknown }).password
      : undefined;
  if (typeof supplied !== "string" || supplied.length === 0) {
    return NextResponse.json({ error: "password is required" }, { status: 400 });
  }

  if (!verifyPassword(supplied, password)) {
    limiter.recordFailure(limiterKey);
    return NextResponse.json({ error: "invalid password" }, { status: 401 });
  }

  limiter.reset(limiterKey);
  await setAdminSessionCookie();
  return NextResponse.json({
    ok: true,
    warning: passwordWarning(process.env.ADMIN_PASSWORD)?.message ?? null,
  });
});
