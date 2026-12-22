/* Eggo: the 6-part Eggverse avatar (egg head, torso, 2 arms, 2 legs) and its items. */
(function (G) {
  'use strict';
  var SE = G.ShellEngine, M = SE.M, hex = SE.hex;
  var cache = {};
  function col(h) { return cache[h] || (cache[h] = hex(h)); }

  // Head: egg mesh scaled; its top is the hat anchor.
  var HEAD_S = [1.55, 1.6, 1.55], HEAD_Y = 4.74, HAT_Y = 5.62;

  function primItems(prims, base, t, extra) {
    var out = [];
    prims.forEach(function (p) {
      var r = p[3], m = M.chain(base, M.T(p[1][0], p[1][1], p[1][2]));
      if (p[5] === 'spin') m = M.mul(m, M.RY(t * 12));
      m = M.chain(m, M.RY(r[1]), M.RX(r[0]), M.RZ(r[2]), M.S(p[2][0], p[2][1], p[2][2]));
      var it = { mesh: p[0], m: m, c: col(p[4]) };
      if (extra) { if (extra.glow) it.glow = extra.glow; if (extra.spec) it.spec = extra.spec; }
      if (p[0] === 'egg') { it.egg = true; it.face = -1; }
      out.push(it);
    });
    return out;
  }

  /*
   * state: { p:[x,y,z], yaw, walk (0..1), phase, air (bool), emote: null|'wave'|'dance'|'cheer', t,
   *   hold (holding a tool: right arm forward), swing (0..1 of a tool swing), climb (on a ladder),
   *   pose: { torso|head|larm|rarm|lleg|rleg: [x, y, z, w] } joint turns from a saved animation }
   * returns a draw list for ShellEngine.render; state.handM is set to the right arm's matrix (for held tools)
   */
  function qm(q) {
    var x = q[0], y = q[1], z = q[2], w = q[3];
    return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1];
  }
  function build(avatar, catalog, state) {
    var c = avatar.colors, t = state.t || 0, out = [];
    var base = M.chain(M.T(state.p[0], state.p[1], state.p[2]), M.RY(state.yaw || 0));
    var sw = Math.sin(state.phase || 0) * .9 * (state.walk || 0);
    var la = -sw, ra = sw, ll = sw, rl = -sw, bob = 0, twist = 0;
    if (state.air) { la = ra = -2.9; ll = .12; rl = -.12; } // arms up in the air
    if (state.emote === 'wave') ra = -2.7 + Math.sin(t * 10) * .35;
    if (state.emote === 'cheer') { la = -2.9 + Math.sin(t * 12) * .2; ra = -2.9 - Math.sin(t * 12) * .2; bob = Math.abs(Math.sin(t * 6)) * .5; }
    if (state.emote === 'dance') { la = -1.5 + Math.sin(t * 8) * 1.2; ra = -1.5 - Math.sin(t * 8) * 1.2; ll = Math.sin(t * 8) * .5; rl = -ll; twist = Math.sin(t * 4) * .5; bob = Math.abs(Math.sin(t * 8)) * .3; }
    if (state.climb) { var cl = Math.sin(t * 9) * .5; la = -2.6 + cl; ra = -2.6 - cl; ll = -.6 - cl * .6; rl = -.6 + cl * .6; }
    if (state.sit) { ll = rl = -1.57; la = ra = -.35; }
    if (state.hold && !state.emote) { ra = -1.57; if (state.swing != null) ra = -1.57 - Math.sin(Math.min(1, state.swing) * Math.PI) * 1.4; }
    if (bob || twist) base = M.chain(base, M.T(0, bob, 0), M.RY(twist));
    var P = state.pose || null;
    if (P && P.torso) base = M.chain(base, M.T(0, 3, 0), qm(P.torso.q || P.torso), M.T(0, -3, 0));
    // a limb hangs from its joint at x, y; a weld may put it anywhere from the middle of the torso
    function limb(name, ang, x, y) { var j = P && P[name]; if (j && j.p) return M.chain(base, M.T(j.p[0], 3 + j.p[1], j.p[2]), qm(j.q)); return M.chain(base, M.T(x, y, 0), j ? qm(j) : M.RX(ang), M.T(0, -1, 0)); }
    state.handM = limb('rarm', ra, -1.5, 4);

    out.push({ mesh: 'body', m: M.chain(base, M.T(0, 3, 0), M.S(2, 2, 1)), c: col(c.torso) });
    out.push({ mesh: 'body', m: M.chain(limb('larm', la, 1.5, 4), M.S(1, 2, 1)), c: col(c.larm) });
    out.push({ mesh: 'body', m: M.chain(state.handM, M.S(1, 2, 1)), c: col(c.rarm) });
    out.push({ mesh: 'body', m: M.chain(limb('lleg', ll, .5, 2), M.S(1, 2, 1)), c: col(c.lleg) });
    out.push({ mesh: 'body', m: M.chain(limb('rleg', rl, -.5, 2), M.S(1, 2, 1)), c: col(c.rleg) });
    var hb = P && P.head ? M.chain(base, M.T(0, 4, 0), qm(P.head.q || P.head), M.T(0, -4, 0)) : base;

    if (!P && !state.air && !state.emote && !state.sit && !state.climb) {
      var rest = 1 - (state.walk || 0);
      hb = M.chain(hb, M.T(0, .045 * rest * Math.sin(t * 2.6), 0), M.RY(.09 * rest * Math.sin(t * 1.25)));
    }
    var shell = catalog && catalog.byId[avatar.shell], face = catalog && catalog.byId[avatar.face];
    var head = { mesh: 'egg', egg: true, m: M.chain(hb, M.T(0, HEAD_Y, 0), M.S(HEAD_S[0], HEAD_S[1], HEAD_S[2])),
      c: col(shell && shell.tint ? shell.tint : c.shell), pat: shell ? shell.pat : 0, patC: shell && shell.patC ? col(shell.patC) : null,
      spec: shell && shell.spec ? shell.spec : 0, face: face ? face.face : 0 };
    out.push(head);

    var hat = catalog && avatar.hat && catalog.byId[avatar.hat];
    if (hat) out.push.apply(out, primItems(hat.prims, M.chain(hb, M.T(0, HAT_Y, 0)), t, hat));
    var back = catalog && avatar.back && catalog.byId[avatar.back];
    if (back) out.push.apply(out, primItems(back.prims, M.chain(base, M.T(0, 3, 0)), t, back));
    return out;
  }

  /* pieces for the "crack" (respawn) effect */
  function pieces(avatar, catalog, state) {
    return build(avatar, catalog, state).map(function (it) {
      var m = it.m;
      return { it: it, p: [m[12], m[13], m[14]], v: [(Math.random() - .5) * 26, 10 + Math.random() * 16, (Math.random() - .5) * 26],
        r: [0, 0, 0], w: [(Math.random() - .5) * 10, (Math.random() - .5) * 10, (Math.random() - .5) * 10] };
    });
  }
  function piecesDraw(list) {
    return list.map(function (q) {
      var m = q.it.m.slice(); m[12] = 0; m[13] = 0; m[14] = 0;
      return Object.assign({}, q.it, { m: M.chain(M.T(q.p[0], q.p[1], q.p[2]), M.RY(q.r[1]), M.RX(q.r[0]), M.RZ(q.r[2]), m) });
    });
  }

  /* Render a still picture of an Eggo (or an item) into a data URL, using one shared offscreen engine. */
  var snap = null;
  function snapshot(opts) {
    var size = opts.size || 160;
    if (!snap) {
      var cv = document.createElement('canvas');
      snap = { cv: cv, eng: SE.create(cv, { preserve: true }) };
      snap.eng.setStatic([]);
    }
    var w = opts.w || size, h = opts.h || size;
    if (snap.cv.width !== w || snap.cv.height !== h) snap.eng.resize(w, h);
    snap.eng.setSky(opts.sky || { top: hex('#ffffff'), horizon: hex('#f4f7fb'), ground: hex('#e8edf3'), cloud: 0, fogNear: 900, fogFar: 1000, ambient: .62 });
    if (opts.boxes) snap.eng.setStatic(opts.boxes); else snap.eng.setStatic([]);
    snap.eng.render(opts.cam, opts.list, opts.t || 0);
    var url = snap.cv.toDataURL('image/png');
    if (opts.boxes) snap.eng.setStatic([]);
    return url;
  }
  function portrait(avatar, catalog, opts) {
    opts = opts || {};
    var yaw = opts.yaw == null ? -.35 : opts.yaw;
    var list = build(avatar, catalog, { p: [0, 0, 0], yaw: yaw, t: 1, emote: opts.emote });
    var cam = opts.head ? { eye: [0, 5.6, 5.2], target: [0, 5.0, 0], fov: .7 } : { eye: [0, 4.2, 15], target: [0, 3.1, 0], fov: .62 };
    return snapshot({ size: opts.size, w: opts.w, h: opts.h, cam: cam, list: list, sky: opts.sky });
  }
  function itemThumb(item, catalog, size) {
    var av = { colors: { shell: '#f2f0e6', torso: '#7d8694', larm: '#9aa3af', rarm: '#9aa3af', lleg: '#5f6874', rleg: '#5f6874' }, hat: null, shell: 'shell_plain', face: 'face_smile', back: null };
    av[item.type] = item.id;
    var list = build(av, catalog, { p: [0, 0, 0], yaw: item.type === 'back' ? Math.PI * .8 : -.4, t: .3 });
    var cam = item.type === 'back' ? { eye: [0, 4.5, 11], target: [0, 3.6, 0], fov: .6 } : { eye: [0, 6.2, 6.4], target: [0, 5.4, 0], fov: .62 };
    if (item.type === 'hat') list = list.filter(function (it, i) { return i >= 5; });
    return snapshot({ size: size || 150, cam: cam, list: list });
  }

  G.Eggo = { qm: qm, build: build, pieces: pieces, piecesDraw: piecesDraw, snapshot: snapshot, portrait: portrait, itemThumb: itemThumb, HAT_Y: HAT_Y };
})(window);
