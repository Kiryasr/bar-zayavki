/* Кладёт файлы приложения в телефон, чтобы оно открывалось без интернета.
   Если сеть есть, берёт свежие файлы (все одной версии) и обновляет копию;
   если сети нет или она медленная (дольше 3 секунд), отвечает из сохранённой копии. */
var CACHE = "bar-orders-v4";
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
  e.respondWith(caches.open(CACHE).then(function (c) {
    var net = fetch(req, { cache: "no-cache" }).then(function (res) {
      if (res && res.ok) c.put(key, res.clone());
      return res;
    });
    var slow = new Promise(function (resolve) { setTimeout(resolve, 3000); }).then(function () {
      return c.match(key, { ignoreSearch: true });
    });
    return Promise.race([net.catch(function () { return null; }), slow]).then(function (res) {
      if (res) return res;
      return c.match(key, { ignoreSearch: true }).then(function (hit) { return hit || net; });
    });
  }));
});
