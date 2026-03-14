import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // NOTE: OPENRAG_BACKEND_HOST is intentionally NOT in the env block.
  // The env block bakes values at build time (bad for Docker images).
  // Server-side route handlers read process.env directly at runtime.
};

export default nextConfig;
