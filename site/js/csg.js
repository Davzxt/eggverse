/* Solid shapes put together and cut out of each other, for the unions of an imported Roblox file.
 * The method (a tree of planes that splits polygons) is the well-known one of csg.js by Evan Wallace; the code is ours. */
(function (G) {
  'use strict';
  var EPS = 1e-4;
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function poly(v) { // corners in order -> polygon with its plane; null when it has no area
    var a = v[0], b = v[1], c = v[2], x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-9) return null; n = [n[0] / l, n[1] / l, n[2] / l]; return { v: v, n: n, w: dot(n, a) };
  }
  function flip(p) { return { v: p.v.slice().reverse(), n: [-p.n[0], -p.n[1], -p.n[2]], w: -p.w }; }
  function split(pl, p, coF, coB, front, back) {
    var ty = 0, ts = p.v.map(function (v) { var t = dot(pl.n, v) - pl.w, k = t < -EPS ? 2 : t > EPS ? 1 : 0; ty |= k; return k; });
    if (ty === 0) (dot(pl.n, p.n) > 0 ? coF : coB).push(p); else if (ty === 1) front.push(p); else if (ty === 2) back.push(p);
    else {
      var f = [], b = [];
      for (var i = 0; i < p.v.length; i++) {
        var j = (i + 1) % p.v.length, ti = ts[i], tj = ts[j], vi = p.v[i], vj = p.v[j];
        if (ti !== 2) f.push(vi); if (ti !== 1) b.push(vi);
        if ((ti | tj) === 3) { var d = [vj[0] - vi[0], vj[1] - vi[1], vj[2] - vi[2]], t = (pl.w - dot(pl.n, vi)) / dot(pl.n, d), m = [vi[0] + d[0] * t, vi[1] + d[1] * t, vi[2] + d[2] * t]; f.push(m); b.push(m); }
      }
      if (f.length >= 3) front.push({ v: f, n: p.n, w: p.w }); if (b.length >= 3) back.push({ v: b, n: p.n, w: p.w });
    }
  }
  function build(node, list) { // no recursion: a round shape makes a deep tree
    var todo = [[node, list]];
    while (todo.length) { var e = todo.pop(), n = e[0], l = e[1]; if (!l.length) continue; if (!n.pl) n.pl = { n: l[0].n, w: l[0].w }; var f = [], b = []; l.forEach(function (p) { split(n.pl, p, n.ps, n.ps, f, b); }); if (f.length) todo.push([n.f || (n.f = { ps: [] }), f]); if (b.length) todo.push([n.b || (n.b = { ps: [] }), b]); }
    return node;
  }
  function tree(list) { return build({ ps: [] }, list); }
  function each(n, fn) { var s = [n]; while (s.length) { var x = s.pop(); fn(x); if (x.f) s.push(x.f); if (x.b) s.push(x.b); } }
  function invert(n) { each(n, function (x) { x.ps = x.ps.map(flip); if (x.pl) x.pl = { n: [-x.pl.n[0], -x.pl.n[1], -x.pl.n[2]], w: -x.pl.w }; var t = x.f; x.f = x.b; x.b = t; }); }
  function clip(n, list) { // what is left of the polygons outside the solid of n
    var out = [], todo = [[n, list]];
    while (todo.length) { var e = todo.pop(), x = e[0]; if (!x.pl) { Array.prototype.push.apply(out, e[1]); continue; } var f = [], b = []; e[1].forEach(function (p) { split(x.pl, p, f, b, f, b); }); if (x.f) todo.push([x.f, f]); else Array.prototype.push.apply(out, f); if (x.b) todo.push([x.b, b]); }
    return out;
  }
  function clipTo(a, b) { each(a, function (x) { x.ps = clip(b, x.ps); }); }
  function all(n) { var o = []; each(n, function (x) { Array.prototype.push.apply(o, x.ps); }); return o; }
  function subtract(A, B) { var a = tree(A), b = tree(B); invert(a); clipTo(a, b); clipTo(b, a); invert(b); clipTo(b, a); invert(b); build(a, all(b)); invert(a); return all(a); }
  function bounds(l) { var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; l.forEach(function (p) { p.v.forEach(function (v) { for (var i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], v[i]); hi[i] = Math.max(hi[i], v[i]); } }); }); return [lo, hi]; }
  function meets(A, B) { var a = bounds(A), b = bounds(B); for (var i = 0; i < 3; i++) if (a[0][i] >= b[1][i] - EPS || a[1][i] <= b[0][i] + EPS) return false; return true; }
  // a part's shape as polygons; m turns a point of the part (in studs, from its middle) into the union's space
  function shape(kind, s, m) {
    var x = s[0] / 2, y = s[1] / 2, z = s[2] / 2, F = [], N = 20, i, j;
    if (kind === 'ball') { var r = Math.min(x, y, z), at = function (u, v) { var t = u * 2 * Math.PI / N, f = v * Math.PI / 10; return [r * Math.sin(f) * Math.cos(t), r * Math.cos(f), r * Math.sin(f) * Math.sin(t)]; }; for (i = 0; i < N; i++) for (j = 0; j < 10; j++) { var q = [at(i, j)]; if (j > 0) q.push(at(i + 1, j)); if (j < 9) q.push(at(i + 1, j + 1)); q.push(at(i, j + 1)); F.push(q); } }
    else if (kind === 'cyl') { var d = Math.min(y, z), A = [], B = [], pt = function (k, X) { var t = k * 2 * Math.PI / 24; return [X, d * Math.cos(t), d * Math.sin(t)]; }; for (i = 0; i < 24; i++) { A.push(pt(i, x)); B.unshift(pt(i, -x)); F.push([pt(i, -x), pt(i + 1, -x), pt(i + 1, x), pt(i, x)]); } F.push(A, B); }
    else if (kind === 'wedge') F = [[[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]], [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]], [[-x, -y, -z], [-x, y, z], [x, y, z], [x, -y, -z]], [[-x, -y, -z], [-x, -y, z], [-x, y, z]], [[x, -y, -z], [x, y, z], [x, -y, z]]];
    else if (kind === 'cwedge') { var T = [x, y, -z], a = [-x, -y, -z], b = [x, -y, -z], c = [x, -y, z], e = [-x, -y, z]; F = [[a, b, c, e], [a, T, b], [b, T, c], [c, T, e], [e, T, a]]; }
    else F = [[[x, -y, -z], [x, y, -z], [x, y, z], [x, -y, z]], [[-x, -y, z], [-x, y, z], [-x, y, -z], [-x, -y, -z]], [[-x, y, -z], [-x, y, z], [x, y, z], [x, y, -z]], [[-x, -y, z], [-x, -y, -z], [x, -y, -z], [x, -y, z]], [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]], [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]]];
    // corners go around so that the normal points out, whatever order they were written in
    var mid = [0, 0, 0]; if (kind === 'cwedge') mid = [x * .3, -y * .5, -z * .3]; if (kind === 'wedge') mid = [0, -y * .3, z * .3];
    return F.map(function (v) { var p = poly(v); if (!p) return null; if (dot(p.n, mid) > p.w) v = v.slice().reverse(); return poly(v.map(m)); }).filter(Boolean);
  }
  function mesh(list, size) { // -> { p, i } in a unit box around the middle, flat faces
    var P = [], I = [], f = function (v, k) { return Math.max(-.6, Math.min(.6, Math.round(v / size[k] * 1e4) / 1e4)); };
    list.forEach(function (p) { var at = P.length / 3; p.v.forEach(function (v) { P.push(f(v[0], 0), f(v[1], 1), f(v[2], 2)); }); for (var i = 1; i + 1 < p.v.length; i++) I.push(at, at + i, at + i + 1); });
    return { p: P, i: I };
  }
  G.EggCsg = { shape: shape, subtract: subtract, meets: meets, mesh: mesh, bounds: bounds };
  if (typeof module === 'object' && module.exports) module.exports = G.EggCsg;
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : globalThis);
