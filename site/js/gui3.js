/* GUIs in the world. BillboardGui: page elements that follow a part (js/gui.js draws them). SurfaceGui: painted on a
 * canvas that covers a face of a part; clicks on the part find the button under them. */
(function (G) {
  'use strict';
  function create(opt) { // { eng, root, part(pid), actor(id), url(ref), onEvent(m), hidden(from, to, part) }
    var all = {}, imgs = {};
    function set(o) {
      var old = all[o.key]; if (!o.c) { if (old) gone(old); delete all[o.key]; return; }
      if (old && old.c !== o.c) { gone(old); old = null; } o.nodes = Array.isArray(o.nodes) ? o.nodes : [];
      if (o.c === 'BillboardGui') {
        if (old) { o.el = old.el; o.gui = old.gui; } else { o.el = document.createElement('div'); o.el.className = 'bbg'; o.el.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none'; opt.root.appendChild(o.el); o.gui = G.EggGui.create(o.el, { assetUrl: opt.url, onEvent: function (m) { if (m.ev !== 'screen') opt.onEvent(m); } }); }
        o.gui.update(o.nodes.map(function (n) { return n.p === o.key ? Object.assign({}, n, { p: 0 }) : n; }));
      } else {
        o.q = old ? old.q : { key: 'g3' + o.key, cv: document.createElement('canvas') };
        o.q.b = opt.part(o.pid); o.q.face = o.face; if (!old) opt.eng.pictures.push(o.q); else if (opt.eng.pictures.indexOf(o.q) < 0) opt.eng.pictures.push(o.q); paint(o);
      }
      all[o.key] = o;
    }
    function gone(o) { if (o.el) o.el.remove(); if (o.q) { opt.eng.pictures = opt.eng.pictures.filter(function (q) { return q !== o.q; }); opt.eng.freeScreen(o.q); } }
    /* ---- SurfaceGui ---- */
    function col(h, a) { var n = parseInt(String(h || '#ffffff').slice(1), 16) || 0; return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + Math.max(0, Math.min(1, a)) + ')'; }
    function picture(o, url) { var e = imgs[url]; if (!e) { e = imgs[url] = { im: new Image(), ok: false, wait: [] }; e.im.crossOrigin = 'anonymous'; e.im.onload = function () { e.ok = true; e.wait.forEach(function (k) { if (all[k]) paint(all[k]); }); e.wait = []; }; e.im.src = url; } if (!e.ok && e.wait.indexOf(o.key) < 0) e.wait.push(o.key); return e.ok ? e.im : null; }
    function layout(o) { // every object with its place in pixels, back to front
      var W = Math.max(1, o.cs[0]), H = Math.max(1, o.cs[1]), by = {}, out = [];
      o.nodes.forEach(function (n) { (by[n.p] = by[n.p] || []).push(n); });
      (function walk(id, x, y, w, h, clip) {
        var kids = by[id] || [], look = {}; kids.forEach(function (n) { if (/^UI/.test(n.c)) look[n.c] = n; });
        var pad = look.UIPadding; if (pad) { var u = function (k, s) { return pad[k] ? pad[k][0] * s + pad[k][1] : 0; }, l = u('pl', w), t = u('pt', h); x += l; y += t; w -= l + u('pr', w); h -= t + u('pb', h); }
        var list = look.UIListLayout, grid = look.UIGridLayout, cx = 0, cy = 0, box = kids.filter(function (n) { return !/^UI/.test(n.c) && n.vis; });
        if (list || grid) box.sort(function (a, b) { return (a.order || 0) - (b.order || 0); }); else box = box.map(function (n, i) { return [n, i]; }).sort(function (a, b) { return (a[0].z - b[0].z) || (a[1] - b[1]); }).map(function (e) { return e[0]; });
        box.forEach(function (n) {
          var s = n.size || [0, 100, 0, 100], p = n.pos || [0, 0, 0, 0], a = n.an || [0, 0], nw = s[0] * w + s[1], nh = s[2] * h + s[3], nx = x + p[0] * w + p[1] - a[0] * nw, ny = y + p[2] * h + p[3] - a[1] * nh;
          if (grid) { nw = grid.cell[0] * w + grid.cell[1]; nh = grid.cell[2] * h + grid.cell[3]; if (cx > 0 && cx + nw > w + .5) { cx = 0; cy += nh + grid.gap[2] * h + grid.gap[3]; } nx = x + cx; ny = y + cy; cx += nw + grid.gap[0] * w + grid.gap[1]; }
          else if (list) { var side = list.dir === 'Horizontal', g = list.pad ? list.pad[0] * (side ? w : h) + list.pad[1] : 0; nx = x + (side ? cx : 0); ny = y + (side ? 0 : cy); if (side) cx += nw + g; else cy += nh + g; }
          var sub = {}; (by[n.id] || []).forEach(function (k) { if (k.c === 'UICorner') sub.r = (k.r ? k.r[0] * Math.min(nw, nh) + k.r[1] : 8); if (k.c === 'UIStroke') sub.st = k; });
          out.push({ n: n, x: nx, y: ny, w: nw, h: nh, clip: clip, look: sub }); walk(n.id, nx, ny, nw, nh, n.clip ? [nx, ny, nw, nh] : clip);
        });
      })(o.key, 0, 0, W, H, null);
      return out;
    }
    function round(c, e, r) { c.beginPath(); r = Math.max(0, Math.min(r || 0, e.w / 2, e.h / 2)); if (r && c.roundRect) c.roundRect(e.x, e.y, e.w, e.h, r); else c.rect(e.x, e.y, e.w, e.h); }
    function wrap(c, text, w) { var out = []; text.split('\n').forEach(function (l) { var line = ''; l.split(' ').forEach(function (word) { var t = line ? line + ' ' + word : word; if (line && c.measureText(t).width > w) { out.push(line); line = word; } else line = t; }); out.push(line); }); return out; }
    function paint(o) {
      var k = Math.min(1, 1024 / Math.max(o.cs[0], o.cs[1])), cv = o.q.cv, c = cv.getContext('2d'); cv.width = Math.max(1, Math.round(o.cs[0] * k)); cv.height = Math.max(1, Math.round(o.cs[1] * k)); c.setTransform(k, 0, 0, k, 0, 0);
      o.at = layout(o);
      o.at.forEach(function (e) {
        var n = e.n; c.save(); if (e.clip) { c.beginPath(); c.rect(e.clip[0], e.clip[1], e.clip[2], e.clip[3]); c.clip(); }
        if (n.rot) { c.translate(e.x + e.w / 2, e.y + e.h / 2); c.rotate(n.rot * Math.PI / 180); c.translate(-e.x - e.w / 2, -e.y - e.h / 2); }
        if (n.bgt < 1) { round(c, e, e.look.r); c.fillStyle = col(n.bg, 1 - n.bgt); c.fill(); if (n.bs > 0 && !e.look.r) { c.lineWidth = n.bs; c.strokeStyle = col(n.bc, 1 - n.bgt); c.stroke(); } }
        if (e.look.st) { round(c, e, e.look.r); c.lineWidth = e.look.st.th * 2; c.strokeStyle = col(e.look.st.sc, 1); c.stroke(); }
        if (n.img) { var u = opt.url(n.img), im = u && picture(o, u); if (im) { c.globalAlpha = 1 - (n.it || 0); c.drawImage(im, e.x, e.y, e.w, e.h); c.globalAlpha = 1; } }
        if (n.text) {
          var z = n.ts || 14, font = function (s) { c.font = '700 ' + s + 'px "Source Sans Pro",Arial,sans-serif'; }, lines;
          if (n.tsc) { for (z = Math.min(200, e.h); z > 6; z *= .9) { font(z); lines = wrap(c, n.text, e.w); if (lines.length * z * 1.1 <= e.h && lines.every(function (l) { return c.measureText(l).width <= e.w; })) break; } } font(z); lines = n.tsc || n.wrap ? wrap(c, n.text, e.w) : n.text.split('\n');
          c.fillStyle = col(n.tc, 1 - (n.tt || 0)); c.textBaseline = 'middle'; c.textAlign = n.xa === 'Left' ? 'left' : n.xa === 'Right' ? 'right' : 'center';
          var tx = n.xa === 'Left' ? e.x : n.xa === 'Right' ? e.x + e.w : e.x + e.w / 2, th = lines.length * z * 1.1, ty = n.ya === 'Top' ? e.y : n.ya === 'Bottom' ? e.y + e.h - th : e.y + (e.h - th) / 2;
          lines.forEach(function (l, i) { c.fillText(l, tx, ty + (i + .5) * z * 1.1); });
        }
        c.restore();
      });
      o.q.dirty = true;
    }
    // the button of a SurfaceGui under a ray, if the part it is on is the first thing the ray hits
    function hit(ray, limit) {
      var best = null; Object.keys(all).forEach(function (key) {
        var o = all[key]; if (o.c !== 'SurfaceGui') return; var b = opt.part(o.pid); if (!b) return; var r = b.r || [1, 0, 0, 0, 1, 0, 0, 0, 1], s = b.s || [b.w, b.h, b.d], g = G.ShellEngine.decalGeo(o.face, b.shape); if (!g) return;
        var v = [ray.o[0] - b.x - b.w / 2, ray.o[1] - b.y - b.h / 2, ray.o[2] - b.z - b.d / 2], T = function (v) { return [r[0] * v[0] + r[3] * v[1] + r[6] * v[2], r[1] * v[0] + r[4] * v[1] + r[7] * v[2], r[2] * v[0] + r[5] * v[1] + r[8] * v[2]]; }, a = T(v), d = T(ray.d);
        var ax = o.face % 3, sg = o.face < 3 ? 1 : -1; if (d[ax] * sg >= 0) return; var t = (sg * s[ax] / 2 - a[ax]) / d[ax]; if (!(t > 0) || t > limit + .3 || (best && best.t < t)) return;
        var p = [0, 1, 2].map(function (i) { return (a[i] + d[i] * t) / s[i]; }), P = g.P, U = g.T, e1 = [P[3] - P[0], P[4] - P[1], P[5] - P[2]], e2 = [P[6] - P[3], P[7] - P[4], P[8] - P[5]], w = [p[0] - P[0], p[1] - P[1], p[2] - P[2]], dot = function (x, y) { return x[0] * y[0] + x[1] * y[1] + x[2] * y[2]; };
        var i = dot(w, e1) / dot(e1, e1), j = dot(w, e2) / dot(e2, e2); if (i < 0 || i > 1 || j < 0 || j > 1) return; var x = (U[0] + i * (U[2] - U[0])) * o.cs[0], y = (U[1] + j * (U[5] - U[1])) * o.cs[1], btn = null;
        o.at.forEach(function (e) { if (x >= e.x && x <= e.x + e.w && y >= e.y && y <= e.y + e.h && (!e.clip || (x >= e.clip[0] && x <= e.clip[0] + e.clip[2] && y >= e.clip[1] && y <= e.clip[1] + e.clip[3]))) { if (/Button$/.test(e.n.c)) btn = e.n; else if (e.n.bgt < 1) btn = null; } });
        best = { t: t, id: btn && btn.id };
      });
      return best;
    }
    /* ---- BillboardGui, every frame ---- */
    function place(VP, cam, W, H) {
      var M = G.ShellEngine.M, f = 1 / Math.tan((cam.fov || 1.05) / 2) * H / 2;
      Object.keys(all).forEach(function (key) {
        var o = all[key]; if (o.c !== 'BillboardGui') return; var p, b = o.pid && opt.part(o.pid), e = o.pl && opt.actor(o.pl);
        if (b) { var r = b.r || [1, 0, 0, 0, 1, 0, 0, 0, 1], v = o.off; p = [b.x + b.w / 2 + r[0] * v[0] + r[1] * v[1] + r[2] * v[2], b.y + b.h / 2 + r[3] * v[0] + r[4] * v[1] + r[5] * v[2], b.z + b.d / 2 + r[6] * v[0] + r[7] * v[1] + r[8] * v[2]]; } else if (e) p = [e.p[0], e.p[1] + o.off[1], e.p[2]]; else { o.el.style.display = 'none'; return; }
        var fw = M.norm([cam.target[0] - cam.eye[0], 0, cam.target[2] - cam.eye[2]]); p = [p[0] + o.sw[0] - fw[2] * o.so[0], p[1] + o.sw[1] + o.so[1], p[2] + o.sw[2] + fw[0] * o.so[0]];
        var c = M.xf(VP, p), d = Math.hypot(p[0] - cam.eye[0], p[1] - cam.eye[1], p[2] - cam.eye[2]), show = c[3] > 0 && Math.abs(c[0]) < 1.4 && Math.abs(c[1]) < 1.4 && (!o.max || d <= o.max) && (o.top || !opt.hidden(cam.eye, p, b));
        o.el.style.display = show ? '' : 'none'; if (!show) return; var k = f / c[3], w = o.size[0] * k + o.size[1], h = o.size[2] * k + o.size[3];
        o.el.style.width = w + 'px'; o.el.style.height = h + 'px'; o.el.style.zIndex = Math.max(0, 9000 - Math.round(d * 5)); o.el.style.transform = 'translate(' + ((c[0] * .5 + .5) * W - w / 2) + 'px,' + ((-c[1] * .5 + .5) * H - h / 2) + 'px)';
        if (Math.abs((o.lastH || 0) - h) > 3) { o.lastH = h; o.gui.fit(); }
      });
    }
    return { set: set, hit: hit, place: place };
  }
  G.EggGui3 = { create: create };
})(window);
