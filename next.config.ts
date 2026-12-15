import { hostname, networkInterfaces } from "node:os";
import type { NextConfig } from "next";

/** This computer's own addresses on the local network, so a phone on the same Wi-Fi can use the dev server. */
const localAddresses = Object.values(networkInterfaces())
  .flatMap((addresses) => addresses ?? [])
  .filter((a) => a.family === "IPv4" && !a.internal)
  .map((a) => a.address);

const nextConfig: NextConfig = {
  // Development only. Without it, pages opened from a phone load but none of their buttons work.
  allowedDevOrigins: [...localAddresses, hostname().toLowerCase()],
  cacheComponents: true,
  partialPrefetching: true,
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
