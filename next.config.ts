import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // pastille de développement : elle masquait « La carte » dans la barre du téléphone
  devIndicators: false,
};

export default nextConfig;
