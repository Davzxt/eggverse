/* Eggverse terrain: a grid of voxels (cubes of r studs) with a material each, drawn and collided as boxes.
 * Stored in a Nest as settings.terrain = { r, o: [x, y, z] (corner), n: [nx, ny, nz], d: "code*count;..." }.
 * Voxel order: x fastest, then z, then y. Code 0 is air. Shared by the site and the game server. */
(function (root) {
  'use strict';
  // [name, color, flags]; flags: w = water (walk through, see-through), s = smooth top (no studs)
  var MATS = [null,
    ['Grass', '#4f9a3a'], ['Ground', '#7a5a3c'], ['Sand', '#e3cf8f'], ['Rock', '#7c7d80'], ['Water', '#2e86c8', 'w'],
    ['Snow', '#f2f4f7', 's'], ['Mud', '#5a4632'], ['Ice', '#a8d8f0', 's'], ['Slate', '#4d5258'], ['Concrete', '#9a9a96', 's'],
    ['Brick', '#a44a32'], ['Asphalt', '#3d3e42', 's'], ['Basalt', '#2f2f33'], ['Lava', '#e0561c', 'l'], ['Sandstone', '#c98f55'],
    ['Salt', '#ddd9d1', 's'], ['Limestone', '#cfc6a8'], ['Pavement', '#8e8e8a', 's'], ['LeafyGrass', '#5f9c3a'], ['Cobblestone', '#83827c'],
    ['WoodPlanks', '#9b6a3c'], ['Glacier', '#cdeefa', 's']];
  var ALIAS = { CrackedLava: 'Lava', Glacier: 'Glacier' };
  function codeOf(name) { name = ALIAS[name] || name; for (var i = 1; i < MATS.length; i++) if (MATS[i][0] === name) return i; return name === 'Air' ? 0 : 2; }
  var MAX_VOX = 16e6, MAX_SIDE = 2048;

  function decode(t) {
    var n = t.n[0] * t.n[1] * t.n[2]; if (!(n > 0) || n > MAX_VOX) throw new Error('bad terrain size');
    var v = new Uint8Array(n), at = 0, runs = String(t.d || '').split(';');
    for (var i = 0; i < runs.length; i++) {
      var s = runs[i]; if (!s) continue;
      var k = s.indexOf('*'), c = parseInt(k < 0 ? s : s.slice(0, k), 36), cnt = k < 0 ? 1 : parseInt(s.slice(k + 1), 36);
      if (!(c >= 0 && c < MATS.length) || !(cnt > 0) || at + cnt > n) throw new Error('bad terrain data');
      if (c) v.fill(c, at, at + cnt);
      at += cnt;
    }
    if (at !== n) throw new Error('bad terrain data');
    return v;
  }
  function encode(v) {
    var out = [], i = 0, n = v.length;
    while (i < n) { var c = v[i], j = i + 1; while (j < n && v[j] === c) j++; var cnt = j - i; out.push(c.toString(36) + (cnt > 1 ? '*' + cnt.toString(36) : '')); i = j; }
    return out.join(';');
  }
  // checks a terrain from a client; returns a clean copy or a reason
  function validate(t) {
    if (!t || typeof t !== 'object') return 'bad terrain';
    var r = t.r; if ([1, 2, 4, 8].indexOf(r) < 0) return 'Terrain voxels must be 1, 2, 4 or 8 studs';
    if (!Array.isArray(t.n) || t.n.length !== 3 || !t.n.every(function (x) { return Number.isInteger(x) && x > 0 && x <= MAX_SIDE; })) return 'Terrain is too big';
    if (t.n[0] * t.n[1] * t.n[2] > MAX_VOX) return 'Terrain is too big (16 million voxels max)';
    if (!Array.isArray(t.o) || t.o.length !== 3 || !t.o.every(function (x) { return typeof x === 'number' && isFinite(x) && Math.abs(x) <= 20000; })) return 'Terrain position is out of range';
    if (typeof t.d !== 'string' || t.d.length > 12e6 || !/^[0-9a-z*;]*$/.test(t.d)) return 'Terrain data is broken';
    try { decode(t); } catch (e) { return 'Terrain data is broken'; }
    return { r: r, o: t.o.slice(), n: t.n.slice(), d: t.d };
  }
  // greedy merge: runs along x, then equal runs stacked along z, into boxes (far fewer than voxels)
  function toBoxes(t, vox) {
    var v = vox || decode(t), nx = t.n[0], ny = t.n[1], nz = t.n[2], r = t.r, o = t.o, out = [];
    // what nobody can see, solid on its six sides, goes with its neighbour: far fewer boxes for a hill of many materials
    var w = v, hard = MATS.map(function (m) { return m && m[2] !== 'w' && m[2] !== 'l' ? 1 : 0; }), sx = 1, sz = nx, sy = nx * nz;
    if (ny > 2) { v = w.slice(); for (var q = 1; q < ny - 1; q++) for (var e = 1; e < nz - 1; e++) for (var a = 1, g = (q * nz + e) * nx + 1; a < nx - 1; a++, g++) if (hard[w[g]] && hard[w[g - sx]] && hard[w[g + sx]] && hard[w[g - sz]] && hard[w[g + sz]] && hard[w[g - sy]] && hard[w[g + sy]]) v[g] = hard[v[g - 1]] ? v[g - 1] : w[g]; }
    for (var y = 0; y < ny; y++) {
      var open = {}; // "x0,len,code" -> box still growing along z
      for (var z = 0; z < nz; z++) {
        var row = (y * nz + z) * nx, seen = {}, x = 0;
        while (x < nx) {
          var c = v[row + x]; if (!c) { x++; continue; }
          var x1 = x + 1; while (x1 < nx && v[row + x1] === c) x1++;
          var key = x + ',' + (x1 - x) + ',' + c, b = open[key];
          if (b && b._z === z - 1) { b.d += r; b._z = z; }
          else { b = { x: o[0] + x * r, y: o[1] + y * r, z: o[2] + z * r, w: (x1 - x) * r, h: r, d: r, mat: c, _z: z }; out.push(b); open[key] = b; }
          seen[key] = 1; x = x1;
        }
        for (var k in open) if (!seen[k]) delete open[k];
      }
    }
    // stack equal boxes of consecutive layers (solid ground becomes one tall box)
    var top = {}, res = [];
    out.forEach(function (b) {
      delete b._z;
      var key = b.x + ',' + b.z + ',' + b.w + ',' + b.d + ',' + b.mat, u = top[key];
      if (u && u.y + u.h === b.y) { u.h += b.h; return; }
      top[key] = b; res.push(b);
    });
    return res;
  }
  // the skin of the solid ground as triangles, for the physics: only faces that something can touch, joined along their rows
  function shell(t, vox) {
    var v = vox || decode(t), n = t.n, r = t.r, o = t.o, st = [1, n[0] * n[2], n[0]], P = [], I = [], hard = MATS.map(function (m) { return m && m[2] !== 'w' ? 1 : 0; });
    for (var ax = 0; ax < 3; ax++) for (var side = 0; side < 2; side++) {
      var a = ax === 0 ? 2 : 0, b = ax === 1 ? 2 : 1, c = [0, 0, 0]; // rows go along a
      for (c[ax] = 0; c[ax] < n[ax]; c[ax]++) { var edge = side ? c[ax] === n[ax] - 1 : c[ax] === 0, step = side ? st[ax] : -st[ax];
        for (c[b] = 0; c[b] < n[b]; c[b]++) { var from = -1;
          for (c[a] = 0; c[a] <= n[a]; c[a]++) {
            var on = false; if (c[a] < n[a]) { var i = c[0] + c[1] * st[1] + c[2] * st[2]; on = hard[v[i]] && (edge || !hard[v[i + step]]); }
            if (on && from < 0) from = c[a]; else if (!on && from >= 0) {
              var k = P.length / 3; [[from, 0], [c[a], 0], [c[a], 1], [from, 1]].forEach(function (q) { var p = [0, 0, 0]; p[ax] = c[ax] + side; p[a] = q[0]; p[b] = c[b] + q[1]; P.push(o[0] + p[0] * r, o[1] + p[1] * r, o[2] + p[2] * r); });
              var turn = (ax === 1) !== (side === 1); /* outward */ if (turn) I.push(k, k + 1, k + 2, k, k + 2, k + 3); else I.push(k, k + 2, k + 1, k, k + 3, k + 2); from = -1; }
          } } }
    }
    return { P: new Float32Array(P), I: new Uint32Array(I) };
  }
  // both, as js/physics.js wants them
  function ground(t) { var v = decode(t); return { boxes: toBoxes(t, v).filter(function (q) { return (MATS[q.mat] || [])[2] !== 'w'; }).map(function (q) { return [q.x, q.y, q.z, q.w, q.h, q.d]; }), shell: shell(t, v) }; }
  var api = { shell: shell, ground: ground, MATS: MATS, codeOf: codeOf, decode: decode, encode: encode, validate: validate, toBoxes: toBoxes, MAX_VOX: MAX_VOX };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.EggTerrain = api;
})(typeof self !== 'undefined' ? self : this);
