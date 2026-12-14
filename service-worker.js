/* Service Worker：只快取本站的程式檔案；Google 的任何請求一律不碰。 */
importScripts("js/version.js");

const CACHE = `momo-web-${self.APP_VERSION}`;
const SHELL = [
  "./", "index.html", "manifest.json",
  "css/main.css",
  "js/version.js", "js/app.js", "js/config.js", "js/database.js",
  "js/authentication.js", "js/google-sheets.js", "js/diagnostics.js",
  "assets/icons/icon-192.png", "assets/icons/icon-512.png",
  "assets/icons/icon-maskable-512.png", "assets/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  // 不呼叫 skipWaiting：新版先等著，等使用者在畫面上按「更新」才接手。
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("momo-web-") && k !== CACHE)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return; // 跨站（Google）不處理
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => req.mode === "navigate" ? caches.match("index.html") : Response.error()))
  );
});
