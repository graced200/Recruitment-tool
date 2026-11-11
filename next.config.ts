import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // CV uploads go through a server action; allow the 5MB CV plus form fields.
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
