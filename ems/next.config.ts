import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["mysql2", "bcryptjs"],
  outputFileTracingExcludes: {
    "*": [
      "./.env*",
      "./backups/**",
      "./uploads/**",
      "./docker-compose.yml",
    ],
  },
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
