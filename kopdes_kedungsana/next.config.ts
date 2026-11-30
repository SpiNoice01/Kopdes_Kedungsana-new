import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Kunci root proyek ke folder ini. Tanpa ini Next menebak root dari
  // lockfile terluar; sebuah package-lock.json nyasar di folder induk pernah
  // membuat Tailwind tak ditemukan dan ratusan proses Node memenuhi RAM.
  turbopack: {
    root: path.resolve(__dirname),
  },
  async headers() {
    return [
      {
        // Service worker harus selalu diambil ulang agar pembaruannya langsung terpakai.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
