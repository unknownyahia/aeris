import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: process.cwd() },
  // A small folder with everything the server needs, for the container (deploy/website/Dockerfile).
  output: "standalone",
  poweredByHeader: false,
  // Photos and reports have up to 25 MB. Of anything larger, Next.js would pass on only the beginning.
  experimental: { proxyClientMaxBodySize: "26mb" },
};

export default nextConfig;
