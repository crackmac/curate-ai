import { describe, expect, it } from "vitest";
import {
  ADMIN_SESSION_COOKIE,
  DEFAULT_SESSION_TTL_HOURS,
  MIN_PASSWORD_LENGTH,
  adminPassword,
  issueAdminToken,
  passwordWarning,
  sessionTtlHours,
  signingKey,
  verifyAdminToken,
  verifyPassword,
} from "./auth-core";

const PASSWORD = "k9Xq2mN7pL4vB8cR1sT6wY3zA5dG0hJ2";
const OTHER_PASSWORD = "ZxWvUtSrQpOnMlKjIhGfEdCbA9876543";
const HOUR_MS = 60 * 60 * 1000;
const NOW = 1_700_000_000_000;

const [, EXPIRY, SIGNATURE] = issueAdminToken(signingKey(PASSWORD), NOW).split(".");

describe("signingKey", () => {
  it("derives the same key from the same password", () => {
    expect(signingKey(PASSWORD).equals(signingKey(PASSWORD))).toBe(true);
  });

  it("derives a different 32-byte key per password", () => {
    const key = signingKey(PASSWORD);
    expect(key).toHaveLength(32);
    expect(key.equals(signingKey(OTHER_PASSWORD))).toBe(false);
  });
});

describe("admin session token", () => {
  const key = signingKey(PASSWORD);

  it("accepts a freshly issued token", () => {
    expect(verifyAdminToken(issueAdminToken(key, NOW), key, NOW)).toBe(true);
  });

  it("stays valid until the TTL boundary and expires there", () => {
    const ttlHours = 2;
    const token = issueAdminToken(key, NOW, ttlHours);
    expect(verifyAdminToken(token, key, NOW + ttlHours * HOUR_MS - 1)).toBe(true);
    expect(verifyAdminToken(token, key, NOW + ttlHours * HOUR_MS)).toBe(false);
    expect(verifyAdminToken(token, key, NOW + DEFAULT_SESSION_TTL_HOURS * HOUR_MS + 1)).toBe(false);
  });

  it("rejects a tampered signature", () => {
    const flipped = SIGNATURE.slice(0, -1) + (SIGNATURE.endsWith("0") ? "1" : "0");
    expect(flipped).not.toBe(SIGNATURE);
    expect(verifyAdminToken(`v1.${EXPIRY}.${flipped}`, key, NOW)).toBe(false);
  });

  it("rejects a moved expiry even with the original signature", () => {
    const token = `v1.${Number(EXPIRY) + HOUR_MS}.${SIGNATURE}`;
    expect(verifyAdminToken(token, key, NOW)).toBe(false);
  });

  it("rejects a token signed with another key", () => {
    expect(verifyAdminToken(issueAdminToken(key, NOW), signingKey(OTHER_PASSWORD), NOW)).toBe(false);
  });

  it("rejects a version mismatch", () => {
    expect(verifyAdminToken(`v2.${EXPIRY}.${SIGNATURE}`, key, NOW)).toBe(false);
  });

  it.each([
    ["empty", ""],
    ["missing version", `${EXPIRY}.${SIGNATURE}`],
    ["extra segment", `v1.${EXPIRY}.${SIGNATURE}.x`],
    ["non-numeric expiry", `v1.soon.${SIGNATURE}`],
    ["zero expiry", `v1.0.${SIGNATURE}`],
    ["non-hex signature", `v1.${EXPIRY}.zzzz`],
    ["short signature", `v1.${EXPIRY}.ab`],
    ["missing signature (future expiry)", `v1.${EXPIRY}`],
  ])("rejects a malformed token (%s)", (_label, token) => {
    expect(() => verifyAdminToken(token, key, NOW)).not.toThrow();
    expect(verifyAdminToken(token, key, NOW)).toBe(false);
  });

  it("fails closed when admin auth is not configured", () => {
    expect(verifyAdminToken(issueAdminToken(key, NOW), null, NOW)).toBe(false);
  });

  it("rejects a missing token", () => {
    expect(verifyAdminToken(undefined, key, NOW)).toBe(false);
    expect(verifyAdminToken(null, key, NOW)).toBe(false);
  });
});

describe("verifyPassword", () => {
  it("accepts the exact password", () => {
    expect(verifyPassword(PASSWORD, PASSWORD)).toBe(true);
  });

  it("rejects anything else, including whitespace added around it", () => {
    expect(verifyPassword(OTHER_PASSWORD, PASSWORD)).toBe(false);
    expect(verifyPassword(`${PASSWORD} `, PASSWORD)).toBe(false);
    expect(verifyPassword("", PASSWORD)).toBe(false);
  });

  it("fails closed when admin auth is not configured", () => {
    expect(verifyPassword(PASSWORD, null)).toBe(false);
    expect(verifyPassword("", null)).toBe(false);
  });

  it("compares inputs of different lengths without throwing", () => {
    expect(() => verifyPassword("x".repeat(10_000), PASSWORD)).not.toThrow();
  });
});

describe("adminPassword", () => {
  it("returns the password with surrounding whitespace removed", () => {
    expect(adminPassword({ ADMIN_PASSWORD: `\n  ${PASSWORD}\n` })).toBe(PASSWORD);
  });

  it("treats unset and whitespace-only values as unconfigured", () => {
    expect(adminPassword({})).toBeNull();
    expect(adminPassword({ ADMIN_PASSWORD: "" })).toBeNull();
    expect(adminPassword({ ADMIN_PASSWORD: "   \n\t" })).toBeNull();
  });
});

describe("passwordWarning", () => {
  it("reports unset and whitespace-only passwords as not configured", () => {
    for (const value of [undefined, null, "", "  \n"]) {
      const warning = passwordWarning(value);
      expect(warning?.kind).toBe("unconfigured");
      expect(warning?.message).toContain("ADMIN AUTH NOT CONFIGURED");
    }
  });

  it(`reports passwords shorter than ${MIN_PASSWORD_LENGTH} characters as weak`, () => {
    expect(passwordWarning("short")?.kind).toBe("weak");
    expect(passwordWarning("x".repeat(MIN_PASSWORD_LENGTH - 1))?.kind).toBe("weak");
  });

  it("stays silent for a high-entropy secret", () => {
    expect(passwordWarning(PASSWORD)).toBeNull();
    expect(passwordWarning("x".repeat(MIN_PASSWORD_LENGTH))).toBeNull();
  });
});

describe("sessionTtlHours", () => {
  it("defaults to seven days", () => {
    expect(sessionTtlHours({})).toBe(DEFAULT_SESSION_TTL_HOURS);
    expect(DEFAULT_SESSION_TTL_HOURS).toBe(168);
  });

  it("accepts a configured lifetime and ignores bad input", () => {
    expect(sessionTtlHours({ ADMIN_SESSION_TTL_HOURS: "12" })).toBe(12);
    expect(sessionTtlHours({ ADMIN_SESSION_TTL_HOURS: "0" })).toBe(168);
    expect(sessionTtlHours({ ADMIN_SESSION_TTL_HOURS: "-5" })).toBe(168);
    expect(sessionTtlHours({ ADMIN_SESSION_TTL_HOURS: "soon" })).toBe(168);
  });
});

it("names the session cookie", () => {
  expect(ADMIN_SESSION_COOKIE).toBe("admin_session");
});
