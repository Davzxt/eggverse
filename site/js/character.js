/* My Eggo: live 3D preview, body colors, and wearing owned items. */
(function () {
  'use strict';
  var Store = window.EggStore, Eggo = window.Eggo, SE = window.ShellEngine, M = SE.M, hex = SE.hex, esc = window.EggSite.esc;
  var $ = function (id) { return document.getElementById(id); };
  var COLORS = ['#f2f0e6', '#f7e0b5', '#e9cfa3', '#dff1ff', '#ffe1ec', '#a3a2a5', '#5f6064', '#2b2b2e',
    '#c4281c', '#e84a5f', '#ff7fb0', '#f06414', '#f5a623', '#f5cd30', '#fff6b0', '#a0703c',
    '#4b974b', '#3f8f3a', '#4bd18a', '#1fa39a', '#0d69ac', '#3b9be0', '#2c3e74', '#8b6fc9'];
  var PARTS = [['shell', 'sh', 'Egg'], ['torso', 'tr', 'Torso'], ['larm', 'la', 'Left Arm'], ['rarm', 'ra', 'Right Arm'], ['lleg', 'll', 'Left Leg'], ['rleg', 'rl', 'Right Leg']];
  var part = 'torso', tab = 'hat', catalog = null, yaw = -.4, drag = null, t0 = performance.now();

  function renderParts() {
    var c = Store.get().avatar.colors;
    $('parts').innerHTML = PARTS.map(function (p) { return '<button class="' + p[1] + (p[0] === part ? ' on' : '') + '" data-p="' + p[0] + '" title="' + p[2] + '" aria-label="' + p[2] + '" style="background:' + c[p[0]] + '"></button>'; }).join('');
  }
  $('parts').onclick = function (e) { var b = e.target.closest('button'); if (b) { part = b.dataset.p; renderParts(); } };
  $('sw').innerHTML = COLORS.map(function (h) { return '<button data-c="' + h + '" style="background:' + h + '" aria-label="Color ' + h + '"></button>'; }).join('');
  $('sw').onclick = function (e) { var b = e.target.closest('button'); if (b) { Store.setColor(part, b.dataset.c); Store.pushAvatar(); renderParts(); } };
  $('resetC').onclick = function () { var a = Store.get().avatar; a.colors = Object.assign({}, Store.DEFAULT_COLORS); Store.save(); Store.pushAvatar(); renderParts(); };

  var TABS = [['hat', 'Hats'], ['shell', 'Shells'], ['face', 'Faces'], ['back', 'Backs']];
  function renderTabs() { $('tabs').innerHTML = TABS.map(function (t) { return '<button data-t="' + t[0] + '"' + (t[0] === tab ? ' class="on"' : '') + '>' + t[1] + '</button>'; }).join(''); }
  $('tabs').onclick = function (e) { var b = e.target.closest('button'); if (b) { tab = b.dataset.t; renderTabs(); renderOwned(); } };
  function renderOwned() {
    var a = Store.get().avatar;
    var items = catalog.list.filter(function (it) { return it.type === tab && Store.owns(it.id); });
    $('owned').innerHTML = items.map(function (it) {
      return '<button class="card' + (a[it.type] === it.id ? ' worn' : '') + '" data-id="' + it.id + '"><div class="th" style="background-image:url(' + Eggo.itemThumb(it, catalog, 150) + ')"></div><b>' + esc(it.name) + '</b><span class="pr own">' + (a[it.type] === it.id ? 'Wearing' : 'Click to wear') + '</span></button>';
    }).join('') || '<p>You don\'t own any ' + tab + 's yet. <a href="/catalog.html#' + tab + '">Visit the Catalog</a></p>';
  }
  $('owned').onclick = function (e) { var b = e.target.closest('.card'); if (b) { var it = catalog.byId[b.dataset.id]; Store.equip(it); renderOwned(); } };

  function nameBox() { var p = Store.get(); $('nameBox').innerHTML = '<b>' + esc(p.name) + '</b> · <span style="color:#1d7a12;font-weight:700">' + p.crumbs + ' Crumbs</span>'; }

  // live preview
  var cv = $('stage'), eng = SE.create(cv);
  eng.setStatic([{ x: -6, y: -1, z: -6, w: 12, h: 1, d: 12, c: hex('#4b974b') }]);
  eng.setSky({ top: hex('#3f7fd6'), horizon: hex('#cfe6fb'), cloud: .5, fogNear: 400, fogFar: 900, ambient: .58 });
  function size() { var r = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1); eng.resize(Math.round(r.width * d), Math.round(r.height * d)); }
  addEventListener('resize', size); size();
  cv.addEventListener('pointerdown', function (e) { drag = e.clientX; try { cv.setPointerCapture(e.pointerId); } catch (_) {} });
  cv.addEventListener('pointermove', function (e) { if (drag != null) { yaw += (e.clientX - drag) * .012; drag = e.clientX; } });
  cv.addEventListener('pointerup', function () { drag = null; }); cv.addEventListener('pointercancel', function () { drag = null; });
  function frame(now) {
    requestAnimationFrame(frame);
    if (!catalog || document.hidden) return;
    var t = (now - t0) / 1000; if (drag == null) yaw += .004;
    var list = Eggo.build(Store.get().avatar, catalog, { p: [0, 0, 0], yaw: yaw, t: t });
    list.push({ mesh: 'disc', m: M.chain(M.T(0, .05, 0), M.S(3.4, 1, 2.6)), c: [0, 0, 0], alpha: .25 });
    eng.render({ eye: [0, 5, 15], target: [0, 3.3, 0], fov: .6 }, list, t);
  }
  requestAnimationFrame(frame);

  Store.catalog().then(function (c) { catalog = c; renderParts(); renderTabs(); renderOwned(); nameBox(); });
  Store.onChange(function () { if (catalog) { renderParts(); nameBox(); } });
})();
