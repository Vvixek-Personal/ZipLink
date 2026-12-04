import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow the dev server to be opened through hosted preview proxies (AI Studio, sandboxes).
  allowedDevOrigins: ["*.run.app", "*.e2b.app"],
};

export default nextConfig;
