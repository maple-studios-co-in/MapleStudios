import type { NextConfig } from "next";

/** The growth-platform API (backend/) runs beside the site on 127.0.0.1:4006;
    these rewrites make it same-origin so the console needs no CORS and nginx
    needs no change. See docs/platform/phase-1-spec.md. */
const API = process.env.GROWTH_API_ORIGIN ?? "http://127.0.0.1:4006";

const nextConfig: NextConfig = {
  async rewrites() {
    // Maple Content's own address (src/lib/content-host.ts). src/middleware.ts decides what else answers there.
    const has = [{ type: "host" as const, value: process.env.NODE_ENV === "development" ? "content\\.(?:maplestudios\\.ai|localhost)\\.?" : "content\\.maplestudios\\.ai\\.?" }];
    return { beforeFiles: [
      { source: "/", has, destination: "/content-site" },
      { source: "/api/waitlist", has, destination: "/content-site/join" },
    ], afterFiles: [
      { source: "/api/connect/:path*", destination: `${API}/api/v1/connect/:path*` },
      { source: "/unsubscribe/:token", destination: `${API}/api/v1/unsubscribe/:token` },
      { source: "/webhooks/resend", destination: `${API}/api/v1/webhooks/resend` },
    ], fallback: [] };
  },
};

export default nextConfig;
