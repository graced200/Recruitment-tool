import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PDF and Word text extraction run on the server as plain Node packages.
  serverExternalPackages: ["pdfjs-dist", "mammoth"],
  experimental: {
    // CV uploads go through a server action; allow the 5MB CV plus form fields.
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
