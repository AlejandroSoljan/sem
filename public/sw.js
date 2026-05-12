const CACHE_NAME = "sem-digital-v1";
const ASSETS = [
  "/",
  "/styles.css",
  "/app.js",
  "/inspector",
  "/inspector.js",
  "/admin",
  "/admin.js",
  "/manifest.json",
  "/icon.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.map((k) => k !== CACHE_NAME ? caches.delete(k) : null)))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  event.respondWith(
    fetch(req).catch(() => caches.match(req).then((cached) => cached || caches.match("/")))
  );
});
