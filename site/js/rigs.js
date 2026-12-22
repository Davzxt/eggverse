/* Characters of a converted game that are not players, and clothes: arms and legs that swing while they walk, saved
 * animations, shirts and pants (the classic 585 x 559 template), the name and health over the head. */
(function (G) {
  'use strict';
  var W = 585, H = 559, uv = function (x, y, w, h) { return [x / W, y / H, w / W, h / H]; };
  // faces in Roblox's order: right, top, back, left, bottom, front
  var TORSO = [uv(165, 74, 64, 128), uv(231, 8, 128, 64), uv(427, 74, 128, 128), uv(361, 74, 64, 128), uv(231, 204, 128, 64), uv(231, 74, 128, 128)];
  var RIGHT = [uv(151, 355, 64, 128), uv(217, 289, 64, 64), uv(85, 355, 64, 128), uv(19, 355, 64, 128), uv(217, 485, 64, 64), uv(217, 355, 64, 128)];
  var LEFT = [uv(506, 355, 64, 128), uv(308, 289, 64, 64), uv(440, 355, 64, 128), uv(374, 355, 64, 128), uv(308, 485, 64, 64), uv(308, 355, 64, 128)];
  var UPPER = /^(larm|rarm|torso)$/;
  function dress(out, j, piece, urls) { // the pictures of one body part; piece: { b } or { b, m }
    function put(url, map) { if (!url) return; map.forEach(function (q, face) { out.push(Object.assign({ face: face, url: url, uv: q, rig: 1 }, piece)); }); }
    var map = j === 'torso' ? TORSO : j === 'larm' || j === 'lleg' ? LEFT : RIGHT;
    if (!UPPER.test(j) || j === 'torso') put(urls.pants, map); if (UPPER.test(j)) put(urls.shirt, map); if (j === 'torso' && urls.tee) out.push(Object.assign({ face: 5, url: urls.tee, rig: 1 }, piece));
  }
  function create(opt) { // { eng, part(pid), url(ref), pose(anim holder), start(holder, name, speed, loop, stop), tags }
    var M = G.ShellEngine.M, rigs = {}, wear = {}, stale = true, mine = [];
    function set(o) {
      if (!o.rig) { var old = rigs[o.key]; if (old) { free(old); delete rigs[o.key]; } stale = true; return; }
      var r = rigs[o.key] || (rigs[o.key] = { phase: 0, walk: 0 }); free(r, true); r.o = o; r.j = {}; stale = true;
      Object.keys(o.parts || {}).forEach(function (j) { var l = Array.isArray(o.parts[j]) ? o.parts[j].map(opt.part).filter(Boolean) : []; if (l.length) { r.j[j] = l; l.forEach(function (b) { b.rigged = 1; opt.alone(b); }); } });
      if (!r.el) { r.el = document.createElement('div'); r.el.innerHTML = '<span class="nm"></span><span class="hp"><i></i></span>'; opt.tags.appendChild(r.el); } r.el.querySelector('.nm').textContent = opt.clean(o.name || '');
      var f = Math.max(0, Math.min(1, o.hp / Math.max(1, o.max))), bar = r.el.querySelector('.hp'); bar.hidden = f >= 1 || f <= 0; bar.firstChild.style.width = f * 100 + '%'; r.el.style.display = 'none';
    }
    function free(r, keep) { Object.keys(r.j || {}).forEach(function (j) { r.j[j].forEach(function (b) { b.pose = null; b.rigged = 0; }); }); if (!keep && r.el) { r.el.remove(); r.el = null; } }
    function anim(o) { var r = rigs[o.key]; if (r) opt.start(r, o.name, o.speed, o.loop, o.stop); }
    function mid(b) { return [b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2]; }
    function quat(q) { var x = q[0], y = q[1], z = q[2], w = q[3]; return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1]; }
    function frame(dt, now) {
      Object.keys(rigs).forEach(function (k) {
        var r = rigs[k], t = r.j.torso && r.j.torso[0]; if (!t || t.gone) return; var c = mid(t), was = r.at || c, v = Math.hypot(c[0] - was[0], c[2] - was[2]) / Math.max(.001, dt), up = (c[1] - was[1]) / Math.max(.001, dt); r.at = c; if (v > 200) v = 0;
        r.v = (r.v || 0) + (v - (r.v || 0)) * Math.min(1, dt * 12); r.air = (r.air || 0) + ((Math.abs(up) > 8 ? 1 : 0) - (r.air || 0)) * Math.min(1, dt * 10); r.walk += ((r.v > 1 ? 1 : 0) - r.walk) * Math.min(1, dt * 8); r.phase += dt * Math.min(22, Math.max(4, r.v * .62));
        var R = t.r || [1, 0, 0, 0, 1, 0, 0, 0, 1], B = [R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, 0, 0, 0, 1], I = [R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, 0, 0, 0, 1], P = r.anim ? opt.pose(r) : null, sw = Math.sin(r.phase) * .95 * r.walk * (1 - r.air), idle = Math.sin(now * 1.6 + c[0]) * .04;
        ['larm', 'rarm', 'lleg', 'rleg', 'head'].forEach(function (j) {
          var l = r.j[j]; if (!l) return; var turn = null; if (P && P[j]) { var q = P[j]; turn = quat([-q[0], q[1], -q[2], q[3]]); } // the Eggo looks the other way
          else if (!P) { var s = j === 'larm' || j === 'rleg' ? sw : j === 'head' ? 0 : -sw; if (r.air > .05 && /arm/.test(j)) s = s * (1 - r.air) + 2.9 * r.air; if (s || /arm/.test(j)) turn = M.mul(M.RX(s), M.RZ(j === 'larm' ? -Math.abs(idle) : j === 'rarm' ? Math.abs(idle) : 0)); }
          var a = l[0], s0 = a.s || [a.w, a.h, a.d], sgn = j === 'head' ? -.5 : .5, h = s0[1] * sgn * (j === 'head' ? 1 : .75), m = mid(a), ar = a.r || [1, 0, 0, 0, 1, 0, 0, 0, 1], piv = [m[0] + ar[1] * h, m[1] + ar[4] * h, m[2] + ar[7] * h];
          var pose = turn ? M.chain(M.T(piv[0], piv[1], piv[2]), B, turn, I, M.T(-piv[0], -piv[1], -piv[2])) : null; l.forEach(function (b) { b.pose = pose; });
        });
      });
    }
    // the clothes on parts, and on the players' Eggos (their body comes from js/eggo.js, looking the other way)
    function pictures(players) {
      if (stale) { stale = false; mine = []; Object.keys(rigs).forEach(function (k) { var r = rigs[k], o = r.o, u = { shirt: o.shirt && opt.url(o.shirt), pants: o.pants && opt.url(o.pants), tee: o.tee && opt.url(o.tee) }; if (u.shirt || u.pants || u.tee) Object.keys(r.j).forEach(function (j) { if (j !== 'head' && r.j[j].length === 1) dress(mine, j, { b: r.j[j][0] }, u); }); }); }
      var l = mine.slice(); players.forEach(function (p) { var w = wear[p.id]; if (!w) return; var u = { shirt: w.shirt && opt.url(w.shirt), pants: w.pants && opt.url(w.pants), tee: w.tee && opt.url(w.tee) }; ['torso', 'larm', 'rarm', 'lleg', 'rleg'].forEach(function (j, i) { if (p.body[i]) dress(l, j, { b: p.box, m: M.mul(p.body[i], M.RY(Math.PI)) }, u); }); });
      return l;
    }
    function tags(put, eye) { Object.keys(rigs).forEach(function (k) { var r = rigs[k], h = (r.j.head || r.j.torso || [])[0]; if (!r.el) return; if (!h || h.gone || r.o.hide || !(r.o.hp > 0)) { r.el.style.display = 'none'; return; } r.el.style.left = r.el.style.top = '0'; var c = mid(h); put(r.el, [c[0], c[1] + 1.6, c[2]], Math.min(100, r.o.far || 100)); }); void eye; }
    return { set: set, anim: anim, frame: frame, pictures: pictures, tags: tags, dress: function (o) { wear[o.pl] = o; }, count: function () { return Object.keys(rigs).length; } };
  }
  G.EggRigs = { create: create };
})(window);
