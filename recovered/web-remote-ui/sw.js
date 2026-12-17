// AllDe 网页端 service worker（web-remote-2-20261122）：作用域 /web/，只缓存静态外壳，接口（/web/api/）一律不经过缓存。
// 外壳用「网络优先、离线时用缓存」，所以电脑上更新网页后手机刷新即可拿到新版本。版本号由 gen-web-remote-ui.cjs 写入。
"use strict";
const VERSION = "__OC_SHELL_VERSION__";
const CACHE = "oc-web-shell-" + VERSION;
const SHELL = ["./", "oc-model-picker.js", "app.js", "app.css", "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "manifest.webmanifest"];
const scopePath = new URL(self.registration.scope).pathname;
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((p) => new Request(p, { cache: "no-cache", credentials: "omit" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("oc-web-shell-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(scopePath)) return;
  const rel = url.pathname.slice(scopePath.length);
  if (rel.startsWith("api/") || rel === "sw.js") return; // 接口和 SW 自己永远直连
  const key = rel === "" || rel === "index.html" ? "./" : rel;
  if (!SHELL.includes(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req, { cache: "no-cache" });
      if (res.ok && res.type === "basic") cache.put(key, res.clone()).catch(() => {});
      return res;
    } catch (e) {
      const hit = await cache.match(key);
      if (hit) return hit;
      throw e;
    }
  })());
});
