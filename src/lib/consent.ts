/**
 * GA4 consent state helpers (pure logic; see components/GaConsentGate.tsx).
 *
 * Consent is strict opt-in: the choice is only "granted", "denied", or absent.
 * Anything else stored under the key is treated as no choice, so GA stays off.
 */
export type GaConsent = "granted" | "denied";

export const GA_CONSENT_STORAGE_KEY = "curate-ga-consent";

export function parseStoredConsent(
  raw: string | null | undefined,
): GaConsent | null {
  if (raw === "granted" || raw === "denied") {
    return raw;
  }
  return null;
}

/**
 * Small observable consent store (the state source for GaConsentGate via
 * useSyncExternalStore). Pluggable read/write keeps it pure-logic and unit
 * testable; snapshots return interned literals, so they are reference-stable.
 */
export interface GaConsentStore {
  getSnapshot: () => GaConsent | null;
  subscribe: (listener: () => void) => () => void;
  set: (value: GaConsent | null) => void;
}

export function createGaConsentStore(
  read: () => string | null,
  write: (raw: string | null) => void,
): GaConsentStore {
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => parseStoredConsent(read()),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set: (value) => {
      write(value);
      for (const listener of listeners) listener();
    },
  };
}

export function createGaConsentLocalStorageStore(): GaConsentStore {
  return createGaConsentStore(
    () =>
      typeof window === "undefined"
        ? null
        : window.localStorage.getItem(GA_CONSENT_STORAGE_KEY),
    (raw) => {
      if (typeof window === "undefined") return;
      if (raw === null) window.localStorage.removeItem(GA_CONSENT_STORAGE_KEY);
      else window.localStorage.setItem(GA_CONSENT_STORAGE_KEY, raw);
    },
  );
}
