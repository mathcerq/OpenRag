import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  env: {
    OPENRAG_BACKEND_HOST:
      process.env.OPENRAG_BACKEND_HOST || "localhost",
  },
};

export default nextConfig;
