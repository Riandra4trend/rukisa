import type { NextConfig } from "next";

// Hosts allowed to load dev assets when testing on a phone over LAN,
// e.g. RUKISA_DEV_ORIGINS=192.168.1.20 (comma-separated). Dev only.
const devOrigins = (process.env.RUKISA_DEV_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  allowedDevOrigins: devOrigins,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Capture links act as contribute-only capabilities; don't leak them via Referer.
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
