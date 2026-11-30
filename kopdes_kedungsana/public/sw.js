// Service worker Kopdes Kedungsana.
// Sengaja TIDAK menyimpan data aplikasi ke cache: saldo simpanan, pinjaman,
// dan SHU harus selalu diambil dari server agar tidak tampil angka basi.
// Satu-satunya yang disimpan adalah halaman offline, yang ditampilkan saat
// perangkat tidak tersambung internet.
const CACHE_NAME = "kopdes-offline-v1";
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.add(new Request(OFFLINE_URL, { cache: "reload" })))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(OFFLINE_URL)) ?? Response.error();
    })
  );
});
