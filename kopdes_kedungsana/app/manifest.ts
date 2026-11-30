import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kopdes Kedungsana",
    short_name: "Kopdes",
    description: "Sistem Informasi Koperasi Desa Terpadu",
    lang: "id",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0e7490",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Buka ulang aplikasi / shortcut memakai jendela yang sudah terbuka
    // (pindah halaman) alih-alih membuat jendela baru. Didukung Chromium.
    launch_handler: { client_mode: ["navigate-existing", "auto"] },
    // Jendela aplikasi terpasang tidak punya kolom URL, dan halaman publik
    // sengaja tidak menautkan /login. Shortcut ini (klik kanan / tekan lama
    // ikon aplikasi) jadi jalan masuk pengurus; bila sudah login, middleware
    // langsung mengalihkan ke panel admin.
    shortcuts: [
      {
        name: "Panel Pengurus",
        short_name: "Pengurus",
        description: "Masuk ke panel admin pengurus koperasi",
        url: "/login",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Cek Simpanan",
        short_name: "Cek Simpanan",
        description: "Cek saldo simpanan anggota",
        url: "/cek-simpanan",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
