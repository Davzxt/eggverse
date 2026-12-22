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
        if (old) { o.el = old.el; o.gui = old.gui; } else { o.el = document.createElement('div'); o.el.className = 'bbg'; o.el.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none'; opt.root.appendChild(o.el); o.gui = G.EggGui.create(o.el, { root: o.key, size: (function (el) { return function () { return el._size || [200, 50]; }; })(o.el), assetUrl: opt.url, onEvent: function (m) { if (m.ev !== 'screen') opt.onEvent(m); } }); }
        o.gui.update(o.nodes.concat([{ id: o.key, p: -1, c: 'BillboardGui', n: '', v: {} }]));
      } else {
        o.q = old ? old.q : { key: 'g3' + o.key, cv: document.createElement('canvas') };
        o.q.b = opt.part(o.pid); o.q.face = o.face; if (!old) opt.eng.pictures.push(o.q); else if (opt.eng.pictures.indexOf(o.q) < 0) opt.eng.pictures.push(o.q); paint(o);
      }
      all[o.key] = o;
    }
    function gone(o) { if (o.el) o.el.remove(); if (o.q) { opt.eng.pictures = opt.eng.pictures.filter(function (q) { return q !== o.q; }); opt.eng.freeScreen(o.q); } }
    /* ---- SurfaceGui ---- */
    function picture(o, url) { var e = imgs[url]; if (!e) { e = imgs[url] = { im: new Image(), ok: false, wait: [] }; e.im.crossOrigin = 'anonymous'; e.im.onload = function () { e.ok = true; e.wait.forEach(function (k) { if (all[k]) paint(all[k]); }); e.wait = []; }; e.im.src = url; } if (!e.ok && e.wait.indexOf(o.key) < 0) e.wait.push(o.key); return e.ok ? e.im : null; }
var L = G.EggGuiLayout, val = L.val;
    function path(c, e, r) { c.beginPath(); if (r && c.roundRect) c.roundRect(e.x, e.y, e.w, e.h, r); else c.rect(e.x, e.y, e.w, e.h); }
    function paint(o) {
      var k = Math.min(1, 1024 / Math.max(o.cs[0], o.cs[1])), cv = o.q.cv, c = cv.getContext('2d'); cv.width = Math.max(1, Math.round(o.cs[0] * k)); cv.height = Math.max(1, Math.round(o.cs[1] * k));
      o.at = L.layout(o.nodes.concat([{ id: o.key, p: -1, c: 'SurfaceGui', n: '', v: {} }]), o.key, Math.max(1, o.cs[0]), Math.max(1, o.cs[1]));
      o.at.forEach(function (e) {
        var n = e.n, v = n.v, bt = val(n, 'BackgroundTransparency'), r = L.radius(e), S = e.look.UIStroke, text = e.text; c.setTransform(k, 0, 0, k, 0, 0); c.save(); c.globalAlpha = e.alpha; if (e.clip) { c.beginPath(); c.rect(e.clip[0], e.clip[1], Math.max(0, e.clip[2] - e.clip[0]), Math.max(0, e.clip[3] - e.clip[1])); c.clip(); }
        e.turns.forEach(function (t) { c.translate(t[0], t[1]); c.rotate(t[2] * Math.PI / 180); c.translate(-t[0], -t[1]); });
        if (bt < 1) { path(c, e, r); c.fillStyle = L.rgba(val(n, 'BackgroundColor3'), 1 - bt); c.fill(); var b = val(n, 'BorderSizePixel'); if (b > 0 && !r) { c.lineWidth = b * 2; c.strokeStyle = L.rgba(val(n, 'BorderColor3'), 1 - bt); c.globalCompositeOperation = 'destination-over'; c.stroke(); c.globalCompositeOperation = 'source-over'; } }
        if (S && !(text && v.ApplyStrokeMode !== 'Border')) { path(c, e, r); c.lineWidth = val(S, 'Thickness'); c.strokeStyle = L.rgba(val(S, 'Color'), 1 - val(S, 'Transparency')); c.stroke(); }
        if (v.Image) { var u = opt.url(v.Image), im = u && picture(o, u); if (im) { c.globalAlpha = e.alpha * (1 - val(n, 'ImageTransparency')); G.EggGui.picture(cv, im, n, e, true); c.globalAlpha = e.alpha; } }
        if (text && text.lines.join('')) {
          var xa = val(n, 'TextXAlignment'), ya = val(n, 'TextYAlignment'), I = e.inner, tx = xa === 'Left' ? I[0] : xa === 'Right' ? I[0] + I[2] : I[0] + I[2] / 2, th = text.lines.length * text.h, ty = ya === 'Top' ? I[1] : ya === 'Bottom' ? I[1] + I[3] - th : I[1] + (I[3] - th) / 2, al = 1 - val(n, 'TextTransparency'), sk = S ? 1 - val(S, 'Transparency') : 1 - val(n, 'TextStrokeTransparency');
          c.font = L.cssFont(text.font, text.size); c.textBaseline = 'middle'; c.textAlign = xa.toLowerCase(); c.lineJoin = 'round';
          text.lines.forEach(function (l, i) { var y = ty + (i + .5) * text.h; if (sk > 0) { c.lineWidth = S ? val(S, 'Thickness') * 2 : 2; c.strokeStyle = L.rgba(S ? val(S, 'Color') : val(n, 'TextStrokeColor3'), sk * al); c.strokeText(l, tx, y); } c.fillStyle = L.rgba(val(n, 'TextColor3'), al); c.fillText(l, tx, y); });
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
        o.at.forEach(function (e) { if (x >= e.x && x <= e.x + e.w && y >= e.y && y <= e.y + e.h && (!e.clip || (x >= e.clip[0] && x <= e.clip[2] && y >= e.clip[1] && y <= e.clip[3]))) { if (/Button$/.test(e.n.c)) btn = e.n; else if (val(e.n, 'BackgroundTransparency') < 1) btn = null; } });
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
        if (Math.abs((o.lastH || 0) - h) > Math.max(1, h * .02) || Math.abs((o.lastW || 0) - w) > Math.max(1, w * .02)) { o.lastH = h; o.lastW = w; o.el._size = [w, h]; o.gui.draw(); }
      });
    }
    return { set: set, hit: hit, place: place };
  }
  G.EggGui3 = { create: create };
})(window);
