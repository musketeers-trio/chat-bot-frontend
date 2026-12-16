import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // The round dev badge sits inside every embedded iframe and covers the Orb and the message box.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  // Hosts cache embed.js: keep it fresh within minutes (the iframe is always the latest version).
  async headers() {
    return [{ source: "/embed.js", headers: [{ key: "Cache-Control", value: "public, max-age=300, must-revalidate" }] }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
