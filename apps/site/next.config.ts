import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Plain files in out/, for any web server or a page host.
  output: "export",
  // Under a path of its own, as on GitHub Pages: BASE_PATH=/palaloe
  basePath: process.env.BASE_PATH ?? "",
  env: { NEXT_PUBLIC_BASE_PATH: process.env.BASE_PATH ?? "" },
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  images: { unoptimized: true },
  // `next dev` would write an AGENTS.md into the working tree.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
