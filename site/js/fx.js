/* Lights, particles, fire, smoke, sparkles, beams and trails of a game. The Lua side (js/lua-sync.js) says what each one
 * is and where it sits; this makes the lamps and the quads the engine draws (js/shell.js). */
(function (G) {
  'use strict';
  var MAXQ = 4000;
  function at(s, t, n) { // value of a sequence {t, v..., t, v...} with n values per point
    var w = n + 1; if (t <= s[0] || s.length <= w) return s.slice(1, w);
    for (var i = w; i < s.length; i += w) if (t <= s[i]) { var k = (t - s[i - w]) / Math.max(1e-6, s[i] - s[i - w]), o = []; for (var j = 1; j <= n; j++) o.push(s[i - w + j] + (s[i + j] - s[i - w + j]) * k); return o; }
    return s.slice(-n);
  }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function create(opt) { // { eng, part(pid) -> box, actor(id) -> Eggo, url(ref) }
    var all = {}, groups = {}, eng = opt.eng;
    var IDR = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    function rot(r, v) { return [r[0] * v[0] + r[1] * v[1] + r[2] * v[2], r[3] * v[0] + r[4] * v[1] + r[5] * v[2], r[6] * v[0] + r[7] * v[1] + r[8] * v[2]]; }
    function spot(a) { // where something sits now: { p, r, s }
      if (a.pid) { var b = opt.part(a.pid); if (!b) return null; var r = b.r || IDR, o = rot(r, a.o); return { p: [b.x + b.w / 2 + o[0], b.y + b.h / 2 + o[1], b.z + b.d / 2 + o[2]], r: r, s: b.s || [b.w, b.h, b.d] }; }
      var e = opt.actor(a.pl); if (!e) return null; var c = Math.cos(e.yaw + Math.PI), s = Math.sin(e.yaw + Math.PI), R = [c, 0, s, 0, 1, 0, -s, 0, c], q = rot(R, a.o); return { p: [e.p[0] + q[0], e.p[1] + q[1], e.p[2] + q[2]], r: R, s: [2, 2, 1] };
    }
    var FN = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]], DIR = { Right: 0, Top: 1, Back: 2, Left: 3, Bottom: 4, Front: 5 };
    function set(o) {
      if (!o.c) { delete all[o.key]; return; }
      ['a', 'b'].forEach(function (k) { if (o[k] && !Array.isArray(o[k].o)) o[k].o = [0, 0, 0]; });
      var old = all[o.key]; o.ps = old && old.c === o.c ? old.ps : []; o.due = old ? old.due : 0; o.pts = old ? old.pts : [];
      if (o.c === 'Fire' || o.c === 'Smoke' || o.c === 'Sparkles') {
        var col = o.col.map(function (v) { return v / 255; }), z = o.size;
        if (o.c === 'Fire') { var c2 = o.col2.map(function (v) { return v / 255; }); o.m = { col: [0].concat(col, 1, c2), al: [0, .5, .2, .15, 1, 1], size: [0, z * .55, 1, z * .15], rate: 34, life: [.5, 1], sp: [o.heat * .5, o.heat * .9], ang: [14, 14], glow: 1, acc: [0, 2, 0] }; }
        else if (o.c === 'Smoke') o.m = { col: [0].concat(col, 1, col), al: [0, 1 - o.op * .7, 1, 1], size: [0, 1.2 + z, 1, 4 + z * 3], rate: 12, life: [2, 3.5], sp: [Math.max(1, o.rise * .6), o.rise + 2], ang: [12, 12], glow: 0, acc: [0, .5, 0] };
        else o.m = { col: [0].concat(col, 1, 1, 1, 1), al: [0, .1, 1, 1], size: [0, .5, 1, .1], rate: 26, life: [.6, 1.3], sp: [3, 7], ang: [180, 180], glow: 1, acc: [0, -6, 0] };
      } else if (o.c === 'ParticleEmitter') o.m = { col: o.col, al: o.al, size: o.size, rate: Math.min(400, o.rate), life: o.life, sp: o.sp, ang: o.ang, acc: o.acc, drag: o.drag, rot: o.rot, rs: o.rs, glow: o.glow, dir: DIR[o.dir], tex: o.tex, fill: 1 };
      all[o.key] = o;
    }
    function quad(tex, add, plain) { var k = (tex || '') + (add ? '+' : '') + (plain ? 'p' : ''), g = groups[k]; if (!g) g = groups[k] = { url: tex, add: add, plain: plain, v: new Float32Array(36 * 200), n: 0 }; if ((g.n + 1) * 36 > g.v.length && g.v.length < MAXQ * 36) { var v = new Float32Array(Math.min(MAXQ * 36, g.v.length * 2)); v.set(g.v); g.v = v; } return (g.n + 1) * 36 > g.v.length ? null : g; }
    function corner(g, i, p, u, v, c, a) { var o = (g.n * 4 + i) * 9; g.v[o] = p[0]; g.v[o + 1] = p[1]; g.v[o + 2] = p[2]; g.v[o + 3] = u; g.v[o + 4] = v; g.v[o + 5] = c[0]; g.v[o + 6] = c[1]; g.v[o + 7] = c[2]; g.v[o + 8] = a; }
    function frame(dt, cam) {
      var M = G.ShellEngine.M, lamps = [], eye = cam.eye, f = M.norm([cam.target[0] - eye[0], cam.target[1] - eye[1], cam.target[2] - eye[2]]), rt = M.norm([-f[2], 0, f[0]]), up = [rt[1] * f[2] - rt[2] * f[1], rt[2] * f[0] - rt[0] * f[2], rt[0] * f[1] - rt[1] * f[0]], total = 0;
      Object.keys(groups).forEach(function (k) { if (!groups[k].n) delete groups[k]; else groups[k].n = 0; });
      Object.keys(all).forEach(function (key) {
        var o = all[key], w = spot(o.a), i;
        if (/Light$/.test(o.c)) {
          if (!w || !o.on || !(o.pow > 0)) return; var k = Math.min(4, o.pow) * 1.1 / 255, L = { p: w.p, r: Math.min(60, o.r), c: [o.col[0] * k, o.col[1] * k, o.col[2] * k] };
          if (o.face != null) { var n = FN[o.face], d = rot(w.r, n), h = Math.abs(n[0] * w.s[0] + n[1] * w.s[1] + n[2] * w.s[2]) / 2; L.d = d; L.cos = Math.cos(Math.min(178, o.ang) * Math.PI / 360); if (o.a.pid) L.p = [w.p[0] + d[0] * h, w.p[1] + d[1] * h, w.p[2] + d[2] * h]; }
          lamps.push(L); return;
        }
        if (o.c === 'Beam') { if (w && o.on) beam(o, w, spot(o.b), eye); return; }
        if (o.c === 'Trail') { trail(o, w, o.b && spot(o.b), dt); return; }
        var m = o.m; if (!m) return;
        var near = w && Math.hypot(w.p[0] - eye[0], w.p[1] - eye[1], w.p[2] - eye[2]) < 260;
        if (o.on && near) { o.due = Math.min(20, o.due + m.rate * dt); while (o.due >= 1) { o.due--; if (o.ps.length >= 300) continue; birth(o, m, w); } }
        var url = m.tex ? opt.url(m.tex) : null, add = m.glow > .4;
        for (i = o.ps.length - 1; i >= 0; i--) {
          var q = o.ps[i]; q.t += dt; if (q.t >= q.life) { o.ps.splice(i, 1); continue; }
          var dr = m.drag ? Math.pow(.5, m.drag * dt) : 1; for (var j = 0; j < 3; j++) { q.v[j] = (q.v[j] + (m.acc ? m.acc[j] : 0) * dt) * dr; q.p[j] += q.v[j] * dt; } q.r += q.rs * dt;
          if (++total > MAXQ) continue; var t = q.t / q.life, c = at(m.col, t, 3), a = 1 - at(m.al, t, 1)[0], z = at(m.size, t, 1)[0] / 2; if (a <= .01 || z <= 0) continue;
          var g = quad(url, add); if (!g) continue; var base = o.lock && w ? w.p : [0, 0, 0], cs = Math.cos(q.r) * z, sn = Math.sin(q.r) * z;
          [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (e, n) { var x = e[0] * cs - e[1] * sn, y = e[0] * sn + e[1] * cs; corner(g, n, [base[0] + q.p[0] + rt[0] * x + up[0] * y, base[1] + q.p[1] + rt[1] * x + up[1] * y, base[2] + q.p[2] + rt[2] * x + up[2] * y], (e[0] + 1) / 2, (1 - e[1]) / 2, c, a); }); g.n++;
        }
      });
      eng.lamps = lamps; eng.sprites = Object.keys(groups).map(function (k) { return groups[k]; });
    }
    function birth(o, m, w) {
      var n = FN[m.dir == null ? 1 : m.dir], ax = (Math.random() * 2 - 1) * m.ang[0] * Math.PI / 180, az = (Math.random() * 2 - 1) * m.ang[1] * Math.PI / 180, u = Math.abs(n[1]) > .5 ? [1, 0, 0] : [0, 1, 0], v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      var d = [0, 1, 2].map(function (i) { return n[i] * Math.cos(ax) * Math.cos(az) + u[i] * Math.sin(ax) + v[i] * Math.sin(az) * Math.cos(ax); }), s = rnd(m.sp[0], m.sp[1]), box = m.fill && o.a.pid && !(o.a.o[0] || o.a.o[1] || o.a.o[2]) ? w.s : [.6, .2, .6];
      var p = rot(w.r, [rnd(-.5, .5) * box[0], rnd(-.5, .5) * box[1], rnd(-.5, .5) * box[2]]); d = rot(w.r, d); if (!o.lock) p = [p[0] + w.p[0], p[1] + w.p[1], p[2] + w.p[2]];
      o.ps.push({ p: p, v: [d[0] * s, d[1] * s, d[2] * s], t: 0, life: Math.max(.05, Math.min(20, rnd(Math.max(0, m.life[0]), m.life[1]))), r: m.rot ? rnd(m.rot[0], m.rot[1]) * Math.PI / 180 : rnd(0, 6.28), rs: m.rs ? rnd(m.rs[0], m.rs[1]) * Math.PI / 180 : 0 });
    }
    function strip(o, pts, wide) { // pts: [{ p, side }] with t 0..1
      var url = o.tex ? opt.url(o.tex) : null, add = o.glow > .4;
      for (var i = 0; i + 1 < pts.length; i++) {
        var g = quad(url, add, !url); if (!g) return; var a = pts[i], b = pts[i + 1], ca = at(o.col, a.t, 3), cb = at(o.col, b.t, 3), aa = 1 - at(o.al, a.t, 1)[0], ab = 1 - at(o.al, b.t, 1)[0];
        corner(g, 0, a.l, 0, a.t, ca, aa); corner(g, 1, a.r, 1, a.t, ca, aa); corner(g, 2, b.r, 1, b.t, cb, ab); corner(g, 3, b.l, 0, b.t, cb, ab); g.n++;
      } void wide;
    }
    function beam(o, A, B, eye) {
      if (!B) return; var n = Math.max(1, Math.min(40, o.seg)), d0 = rot(A.r, o.d0), d1 = rot(B.r, o.d1), P = [A.p, [0, 1, 2].map(function (i) { return A.p[i] + d0[i] * o.c0; }), [0, 1, 2].map(function (i) { return B.p[i] - d1[i] * o.c1; }), B.p], pts = [], last = null;
      function on(t) { var u = 1 - t; return [0, 1, 2].map(function (i) { return u * u * u * P[0][i] + 3 * u * u * t * P[1][i] + 3 * u * t * t * P[2][i] + t * t * t * P[3][i]; }); }
      for (var i = 0; i <= n; i++) {
        var t = i / n, p = on(t), q = on(Math.min(1, t + .01)), z = on(Math.max(0, t - .01)), d = [q[0] - z[0], q[1] - z[1], q[2] - z[2]], e = [eye[0] - p[0], eye[1] - p[1], eye[2] - p[2]], s = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]], l = Math.hypot(s[0], s[1], s[2]);
        s = l < 1e-6 ? last || [1, 0, 0] : [s[0] / l, s[1] / l, s[2] / l]; last = s; var w = (o.w0 + (o.w1 - o.w0) * t) / 2; pts.push({ t: t, l: [p[0] - s[0] * w, p[1] - s[1] * w, p[2] - s[2] * w], r: [p[0] + s[0] * w, p[1] + s[1] * w, p[2] + s[2] * w] });
      }
      strip(o, pts);
    }
    function trail(o, A, B, dt) {
      o.pts.forEach(function (q) { q.a += dt; }); while (o.pts.length && o.pts[o.pts.length - 1].a > o.life) o.pts.pop();
      if (A && B && o.on) { var f = o.pts[0]; if (!f || Math.hypot(f.l[0] - A.p[0], f.l[1] - A.p[1], f.l[2] - A.p[2]) > .15) { o.pts.unshift({ l: A.p, r: B.p, a: 0 }); if (o.pts.length > 80) o.pts.pop(); } }
      o.pts.forEach(function (q) { q.t = Math.min(1, q.a / Math.max(.05, o.life)); }); strip(o, o.pts);
    }
    return { set: set, frame: frame, count: function () { return Object.keys(all).length; } };
  }
  G.EggFx = { create: create };
})(window);
