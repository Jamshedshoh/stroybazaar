import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@stroybazaar/shared", "@stroybazaar/api-client", "@stroybazaar/ui"],
  // Photos go through a server action, shrunk in the browser first; delivery-api allows up to 3.5 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
};

export default nextConfig;
