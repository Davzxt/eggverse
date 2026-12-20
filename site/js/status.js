/* Eggverse connection check: shows what this browser can and can't reach. No account data is sent. */
(function () {
  'use strict';
  var CFG = window.EGG_CONFIG || {}, out = document.getElementById('out'), lines = [];
  function log(ok, text) { lines.push((ok === true ? '[OK]   ' : ok === false ? '[FAIL] ' : '       ') + text); out.textContent = lines.join('\n'); }
  function time(p) { var t = Date.now(); return p.then(function (v) { return { v: v, ms: Date.now() - t }; }); }
  function tryFetch(label, url) {
    return time(fetch(url, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }).then(function (r) { return r.text().then(function (t) { return r.status + ' ' + t.slice(0, 80); }); }))
      .then(function (r) { log(/^200/.test(r.v), label + ': ' + r.v + ' (' + r.ms + ' ms)'); }, function (e) { log(false, label + ': ' + (e && e.message || e)); });
  }
  function tryWs(url) {
    return new Promise(function (done) {
      var ws, t = Date.now(), fin = function (ok, msg) { if (!done) return; log(ok, 'WebSocket: ' + msg + ' (' + (Date.now() - t) + ' ms)'); var d = done; done = null; try { ws.close(); } catch (e) {} d(); };
      try { ws = new WebSocket(url); } catch (e) { return fin(false, e.message); }
      ws.onopen = function () { fin(true, 'connected'); };
      ws.onerror = function () { fin(false, 'error'); };
      ws.onclose = function (e) { fin(false, 'closed ' + e.code); };
      setTimeout(function () { fin(false, 'timed out'); }, 10000);
    });
  }
  function run() {
    lines = [];
    log(null, 'Time: ' + new Date().toISOString());
    log(null, 'Page: ' + location.href);
    log(null, 'Browser: ' + navigator.userAgent);
    log(null, 'Site version: ' + (CFG.version || '?') + ' · server: ' + (CFG.server || '(none)'));
    log(null, 'Online: ' + navigator.onLine + ' · service worker: ' + ('serviceWorker' in navigator ? (navigator.serviceWorker.controller ? 'active' : 'none') : 'not supported') + ' · WebSocket: ' + ('WebSocket' in window) + ' · fetch: ' + ('fetch' in window));
    var mem; try { sessionStorage.getItem('x'); mem = 'ok'; } catch (e) { mem = 'blocked'; } log(null, 'Storage: ' + mem);
    if (!CFG.server) { log(false, 'No game server in config.js'); return; }
    var s = CFG.server.replace(/\/$/, '');
    tryFetch('Server direct /health', s + '/health')
      .then(function () { return tryFetch('Server direct /api/status', s + '/api/status'); })
      .then(function () { return tryFetch('Site relay /gs/api/status', '/gs/api/status'); })
      .then(function () { return tryWs(s.replace(/^http/, 'ws') + '/ws'); })
      .then(function () { log(null, 'Done.'); });
  }
  document.getElementById('again').onclick = run;
  document.getElementById('fix').onclick = function () {
    var jobs = [];
    if (window.caches) jobs.push(caches.keys().then(function (k) { return Promise.all(k.map(function (n) { return caches.delete(n); })); }));
    if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function (r) { return Promise.all(r.map(function (x) { return x.unregister(); })); }));
    try { sessionStorage.removeItem('egg_relay'); } catch (e) {}
    Promise.all(jobs).then(function () { location.reload(); }, function () { location.reload(); });
  };
  run();
})();
