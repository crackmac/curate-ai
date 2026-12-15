import { describe, expect, it, vi } from "vitest";
import {
  GA_CONSENT_STORAGE_KEY,
  createGaConsentStore,
  parseStoredConsent,
} from "./consent";

describe("parseStoredConsent", () => {
  it("accepts the exactly-spelled grant", () => {
    expect(parseStoredConsent("granted")).toBe("granted");
  });

  it("accepts the exactly-spelled denial", () => {
    expect(parseStoredConsent("denied")).toBe("denied");
  });

  it("rejects anything else, including case drift and empty strings", () => {
    expect(parseStoredConsent("GRANTED")).toBeNull();
    expect(parseStoredConsent("yes")).toBeNull();
    expect(parseStoredConsent("")).toBeNull();
    expect(parseStoredConsent(null)).toBeNull();
    expect(parseStoredConsent(undefined)).toBeNull();
  });
});

it("uses one stable storage key", () => {
  expect(GA_CONSENT_STORAGE_KEY).toBe("curate-ga-consent");
});

describe("createGaConsentStore", () => {
  function fakeStorage() {
    const backing = new Map<string, string>();
    return {
      read: () => (backing.has("curate-ga-consent") ? backing.get("curate-ga-consent")! : null),
      write: (raw: string | null) => {
        if (raw === null) backing.delete("curate-ga-consent");
        else backing.set("curate-ga-consent", raw);
      },
      backing,
    };
  }

  it("snapshots the parsed stored value and stays reference-stable", () => {
    const storage = fakeStorage();
    storage.write("granted");
    const store = createGaConsentStore(storage.read, storage.write);
    const snapshot = store.getSnapshot();
    expect(snapshot).toBe("granted");
    expect(store.getSnapshot()).toBe(snapshot);
  });

  it("notifies subscribers when the choice changes and only then", () => {
    const storage = fakeStorage();
    const store = createGaConsentStore(storage.read, storage.write);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.set("denied");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot()).toBe("denied");

    unsubscribe();
    store.set("granted");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(storage.backing.get("curate-ga-consent")).toBe("granted");
  });

  it("clearing the choice removes the stored value", () => {
    const storage = fakeStorage();
    storage.write("granted");
    const store = createGaConsentStore(storage.read, storage.write);
    store.set(null);
    expect(store.getSnapshot()).toBeNull();
    expect(storage.backing.has("curate-ga-consent")).toBe(false);
  });
});
