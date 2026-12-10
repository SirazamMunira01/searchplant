// Offline support: app files and the model are cached after the first visit; /api is never cached.
const CACHE = "searchplant-v2";
const SHELL = ["./", "index.html", "chat.html", "css/style.css", "js/common.js", "js/detect.js", "js/chat.js", "data/kb.json",
  "model/classes.json", "vendor/ort/ort.wasm.min.js", "manifest.webmanifest", "icons/icon.svg"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.pathname.startsWith("/api/") || url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request);
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; });
    // big files (model, wasm) come from the cache first; pages and scripts from the network first, so updates show at once
    if (/\.(onnx|wasm)$/.test(url.pathname)) return hit || net;
    return net.catch(() => hit);
  }));
});
