import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // onnxruntime-node's libonnxruntime.so is dlopen'd by its native addon, so
  // @vercel/nft's static trace misses it and only copies the .node binding.
  // Tracing is keyed to routes: the per-route keys are what copy the binaries
  // into the standalone tree today; "/*" only pre-covers future routes. The
  // scheduler (an embeddings consumer reached from instrumentation.ts, not a
  // route) is never traced independently, so after any /api/curate move or
  // rename keep at least one key for a route that consumes native deps.
  outputFileTracingIncludes: {
    "/*": ["./node_modules/onnxruntime-node/bin/**/*"],
    "/api/curate": ["./node_modules/onnxruntime-node/bin/**/*"],
    "/api/preferences/topic-scores": ["./node_modules/onnxruntime-node/bin/**/*"],
  },
  async redirects() {
    return [
      { source: "/settings", destination: "/admin", permanent: false },
    ];
  },
};

export default nextConfig;
