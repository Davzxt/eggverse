/* Eggverse service worker: offline play and fast start. Bump VERSION on every deploy. */
var VERSION = 'eggverse-0.12.3-1';
var CORE = ['/img/tiles.svg', '/', '/index.html', '/games.html', '/catalog.html', '/character.html', '/download.html', '/about.html', '/play.html', '/fonts/source-sans-pro-400.woff2', '/fonts/source-sans-pro-600.woff2', '/fonts/source-sans-pro-700.woff2', '/404.html', '/studio.html', '/profile.html', '/mod.html', '/docs.html', '/home.html', '/nest.html', '/item.html', '/inventory.html', '/flocks.html', '/flock.html', '/forum.html', '/notifications.html', '/search.html', '/settings.html', '/crumbs.html', '/js/community.js', '/status.html', '/js/status.js',
  '/css/site.css', '/css/play.css', '/css/studio.css', '/data/catalog.json', '/manifest.webmanifest',
  '/js/config.js', '/js/shell.js', '/js/store.js', '/js/eggo.js', '/js/nests.js', '/js/net.js', '/js/town.js', '/js/game.js', '/js/site.js', '/js/pwa.js',
  '/js/home.js', '/js/games.js', '/js/catalog.js', '/js/character.js', '/js/download.js',
  '/js/filter.js', '/js/assets.js', '/js/usernest.js', '/js/terrain.js', '/js/guilayout.js', '/js/gui.js', '/tools/eggverse-terrain-export.lua', '/tools/eggverse-mesh-export.lua', '/js/lua.js', '/js/lua-core.js', '/js/lua-worker.js', '/js/studio.js', '/js/studio-templates.js', '/vendor/fzstd.js', '/js/rbx-import.js', '/js/csg.js', '/js/rbx-worker.js', '/js/lua-roblox.js', '/js/lua-sync.js', '/js/physics.js', '/js/fx.js', '/js/gui3.js', '/js/rigs.js', '/vendor/rapier.js', '/admin.html', '/js/profile.js', '/js/mod.js', '/vendor/fengari-web.js', '/vendor/wasmoon.js', '/vendor/wasmoon.wasm',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/maskable-512.png', '/icons/apple-touch-icon.png', '/icons/favicon-32.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(CORE.map(function (u) { return new Request(u, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) { return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.indexOf('/api/') === 0 || url.pathname.indexOf('/gs/') === 0) return;
  // network first for everything (pages, scripts, styles), so a new version is used right away and the
  // page and its scripts never mix versions; the cache is only for playing offline
  e.respondWith(fetch(req).then(function (res) { if (res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); } return res; })
    .catch(function () { return caches.match(req, { ignoreSearch: url.pathname === '/play.html' || req.mode === 'navigate' }).then(function (r) { return r || (req.mode === 'navigate' ? caches.match('/index.html') : Response.error()); }); }));
});
