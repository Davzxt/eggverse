/* Eggverse service worker: offline play and fast start. Bump VERSION on every deploy. */
var VERSION = 'eggverse-0.6.0-1';
var CORE = ['/', '/index.html', '/games.html', '/catalog.html', '/character.html', '/download.html', '/about.html', '/play.html', '/404.html', '/studio.html', '/profile.html', '/mod.html', '/docs.html', '/status.html', '/js/status.js',
  '/css/site.css', '/css/play.css', '/css/studio.css', '/data/catalog.json', '/manifest.webmanifest',
  '/js/config.js', '/js/shell.js', '/js/store.js', '/js/eggo.js', '/js/nests.js', '/js/net.js', '/js/game.js', '/js/site.js', '/js/pwa.js',
  '/js/home.js', '/js/games.js', '/js/catalog.js', '/js/character.js', '/js/download.js',
  '/js/filter.js', '/js/usernest.js', '/js/lua.js', '/js/lua-core.js', '/js/lua-worker.js', '/js/studio.js', '/js/studio-templates.js', '/js/rbx-import.js', '/js/lua-roblox.js', '/admin.html', '/js/profile.js', '/js/mod.js', '/vendor/fengari-web.js',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/maskable-512.png', '/icons/apple-touch-icon.png', '/icons/favicon-32.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) { return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.indexOf('/api/') === 0 || url.pathname.indexOf('/gs/') === 0) return;
  if (req.mode === 'navigate' || url.pathname === '/js/config.js') {
    // pages and config.js (it holds the game server address): network first, cache when offline
    e.respondWith(fetch(req).then(function (res) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); return res; })
      .catch(function () { return caches.match(req, { ignoreSearch: true }).then(function (r) { return r || caches.match('/index.html'); }); }));
    return;
  }
  // assets: cache first, refresh in the background
  e.respondWith(caches.match(req, { ignoreSearch: url.pathname === '/play.html' }).then(function (hit) {
    var net = fetch(req).then(function (res) { if (res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); } return res; }).catch(function () { return hit; });
    return hit || net;
  }));
});
