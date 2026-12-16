import { describe, expect, it } from "vitest";
import { adminOperationUrl } from "./admin-operations";

describe("adminOperationUrl", () => {
  it.each([
    ["ingest", "/api/ingest"],
    ["curate", "/api/curate"],
  ] as const)("omits the category query for the all sentinel (%s)", (operation, base) => {
    expect(adminOperationUrl(operation, "all")).toBe(base);
  });

  it.each([
    ["ingest", "/api/ingest"],
    ["curate", "/api/curate"],
  ] as const)("omits the category query for an empty selection (%s)", (operation, base) => {
    expect(adminOperationUrl(operation, "")).toBe(base);
  });

  it.each([
    ["ingest", "/api/ingest?category=tech"],
    ["curate", "/api/curate?category=tech"],
  ] as const)("scopes %s to a specific category", (operation, url) => {
    expect(adminOperationUrl(operation, "tech")).toBe(url);
  });

  it("encodes spaces in a category slug", () => {
    expect(adminOperationUrl("ingest", "tech news")).toBe(
      "/api/ingest?category=tech%20news",
    );
  });

  it("encodes reserved query characters instead of adding parameters", () => {
    expect(adminOperationUrl("curate", "tech&news")).toBe(
      "/api/curate?category=tech%26news",
    );
  });

  it.each([
    ["ingest", "/api/ingest?category=All"],
    ["curate", "/api/curate?category=All"],
  ] as const)("treats a differently-cased sentinel as a real category (%s)", (operation, url) => {
    expect(adminOperationUrl(operation, "All")).toBe(url);
  });
});
