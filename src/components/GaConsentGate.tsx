"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { GoogleAnalytics } from "@next/third-parties/google";
import {
  createGaConsentLocalStorageStore,
  type GaConsent,
} from "@/lib/consent";

/**
 * Strict opt-in GA4 consent gate internals.
 *
 * Mounted client-only (see GaConsentGateMount). No Google Analytics script,
 * network request, or `_ga` cookie exists before an explicit "Accept";
 * "Reject" is equally available; the choice persists in localStorage; the
 * "Cookie settings" chip reopens the choice at any time — revoking
 * immediately stops further GA sends via the official `ga-disable-<id>` flag
 * plus a best-effort `_ga*` cookie cleanup.
 */
const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? "";

function setGaDisableFlag(disabled: boolean) {
  const globalRecord = window as unknown as Record<string, boolean>;
  globalRecord[`ga-disable-${GA_MEASUREMENT_ID}`] = disabled;
}

function deleteGaCookies() {
  for (const name of document.cookie.split(";")) {
    const cookieName = name.split("=")[0].trim();
    if (cookieName === "_ga" || cookieName.startsWith("_ga_")) {
      document.cookie = `${cookieName}=;path=/;expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    }
  }
}

function removeGtagScripts() {
  // React unmount alone is not guaranteed to drop the <Script> next-script tag.
  for (const script of document.querySelectorAll(
    "script[src^='https://www.googletagmanager.com/gtag/js']",
  )) {
    script.remove();
  }
}

function GateInner() {
  const storeRef = useMemo(() => createGaConsentLocalStorageStore(), []);
  const consent = useSyncExternalStore(
    storeRef.subscribe,
    storeRef.getSnapshot,
    () => null,
  );

  const decide = useCallback((value: GaConsent) => {
    // The flag must read false before the gtag script is allowed to load.
    setGaDisableFlag(value === "granted" ? false : true);
    storeRef.set(value);
  }, [storeRef]);

  const reopen = useCallback(() => {
    setGaDisableFlag(true);
    deleteGaCookies();
    removeGtagScripts();
    storeRef.set(null);
  }, [storeRef]);;

  if (!GA_MEASUREMENT_ID) {
    // No analytics configured at build time: no banner, no chip, no GA.
    return null;
  }

  const consentOpen = consent === null;

  return (
    <>
      {consent === "granted" && <GoogleAnalytics gaId={GA_MEASUREMENT_ID} />}
      {!consentOpen && (
        <button
          type="button"
          onClick={reopen}
          className="fixed bottom-3 left-3 z-40 rounded bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 underline hover:text-zinc-100 dark:bg-zinc-800"
        >
          Cookie settings
        </button>
      )}
      {consentOpen && (
        <div
          role="region"
          aria-label="Cookie consent"
          className="fixed inset-x-0 bottom-0 z-50 border-t border-zinc-700 bg-zinc-900 px-4 py-3 text-zinc-100"
        >
          <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3">
            <p className="m-0 min-w-[280px] flex-1 text-sm">
              We use Google Analytics to understand site usage. Nothing is sent
              and no analytics cookies are set unless you accept.
              {consent !== null
                ? " Analytics is currently paused while you choose again."
                : ""}{" "}
              Your choice is remembered and can be changed anytime via
              “Cookie settings”.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => decide("denied")}
                className="rounded border border-zinc-400 bg-transparent px-4 py-2 text-sm text-zinc-100 hover:bg-zinc-800"
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => decide("granted")}
                className="rounded border border-sky-600 bg-sky-700 px-4 py-2 text-sm text-white hover:bg-sky-600"
              >
                Accept analytics
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default GateInner;
