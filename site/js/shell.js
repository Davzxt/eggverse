/*
 * Shell Engine v0.2 — Eggverse's own retro 3D engine.
 * Original code. Flat-shaded low-poly boxes, studded plates, a painted sky.
 * Renders with WebGL1 (GLSL ES 1.00, no VAOs, no extensions needed) and
 * falls back to a Canvas 2D painter's renderer when WebGL is not available.
 */
(function (G) {
  'use strict';

  /* ---------------- math (column-major 4x4) ---------------- */
  var M = {
    id: function () { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; },
    mul: function (a, b) {
      var o = new Array(16);
      for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) {
        var s = 0; for (var k = 0; k < 4; k++) s += a[i + k * 4] * b[k + j * 4]; o[i + j * 4] = s;
      }
      return o;
    },
    T: function (x, y, z) { return [1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1]; },
    S: function (x, y, z) { return [x,0,0,0, 0,y,0,0, 0,0,z,0, 0,0,0,1]; },
    RX: function (a) { var c = Math.cos(a), s = Math.sin(a); return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]; },
    RY: function (a) { var c = Math.cos(a), s = Math.sin(a); return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]; },
    RZ: function (a) { var c = Math.cos(a), s = Math.sin(a); return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]; },
    chain: function () { var r = arguments[0]; for (var i = 1; i < arguments.length; i++) r = M.mul(r, arguments[i]); return r; },
    persp: function (f, a, n, far) { var t = 1 / Math.tan(f / 2); return [t/a,0,0,0, 0,t,0,0, 0,0,(far+n)/(n-far),-1, 0,0,2*far*n/(n-far),0]; },
    look: function (e, c, u) {
      var z = [e[0]-c[0], e[1]-c[1], e[2]-c[2]], l = Math.hypot(z[0], z[1], z[2]) || 1;
      z = [z[0]/l, z[1]/l, z[2]/l];
      var x = [u[1]*z[2]-u[2]*z[1], u[2]*z[0]-u[0]*z[2], u[0]*z[1]-u[1]*z[0]]; l = Math.hypot(x[0], x[1], x[2]) || 1;
      x = [x[0]/l, x[1]/l, x[2]/l];
      var y = [z[1]*x[2]-z[2]*x[1], z[2]*x[0]-z[0]*x[2], z[0]*x[1]-z[1]*x[0]];
      return [x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0,
        -(x[0]*e[0]+x[1]*e[1]+x[2]*e[2]), -(y[0]*e[0]+y[1]*e[1]+y[2]*e[2]), -(z[0]*e[0]+z[1]*e[1]+z[2]*e[2]), 1];
    },
    inv: function (a) {
      var a00=a[0],a01=a[1],a02=a[2],a03=a[3],a10=a[4],a11=a[5],a12=a[6],a13=a[7],a20=a[8],a21=a[9],a22=a[10],a23=a[11],a30=a[12],a31=a[13],a32=a[14],a33=a[15];
      var b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,b04=a01*a13-a03*a11,b05=a02*a13-a03*a12,
        b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
      var d = b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06; if (!d) return null; d = 1 / d;
      return [(a11*b11-a12*b10+a13*b09)*d,(a02*b10-a01*b11-a03*b09)*d,(a31*b05-a32*b04+a33*b03)*d,(a22*b04-a21*b05-a23*b03)*d,
        (a12*b08-a10*b11-a13*b07)*d,(a00*b11-a02*b08+a03*b07)*d,(a32*b02-a30*b05-a33*b01)*d,(a20*b05-a22*b02+a23*b01)*d,
        (a10*b10-a11*b08+a13*b06)*d,(a01*b08-a00*b10-a03*b06)*d,(a30*b04-a31*b02+a33*b00)*d,(a21*b02-a20*b04-a23*b00)*d,
        (a11*b07-a10*b09-a12*b06)*d,(a00*b09-a01*b07+a02*b06)*d,(a31*b01-a30*b03-a32*b00)*d,(a20*b03-a21*b01+a22*b00)*d];
    },
    xf: function (m, v) {
      var w = m[3]*v[0]+m[7]*v[1]+m[11]*v[2]+m[15];
      return [(m[0]*v[0]+m[4]*v[1]+m[8]*v[2]+m[12])/w, (m[1]*v[0]+m[5]*v[1]+m[9]*v[2]+m[13])/w, (m[2]*v[0]+m[6]*v[1]+m[10]*v[2]+m[14])/w, w];
    },
    pt: function (m, v) { // affine transform of a point
      return [m[0]*v[0]+m[4]*v[1]+m[8]*v[2]+m[12], m[1]*v[0]+m[5]*v[1]+m[9]*v[2]+m[13], m[2]*v[0]+m[6]*v[1]+m[10]*v[2]+m[14]];
    },
    norm: function (v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0]/l, v[1]/l, v[2]/l]; }
  };

  function hex(h) { h = h.replace('#', ''); if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2]; return [parseInt(h.slice(0,2),16)/255, parseInt(h.slice(2,4),16)/255, parseInt(h.slice(4,6),16)/255]; }
  function css(c, k) { k = k == null ? 1 : k; return 'rgb(' + Math.round(Math.min(1, c[0]*k)*255) + ',' + Math.round(Math.min(1, c[1]*k)*255) + ',' + Math.round(Math.min(1, c[2]*k)*255) + ')'; }

  /* ---------------- geometry (shared by both renderers) ---------------- */
  var FACES = [ // normal, u, v
    [[1,0,0],[0,0,-1],[0,1,0]], [[-1,0,0],[0,0,1],[0,1,0]], [[0,1,0],[1,0,0],[0,0,-1]],
    [[0,-1,0],[1,0,0],[0,0,1]], [[0,0,1],[1,0,0],[0,1,0]], [[0,0,-1],[-1,0,0],[0,1,0]]
  ];
  var QUAD = [[-1,-1],[1,-1],[1,1],[-1,1]];

  function geoCube() {
    var P = [], N = [], I = [];
    FACES.forEach(function (f, fi) {
      var n = f[0], u = f[1], v = f[2];
      QUAD.forEach(function (q) { P.push(n[0]*.5+u[0]*q[0]*.5+v[0]*q[1]*.5, n[1]*.5+u[1]*q[0]*.5+v[1]*q[1]*.5, n[2]*.5+u[2]*q[0]*.5+v[2]*q[1]*.5); N.push(n[0], n[1], n[2]); });
      var k = fi * 4; I.push(k, k+1, k+2, k, k+2, k+3);
    });
    return { P: P, N: N, I: I };
  }
  function geoRound(r) { // unit box with rounded edges (the Eggo's body)
    var P = [], N = [], I = [], g = [-.5, -.5 + r * .35, -.5 + r, .5 - r, .5 - r * .35, .5], k = .5 - r;
    FACES.forEach(function (f) {
      var n = f[0], u = f[1], v = f[2], at = P.length / 3;
      g.forEach(function (b) { g.forEach(function (a) {
        var p = [0, 1, 2].map(function (i) { return n[i] * .5 + u[i] * a + v[i] * b; }), c = p.map(function (x) { return Math.max(-k, Math.min(k, x)); });
        var d = M.norm([p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
        P.push(c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r); N.push(d[0], d[1], d[2]);
      }); });
      for (var j = 0; j < 5; j++) for (var i = 0; i < 5; i++) { var q = at + j * 6 + i; I.push(q, q + 1, q + 7, q, q + 7, q + 6); }
    });
    return { P: P, N: N, I: I };
  }
  function geoSphere(egg) {
    var P = [], N = [], I = [], R = 14, C = 20;
    for (var i = 0; i <= R; i++) {
      var t = i / R * Math.PI;
      for (var j = 0; j <= C; j++) {
        var p = j / C * Math.PI * 2;
        var x = Math.sin(t) * Math.sin(p) * .5, y = Math.cos(t) * .5, z = Math.sin(t) * Math.cos(p) * .5;
        if (egg) { var k = 1 - .16 * (y / .5); x *= k; z *= k; y *= y > 0 ? 1.18 : .92; }
        P.push(x, y, z); var n = M.norm(egg ? [x, y * .8, z] : [x, y, z]); N.push(n[0], n[1], n[2]);
      }
    }
    for (i = 0; i < R; i++) for (j = 0; j < C; j++) { var a = i * (C + 1) + j, b = a + C + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
    return { P: P, N: N, I: I };
  }
  function geoCyl(cone) {
    var P = [], N = [], I = [], S = 18, i, a, c, s;
    for (i = 0; i <= S; i++) {
      a = i / S * Math.PI * 2; c = Math.cos(a); s = Math.sin(a);
      var n = cone ? M.norm([s, .5, c]) : [s, 0, c];
      P.push(s * .5, -.5, c * .5); N.push(n[0], n[1], n[2]);
      P.push(cone ? 0 : s * .5, .5, cone ? 0 : c * .5); N.push(n[0], n[1], n[2]);
    }
    for (i = 0; i < S; i++) { var k = i * 2; I.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    var caps = cone ? [-.5] : [-.5, .5];
    caps.forEach(function (y) {
      var base = P.length / 3, ny = y > 0 ? 1 : -1;
      P.push(0, y, 0); N.push(0, ny, 0);
      for (var q = 0; q <= S; q++) { var aa = q / S * Math.PI * 2; P.push(Math.sin(aa) * .5, y, Math.cos(aa) * .5); N.push(0, ny, 0); }
      for (q = 0; q < S; q++) { if (ny > 0) I.push(base, base + q + 1, base + q + 2); else I.push(base, base + q + 2, base + q + 1); }
    });
    return { P: P, N: N, I: I };
  }
  function geoDisc() {
    var P = [0, 0, 0], N = [0, 1, 0], I = [], S = 20;
    for (var i = 0; i <= S; i++) { var a = i / S * Math.PI * 2; P.push(Math.sin(a) * .5, 0, Math.cos(a) * .5); N.push(0, 1, 0); }
    for (i = 0; i < S; i++) I.push(0, i + 1, i + 2);
    return { P: P, N: N, I: I };
  }
  function geoWedge() { // ramp: low at +z, high at -z, unit box
    var P = [], N = [], I = [];
    function tri(a, b, c, n) { var k = P.length / 3; [a, b, c].forEach(function (p) { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); }); I.push(k, k + 1, k + 2); }
    var A = [-.5,-.5,.5], B = [.5,-.5,.5], C = [.5,-.5,-.5], D = [-.5,-.5,-.5], E = [-.5,.5,-.5], F = [.5,.5,-.5];
    var sn = M.norm([0, 1, 1]);
    tri(A, B, F, sn); tri(A, F, E, sn); tri(D, C, B, [0,-1,0]); tri(D, B, A, [0,-1,0]);
    tri(C, D, E, [0,0,-1]); tri(C, E, F, [0,0,-1]); tri(B, C, F, [1,0,0]); tri(A, E, D, [-1,0,0]);
    return { P: P, N: N, I: I };
  }
  function geoCWedge() { // corner wedge: square base, peak above the (+x, -z) corner
    var P = [], N = [], I = [];
    function tri(a, b, c) {
      var u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      var n = M.norm([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]), k = P.length / 3;
      [a, b, c].forEach(function (p) { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); }); I.push(k, k + 1, k + 2);
    }
    var A = [-.5, -.5, .5], B = [.5, -.5, .5], C = [.5, -.5, -.5], D = [-.5, -.5, -.5], T = [.5, .5, -.5];
    tri(D, C, B); tri(D, B, A); tri(B, C, T); tri(C, D, T); tri(A, B, T); tri(D, A, T);
    return { P: P, N: N, I: I };
  }
  var GEO = { cube: geoCube(), body: geoRound(.07), sphere: geoSphere(false), egg: geoSphere(true), cyl: geoCyl(false), cone: geoCyl(true), disc: geoDisc(), wedge: geoWedge(), cwedge: geoCWedge() };

  /* parts with a shape or a rotation: b.shape (block, wedge, cwedge, ball, cyl), b.r (3x3 rotation, row by row)
     and b.s (real size). x, y, z, w, h, d stay the box around the part (used for picking and simple physics). */
  // is any part of the box lo..hi inside the view (clip space test on its 8 corners)?
  function boxVisible(VP, lo, hi) {
    if (!lo || lo[0] > hi[0]) return true;
    var out = [0, 0, 0, 0, 0, 0];
    for (var i = 0; i < 8; i++) {
      var x = i & 1 ? hi[0] : lo[0], y = i & 2 ? hi[1] : lo[1], z = i & 4 ? hi[2] : lo[2];
      var cx = VP[0] * x + VP[4] * y + VP[8] * z + VP[12], cy = VP[1] * x + VP[5] * y + VP[9] * z + VP[13], cz = VP[2] * x + VP[6] * y + VP[10] * z + VP[14], cw = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
      if (cx < -cw) out[0]++; if (cx > cw) out[1]++; if (cy < -cw) out[2]++; if (cy > cw) out[3]++; if (cz < -cw) out[4]++; if (cz > cw) out[5]++;
    }
    return out.indexOf(8) < 0;
  }
  /* meshes brought from the creator's own files (see tools/eggverse-mesh-export.lua): positions in a unit box
     around the middle, triangles as vertex indexes; normals are worked out here (smooth) */
  function addMesh(key, P, I, T) { // T: texture coordinates, two per vertex (optional)
    if (!key || GEO[key] && !GEO[key].user) return false;
    var nv = P.length / 3, N = new Array(P.length).fill(0);
    for (var i = 0; i + 2 < I.length; i += 3) {
      var a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      var ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      [a, b, c].forEach(function (k) { N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; });
    }
    for (i = 0; i < nv; i++) { var L = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; N[i * 3] /= L; N[i * 3 + 1] /= L; N[i * 3 + 2] /= L; }
    GEO[key] = { P: P, N: N, I: I, T: T && T.length === nv * 2 ? T : null, user: 1 };
    return true;
  }
  /* pictures on parts (Decal, Texture): the face's quad in the part's own unit box, with the picture's top left at 0,0 */
  var DECALGEO = {};
  function headDecal() { // a face on a round head: the front of the cylinder
    var P = [], T = [], N = [], I = []; for (var i = 0; i <= 12; i++) { var a = (i / 12 - .5) * 2.1, x = -Math.sin(a), z = -Math.cos(a); [[-.42, 1], [.42, 0]].forEach(function (q) { P.push(x * .506, q[0], z * .506); N.push(x, 0, z); T.push(i / 12, q[1]); }); if (i) { var k = i * 2 - 2; I.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } }
    var up = I.slice(); up.forEach(function (_, i) { if (i % 3 === 0) { var t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } }); return { P: P, N: N, T: T, I: up.concat(I) };
  }
  function decalGeo(face, shape, mesh) {
    if (mesh === 'mesh_head') return face === 5 ? DECALGEO.head || (DECALGEO.head = headDecal()) : null;
    var key = face + (shape || 'block'); if (DECALGEO[key] !== undefined) return DECALGEO[key];
    if (shape === 'ball' || shape === 'mesh' || shape === 'cwedge' || shape === 'ellip' || (shape === 'vcyl' && face !== 1 && face !== 4) || (shape === 'cyl' && face !== 0 && face !== 3) || (shape === 'wedge' && face === 5)) return (DECALGEO[key] = null);
    // outward normal, and the picture's up; its right side is -normal x up
    var n = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]][face], up = face === 1 || face === 4 ? [0, 0, -1] : [0, 1, 0];
    var ri = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]];
    var pts = [[0, 1], [1, 1], [1, 0], [0, 0]]; // u, v: bottom left, bottom right, top right, top left
    if (shape === 'cyl' || shape === 'vcyl') { pts = []; for (var k = 0; k < 24; k++) pts.push([.5 + .5 * Math.cos(k / 12 * Math.PI), .5 - .5 * Math.sin(k / 12 * Math.PI)]); }
    if (shape === 'wedge' && (face === 0 || face === 3)) pts = pts.filter(function (q) { return !(q[1] === 0 && ri[2] * (q[0] - .5) < 0); }); // no corner above the low end
    var P = [], T = [], N = [], I = [];
    pts.forEach(function (q) {
      var a = q[0] - .5, b = .5 - q[1], p = [0, 1, 2].map(function (i) { return n[i] * .5 + ri[i] * a + up[i] * b; }), nn = n;
      if (shape === 'wedge' && face === 1) { p[1] = p[2]; nn = [0, .7071, -.7071]; } // the ramp
      P.push(p[0], p[1], p[2]); N.push(nn[0], nn[1], nn[2]); T.push(q[0], q[1]);
    });
    for (k = 1; k < pts.length - 1; k++) I.push(0, k, k + 1);
    return (DECALGEO[key] = { P: P, N: N, T: T, I: I });
  }
  function decalSize(b, face) { var s = b.s || [b.w, b.h, b.d]; return face === 0 || face === 3 ? [s[2], s[1]] : face === 1 || face === 4 ? [s[0], s[2]] : [s[0], s[1]]; }
  function headMesh() { // the classic head: a cylinder with rounded edges, in a unit box
    var P = [], I = [], N = 20, prof = [[0, -.5], [.3, -.5], [.4, -.47], [.47, -.4], [.5, -.3], [.5, .3], [.47, .4], [.4, .47], [.3, .5], [0, .5]]; prof.forEach(function (q) { for (var i = 0; i < N; i++) { var a = i / N * 2 * Math.PI; P.push(Math.round(q[0] * Math.sin(a) * 1e4) / 1e4, q[1], Math.round(q[0] * Math.cos(a) * 1e4) / 1e4); } });
    for (var r = 0; r + 1 < prof.length; r++) for (var i = 0; i < N; i++) { var a = r * N + i, b = r * N + (i + 1) % N, c = a + N, d = b + N; if (r > 0) I.push(a, b, c); if (r + 2 < prof.length) I.push(b, d, c); else I.push(a, b, d); } return { p: P, i: I };
  }
  (function () { var h = headMesh(); addMesh('mesh_head', h.p, h.i); })();
  function hasMesh(key) { return !!(key && GEO[key] && GEO[key].user); }
  function shaped(b) { return !!((b.shape && b.shape !== 'block') || b.r); }
  function partMatrix(b) {
    var s = b.s || [b.w, b.h, b.d], r = b.r || [1, 0, 0, 0, 1, 0, 0, 0, 1];
    var R = [r[0], r[3], r[6], 0, r[1], r[4], r[7], 0, r[2], r[5], r[8], 0, 0, 0, 0, 1];
    var base = M.chain(M.T(b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2), R), v = b.v;
    if (v) return shapeMatrix(M.chain(base, M.T(v.o[0], v.o[1], v.o[2])), v.shape, v.s, v.mesh);
    return shapeMatrix(base, b.shape, s, b.mesh);
  }
  // a shape of size s in the space of base (also for tools held in the hand)
  function shapeMatrix(base, shape, s, key) {
    var mesh = 'cube', m, b = { shape: shape, mesh: key };
    if (shape === 'ellip') return { mesh: 'sphere', m: M.chain(base, M.S(s[0], s[1], s[2])) };
    if (shape === 'vcyl') return { mesh: 'cyl', m: M.chain(base, M.S(s[0], s[1], s[2])) };
    if (b.shape === 'ball') { var k = Math.min(s[0], s[1], s[2]); m = M.chain(base, M.S(k, k, k)); mesh = 'sphere'; }
    else if (b.shape === 'cyl') { var dd = Math.min(s[1], s[2]); m = M.chain(base, M.RZ(Math.PI / 2), M.S(dd, s[0], dd)); mesh = 'cyl'; }
    else if (b.shape === 'wedge') { m = M.chain(base, M.S(s[0], s[1], s[2]), M.RY(Math.PI)); mesh = 'wedge'; }
    else if (b.shape === 'cwedge') { m = M.chain(base, M.S(s[0], s[1], s[2])); mesh = 'cwedge'; }
    else { m = M.chain(base, M.S(s[0], s[1], s[2])); if (b.shape === 'mesh' && b.mesh && GEO[b.mesh] && GEO[b.mesh].user) mesh = b.mesh; }
    return { m: m, mesh: mesh };
  }
  function partTris(b) { // world-space triangles of a shaped part: [{p: [a, b, c], n}]
    var pm = partMatrix(b), g = GEO[pm.mesh], out = [], inv = M.inv(pm.m) || M.id();
    function nrm(n) { return M.norm([inv[0] * n[0] + inv[1] * n[1] + inv[2] * n[2], inv[4] * n[0] + inv[5] * n[1] + inv[6] * n[2], inv[8] * n[0] + inv[9] * n[1] + inv[10] * n[2]]); }
    for (var i = 0; i < g.I.length; i += 3) {
      var ia = g.I[i], ib = g.I[i + 1], ic = g.I[i + 2];
      var pa = M.pt(pm.m, [g.P[ia * 3], g.P[ia * 3 + 1], g.P[ia * 3 + 2]]), pb = M.pt(pm.m, [g.P[ib * 3], g.P[ib * 3 + 1], g.P[ib * 3 + 2]]), pc = M.pt(pm.m, [g.P[ic * 3], g.P[ic * 3 + 1], g.P[ic * 3 + 2]]);
      out.push({ p: [pa, pb, pc], n: [nrm([g.N[ia * 3], g.N[ia * 3 + 1], g.N[ia * 3 + 2]]), nrm([g.N[ib * 3], g.N[ib * 3 + 1], g.N[ib * 3 + 2]]), nrm([g.N[ic * 3], g.N[ic * 3 + 1], g.N[ic * 3 + 2]])] });
    }
    return out;
  }

  /* ---------------- procedural textures ---------------- */
  function studCanvas() {
    var c = document.createElement('canvas'); c.width = c.height = 64; var x = c.getContext('2d');
    x.fillStyle = 'rgb(128,128,128)'; x.fillRect(0, 0, 64, 64);
    x.fillStyle = 'rgb(118,118,118)'; x.fillRect(0, 0, 64, 1); x.fillRect(0, 0, 1, 64);
    x.fillStyle = 'rgb(136,136,136)'; x.fillRect(0, 63, 64, 1); x.fillRect(63, 0, 1, 64);
    x.beginPath(); x.arc(34.5, 34.5, 18, 0, 7); x.fillStyle = 'rgb(92,92,92)'; x.fill();
    var g = x.createRadialGradient(26, 26, 2, 32, 32, 19);
    g.addColorStop(0, 'rgb(170,170,170)'); g.addColorStop(.75, 'rgb(138,138,138)'); g.addColorStop(1, 'rgb(120,120,120)');
    x.beginPath(); x.arc(32, 32, 17, 0, 7); x.fillStyle = g; x.fill();
    x.beginPath(); x.arc(32, 32, 17, 0, 7); x.lineWidth = 1.5; x.strokeStyle = 'rgb(108,108,108)'; x.stroke();
    x.beginPath(); x.arc(32, 32, 13, 3.6, 5.2); x.lineWidth = 2; x.strokeStyle = 'rgba(200,200,200,.6)'; x.stroke();
    return c;
  }
  function noiseCanvas() {
    var S = 128, c = document.createElement('canvas'); c.width = c.height = S; var x = c.getContext('2d');
    var img = x.createImageData(S, S), acc = new Float32Array(S * S), seed = 1337;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    [[4, .5], [8, .25], [16, .15], [32, .1]].forEach(function (o) {
      var n = o[0], g = []; for (var i = 0; i < n * n; i++) g.push(rnd());
      for (var y = 0; y < S; y++) for (var xx = 0; xx < S; xx++) {
        var fx = xx / S * n, fy = y / S * n, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
        tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        var a = g[(iy % n) * n + ix % n], b = g[(iy % n) * n + (ix + 1) % n], cc = g[((iy + 1) % n) * n + ix % n], d = g[((iy + 1) % n) * n + (ix + 1) % n];
        acc[y * S + xx] += o[1] * ((a * (1 - tx) + b * tx) * (1 - ty) + (cc * (1 - tx) + d * tx) * ty);
      }
    });
    var lo = 1e9, hi = -1e9; for (var j = 0; j < S * S; j++) { if (acc[j] < lo) lo = acc[j]; if (acc[j] > hi) hi = acc[j]; }
    for (var i = 0; i < S * S; i++) { var v = Math.max(0, Math.min(255, (acc[i] - lo) / (hi - lo) * 255)); img.data[i*4] = img.data[i*4+1] = img.data[i*4+2] = v; img.data[i*4+3] = 255; }
    x.putImageData(img, 0, 0); return c;
  }

  var DEFAULT_SKY = { top: hex('#3f7fd6'), horizon: hex('#cfe6fb'), cloud: .55, cloudColor: [1, 1, 1], sun: M.norm([.45, .8, .35]), fogNear: 250, fogFar: 1200, ambient: .55, ground: hex('#9cc7ef') };

  /* ================= WebGL1 renderer ================= */
  function GLRenderer(canvas, opts) {
    var gl = null;
    var attrs = { antialias: !opts.lowPower, alpha: false, preserveDrawingBuffer: !!opts.preserve, powerPreference: 'default' };
    try { gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs); } catch (e) { gl = null; }
    if (!gl) return null;
    var self = this; this.gl = gl; this.mode = 'webgl';
    var UINT = !!gl.getExtension('OES_element_index_uint');

    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
    function prog(vs, fs, attrs) {
      var p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      attrs.forEach(function (a, i) { gl.bindAttribLocation(p, i, a); }); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (var i = 0; i < n; i++) { var info = gl.getActiveUniform(p, i); u[info.name.replace('[0]', '')] = gl.getUniformLocation(p, info.name); }
      return { p: p, u: u };
    }
    var PREC = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';

    var MAIN = prog(
      'attribute vec3 aP;attribute vec3 aN;attribute vec3 aC;attribute float aS;\n' +
      'uniform mat4 uVP,uM;uniform vec3 uEye;uniform vec2 uFog;\n' +
      'varying vec3 vN,vC,vW,vL;varying float vS,vF;\n' +
      'void main(){vec4 w=uM*vec4(aP,1.0);vW=w.xyz;vN=mat3(uM[0].xyz,uM[1].xyz,uM[2].xyz)*aN;vC=aC;vS=aS;vL=aP;\n' +
      'float d=length(w.xyz-uEye);vF=clamp((d-uFog.x)/(uFog.y-uFog.x),0.0,1.0);gl_Position=uVP*w;}',
      PREC +
      'uniform vec3 uTint,uSun,uFogC,uEye,uPatC;uniform float uAmb,uMode,uPat,uFace,uTime,uAlpha,uSpec,uGlow;\n' +
      'uniform sampler2D uStud,uNoise,uShMap;uniform mat4 uLVP;uniform float uShOn,uMat;\n' +
      'uniform vec4 uLP[8],uLD[8];uniform vec3 uLC[8];uniform float uLN;vec3 lamps(vec3 w,vec3 n){vec3 s=vec3(0.0);for(int i=0;i<8;i++){if(float(i)>=uLN)break;vec3 d=uLP[i].xyz-w;float l=length(d);if(l>=uLP[i].w)continue;d/=max(l,0.001);float a=1.0-l/uLP[i].w;a*=a;if(uLD[i].w>-1.5)a*=smoothstep(uLD[i].w,uLD[i].w+0.12,dot(-d,uLD[i].xyz));s+=uLC[i]*a*(0.25+0.75*max(dot(n,d),0.0));}return s;}\n' +
      'float unpk(vec4 v){return dot(v,vec4(1.0,1.0/255.0,1.0/65025.0,1.0/16581375.0));}\n' +
      // how much sun reaches a point: 9 samples of the sun's depth map, faded out at the edge of the covered area
      'float lit(vec3 w,vec3 n){if(uShOn<0.5)return 1.0;vec4 q=uLVP*vec4(w+n*0.22,1.0);vec3 s=q.xyz*0.5+0.5;float z=s.z-0.0012,a=0.0;\n' +
      ' vec2 e=abs(q.xy);float edge=smoothstep(0.8,0.98,max(e.x,e.y));if(edge>=1.0||s.z>1.0)return 1.0;\n' +
      ' for(int i=-1;i<2;i++)for(int j=-1;j<2;j++)a+=step(z,unpk(texture2D(uShMap,s.xy+vec2(float(i),float(j))*0.0014)));\n' +
      ' return mix(a/9.0,1.0,edge);}\n' +
      'varying vec3 vN,vC,vW,vL;varying float vS,vF;\n' +
      'float ell(vec2 p,vec2 c,vec2 r){vec2 d=(p-c)/r;return dot(d,d);}\n' +
      'void main(){vec3 n=normalize(vN);vec3 c=vC*uTint;\n' +
      ' if(vS>2.5&&vS<3.5){float k=texture2D(uNoise,vW.xz*0.031+vec2(uTime*0.021,uTime*0.013)).r;float k2=texture2D(uNoise,vW.xz*0.077-vec2(uTime*0.034,0.0)).r;\n' +
      '  vec3 lv=mix(vec3(0.78,0.10,0.02),vec3(1.0,0.78,0.12),smoothstep(0.42,0.82,k*0.65+k2*0.55));gl_FragColor=vec4(mix(lv,uFogC,vF*0.5),1.0);return;}\n' +
      ' if(vS>3.5){vec3 an=abs(n);vec2 q=an.y>an.x&&an.y>an.z?vW.xz:(an.x>an.z?vW.zy:vW.xy);float nz=texture2D(uNoise,q*0.11).r;\n' +
      '  if(vS<4.5){float g=texture2D(uNoise,vec2(q.x*0.045,q.y*0.6)).r;c*=0.87+0.24*g;}\n' + // wood grain
      '  else if(vS<5.5){float g=texture2D(uNoise,vec2(q.x*0.045,q.y*0.6)).r;c*=0.8+0.36*g;float e=abs(fract(q.y*0.5)-0.5);c*=1.0-0.45*smoothstep(0.46,0.49,e);}\n' + // planks
      '  else if(vS<6.5){vec2 k=vec2(q.x*0.5,q.y);k.x+=0.5*mod(floor(k.y),2.0);vec2 f=abs(fract(k)-0.5);float m=max(smoothstep(0.46,0.48,f.x),smoothstep(0.42,0.46,f.y));c=mix(c*(0.86+0.24*nz),c*0.45+0.28,m);}\n' + // brick
      '  else if(vS<7.5){float g=texture2D(uNoise,q*0.37).r;c*=0.7+0.34*nz+0.26*g;}\n' + // stone
      '  else if(vS<8.5){float g=texture2D(uNoise,q*0.83).r;c*=0.84+0.3*g;}\n' + // grass, sand, fabric
      '  else if(vS<9.5){vec2 f=abs(fract(q)-0.5);c*=0.92+0.16*smoothstep(0.2,0.1,abs(f.x-f.y))*step(f.x+f.y,0.6);}\n' + // metal plate
      '  else{gl_FragColor=vec4(mix(min(c*1.12+0.05,1.0),uFogC,vF),uAlpha);return;}}\n' + // neon: full bright
      ' else if(vS>1.5){vec2 g=abs(fract(vW.xz*0.25)-0.5);float e=min(g.x,g.y);c*=0.86+0.14*smoothstep(0.0,0.03,e);}\n' +
      ' else if(vS>0.5){c*=mix(1.0,texture2D(uStud,vW.xz).r*2.0,0.75);}\n' +
      ' else if(uMat>0.5){c*=0.965+0.07*texture2D(uNoise,vW.xz*0.23+vW.y*vec2(0.19,0.27)).r;}\n' +
      ' if(uMode>0.5){vec3 p=normalize(vL);\n' +
      '  if(uPat>0.5&&uPat<1.5){float s=texture2D(uNoise,p.xy*1.7+p.zx*0.9).r;if(s>0.6)c*=0.78;}\n' +
      '  else if(uPat>1.5&&uPat<2.5){if(fract(p.y*3.2+0.25)<0.42)c=uPatC;}\n' +
      '  else if(uPat>2.5&&uPat<3.5){c=mix(c,uPatC,smoothstep(0.2,0.9,p.y+0.4));}\n' +
      '  else if(uPat>3.5&&uPat<4.5){vec2 q=vec2(atan(p.x,p.z)*1.6,p.y*4.0);vec2 f=fract(q)-0.5;if(dot(f,f)<0.07)c=uPatC;}\n' +
      '  else if(uPat>4.5&&uPat<5.5){float z=abs(fract(atan(p.x,p.z)*1.27)-0.5)*0.5;if(abs(p.y-0.12-z)<0.05)c=uPatC;}\n' +
      '  else if(uPat>5.5&&uPat<6.5){float h=p.y*2.2+uTime*0.2;c=0.55+0.45*cos(6.2831*(vec3(h)+vec3(0.0,0.33,0.67)));}\n' +
      '  else if(uPat>6.5&&uPat<7.5){vec2 q=vec2(atan(p.x,p.z)*1.3,p.y*3.0);float s=texture2D(uNoise,q*0.31).r;if(s>0.55)c=uPatC;}\n' +
      '  if(p.z>0.25&&uFace>-0.5){vec2 q=p.xy;vec3 ink=vec3(0.08);\n' +
      '   if(uFace<0.5){if(ell(q,vec2(-0.24,0.14),vec2(0.07,0.11))<1.0||ell(q,vec2(0.24,0.14),vec2(0.07,0.11))<1.0)c=ink;float r=length(q-vec2(0.0,0.08));if(abs(r-0.3)<0.03&&q.y<-0.05&&abs(q.x)<0.24)c=ink;}\n' +
      '   else if(uFace<1.5){if(ell(q,vec2(-0.24,0.16),vec2(0.07,0.1))<1.0||ell(q,vec2(0.24,0.16),vec2(0.07,0.1))<1.0)c=ink;if(ell(q,vec2(0.0,-0.14),vec2(0.24,0.13))<1.0&&q.y<-0.12)c=vec3(0.55,0.08,0.1);}\n' +
      '   else if(uFace<2.5){if(q.y>0.07&&q.y<0.24&&abs(q.x)<0.42&&(abs(q.x)>0.05||q.y>0.18))c=vec3(0.05);float r=length(q-vec2(0.04,0.02));if(abs(r-0.26)<0.028&&q.y<-0.08&&q.x>-0.1&&q.x<0.24)c=ink;}\n' +
      '   else if(uFace<3.5){if(abs(q.y-0.14)<0.022&&abs(abs(q.x)-0.24)<0.09)c=ink;if(ell(q,vec2(0.0,-0.14),vec2(0.06,0.06))<1.0)c=ink;}\n' +
      '   else if(uFace<4.5){vec2 a=q-vec2(-0.24,0.15),b=q-vec2(0.24,0.15);if((abs(a.x+a.y)<0.03||abs(a.x-a.y)<0.03)&&length(a)<0.1)c=ink;if((abs(b.x+b.y)<0.03||abs(b.x-b.y)<0.03)&&length(b)<0.1)c=ink;float r=length(q-vec2(0.0,-0.28));if(abs(r-0.15)<0.03&&q.y>-0.2)c=ink;}\n' +
      '   else{vec2 a=abs(q-vec2(-0.24,0.15)),b=abs(q-vec2(0.24,0.15));vec3 gold=vec3(1.0,0.78,0.1);if((a.x<0.025&&a.y<0.13)||(a.y<0.025&&a.x<0.11)||(a.x+a.y<0.075))c=gold;if((b.x<0.025&&b.y<0.13)||(b.y<0.025&&b.x<0.11)||(b.x+b.y<0.075))c=gold;float r=length(q-vec2(0.0,0.08));if(abs(r-0.3)<0.03&&q.y<-0.05&&abs(q.x)<0.24)c=ink;}\n' +
      '   if(ell(q,vec2(-0.36,-0.04),vec2(0.08,0.05))<1.0||ell(q,vec2(0.36,-0.04),vec2(0.08,0.05))<1.0)c=mix(c,vec3(1.0,0.5,0.5),0.35);}\n' +
      ' }\n' +
      ' float dl=max(dot(n,uSun),0.0);if(dl>0.0)dl*=lit(vW,n);\n' +
      ' float l=uAmb+(1.0-uAmb)*dl*0.95+0.06*n.y;\n' +
      ' vec3 col=c*l;\n' +
      ' if(uSpec>0.0){vec3 v=normalize(uEye-vW);vec3 h=normalize(v+uSun);col+=uSpec*pow(max(dot(n,h),0.0),24.0)*step(0.001,dl);col+=uSpec*0.25*c*(1.0-max(dot(n,v),0.0));}\n' +
      ' if(uLN>0.5)col+=c*lamps(vW,n);\n' +
      ' col+=c*uGlow;\n' +
      ' gl_FragColor=vec4(mix(col,uFogC,vF),uAlpha);}',
      ['aP', 'aN', 'aC', 'aS']);

    var SKY = prog(
      'attribute vec2 aP;varying vec2 v;void main(){v=aP;gl_Position=vec4(aP,0.9999,1.0);}',
      PREC +
      'varying vec2 v;uniform mat4 uInv;uniform vec3 uEye,uTop,uHor,uGround,uCloudC,uSun;uniform float uCloud,uTime;uniform sampler2D uNoise,uBox;uniform float uBoxOn;\n' +
      'vec3 box(vec3 d){vec3 a=abs(d);vec2 q;float k;if(a.y>=a.x&&a.y>=a.z){k=d.y>0.0?2.0:5.0;q=d.y>0.0?vec2(-d.z,-d.x)/a.y:vec2(-d.z,d.x)/a.y;}else if(a.z>=a.x){k=d.z<0.0?0.0:3.0;q=d.z<0.0?vec2(d.x,-d.y)/a.z:vec2(-d.x,-d.y)/a.z;}else{k=d.x>0.0?1.0:4.0;q=d.x>0.0?vec2(d.z,-d.y)/a.x:vec2(-d.z,-d.y)/a.x;}\n' +
      ' q=clamp(q*0.5+0.5,0.004,0.996);return texture2D(uBox,vec2((mod(k,3.0)+q.x)/3.0,(floor(k/3.0)+q.y)/2.0)).rgb;}\n' +
      'void main(){vec4 a=uInv*vec4(v,1.0,1.0);vec3 d=normalize(a.xyz/a.w-uEye);if(uBoxOn>0.5){gl_FragColor=vec4(box(d),1.0);return;}\n' +
      ' float t=clamp(d.y,0.0,1.0);vec3 c=mix(uHor,uTop,pow(t,0.55));\n' +
      ' if(d.y<0.0)c=mix(uHor,uGround,clamp(-d.y*3.0,0.0,1.0));\n' +
      ' float s=max(dot(d,uSun),0.0);c+=vec3(1.0,0.95,0.8)*(pow(s,400.0)*1.2+pow(s,12.0)*0.18);\n' +
      ' if(d.y>0.02&&uCloud>0.0){vec2 uv=d.xz/(d.y+0.18)*0.07+vec2(uTime*0.004,uTime*0.0015);\n' +
      '  float k=texture2D(uNoise,uv).r*0.62+texture2D(uNoise,uv*2.7+0.3).r*0.3+texture2D(uNoise,uv*6.1).r*0.12;\n' +
      '  float m=smoothstep(0.4-uCloud*0.14,0.5-uCloud*0.1,k)*smoothstep(0.02,0.2,d.y);\n' +
      '  float sh=texture2D(uNoise,uv+vec2(0.012,0.02)).r;vec3 cc=uCloudC*(0.86+0.2*smoothstep(0.35,0.6,k)-0.14*smoothstep(0.3,0.6,sh));\n' +
      '  c=mix(c,cc,m*0.95);}\n' +
      ' gl_FragColor=vec4(c,1.0);}',
      ['aP']);

    // the sun's depth map (soft shadows). Off until the game turns it on: engine.shadows = true
    var SHN = 1024, SHR = 90, SHD = 200, shFb = null, shTex = null, LVP = M.id();
    var DEPTH = prog('attribute vec3 aP;uniform mat4 uLVP,uM;varying float vZ;void main(){vec4 p=uLVP*uM*vec4(aP,1.0);vZ=p.z*0.5+0.5;gl_Position=p;}',
      PREC + 'varying float vZ;void main(){vec4 e=fract(min(vZ,0.99999)*vec4(1.0,255.0,65025.0,16581375.0));gl_FragColor=e-e.yzww*vec4(1.0/255.0,1.0/255.0,1.0/255.0,0.0);}', ['aP']);
    // pictures: decals, tiled textures and textured meshes
    var PIC = prog('attribute vec3 aP;attribute vec3 aN;attribute vec2 aT;uniform mat4 uVP,uM;uniform vec3 uEye;uniform vec2 uFog;uniform vec4 uTile;varying vec2 vT;varying vec3 vN,vW;varying float vF;\n' +
      'void main(){vec4 w=uM*vec4(aP,1.0);vW=w.xyz;vT=aT*uTile.xy+uTile.zw;vec3 a=uM[0].xyz,b=uM[1].xyz,c=uM[2].xyz;vN=a*aN.x/dot(a,a)+b*aN.y/dot(b,b)+c*aN.z/dot(c,c);\n' +
      ' vF=clamp((length(w.xyz-uEye)-uFog.x)/(uFog.y-uFog.x),0.0,1.0);gl_Position=uVP*w;}',
      PREC + 'uniform sampler2D uTex;uniform vec3 uTint,uSun,uFogC;uniform float uAmb,uAlpha,uClip;varying vec2 vT;varying vec3 vN,vW;varying float vF;uniform float uLit;\n' +
      'uniform vec4 uLP[8],uLD[8];uniform vec3 uLC[8];uniform float uLN;vec3 lamps(vec3 w,vec3 n){vec3 s=vec3(0.0);for(int i=0;i<8;i++){if(float(i)>=uLN)break;vec3 d=uLP[i].xyz-w;float l=length(d);if(l>=uLP[i].w)continue;d/=max(l,0.001);float a=1.0-l/uLP[i].w;a*=a;if(uLD[i].w>-1.5)a*=smoothstep(uLD[i].w,uLD[i].w+0.12,dot(-d,uLD[i].xyz));s+=uLC[i]*a*(0.25+0.75*max(dot(n,d),0.0));}return s;}\n' +
      'void main(){if(uClip>0.5&&(vT.x<0.0||vT.y<0.0||vT.x>1.0||vT.y>1.0))discard;vec4 t=texture2D(uTex,vT);vec3 n=normalize(vN);vec3 l=vec3(uAmb+(1.0-uAmb)*max(dot(n,uSun),0.0)*0.95+0.06*n.y);if(uLN>0.5)l+=lamps(vW,n);l=mix(vec3(1.0),l,uLit);\n' +
      ' float a=t.a*uAlpha;if(a<0.02)discard;gl_FragColor=vec4(mix(t.rgb*uTint*l,uFogC,vF),a);}', ['aP', 'aN', 'aT']);
    // particles, beams and trails: quads made by js/fx.js for every frame
    var SPR = prog('attribute vec3 aP;attribute vec2 aT;attribute vec4 aC;uniform mat4 uVP;uniform vec3 uEye;uniform vec2 uFog;varying vec2 vT;varying vec4 vC;varying float vF;void main(){vT=aT;vC=aC;vF=clamp((length(aP-uEye)-uFog.x)/(uFog.y-uFog.x),0.0,1.0);gl_Position=uVP*vec4(aP,1.0);}',
      PREC + 'uniform sampler2D uTex;varying vec2 vT;varying vec4 vC;varying float vF;void main(){vec4 t=texture2D(uTex,vT)*vC;t.a*=1.0-vF;if(t.a<0.01)discard;gl_FragColor=t;}', ['aP', 'aT', 'aC']);
    var sprBuf = gl.createBuffer(), sprIdx = null, dot = null, white = null;
    function soft() { var c = document.createElement('canvas'); c.width = c.height = 64; var x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 1, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.4, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return tex(c, true); }
    this.sprites = []; // { url, plain, add, v: Float32Array (x y z u v r g b a for each corner), n: quads }
    this.lamps = []; // { p, r, c, d, cos }
    function drawSprites() {
      var on = false;
      self.sprites.forEach(function (s) {
        if (!s.n) return; var t = s.url ? pic(s.url) : s.plain ? (white || (white = tex((function () { var c = document.createElement('canvas'); c.width = c.height = 1; var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1, 1); return c; })(), false))) : (dot || (dot = soft())); if (!t) return;
        if (!on) {
          on = true; gl.useProgram(SPR.p); gl.uniformMatrix4fv(SPR.u.uVP, false, VP); gl.uniform3fv(SPR.u.uEye, EYE); gl.uniform2f(SPR.u.uFog, sky.fogNear, sky.fogFar); gl.uniform1i(SPR.u.uTex, 0); gl.activeTexture(gl.TEXTURE0);
          gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2); gl.disableVertexAttribArray(3); gl.enable(gl.BLEND); gl.depthMask(false); gl.disable(gl.CULL_FACE);
          if (!sprIdx) { var ix = []; for (var i = 0; i < 4000; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); sprIdx = ibuf(ix); }
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sprIdx); gl.bindBuffer(gl.ARRAY_BUFFER, sprBuf);
        }
        gl.bindTexture(gl.TEXTURE_2D, t); gl.blendFunc(gl.SRC_ALPHA, s.add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
        gl.bufferData(gl.ARRAY_BUFFER, s.v.subarray(0, s.n * 36), gl.DYNAMIC_DRAW);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 36, 12); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 20);
        gl.drawElements(gl.TRIANGLES, s.n * 6, gl.UNSIGNED_SHORT, 0);
      });
      if (on) { gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.CULL_FACE); }
    }
    // the eight lamps that matter most here
    var LP = new Float32Array(32), LD = new Float32Array(32), LC = new Float32Array(24), LN = 0;
    function pickLamps(at) {
      var l = self.lamps; if (l.length > 8) l = l.slice().sort(function (a, b) { return Math.hypot(a.p[0] - at[0], a.p[1] - at[1], a.p[2] - at[2]) - a.r - Math.hypot(b.p[0] - at[0], b.p[1] - at[1], b.p[2] - at[2]) + b.r; }).slice(0, 8);
      LN = l.length; l.forEach(function (q, i) { LP.set([q.p[0], q.p[1], q.p[2], q.r], i * 4); LC.set(q.c, i * 3); LD.set(q.d ? [q.d[0], q.d[1], q.d[2], q.cos] : [0, 0, 0, -2], i * 4); });
    }
    function setLamps(u) { gl.uniform1f(u.uLN, LN); if (LN) { gl.uniform4fv(u.uLP, LP); gl.uniform4fv(u.uLD, LD); gl.uniform3fv(u.uLC, LC); } }
    function screenTex(q) { // a SurfaceGui: its canvas as a texture
      if (!q.tx) { q.tx = gl.createTexture(); q.dirty = true; } if (!q.dirty) return q.tx; q.dirty = false;
      gl.bindTexture(gl.TEXTURE_2D, q.tx); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, q.cv);
      [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p[0], p[1]); }); return q.tx;
    }
    // a game's own sky: six pictures (front, right, up, back, left, down) side by side in one texture
    this.skybox = null; var boxes6 = {};
    function boxTex(l) {
      var key = l.join('|'), t = boxes6[key]; if (t) return t.tex; t = boxes6[key] = { tex: null, left: 6 }; var c = document.createElement('canvas'); c.width = 1536; c.height = 1024; var x = c.getContext('2d');
      l.forEach(function (u, i) { var im = new Image(); im.crossOrigin = 'anonymous'; im.onload = function () { x.drawImage(im, i % 3 * 512, Math.floor(i / 3) * 512, 512, 512); if (!--t.left) { t.tex = tex(c, false); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); } }; im.src = u; }); return null;
    }
    this.freeScreen = function (q) { if (q.tx) { gl.deleteTexture(q.tx); q.tx = null; } };
    this.shadows = false;
    function shadowTarget() {
      shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, shTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SHN, SHN, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p[0], p[1]); });
      var rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SHN, SHN);
      shFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shFb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shTex, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) self.shadows = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    function shadowPass(at, list) {
      if (!shFb) shadowTarget();
      if (!self.shadows) return;
      var s = M.norm(sky.sun), V = M.look([at[0] + s[0] * SHD, at[1] + s[1] * SHD, at[2] + s[2] * SHD], at, [0, 1, 0]);
      // move in whole texels, so shadow edges do not shimmer while the camera follows the Eggo
      var t = 2 * SHR / SHN; V[12] = Math.round(V[12] / t) * t; V[13] = Math.round(V[13] / t) * t;
      LVP = M.mul([1 / SHR, 0, 0, 0, 0, 1 / SHR, 0, 0, 0, 0, -1 / SHD, 0, 0, 0, -1, 1], V);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shFb); gl.viewport(0, 0, SHN, SHN); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.useProgram(DEPTH.p);
      gl.enableVertexAttribArray(0); [1, 2, 3].forEach(function (i) { gl.disableVertexAttribArray(i); });
      gl.uniformMatrix4fv(DEPTH.u.uLVP, false, LVP); gl.uniformMatrix4fv(DEPTH.u.uM, false, M.id());
      chunks.forEach(function (c) {
        if (!boxVisible(LVP, c.lo, c.hi)) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, c.vb); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, c.ib); gl.drawElements(gl.TRIANGLES, c.n, UINT ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
      });
      list.forEach(function (it) {
        if (it.alpha != null && it.alpha < 1) return;
        var m = meshOf(it.mesh); gl.bindBuffer(gl.ARRAY_BUFFER, m.pb); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib); gl.uniformMatrix4fv(DEPTH.u.uM, false, it.m); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // textures
    function tex(cv, mip) {
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (mip) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
      else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      var af = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      if (af && mip) gl.texParameterf(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(af.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      return t;
    }
    var studTex = tex(studCanvas(), true), noiseTex = tex(noiseCanvas(), true);

    function vbuf(data) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data instanceof Float32Array ? data : new Float32Array(data), gl.STATIC_DRAW); return b; }
    function ibuf(data, u32) { var b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, u32 ? new Uint32Array(data) : new Uint16Array(data), gl.STATIC_DRAW); return b; }
    var meshes = {};
    Object.keys(GEO).forEach(function (k) { var g = GEO[k]; meshes[k] = { pb: vbuf(g.P), nb: vbuf(g.N), ib: ibuf(g.I), n: g.I.length }; });
    function meshOf(k) { return meshes[k] || (GEO[k] ? (meshes[k] = { pb: vbuf(GEO[k].P), nb: vbuf(GEO[k].N), ib: ibuf(GEO[k].I), n: GEO[k].I.length }) : meshes.cube); }
    var pics = {}, picGeo = {};
    // an uploaded picture as a texture: scaled to a power of two, so it can repeat and have smaller versions for far away
    function pic(url) {
      var t = pics[url]; if (t) return t.tex;
      t = pics[url] = { tex: null }; var im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = function () {
        try {
          var up = function (v) { var k = 1; while (k < v && k < 1024) k *= 2; return k; }, c = document.createElement('canvas'); c.width = up(im.naturalWidth || 1); c.height = up(im.naturalHeight || 1);
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); t.tex = tex(c, true);
        } catch (e) { t.bad = 1; }
      };
      im.onerror = function () { t.bad = 1; }; im.src = url; return null;
    }
    function picBuf(key, g) { return picGeo[key] || (picGeo[key] = { p: vbuf(g.P), nb: vbuf(g.N), t: vbuf(g.T), i: ibuf(g.I), n: g.I.length }); }
    this.pictures = []; // { b: part, face, url, c, alpha, tile: [studs, studs, offset, offset] } or { b, mesh: 1, url }
    function drawPictures() {
      var list = self.pictures; if (!list.length) return;
      var on = false, u = PIC.u, cache = null, bound = null;
      for (var i = 0; i < list.length; i++) {
        var q = list[i], b = q.b; if (!b || b.gone || (b.invis && !q.cv) || (b.hidden && !b.dynamic && !q.cv)) continue;
        var V = b.v, ex = V ? Math.max(V.s[0], V.s[1], V.s[2]) : 0, far = Math.max(b.w, b.h, b.d) + ex, dx = b.x + b.w / 2 - EYE[0], dy = b.y + b.h / 2 - EYE[1], dz = b.z + b.d / 2 - EYE[2];
        if (dx * dx + dy * dy + dz * dz > Math.pow(sky.fogFar + far, 2) || !boxVisible(VP, [b.x - ex, b.y - ex, b.z - ex], [b.x + b.w + ex, b.y + b.h + ex, b.z + b.d + ex])) continue;
        var t = q.cv ? screenTex(q) : pic(q.url), g, key; if (!t) continue;
        var shp = V ? V.shape : b.shape, mk = V ? V.mesh : b.mesh; if (q.mesh) { key = q.gk || mk; g = GEO[key]; if (!g || !g.T) continue; key = 'm' + key; } else { g = decalGeo(q.face, shp, mk); key = q.face + (mk === 'mesh_head' ? 'head' : shp || 'block'); if (!g) continue; }
        if (!on) {
          on = true; gl.useProgram(PIC.p); gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2); gl.disableVertexAttribArray(3);
          gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uEye, EYE); gl.uniform2f(u.uFog, sky.fogNear, sky.fogFar); gl.uniform3fv(u.uFogC, sky.horizon); gl.uniform3fv(u.uSun, sky.sun); gl.uniform1f(u.uAmb, sky.ambient); setLamps(u);
          gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.uTex, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1.5, -2); gl.depthFunc(gl.LEQUAL);
        }
        var B = picBuf(key, g);
        if (cache !== B) { cache = B; gl.bindBuffer(gl.ARRAY_BUFFER, B.p); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, B.nb); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, B.t); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B.i); }
        if (bound !== t) { bound = t; gl.bindTexture(gl.TEXTURE_2D, t); }
        var pmx = q.m || partMatrix({ x: b.x, y: b.y, z: b.z, w: b.w, h: b.h, d: b.d, r: b.r, s: b.s, v: V && { shape: 'block', s: V.s, o: V.o } }).m; if (b.pose && !q.m) pmx = M.mul(b.pose, pmx); gl.uniformMatrix4fv(u.uM, false, pmx);
        if (q.uv) gl.uniform4f(u.uTile, q.uv[2], q.uv[3], q.uv[0], q.uv[1]); else if (q.tile && !q.mesh) { var z = decalSize(b, q.face); gl.uniform4f(u.uTile, z[0] / q.tile[0], z[1] / q.tile[1], (q.tile[2] || 0) / q.tile[0], (q.tile[3] || 0) / q.tile[1]); } else gl.uniform4f(u.uTile, 1, 1, 0, 0);
        gl.uniform1f(u.uLit, q.cv ? 0 : 1); gl.uniform1f(u.uClip, q.tile || q.mesh ? 0 : 1); gl.uniform3fv(u.uTint, q.c || [1, 1, 1]);
        gl.uniform1f(u.uAlpha, (q.alpha == null ? 1 : q.alpha) * (q.mesh && b.alpha != null ? b.alpha : 1)); gl.drawElements(gl.TRIANGLES, B.n, gl.UNSIGNED_SHORT, 0);
      }
      if (on) { gl.disable(gl.BLEND); gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthFunc(gl.LESS); }
    }
    var tri = vbuf([-1, -1, 3, -1, -1, 3]);

    // static batches
    var chunks = [], byCell = {};
    function freeChunks() { chunks.forEach(function (c) { gl.deleteBuffer(c.vb); gl.deleteBuffer(c.ib); }); chunks = []; }
    this.setStatic = function (boxes) {
      // only the regions where something changed are made again
      var cells = {}, fresh = {}, old = byCell, out = []; function cellOf(b) { return (b.w > 300 || b.d > 300) ? 'big' : Math.floor((b.x + b.w / 2) / 96) + ',' + Math.floor((b.z + b.d / 2) / 96); }
      boxes.forEach(function (b) {
        if (b.hidden || b.glassy) return; var k = cellOf(b), q = cells[k] || (cells[k] = { l: [], h: 0 }), r = b.r, s = b.s, c = b.c;
        q.l.push(b); q.h = (q.h * 31 + b.x * 7.13 + b.y * 13.7 + b.z * 3.31 + b.w * 5.9 + b.h * 2.3 + b.d * 1.7 + c[0] * 911 + c[1] * 577 + c[2] * 353 + (b.mt || 0) * 17 + (b.smooth ? 41 : 0) + (b.v ? b.v.n * 1.37 : 0) + (b.lava ? 43 : 0) + (b.grid ? 47 : 0) + (r ? r[0] * 101 + r[1] * 103 + r[3] * 107 + r[4] * 109 + r[6] * 113 + r[8] * 127 : 0) + (s ? s[0] * 131 + s[1] * 137 + s[2] * 139 : 0) + (b.shape ? b.shape.charCodeAt(0) * 149 + b.shape.length : 0) + (b.mesh ? b.mesh.length * 151 + b.mesh.charCodeAt(b.mesh.length - 1) + (GEO[b.mesh] ? 157 : 0) : 0)) % 1e9;
      });
      Object.keys(cells).forEach(function (k) {
        var q = cells[k], was = old[k]; if (was && was.h === q.h && was.n === q.l.length) { fresh[k] = was; delete old[k]; } else { chunks = []; bake(q.l); fresh[k] = { h: q.h, n: q.l.length, c: chunks }; }
        Array.prototype.push.apply(out, fresh[k].c);
      });
      chunks = []; Object.keys(old).forEach(function (k) { Array.prototype.push.apply(chunks, old[k].c); }); freeChunks(); byCell = fresh; chunks = out;
    };
    function bake(boxes) {
      // parts are batched by region (cells of 96 studs), so each batch has a bounding box and batches
      // outside the view are skipped: big worlds only draw what the camera sees
      var LIM = UINT ? 200000 : 65000, V = [], I = [], vc = 0, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], cell = null;
      function flush() { if (!vc) return; chunks.push({ vb: vbuf(new Float32Array(V)), ib: ibuf(I, UINT), n: I.length, lo: lo, hi: hi }); V = []; I = []; vc = 0; lo = [1e9, 1e9, 1e9]; hi = [-1e9, -1e9, -1e9]; }
      function ck(b) { return (b.w > 300 || b.d > 300) ? 'big' : Math.floor((b.x + b.w / 2) / 96) + ',' + Math.floor((b.z + b.d / 2) / 96); }
      var list = boxes.filter(function (b) { return !b.hidden && !b.glassy; }).map(function (b) { return { b: b, k: ck(b) }; });
      list.sort(function (p, q) { return p.k < q.k ? -1 : p.k > q.k ? 1 : 0; });
      list.forEach(function (e) {
        var b = e.b;
        if (e.k !== cell) { if (vc > 4000) flush(); cell = e.k; }
        var col = b.c, tris = shaped(b) || b.v ? partTris(b) : null;
        if (vc + (tris ? tris.length * 3 : 24) > LIM) flush();
        var ex = tris ? Math.max(b.w, b.h, b.d) * .9 + (b.v ? Math.max(b.v.s[0], b.v.s[1], b.v.s[2]) + Math.abs(b.v.o[0]) + Math.abs(b.v.o[1]) + Math.abs(b.v.o[2]) : 0) : 0; // a turned part can reach outside its box a little
        lo = [Math.min(lo[0], b.x - ex), Math.min(lo[1], b.y - ex), Math.min(lo[2], b.z - ex)]; hi = [Math.max(hi[0], b.x + b.w + ex), Math.max(hi[1], b.y + b.h + ex), Math.max(hi[2], b.z + b.d + ex)];
        if (tris) {
          tris.forEach(function (t) {
            for (var q = 0; q < 3; q++) { var p = t.p[q], n = t.n[q]; V.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], b.lava ? 3 : b.mt || 0); }
            I.push(vc, vc + 1, vc + 2); vc += 3;
          });
          return;
        }
        var cx = b.x + b.w / 2, cy = b.y + b.h / 2, cz = b.z + b.d / 2;
        FACES.forEach(function (f, fi) {
          var n = f[0], u = f[1], v = f[2];
          var st = b.lava ? 3 : (fi === 2 && !b.smooth ? (b.grid ? 2 : 1) : b.mt || 0);
          QUAD.forEach(function (q) {
            V.push(cx + (n[0] * .5 + u[0] * q[0] * .5 + v[0] * q[1] * .5) * b.w, cy + (n[1] * .5 + u[1] * q[0] * .5 + v[1] * q[1] * .5) * b.h, cz + (n[2] * .5 + u[2] * q[0] * .5 + v[2] * q[1] * .5) * b.d,
              n[0], n[1], n[2], col[0], col[1], col[2], st);
          });
          I.push(vc, vc + 1, vc + 2, vc, vc + 2, vc + 3); vc += 4;
        });
      });
      flush();
    }

    var sky = DEFAULT_SKY;
    this.setSky = function (s) { sky = Object.assign({}, DEFAULT_SKY, s || {}); };

    this.resize = function (w, h) { canvas.width = w; canvas.height = h; };

    var VP = M.id(), INV = M.id(), EYE = [0, 0, 0];
    this.getVP = function () { return VP; };

    this.render = function (cam, list, time) {
      var W = canvas.width, H = canvas.height;
      VP = M.mul(M.persp(cam.fov || 1.05, W / H, cam.near || .3, cam.far || 900), M.look(cam.eye, cam.target, [0, 1, 0]));
      INV = M.inv(VP) || M.id(); EYE = cam.eye;
      pickLamps(cam.target);
      if (self.shadows) shadowPass(cam.target, list);
      gl.viewport(0, 0, W, H);
      gl.clearColor(sky.horizon[0], sky.horizon[1], sky.horizon[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);

      // sky
      gl.useProgram(SKY.p); gl.depthMask(false);
      gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.disableVertexAttribArray(3);
      gl.bindBuffer(gl.ARRAY_BUFFER, tri); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, noiseTex);
      gl.uniform1i(SKY.u.uNoise, 1); var bt = self.skybox && boxTex(self.skybox); gl.uniform1f(SKY.u.uBoxOn, bt ? 1 : 0); gl.uniform1i(SKY.u.uBox, 3); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, bt || noiseTex);
      gl.uniformMatrix4fv(SKY.u.uInv, false, INV); gl.uniform3fv(SKY.u.uEye, EYE);
      gl.uniform3fv(SKY.u.uTop, sky.top); gl.uniform3fv(SKY.u.uHor, sky.horizon); gl.uniform3fv(SKY.u.uGround, sky.ground);
      gl.uniform3fv(SKY.u.uCloudC, sky.cloudColor); gl.uniform3fv(SKY.u.uSun, sky.sun);
      gl.uniform1f(SKY.u.uCloud, sky.cloud); gl.uniform1f(SKY.u.uTime, time);
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);

      // world
      var u = MAIN.u; gl.useProgram(MAIN.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, studTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, noiseTex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, shTex || noiseTex);
      gl.uniform1i(u.uStud, 0); gl.uniform1i(u.uNoise, 1); gl.uniform1i(u.uShMap, 2);
      gl.uniform1f(u.uShOn, self.shadows ? 1 : 0); gl.uniformMatrix4fv(u.uLVP, false, LVP);
      gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uEye, EYE);
      gl.uniform2f(u.uFog, sky.fogNear, sky.fogFar); gl.uniform3fv(u.uFogC, sky.horizon);
      gl.uniform3fv(u.uSun, sky.sun); gl.uniform1f(u.uAmb, sky.ambient); gl.uniform1f(u.uTime, time); setLamps(u);
      gl.uniformMatrix4fv(u.uM, false, M.id()); gl.uniform3f(u.uTint, 1, 1, 1);
      gl.uniform1f(u.uMode, 0); gl.uniform1f(u.uMat, 1); gl.uniform1f(u.uAlpha, 1); gl.uniform1f(u.uSpec, .1); gl.uniform1f(u.uGlow, 0); gl.uniform1f(u.uFace, -1);
      gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2); gl.enableVertexAttribArray(3);
      chunks.forEach(function (c) {
        if (!boxVisible(VP, c.lo, c.hi)) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, c.vb);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
        gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 40, 24);
        gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 40, 36);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, c.ib);
        gl.drawElements(gl.TRIANGLES, c.n, UINT ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
      });

      // dynamic primitives: constant color/stud attributes
      gl.uniform1f(u.uMat, 0);
      gl.disableVertexAttribArray(2); gl.disableVertexAttribArray(3);
      gl.vertexAttrib3f(2, 1, 1, 1); gl.vertexAttrib1f(3, 0);
      var cur = null, transparent = [];
      function drawItem(it) {
        var m = meshOf(it.mesh);
        if (cur !== m) {
          cur = m;
          gl.bindBuffer(gl.ARRAY_BUFFER, m.pb); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
          gl.bindBuffer(gl.ARRAY_BUFFER, m.nb); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
        }
        gl.uniformMatrix4fv(u.uM, false, it.m); gl.uniform3fv(u.uTint, it.c);
        gl.uniform1f(u.uMode, it.egg ? 1 : 0); gl.uniform1f(u.uPat, it.pat || 0); gl.uniform1f(u.uFace, it.face == null ? -1 : it.face);
        gl.uniform3fv(u.uPatC, it.patC || [1, 1, 1]); gl.uniform1f(u.uSpec, it.spec || 0); gl.uniform1f(u.uGlow, it.glow || 0);
        gl.uniform1f(u.uAlpha, it.alpha == null ? 1 : it.alpha);
        if (it.stud || it.mt) gl.vertexAttrib1f(3, it.stud ? 1 : it.mt);
        gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
        if (it.stud || it.mt) gl.vertexAttrib1f(3, 0);
      }
      for (var i = 0; i < list.length; i++) { if (list[i].alpha != null && list[i].alpha < 1) transparent.push(list[i]); else drawItem(list[i]); }
      if (self.pictures.length) { drawPictures(); gl.useProgram(MAIN.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, studTex); gl.enableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.vertexAttrib3f(2, 1, 1, 1); gl.vertexAttrib1f(3, 0); cur = null; }
      if (transparent.length) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        transparent.forEach(drawItem);
        gl.depthMask(true); gl.disable(gl.BLEND);
      }
      drawSprites();
    };
    this.ray = function (nx, ny) { // nx, ny in NDC
      var a = M.xf(INV, [nx, ny, -1]), b = M.xf(INV, [nx, ny, 1]);
      return { o: [a[0], a[1], a[2]], d: M.norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]) };
    };
    this.lost = function () { return gl.isContextLost(); };
  }

  /* ================= Canvas 2D fallback renderer ================= */
  function CanvasRenderer(canvas) {
    var x = canvas.getContext('2d'); if (!x) return null;
    this.mode = 'canvas';
    this.pictures = []; this.sprites = []; this.lamps = []; this.freeScreen = function () {}; // not drawn in this mode
    var faces = [], sky = DEFAULT_SKY, VP = M.id(), INV = M.id();
    function boxFaces(b, out) {
      // split large faces into tiles so the painter's sort works on big plates
      FACES.forEach(function (f, fi) {
        var n = f[0], u = f[1], v = f[2];
        var su = Math.abs(u[0]) * b.w + Math.abs(u[1]) * b.h + Math.abs(u[2]) * b.d;
        var sv = Math.abs(v[0]) * b.w + Math.abs(v[1]) * b.h + Math.abs(v[2]) * b.d;
        var nu = Math.max(1, Math.ceil(su / 16)), nv = Math.max(1, Math.ceil(sv / 16));
        var cx = b.x + b.w / 2, cy = b.y + b.h / 2, cz = b.z + b.d / 2;
        var hn = [n[0] * b.w / 2, n[1] * b.h / 2, n[2] * b.d / 2];
        for (var i = 0; i < nu; i++) for (var j = 0; j < nv; j++) {
          var pts = QUAD.map(function (q) {
            var a = -su / 2 + su * (i + (q[0] + 1) / 2) / nu, bb = -sv / 2 + sv * (j + (q[1] + 1) / 2) / nv;
            return [cx + hn[0] + u[0] * a + v[0] * bb, cy + hn[1] + u[1] * a + v[1] * bb, cz + hn[2] + u[2] * a + v[2] * bb];
          });
          out.push({ p: pts, n: n, c: b.lava ? [1, .35, .05] : b.c, lava: b.lava, top: fi === 2 });
        }
      });
    }
    this.setStatic = function (boxes) {
      faces = [];
      boxes.forEach(function (b) {
        if (b.hidden || b.glassy) return;
        if (shaped(b) || b.v) { partTris(b).forEach(function (t) { var n = M.norm([t.n[0][0] + t.n[1][0] + t.n[2][0], t.n[0][1] + t.n[1][1] + t.n[2][1], t.n[0][2] + t.n[1][2] + t.n[2][2]]); faces.push({ p: t.p, n: n, c: b.lava ? [1, .35, .05] : b.c, lava: b.lava }); }); return; }
        boxFaces(b, faces);
      });
    };
    this.setSky = function (s) { sky = Object.assign({}, DEFAULT_SKY, s || {}); if (sky.fogFar > 460 && sky.fogFar <= 1200) { sky.fogNear = 140; sky.fogFar = 460; } }; // draws fewer faces
    this.resize = function (w, h) { canvas.width = w; canvas.height = h; };
    this.getVP = function () { return VP; };
    this.render = function (cam, list, time) {
      var W = canvas.width, H = canvas.height, eye = cam.eye, far = Math.min(cam.far || 900, sky.fogFar);
      var V = M.look(eye, cam.target, [0, 1, 0]), P = M.persp(cam.fov || 1.05, W / H, .3, 900);
      VP = M.mul(P, V); INV = M.inv(VP) || M.id();
      var g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, css(sky.top)); g.addColorStop(.55, css(sky.horizon)); g.addColorStop(1, css(sky.horizon));
      if (this.clear) x.clearRect(0, 0, W, H); else { x.fillStyle = g; x.fillRect(0, 0, W, H); }
      var draw = [], sun = sky.sun;
      function proj(p) { var v = M.pt(V, p); if (v[2] > -.4) return null; var c = M.xf(P, v); return [(c[0] * .5 + .5) * W, (-c[1] * .5 + .5) * H, -v[2]]; }
      function shade(c, n, d) {
        var l = sky.ambient + (1 - sky.ambient) * Math.max(0, n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2]) * .95 + .06 * n[1];
        var f = Math.max(0, Math.min(1, (d - sky.fogNear) / (sky.fogFar - sky.fogNear)));
        return [c[0] * l * (1 - f) + sky.horizon[0] * f, c[1] * l * (1 - f) + sky.horizon[1] * f, c[2] * l * (1 - f) + sky.horizon[2] * f];
      }
      function addFace(pts, n, c, lava) {
        var cx = (pts[0][0] + pts[2][0]) / 2, cy = (pts[0][1] + pts[2][1]) / 2, cz = (pts[0][2] + pts[2][2]) / 2;
        if ((cx - eye[0]) * n[0] + (cy - eye[1]) * n[1] + (cz - eye[2]) * n[2] >= 0) return;
        var d = Math.hypot(cx - eye[0], cy - eye[1], cz - eye[2]); if (d > far) return;
        var sp = []; for (var i = 0; i < pts.length; i++) { var s = proj(pts[i]); if (!s) return; sp.push(s); }
        draw.push({ s: sp, d: d, col: lava ? css([1, .45 + .15 * Math.sin(time * 3 + cx), .08]) : css(shade(c, n, d)) });
      }
      for (var i = 0; i < faces.length; i++) addFace(faces[i].p, faces[i].n, faces[i].c, faces[i].lava);
      list.forEach(function (it) {
        if (it.alpha != null && it.alpha < .5 && it.mesh !== 'disc') return;
        var m = it.m;
        if (it.mesh === 'egg' || it.mesh === 'sphere') {
          var c = M.pt(m, [0, 0, 0]), sp = proj(c); if (!sp) return;
          var r = Math.hypot(m[0], m[1], m[2]) * .5, ry = Math.hypot(m[4], m[5], m[6]) * (it.mesh === 'egg' ? .55 : .5);
          var f = P[5] * H / 2 / sp[2];
          var fwd = M.norm([m[8], m[9], m[10]]), toEye = M.norm([eye[0] - c[0], eye[1] - c[1], eye[2] - c[2]]);
          draw.push({ ell: [sp[0], sp[1] - ry * f * .1, r * f, ry * f], d: sp[2] - r, col: css(shade(it.c, [0, .6, .8], sp[2])), face: it.egg && it.face != null && (fwd[0] * toEye[0] + fwd[1] * toEye[1] + fwd[2] * toEye[2]) > .2 });
          return;
        }
        if (it.mesh === 'disc') {
          var cc = M.pt(m, [0, 0, 0]), s0 = proj(cc); if (!s0) return;
          var rr = Math.hypot(m[0], m[1], m[2]) * .5, ff = P[5] * H / 2 / s0[2];
          draw.push({ shadow: [s0[0], s0[1], rr * ff, rr * ff * .35], d: s0[2] + 50, col: 'rgba(0,0,0,' + (it.alpha || .3) + ')' });
          return;
        }
        var geo = it.full && it.mesh !== 'cube' && GEO[it.mesh]; if (geo && geo.I.length < 9000) { // a real shape (used by ViewportFrames)
          var inv = M.inv(m) || M.id(); for (var ti = 0; ti < geo.I.length; ti += 3) { var tp = [0, 1, 2].map(function (e) { var q = geo.I[ti + e] * 3; return M.pt(m, [geo.P[q], geo.P[q + 1], geo.P[q + 2]]); }), nq = geo.I[ti] * 3, N = geo.N; addFace(tp, M.norm([inv[0] * N[nq] + inv[1] * N[nq + 1] + inv[2] * N[nq + 2], inv[4] * N[nq] + inv[5] * N[nq + 1] + inv[6] * N[nq + 2], inv[8] * N[nq] + inv[9] * N[nq + 1] + inv[10] * N[nq + 2]]), it.c, false); } return;
        }
        FACES.forEach(function (f) {
          var n = f[0], u = f[1], v = f[2];
          var pts = QUAD.map(function (q) { return M.pt(m, [n[0] * .5 + u[0] * q[0] * .5 + v[0] * q[1] * .5, n[1] * .5 + u[1] * q[0] * .5 + v[1] * q[1] * .5, n[2] * .5 + u[2] * q[0] * .5 + v[2] * q[1] * .5]); });
          var wn = M.norm([m[0] * n[0] + m[4] * n[1] + m[8] * n[2], m[1] * n[0] + m[5] * n[1] + m[9] * n[2], m[2] * n[0] + m[6] * n[1] + m[10] * n[2]]);
          addFace(pts, wn, it.c, false);
        });
      });
      draw.sort(function (a, b) { return b.d - a.d; });
      x.lineJoin = 'round';
      for (i = 0; i < draw.length; i++) {
        var d = draw[i];
        x.fillStyle = d.col;
        if (d.ell) {
          x.beginPath(); x.ellipse(d.ell[0], d.ell[1], d.ell[2], d.ell[3], 0, 0, 7); x.fill();
          x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 1; x.stroke();
          if (d.face) {
            x.fillStyle = '#151515'; var e = d.ell;
            x.beginPath(); x.ellipse(e[0] - e[2] * .26, e[1] - e[3] * .05, e[2] * .08, e[3] * .1, 0, 0, 7); x.fill();
            x.beginPath(); x.ellipse(e[0] + e[2] * .26, e[1] - e[3] * .05, e[2] * .08, e[3] * .1, 0, 0, 7); x.fill();
            x.beginPath(); x.arc(e[0], e[1] - e[3] * .1, e[2] * .32, .5, 2.64); x.lineWidth = Math.max(1, e[2] * .07); x.strokeStyle = '#151515'; x.stroke();
          }
          continue;
        }
        if (d.shadow) { x.beginPath(); x.ellipse(d.shadow[0], d.shadow[1], d.shadow[2], d.shadow[3], 0, 0, 7); x.fill(); continue; }
        x.beginPath(); x.moveTo(d.s[0][0], d.s[0][1]);
        for (var k = 1; k < d.s.length; k++) x.lineTo(d.s[k][0], d.s[k][1]);
        x.closePath(); x.fill(); x.strokeStyle = d.col; x.lineWidth = 1; x.stroke();
      }
    };
    this.ray = function (nx, ny) {
      var a = M.xf(INV, [nx, ny, -1]), b = M.xf(INV, [nx, ny, 1]);
      return { o: [a[0], a[1], a[2]], d: M.norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]) };
    };
    this.lost = function () { return false; };
  }

  /* ================= public API ================= */
  function create(canvas, opts) {
    opts = opts || {};
    var q = (G.location && G.location.search) || '';
    var r = null;
    if (!opts.forceCanvas && !/[?&]renderer=canvas\b/.test(q)) {
      try { r = new GLRenderer(canvas, opts); if (!r.gl) r = null; } catch (e) { if (G.console) console.warn('Shell Engine: WebGL failed, using Canvas', e); r = null; }
    }
    if (!r) r = new CanvasRenderer(canvas);
    return r;
  }

  /* ray vs axis-aligned boxes; returns nearest hit {t, box, n, p} */
  function rayBoxes(o, d, boxes, maxT) {
    var best = null; maxT = maxT || 1e9;
    for (var bi = 0; bi < boxes.length; bi++) {
      var bx = boxes[bi]; if (bx.noPick) continue;
      var mn = [bx.x, bx.y, bx.z], mx = [bx.x + bx.w, bx.y + bx.h, bx.z + bx.d], t0 = -1e9, t1 = 1e9, ax = -1, sg = 0, miss = false;
      for (var i = 0; i < 3; i++) {
        if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) { miss = true; break; } continue; }
        var ta = (mn[i] - o[i]) / d[i], tb = (mx[i] - o[i]) / d[i], s = -1;
        if (ta > tb) { var tmp = ta; ta = tb; tb = tmp; s = 1; }
        if (ta > t0) { t0 = ta; ax = i; sg = s; } if (tb < t1) t1 = tb;
      }
      if (miss || ax < 0) continue;
      if (t0 <= t1 && t0 > 0 && t0 < maxT && (!best || t0 < best.t)) {
        var n = [0, 0, 0]; n[ax] = sg; best = { t: t0, box: bx, n: n, p: [o[0] + d[0] * t0, o[1] + d[1] * t0, o[2] + d[2] * t0] };
      }
    }
    return best;
  }

  G.ShellEngine = { version: '0.6.0', create: create, M: M, hex: hex, css: css, rayBoxes: rayBoxes, DEFAULT_SKY: DEFAULT_SKY, shaped: shaped, partMatrix: partMatrix, shapeMatrix: shapeMatrix, addMesh: addMesh, hasMesh: hasMesh, decalGeo: decalGeo, boxVisible: boxVisible };
})(window);
