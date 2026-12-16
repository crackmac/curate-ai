import { describe, expect, it } from "vitest";
import { nowTimestamp } from "./timestamps";

describe("nowTimestamp", () => {
  it("returns the canonical ISO 8601 format for a fixed instant", () => {
    expect(nowTimestamp(new Date("2026-03-07T09:05:02.100Z"))).toBe(
      "2026-03-07T09:05:02.100Z",
    );
  });

  it("zero-pads every field", () => {
    expect(nowTimestamp(new Date(Date.UTC(2026, 2, 7, 4, 5, 2, 3)))).toBe(
      "2026-03-07T04:05:02.003Z",
    );
  });

  it("emits UTC regardless of the process timezone", () => {
    const previousTz = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      expect(nowTimestamp(new Date("2026-03-07T09:05:02.100Z"))).toBe(
        "2026-03-07T09:05:02.100Z",
      );
    } finally {
      if (previousTz === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = previousTz;
      }
    }
  });

  it("sorts lexicographically with the clock", () => {
    const earlier = nowTimestamp(new Date("2026-03-07T09:05:02.100Z"));
    const later = nowTimestamp(new Date("2026-03-07T09:05:02.101Z"));
    expect(earlier < later).toBe(true);
  });

  it("defaults to the current clock", () => {
    const before = Date.now();
    const stamp = nowTimestamp();
    const after = Date.now();
    expect(new Date(stamp).getTime()).toBeGreaterThanOrEqual(before);
    expect(new Date(stamp).getTime()).toBeLessThanOrEqual(after);
  });
});
