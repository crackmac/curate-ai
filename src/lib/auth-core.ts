import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Pure auth core: no `next/*` imports, so `instrumentation.ts` (boot) and the
// Vitest suites can import it. Server wiring that touches request state lives
// in `auth.ts`.

export const ADMIN_SESSION_COOKIE = "admin_session";
export const DEFAULT_SESSION_TTL_HOURS = 168;
export const MIN_PASSWORD_LENGTH = 20;

const TOKEN_VERSION = "v1";
const KEY_DERIVATION_CONTEXT = "curate-ai admin session v1";

/** Accepts `process.env` or a plain object of the relevant variables. */
export type AdminEnv = Readonly<Record<string, string | undefined>>;

/**
 * The configured admin secret, with surrounding whitespace removed. `null`
 * when unset or whitespace-only: admin auth stays closed (fail-closed), so a
 * stray newline in a `.env` file can never widen access.
 */
export function adminPassword(env: AdminEnv = process.env): string | null {
  const trimmed = env.ADMIN_PASSWORD?.trim();
  return trimmed ? trimmed : null;
}

/** Session lifetime in hours; falls back to the 7-day default on bad input. */
export function sessionTtlHours(env: AdminEnv = process.env): number {
  const parsed = Number(env.ADMIN_SESSION_TTL_HOURS);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_SESSION_TTL_HOURS;
  return Math.floor(parsed);
}

/**
 * HMAC key that signs session tokens, derived from the admin password so
 * rotating the password invalidates every outstanding session.
 */
export function signingKey(password: string): Buffer {
  return createHmac("sha256", KEY_DERIVATION_CONTEXT).update(password).digest();
}

export function issueAdminToken(
  key: Buffer,
  now = Date.now(),
  ttlHours = DEFAULT_SESSION_TTL_HOURS,
): string {
  const expiresAt = now + ttlHours * 60 * 60 * 1000;
  return `${TOKEN_VERSION}.${expiresAt}.${tokenSignature(key, expiresAt)}`;
}

function tokenSignature(key: Buffer, expiresAt: number): string {
  return createHmac("sha256", key).update(`${TOKEN_VERSION}.${expiresAt}`).digest("hex");
}

/**
 * Constant-time check of a `v1.<expiresAt>.<hmac>` token. A missing key (admin
 * auth not configured) rejects everything, as does any expiry, version, or
 * signature mismatch.
 */
export function verifyAdminToken(
  token: string | null | undefined,
  key: Buffer | null,
  now = Date.now(),
): boolean {
  if (!token || !key) return false;

  const [version, expiresAtText, signature, ...extra] = token.split(".");
  if (version !== TOKEN_VERSION || extra.length > 0) return false;
  if (!expiresAtText || !/^\d+$/.test(expiresAtText)) return false;

  const expiresAt = Number(expiresAtText);
  if (!Number.isSafeInteger(expiresAt)) return false;
  if (typeof signature !== "string") return false;

  const supplied = Buffer.from(signature, "hex");
  const expected = Buffer.from(tokenSignature(key, expiresAt), "hex");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return false;
  }

  return expiresAt > now;
}

/** Constant-time password check; an unconfigured password never matches. */
export function verifyPassword(input: string, password: string | null): boolean {
  if (!password || typeof input !== "string") return false;
  return timingSafeEqual(sha256(input), sha256(password));
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

export type PasswordWarningKind = "unconfigured" | "weak";

export interface PasswordWarning {
  kind: PasswordWarningKind;
  message: string;
}

/**
 * Deployment warning for the raw `ADMIN_PASSWORD` value: unset or
 * whitespace-only means admin auth is closed; a short secret is weak. `null`
 * when the password is strong enough.
 */
export function passwordWarning(password: string | null | undefined): PasswordWarning | null {
  const trimmed = password?.trim();
  if (!trimmed) {
    return {
      kind: "unconfigured",
      message:
        "ADMIN AUTH NOT CONFIGURED: ADMIN_PASSWORD is unset or blank. Admin login " +
        "stays disabled and every admin route returns 401. Set a high-entropy " +
        "secret (openssl rand -base64 32).",
    };
  }
  if (trimmed.length < MIN_PASSWORD_LENGTH) {
    return {
      kind: "weak",
      message:
        `ADMIN_PASSWORD is shorter than ${MIN_PASSWORD_LENGTH} characters. ` +
        "Rotate to a high-entropy secret (openssl rand -base64 32).",
    };
  }
  return null;
}
