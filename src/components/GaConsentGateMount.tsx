"use client";

import dynamic from "next/dynamic";

/**
 * Client-only mount for the GA consent gate: SSR renders nothing, so the
 * gate (and only the client) decides the banner/GA state after hydration.
 * Keeping creation out of SSR also avoids any brief banner flash for
 * visitors who already made a choice.
 */
const GateInner = dynamic(() => import("@/components/GaConsentGate"), {
  ssr: false,
});

export function GaConsentGateMount() {
  return <GateInner />;
}
