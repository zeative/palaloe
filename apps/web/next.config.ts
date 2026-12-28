import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A self-contained server for the Docker image, with the workspace packages
  // it needs from the repository's root.
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  poweredByHeader: false,
  // Pictures come from the bucket as they are; the Dockerfile leaves out the
  // tools to resize them.
  images: { unoptimized: true },
  // `next dev` would write an AGENTS.md into the working tree.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // One page until 0.5, which is in people's bookmarks.
  redirects: async () => [
    { source: "/ai-configuration", destination: "/ai-models", permanent: true },
  ],
  headers: async () => [
    {
      // What comes through the proxy has a stricter one of its own, and this one would
      // be put in its place.
      source: "/((?!api/proxy/).*)",
      headers: [
        // Nobody else's page may show this one in a frame.
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      ],
    },
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    },
  ],
};

export default nextConfig;
