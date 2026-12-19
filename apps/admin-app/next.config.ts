import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@stroybazaar/shared", "@stroybazaar/api-client", "@stroybazaar/ui"],
  // Library uploads go through a server action; media-api allows up to 5 MB.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;
