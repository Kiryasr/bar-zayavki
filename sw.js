/* Кладёт файлы приложения в телефон, чтобы оно открывалось без интернета.
   Отвечает из сохранённой копии сразу, а в фоне подтягивает новую версию:
   обновление видно со следующего открытия. */
var CACHE = "bar-orders-v2";
var FILES = ["./", "index.html", "app.css", "app.js", "xlsx.js", "xlsx-write.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  var key = req.mode === "navigate" ? "./" : req;
  var work = caches.open(CACHE).then(function (c) {
    return c.match(key, { ignoreSearch: true }).then(function (hit) {
      var fresh = fetch(req).then(function (res) {
        if (res && res.ok) return c.put(key, res.clone()).then(function () { return res; });
        return res;
      });
      return { hit: hit, fresh: fresh };
    });
  });
  e.respondWith(work.then(function (w) {
    return w.hit || w.fresh;
  }));
  e.waitUntil(work.then(function (w) { return w.fresh.catch(function () {}); }));
});
