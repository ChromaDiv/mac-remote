import type { NextConfig } from "next";

const config: NextConfig = {
  // Fully static: the app is a client-side PWA that only talks to the Mac.
  output: "export",
  transpilePackages: ["@macremote/protocol"],
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
};

export default config;
