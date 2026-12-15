/* Service Worker：只快取本站的程式檔案；Google 的任何請求一律不碰。 */
importScripts("js/version.js");

const CACHE = `momo-web-${self.APP_VERSION}`;
const SHELL = [
  "./", "index.html", "proto.html", "manifest.json",
  "css/app.css", "css/main.css", "assets/bg_phone.jpg",
  "js/version.js", "js/app.js", "js/proto.js", "js/config.js", "js/database.js", "js/store.js", "js/charts.js", "js/cloud.js", "js/sync.js", "js/effects.js",
  "js/authentication.js", "js/google-sheets.js", "js/diagnostics.js",
  "js/core/rules.js", "js/core/game.js", "js/core/tai-table.js",
  "js/ui/dom.js", "js/ui/dialog.js",
  "js/ui/dialogs/new-game.js", "js/ui/dialogs/win.js", "js/ui/dialogs/adjust.js", "js/ui/dialogs/settle.js", "js/ui/dialogs/seat.js",
  "js/ui/tabs/game.js", "js/ui/tabs/history.js", "js/ui/tabs/stats.js", "js/ui/tabs/settings.js", "js/ui/tabs/settings-cloud.js", "js/ui/tabs/settings-extra.js", "js/ui/dialogs/conflict.js",
  "assets/icons/icon-192.png", "assets/icons/icon-512.png",
  "assets/icons/icon-maskable-512.png", "assets/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  // 不呼叫 skipWaiting：新版先等著，等使用者在畫面上按「更新」才接手。
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))));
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

// 網路優先：有網路就拿最新版並更新快取；離線或太慢（4 秒）才用快取。
// （舊版是快取優先，一旦舊版卡住就永遠看到舊畫面，所以改掉。）
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return; // 跨站（Google）不處理
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const fromCache = () => cache.match(req, { ignoreSearch: true });
    try {
      const res = await Promise.race([
        fetch(req, { cache: "no-cache" }),
        new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 4000)),
      ]);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch (e) {
      const hit = await fromCache();
      if (hit) return hit;
      if (req.mode === "navigate") return (await cache.match("index.html")) || Response.error();
      return Response.error();
    }
  })());
});
