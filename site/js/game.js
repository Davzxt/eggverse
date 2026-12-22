/* Eggverse game client (runs on the Shell Engine). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var SE = window.ShellEngine, M = SE.M, hex = SE.hex, Store = window.EggStore, Eggo = window.Eggo, Nests = window.EggNests;
  var CFG = window.EGG_CONFIG || {};
  var qs = new URLSearchParams(location.search);
  function loadFailed(reason) {
    $('loadMsg').textContent = 'Could not start this world. ' + reason;
    $('loadDial').hidden = true;
    $('loadRetry').hidden = $('loadBack').hidden = false;
  }
  var nestId = qs.get('nest') || '';
  if (/^[a-f0-9]{10}$/.test(nestId)) nestId = 'u-' + nestId; // old /client/ links
  if (/^(u-[a-f0-9]{10}|local:[\w-]+)$/.test(nestId)) {
    $('loadMsg').textContent = 'Loading Nest…';
    window.EggUserNests.load(nestId).then(boot).catch(function (e) { loadFailed(e.message === 'offline' ? 'The game server is offline.' : e.message); });
  } else boot(Nests.byId(nestId) || Nests.list[0]);
  function boot(nest) {
  var profile = Store.get();
  var touch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0 || qs.get('touch') === '1';
  if (touch && matchMedia && matchMedia('(pointer:fine)').matches && navigator.maxTouchPoints === 0) touch = false;
  if (touch) document.body.classList.add('touch');

  var settings = { q: 'auto', sound: 'on', cam: 1, vol: 1, fov: 70, invert: false, names: true, chat: true, cross: true, fps: false };
  try { Object.assign(settings, JSON.parse(localStorage.getItem('eggverse_settings') || '{}')); } catch (e) {}
  if (settings.look !== 2016) { settings.look = 2016; settings.fov = 70; }
  function saveSettings() { try { localStorage.setItem('eggverse_settings', JSON.stringify(settings)); } catch (e) {} }

  document.title = nest.name + ' · Eggverse';
  $('loadTitle').textContent = nest.name;
  var filename = nest.owner === 'you' && /^Imported from (.{1,40}?) - (.+)\.rbxlx?$/i.exec(nest.blurb);
  if (filename && (filename[1] + ' - ' + filename[2]).indexOf(nest.name) !== 0) filename = null;
  if (filename) $('loadTitle').textContent = filename[2];
  $('loadAuthor').textContent = 'By ' + (filename ? filename[1] : nest.owner || 'Eggverse');
  $('loadMsg').textContent = 'Building world…';

  /* ---------------- engine ---------------- */
  var cv = $('c');
  var eng = SE.create(cv, { lowPower: touch });
  var catalog = null;
  function dprCap() { return settings.q === 'low' ? 1 : settings.q === 'high' ? 2 : (touch ? 1.5 : 2); }
  function resize() {
    var d = Math.min(window.devicePixelRatio || 1, dprCap());
    if (eng.mode === 'canvas') d = Math.min(d, 1);
    eng.resize(Math.round(innerWidth * d), Math.round(innerHeight * d));
    eng.shadows = eng.mode === 'webgl' && (settings.q === 'high' || (settings.q === 'auto' && !touch));
  }
  addEventListener('resize', resize); resize();
  $('engineInfo').textContent = 'Shell Engine ' + SE.version + ' · ' + (eng.mode === 'webgl' ? 'WebGL' : 'Canvas (compatibility mode)');

  /* ---------------- world ---------------- */
  var world = nest.build(), boxes = world.boxes, spawn = world.spawn.slice(), movers = boxes.filter(function (b) { return b.mover; });
  var gravity = 196.2, initialMotion = {};
  (nest.tree || []).forEach(function (node) {
    if (node.p === -1 && node.a && (node.c === 'Workspace' || node.c === 'StarterPlayer')) {
      Object.assign(initialMotion, node.a);
    }
  });
  var importedPhysics = initialMotion.Gravity != null || initialMotion.CharacterJumpPower != null || initialMotion.CharacterUseJumpPower != null || initialMotion.CharacterJumpHeight != null;
  if (initialMotion.Gravity != null) gravity = Math.min(1000, initialMotion.Gravity);
  movers.forEach(function (b) { b.hidden = true; });
  var glassy = boxes.filter(function (b) { return b.glassy; });
  var PLACE_KEY = 'eggverse_place_' + nest.id;
  if (nest.tools.indexOf('build') >= 0 && !CFG.server) {
    try { (JSON.parse(localStorage.getItem(PLACE_KEY) || '[]')).forEach(function (q) { boxes.push({ x: q[0], y: q[1], z: q[2], w: q[3], h: q[4], d: q[5], c: hex(q[6]), user: 1, hexc: q[6] }); }); } catch (e) {}
  }
  function savePlace() {
    if (CFG.server) return;
    try { localStorage.setItem(PLACE_KEY, JSON.stringify(boxes.filter(function (b) { return b.user; }).map(function (b) { return [b.x, b.y, b.z, b.w, b.h, b.d, b.hexc]; }))); } catch (e) {}
  }
  var staticDirty = true;
  eng.setSky(nest.sky);

  /* ---------------- audio (tiny retro synth) ---------------- */
  var ac = null;
  var masterGain = null;
  function master() { if (!masterGain) { masterGain = ac.createGain(); masterGain.connect(ac.destination); } masterGain.gain.value = settings.sound === 'off' ? 0 : settings.vol; return masterGain; }
  // Small original scores for offline places. Synthesize once per tune, never fetch URLs.
  var scores = {
    orbit: [45, 52, 59, 64, 66, 64, 59, 52, 41, 48, 55, 60, 64, 60, 55, 48],
    lounge: [48, 55, 64, 59, 57, 64, 60, 55, 50, 57, 65, 60, 55, 62, 59, 53],
    night: [38, 45, 50, 53, 39, 46, 51, 58, 34, 41, 46, 53, 33, 40, 45, 52],
    chime: [76, 83, 88]
  };
  var rendered = {}, synths = new Map();
  function tuneBuffer(name) {
    if (rendered[name]) return rendered[name];
    var notes = scores[name], step = name === 'chime' ? .28 : name === 'lounge' ? .37 : .72;
    var rate = 22050, frames = Math.round(rate * step), length = frames * notes.length;
    var buffer = ac.createBuffer(1, length, rate), samples = buffer.getChannelData(0);
    notes.forEach(function (pitch, index) {
      var freq = 440 * Math.pow(2, (pitch - 69) / 12);
      for (var i = 0; i < frames * 3; i++) {
        var time = i / rate, phase = 2 * Math.PI * freq * time;
        var envelope = Math.min(1, time * 35) * Math.exp(-2.2 * time / step);
        var at = index * frames + i;
        if (name === 'chime' && at >= length) break;
        samples[at % length] += .16 * envelope * (Math.sin(phase) + .22 * Math.sin(2 * phase));
      }
    });
    return rendered[name] = buffer;
  }
  function stopBuiltin(key) {
    var track = synths.get(key);
    if (!track) return;
    if (track.node) track.node.stop();
    synths.delete(key);
  }
  function playBuiltin(o) {
    var name = o.name.split('/').pop();
    if (!Object.prototype.hasOwnProperty.call(scores, name)) return;
    stopBuiltin(o.key);
    if (synths.size >= 16) return;
    synths.set(o.key, o);
    if (!started) return;
    if (!ac) { synths.delete(o.key); return; }
    var source = ac.createBufferSource(), gain = ac.createGain();
    source.buffer = tuneBuffer(name);
    source.loop = !!o.loop;
    gain.gain.value = Math.min(1, Math.max(0, o.volume));
    source.connect(gain); gain.connect(master());
    source.onended = function () {
      source.disconnect(); gain.disconnect();
      if (synths.get(o.key) === o) synths.delete(o.key);
    };
    o.node = source;
    source.start();
  }
  function sfx(type) {
    if (!ac || settings.sound === 'off') return;
    var t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.connect(g); g.connect(master());
    function env(a, d) { g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.start(t); o.stop(t + d + .02); }
    if (type === 'jump') { o.type = 'square'; o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(600, t + .12); env(.05, .15); }
    else if (type === 'step' || type === 'land') {
      o.type = 'triangle'; o.frequency.setValueAtTime(type === 'step' ? 145 : 100, t);
      o.frequency.exponentialRampToValueAtTime(45, t + .07); env(type === 'step' ? .035 : .075, .09);
    }
    else if (type === 'place') { o.type = 'triangle'; o.frequency.setValueAtTime(520, t); env(.09, .08); }
    else if (type === 'coin') { o.type = 'square'; o.frequency.setValueAtTime(988, t); o.frequency.setValueAtTime(1319, t + .07); env(.05, .25); }
    else if (type === 'win') { o.type = 'square'; [523, 659, 784, 1046].forEach(function (f, i) { o.frequency.setValueAtTime(f, t + i * .1); }); env(.06, .5); }
    else if (type === 'hurt') { o.type = 'sawtooth'; o.frequency.setValueAtTime(300, t); o.frequency.exponentialRampToValueAtTime(90, t + .2); env(.06, .22); }
    else if (type === 'toss') { o.type = 'sine'; o.frequency.setValueAtTime(700, t); o.frequency.exponentialRampToValueAtTime(300, t + .15); env(.05, .16); }
    else if (type === 'click') { o.type = 'square'; o.frequency.setValueAtTime(1200, t); env(.03, .03); }
    else {
      o.disconnect(); var n = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * .25 | 0, ac.sampleRate), d = b.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
      n.buffer = b; var g2 = ac.createGain(); g2.gain.value = .2; n.connect(g2); g2.connect(master()); n.start(t);
    }
  }

  /* ---------------- actors ---------------- */
  var actors = [], me = null;
  var HX = .9, HH = 5.6;
  function makeActor(o) {
    var a = { id: o.id, name: o.name, avatar: o.avatar, p: (o.p || spawn).slice(), v: [0, 0, 0], yaw: o.yaw || Math.PI, ground: false, groundBox: null,
      phase: 0, walk: 0, air: false, emote: null, emoteT: 0, hp: 100, dead: 0, pieces: null, bot: !!o.bot, remote: !!o.remote, isMe: !!o.isMe,
      crumbs: o.crumbs, role: o.role, guest: !!o.guest, stats: null, muted: false, target: null, think: 0, tp: null, tyaw: 0 };
    var el = document.createElement('div'); el.innerHTML = '<span class="bub" hidden></span><span class="nm"></span><span class="hp" hidden><i></i></span>';
    el.querySelector('.nm').textContent = a.name; $('tags').appendChild(el); a.el = el; a.bub = el.querySelector('.bub'); a.hpEl = el.querySelector('.hp');
    a.bubT = 0; if (a.isMe) el.className = 'mine';
    actors.push(a); renderPlayers(); return a;
  }
  function removeActor(a) { var i = actors.indexOf(a); if (i >= 0) actors.splice(i, 1); a.el.remove(); renderPlayers(); }
  function renderPlayers() {
    var h = '';
    actors.slice().sort(function (a, b) { return (b.isMe - a.isMe) || a.name.localeCompare(b.name); }).forEach(function (a) {
      var st = a.isMe ? (window.EggLua && window.EggLua.myStats()) : a.stats, sv = st ? Object.keys(st).map(function (k) { return st[k]; }).join(' · ') : null;
      h += '<div data-id="' + esc(a.id) + '" class="' + (a.isMe ? 'me' : a.bot ? 'bot' : 'rp') + '"' + (a.team ? ' style="border-left:4px solid ' + esc(a.team.color) + '" title="' + esc(a.team.name) + '"' : '') + '><span class="role-' + esc(a.role || 'user') + '">' + (a.role === 'owner' ? 'Owner ' : a.role === 'mod' || a.role === 'admin' ? 'Staff ' : '') + esc(a.name) + (a.bot ? ' (bot)' : '') + '</span><span>' + (sv != null ? esc(sv) : a.isMe ? profile.crumbs : (a.crumbs == null ? '' : a.crumbs)) + '</span></div>';
    });
    $('plist').innerHTML = h; if (me) $('tbName').textContent = me.name;
    var ms = window.EggLua && window.EggLua.myStats(); $('phStat').textContent = ms && Object.keys(ms).length ? Object.keys(ms).join(' · ') : 'Crumbs';
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }

  /* ---------------- physics ---------------- */
  function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y && a.z < b.z + b.d && a.z + a.d > b.z; }
  function abox(a) { return { x: a.p[0] - HX, y: a.p[1], z: a.p[2] - HX, w: HX * 2, h: HH, d: HX * 2 }; }
  function solid(b) { return !b.kill && !b.noPick && !b.ghost && !b.obb; }
  /* parts with a real shape or a tilt: the Eggo (three balls stacked) is pushed out of the part's true shape */
  var obbs = boxes.filter(function (b) { return b.obb && !b.ghost && !b.kill; });
  var climbs = boxes.filter(function (b) { return b.climb; });
  var seats = boxes.filter(function (b) { return b.seat; });
  function obbInfo(b) {
    if (b._o) return b._o;
    var r = b.r || [1, 0, 0, 0, 1, 0, 0, 0, 1], s = b.s || [b.w, b.h, b.d];
    var e = [s[0] / 2, s[1] / 2, s[2] / 2];
    if (b.shape === 'ball') { var k = Math.min(s[0], s[1], s[2]) / 2; e = [k, k, k]; }
    else if (b.shape === 'cyl') { var dd = Math.min(s[1], s[2]) / 2; e = [s[0] / 2, dd, dd]; }
    return (b._o = { r: r, e: e, c: [b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2], ball: b.shape === 'ball', wedge: b.shape === 'wedge' || b.shape === 'cwedge' });
  }
  // closest point of the part to the local point p, and whether p is inside
  function closestLocal(o, p) {
    var e = o.e, q = [Math.max(-e[0], Math.min(e[0], p[0])), Math.max(-e[1], Math.min(e[1], p[1])), Math.max(-e[2], Math.min(e[2], p[2]))];
    if (o.ball) { var L = Math.hypot(p[0], p[1], p[2]) || 1e-6, rr = e[0]; return L <= rr ? { q: p.slice(), inside: true, n: [p[0] / L, p[1] / L, p[2] / L], depth: rr - L } : { q: [p[0] / L * rr, p[1] / L * rr, p[2] / L * rr] }; }
    if (o.wedge) { // slope: y / ey = z / ez (high at +z); solid side is below it
      var nl = Math.hypot(e[2], e[1]), n = [0, e[2] / nl, -e[1] / nl], f = function (v) { return (v[1] * e[2] - v[2] * e[1]) / nl; };
      for (var it = 0; it < 3; it++) { var fq = f(q); if (fq <= 0) break; q = [q[0], q[1] - n[1] * fq, q[2] - n[2] * fq]; q = [Math.max(-e[0], Math.min(e[0], q[0])), Math.max(-e[1], Math.min(e[1], q[1])), Math.max(-e[2], Math.min(e[2], q[2]))]; }
      var ins = Math.abs(p[0]) <= e[0] && Math.abs(p[1]) <= e[1] && Math.abs(p[2]) <= e[2] && f(p) <= 0;
      if (ins) { var best = { n: n, depth: -f(p) }; [[1, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach(function (a) { var dpt = e[a[0] ? 0 : a[1] ? 1 : 2] - (a[0] * p[0] + a[1] * p[1] + a[2] * p[2]); if (dpt < best.depth) best = { n: a, depth: dpt }; }); return { q: p.slice(), inside: true, n: best.n, depth: best.depth }; }
      return { q: q };
    }
    if (Math.abs(p[0]) <= e[0] && Math.abs(p[1]) <= e[1] && Math.abs(p[2]) <= e[2]) {
      var bi = 0, bd = 1e9; for (var i = 0; i < 3; i++) { var dd = e[i] - Math.abs(p[i]); if (dd < bd) { bd = dd; bi = i; } }
      var nn = [0, 0, 0]; nn[bi] = p[bi] >= 0 ? 1 : -1; return { q: p.slice(), inside: true, n: nn, depth: bd };
    }
    return { q: q };
  }
  function pushOutObb(a) {
    if (!obbs.length) return;
    var R = HX, lo = a.p[1], hi = a.p[1] + HH;
    for (var k = 0; k < obbs.length; k++) {
      var b = obbs[k];
      if (a.p[0] + R < b.x || a.p[0] - R > b.x + b.w || a.p[2] + R < b.z || a.p[2] - R > b.z + b.d || hi < b.y || lo > b.y + b.h) continue;
      var o = obbInfo(b), r = o.r;
      [R, HH / 2, HH - R].forEach(function (oy) {
        var w = [a.p[0] - o.c[0], a.p[1] + oy - o.c[1], a.p[2] - o.c[2]];
        var l = [r[0] * w[0] + r[3] * w[1] + r[6] * w[2], r[1] * w[0] + r[4] * w[1] + r[7] * w[2], r[2] * w[0] + r[5] * w[1] + r[8] * w[2]]; // R^T w
        var c = closestLocal(o, l), nL, depth;
        if (c.inside) { nL = c.n; depth = c.depth + R; }
        else { var dv = [l[0] - c.q[0], l[1] - c.q[1], l[2] - c.q[2]], dist = Math.hypot(dv[0], dv[1], dv[2]); if (dist >= R || dist < 1e-6) return; nL = [dv[0] / dist, dv[1] / dist, dv[2] / dist]; depth = R - dist; }
        var n = [r[0] * nL[0] + r[1] * nL[1] + r[2] * nL[2], r[3] * nL[0] + r[4] * nL[1] + r[5] * nL[2], r[6] * nL[0] + r[7] * nL[1] + r[8] * nL[2]];
        if (n[1] > .55) { a.p[1] += Math.min(depth / n[1], 2); if (a.v[1] < 0) a.v[1] = 0; a.ground = true; a.groundBox = b; } // stand on slopes without sliding
        else if (n[1] > -.2 && a.wasGround && !o.ball && !o.wedge && b.y + b.h - a.p[1] > 0 && b.y + b.h - a.p[1] <= STEP && !stepBlocked(a, b)) { a.p[1] = b.y + b.h; a.ground = true; a.groundBox = b; } // a rotated step
        else { a.p[0] += n[0] * depth; a.p[2] += n[2] * depth; if (n[1] < -.55) { a.p[1] += n[1] * depth; if (a.v[1] > 0) a.v[1] = 0; } }
      });
    }
  }
  /* spatial grid: physics only looks at the parts near the Eggo, so a Nest can have tens of thousands of parts.
   * Moving parts and very big ones are always checked. Rebuilt when parts are added, removed or start moving. */
  var GRID = 24, gridMap = null, gridAll = [], gridLen = -1, gridDirty = true, gridStamp = 0;
  function buildGrid() {
    gridMap = new Map(); gridAll = []; gridLen = boxes.length; gridDirty = false;
    for (var k = 0; k < boxes.length; k++) {
      var b = boxes[k];
      if (b.dynamic || b.mover || b.w > GRID * 6 || b.d > GRID * 6) { gridAll.push(b); continue; }
      var i0 = Math.floor(b.x / GRID), i1 = Math.floor((b.x + b.w) / GRID), j0 = Math.floor(b.z / GRID), j1 = Math.floor((b.z + b.d) / GRID);
      for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) { var key = i * 65536 + j, L = gridMap.get(key); if (!L) gridMap.set(key, L = []); L.push(b); }
    }
  }
  // the parts whose footprint may touch the area x0..x1, z0..z1 (filled into out, which is returned)
  function near(x0, z0, x1, z1, out) {
    if (gridDirty || boxes.length !== gridLen) buildGrid();
    out.length = 0; var st = ++gridStamp;
    for (var k = 0; k < gridAll.length; k++) { gridAll[k]._g = st; out.push(gridAll[k]); }
    var i0 = Math.floor(x0 / GRID), i1 = Math.floor(x1 / GRID), j0 = Math.floor(z0 / GRID), j1 = Math.floor(z1 / GRID);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) { out.length = 0; for (k = 0; k < boxes.length; k++) out.push(boxes[k]); return out; }
    for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) { var L = gridMap.get(i * 65536 + j); if (!L) continue; for (k = 0; k < L.length; k++) if (L[k]._g !== st) { L[k]._g = st; out.push(L[k]); } }
    return out;
  }
  var nearA = [], nearB = [], nearC = [];
  var STEP = nest.user ? 2.1 : 1.05; // how high a ledge the Eggo walks up without jumping
  function moveAxis(a, i, dv) {
    a.p[i] += dv; var bb = abox(a), m = Math.abs(dv) + 1, cand = near(bb.x - m, bb.z - m, bb.x + bb.w + m, bb.z + bb.d + m, nearA);
    for (var k = 0; k < cand.length; k++) {
      var b = cand[k]; if (!solid(b) || !overlap(bb, b)) continue;
      if (i === 1) { if (dv < 0) { a.p[1] = b.y + b.h; a.ground = true; a.groundBox = b; } else a.p[1] = b.y - HH; a.v[1] = 0; }
      else if (i === 0) {
        // step up small ledges like classic games
        if (b.y + b.h - a.p[1] <= STEP && b.y + b.h - a.p[1] > 0 && a.wasGround && !stepBlocked(a, b)) { a.p[1] = b.y + b.h; a.ground = true; }
        else a.p[0] = dv > 0 ? b.x - HX - 1e-4 : b.x + b.w + HX + 1e-4;
      } else {
        if (b.y + b.h - a.p[1] <= STEP && b.y + b.h - a.p[1] > 0 && a.wasGround && !stepBlocked(a, b)) { a.p[1] = b.y + b.h; a.ground = true; }
        else a.p[2] = dv > 0 ? b.z - HX - 1e-4 : b.z + b.d + HX + 1e-4;
      }
      bb = abox(a);
    }
  }
  function climbAt(a) {
    if (!climbs.length) return null;
    var t = { x: a.p[0] - HX - .45, y: a.p[1] + .2, z: a.p[2] - HX - .45, w: HX * 2 + .9, h: HH - .4, d: HX * 2 + .9 };
    for (var k = 0; k < climbs.length; k++) if (!climbs[k].ghost && overlap(t, climbs[k])) return climbs[k];
    return null;
  }
  function stepBlocked(a, b) { var t = { x: a.p[0] - HX, y: b.y + b.h + .01, z: a.p[2] - HX, w: HX * 2, h: HH, d: HX * 2 }, c = near(t.x - 1, t.z - 1, t.x + t.w + 1, t.z + t.d + 1, nearB); for (var k = 0; k < c.length; k++) if (c[k] !== b && solid(c[k]) && overlap(t, c[k])) return true; return false; }
  function groundBelow(x, y, z) { var top = -1e9, c = near(x - 1, z - 1, x + 1, z + 1, nearC); for (var k = 0; k < c.length; k++) { var b = c[k]; if (!solid(b) && !b.water) continue; if (x > b.x - .5 && x < b.x + b.w + .5 && z > b.z - .5 && z < b.z + b.d + .5 && b.y + b.h <= y + .2 && b.y + b.h > top) top = b.y + b.h; } return top; }

  function inWater(a) {
    var x = a.p[0], y = a.p[1] + HH * .45, z = a.p[2], c = near(x - 1, z - 1, x + 1, z + 1, nearB);
    for (var k = 0; k < c.length; k++) { var b = c[k]; if (b.water && !b.kill && x > b.x && x < b.x + b.w && z > b.z && z < b.z + b.d && y > b.y && y < b.y + b.h) return true; }
    return false;
  }
  var fallY = -60; boxes.forEach(function (b) { if (b.y - 60 < fallY) fallY = b.y - 60; });
  function stepActor(a, dt, ix, iz, jump) {
    if (a.dead) {
      a.dead -= dt;
      a.pieces.forEach(function (q) {
        q.v[1] -= 110 * dt; for (var i = 0; i < 3; i++) { q.p[i] += q.v[i] * dt; q.r[i] += q.w[i] * dt; }
        var gy = groundBelow(q.p[0], q.p[1] + 1, q.p[2]); if (q.p[1] < gy + .4) { q.p[1] = gy + .4; if (q.v[1] < 0) q.v[1] *= -.3; q.v[0] *= .8; q.v[2] *= .8; q.w = q.w.map(function (x) { return x * .7; }); }
      });
      if (a.dead <= 0) respawnActor(a);
      return;
    }
    // seats: sit by touching one, jump to get up (a VehicleSeat passes the move keys to the game's scripts)
    if (a.seat) {
      var sb = a.seat;
      if (jump && !a.seatJ) { leaveSeat(a, true); }
      else {
        a.seatJ = jump;
        a.p = [sb.x + sb.w / 2, sb.y + sb.h - 1.5, sb.z + sb.d / 2]; a.v = [0, 0, 0]; a.walk = 0; a.ground = true; a.air = false; a.climbing = false;
        if (sb.yaw != null) a.yaw = sb.yaw;
        if (a.isMe && sb.seat === 2 && luaOn) { var inp = a.inp || [0, 0], th = Math.round(inp[1]), stv = Math.round(inp[0]); if (th !== a.seatTh || stv !== a.seatSt) { a.seatTh = th; a.seatSt = stv; window.EggLua.seat(sb.pid, th, stv); } }
        return;
      }
    }
    if (a.seatCool > 0) a.seatCool -= dt;
    var speed = a.speed != null ? a.speed : 16, mx = ix * speed, mz = iz * speed;
    a.v[0] = mx; a.v[2] = mz;
    var sp = Math.hypot(mx, mz);
    if (sp > .5) { if (!(a.isMe && (shiftLock || firstPerson()))) { var tgt = Math.atan2(mx, mz), d = tgt - a.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); a.yaw += d * Math.min(1, dt * 14); } a.phase += dt * 9; a.walk = Math.min(1, a.walk + dt * 6); if (a.emote) a.emote = null; }
    else { a.walk = Math.max(0, a.walk - dt * 6); }
    if (a.isMe && (shiftLock || firstPerson())) a.yaw = camYaw + Math.PI;
    if (jump && a.ground && a.jumpPower !== 0) { a.v[1] = a.jumpPower != null ? a.jumpPower : 50; a.ground = false; if (a.isMe) sfx('jump'); }
    a.v[1] -= gravity * dt; if (a.v[1] < -150) a.v[1] = -150;
    // ladders and trusses: walk into them to climb, stand still to hang on, jump to let go
    var cb = climbAt(a);
    if (cb && !jump) { if (sp > .5) a.v[1] = Math.max(a.v[1], speed * .7); else if (!a.ground) a.v[1] = Math.max(a.v[1], 0); a.climbing = true; } else a.climbing = false;
    // swimming in water (terrain water and water parts that are not deadly): float, hold jump to rise
    a.swim = inWater(a);
    if (a.swim) { a.v[1] += gravity * .87 * dt; if (jump) a.v[1] = Math.max(a.v[1], 16); a.v[1] = Math.max(-14, Math.min(a.v[1], 22)); }
    // ride movers
    if (a.ground && a.groundBox && a.groundBox.mover) { a.p[0] += a.groundBox.mdx || 0; }
    a.wasGround = a.ground; a.ground = false; a.groundBox = null;
    moveAxis(a, 0, a.v[0] * dt); moveAxis(a, 2, a.v[2] * dt);
    if (obbs.length || Math.abs(a.v[1] * dt) > 1) { // small vertical steps so a fast fall can't pass through a slope or a ball
      var dy = a.v[1] * dt, n = Math.max(1, Math.min(20, Math.ceil(Math.abs(dy) / .5)));
      pushOutObb(a); for (var si = 0; si < n; si++) { moveAxis(a, 1, a.v[1] * dt / n); pushOutObb(a); }
    } else moveAxis(a, 1, a.v[1] * dt);
    if (a.isMe && a.ground && !a.seat) {
      var stride = Math.floor(a.phase / Math.PI);
      if (!a.wasGround && a.air) sfx('land');
      else if (a.wasGround && sp > 1 && stride !== a.stride) sfx('step');
      a.stride = stride;
    }
    a.air = !a.ground;
    if (a.p[1] < fallY) crack(a, 'You fell off the world!');
    if (a.isMe && seats.length && !a.dead && !(a.seatCool > 0)) for (var si2 = 0; si2 < seats.length; si2++) {
      var s2 = seats[si2]; if (s2.seatOff || s2.hidden && !s2.invis) continue;
      if (a.p[0] > s2.x - .7 && a.p[0] < s2.x + s2.w + .7 && a.p[2] > s2.z - .7 && a.p[2] < s2.z + s2.d + .7 && a.p[1] > s2.y - 3 && a.p[1] < s2.y + s2.h + 1.2) { sitOn(a, s2, jump); break; }
    }
  }
  function sitOn(a, b, jumpHeld) {
    if (a.seat === b) return;
    a.seat = b; a.seatJ = !!jumpHeld; a.seatTh = a.seatSt = 0; a.emote = null;
    if (a.isMe && luaOn) window.EggLua.seat(b.pid || 0, 0, 0);
  }
  function leaveSeat(a, jumped) {
    if (!a.seat) return;
    var b = a.seat; a.seat = null; a.seatCool = 1;
    a.p[1] = b.y + b.h + .1; if (jumped) a.v[1] = a.jumpPower != null ? a.jumpPower : 50;
    if (a.isMe && luaOn) window.EggLua.seat(0, 0, 0);
  }
  function respawnActor(a) {
    var sp = null;
    if (world.pickSpawn && !(a.isMe && spawn._cp) && !(a.isMe && spawn._lua)) sp = world.pickSpawn(a.team ? a.team.color : null);
    if (sp) { a.p = sp.p.slice(); if (sp.yaw != null) { a.yaw = sp.yaw; if (a.isMe) camYaw = sp.yaw - Math.PI; } }
    else { a.p = (a.isMe ? spawn : world.spawn).slice(); a.p[0] += (Math.random() - .5) * 4; a.p[2] += (Math.random() - .5) * 4; }
    a.v = [0, 0, 0]; a.dead = 0; a.pieces = null; a.hp = 100;
    if (a.isMe) updateHealth();
  }
  function crack(a, msg) {
    if (a.dead) return;
    a.hp = 0; a.dead = 5;
    a.pieces = Eggo.pieces(a.avatar, catalog, actorState(a));
    if (a.isMe) { sfx('crack'); updateHealth(); toast('Crack!', msg || 'Respawning…'); if (net) net.send({ t: 'crack' }); }
  }
  function damage(a, n, msg) { if (a.dead) return; a.hp = Math.max(0, a.hp - n); if (a.isMe) { sfx('hurt'); updateHealth(); } if (a.hp <= 0) crack(a, msg); }
  function heldBy(a) { return a.isMe ? heldGear : a.eq == null ? null : a.gearNow && a.gearNow.node === a.eq ? a.gearNow : gearModels[a.eq]; }
  function actorState(a, t) {
    var held = heldBy(a);
    var st = { p: a.p, yaw: a.yaw, walk: a.walk, phase: a.phase, air: a.air && !a.dead && !a.climbing, emote: a.emote, t: t || now, climb: !!a.climbing && !a.ground, sit: !!(a.seat || a.sitting), hold: !!(held && held.model && held.model.length) };
    if (a.swingT != null) { st.swing = (now - a.swingT) / .35; st.hold = true; if (st.swing > 1) a.swingT = null; }
    if (a.anim) st.pose = animPose(a);
    if (a.arms) { var P = {}, k; if (st.pose) for (k in st.pose) P[k] = st.pose[k]; for (k in a.arms) { var l = a.arms[k], q = l[l.length - 1]; if (!P[k] || !q.motor) P[k] = q.p && !q.motor ? { q: q.q, p: q.p } : q.q; } st.pose = P; } // arms that a script welded in place
    return st;
  }
  /* animations saved in an imported game, played on the Eggo (joint turns between keyframes) */
  var animsByName = {}; (nest.anims || []).forEach(function (an) { animsByName[an.name] = an; });
  function startAnim(a, name, speed, loop, stop) {
    var an = animsByName[name]; if (!an) return;
    if (stop) { if (a.anim && a.anim.data === an) a.anim = null; return; }
    a.anim = { data: an, t0: now, speed: speed || 1, loop: loop != null ? loop : an.loop };
  }
  function slerp(q, r, k) {
    var d = q[0] * r[0] + q[1] * r[1] + q[2] * r[2] + q[3] * r[3], s = d < 0 ? -1 : 1;
    var o = [q[0] + (r[0] * s - q[0]) * k, q[1] + (r[1] * s - q[1]) * k, q[2] + (r[2] * s - q[2]) * k, q[3] + (r[3] * s - q[3]) * k], L = Math.hypot(o[0], o[1], o[2], o[3]) || 1;
    return [o[0] / L, o[1] / L, o[2] / L, o[3] / L];
  }
  function animPose(a) {
    var A = a.anim, an = A.data, len = Math.max(.001, an.len), t = (now - A.t0) * A.speed;
    if (t > len) { if (A.loop) t = t % len; else { a.anim = null; return null; } }
    var pose = {};
    Object.keys(an.tracks).forEach(function (j) {
      var tr = an.tracks[j]; if (!tr.length) return;
      var i = 0; while (i < tr.length - 1 && tr[i + 1][0] <= t) i++;
      var k0 = tr[i], k1 = tr[Math.min(tr.length - 1, i + 1)], span = k1[0] - k0[0], k = span > 0 ? Math.max(0, Math.min(1, (t - k0[0]) / span)) : 0;
      pose[j] = slerp(k0.slice(1), k1.slice(1), k);
    });
    return pose;
  }
  // a tool in the hand: Roblox puts the handle at the bottom of the right arm, turned by the tool's grip
  function c4(m) { return [m[3], m[6], m[9], 0, m[4], m[7], m[10], 0, m[5], m[8], m[11], 0, m[0], m[1], m[2], 1]; }
  var HAND = null, toolPics = [], heldUp = null;
  function heldDraw(handM, held, list) {
    var Gi = M.inv(c4(held.grip || [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1])) || M.id();
    HAND = HAND || M.chain(M.RY(Math.PI), M.T(0, -1, 0), M.RX(-Math.PI / 2));
    var H = M.chain(handM, HAND, Gi);
    held.model.forEach(function (q) {
      var W = M.mul(H, c4(q.m)), s3 = q.s, mesh = 'cube', m; if (q.alpha != null && q.alpha < .02) return;
      if (q.md && !q.box) { q.box = { w: s3[0], h: s3[1], d: s3[2], x: 0, y: 0, z: 0 }; window.EggAssets.look(q.box, q.md, nest.assets); }
      var v = q.box && q.box.v, holder = { x: H[12] - 3, y: H[13] - 3, z: H[14] - 3, w: 6, h: 6, d: 6, alpha: q.alpha };
      (Array.isArray(q.pics) ? q.pics : []).forEach(function (k) { var u = assetUrl(k.a); if (u) toolPics.push({ b: { x: holder.x, y: holder.y, z: holder.z, w: 6, h: 6, d: 6, shape: v ? v.shape : q.shape, mesh: v ? v.mesh : q.mesh }, face: k.f, url: u, alpha: 1 - (k.al || 0), m: v ? M.chain(W, M.T(v.o[0], v.o[1], v.o[2]), M.S(v.s[0], v.s[1], v.s[2])) : M.chain(W, M.S(s3[0], s3[1], s3[2])) }); });
      if (v) {
        var pm = SE.shapeMatrix(M.chain(W, M.T(v.o[0], v.o[1], v.o[2])), v.shape, v.s, v.mesh), io = { mesh: pm.mesh, m: pm.m, c: hex(q.c || '#a3a2a5') }; if (q.alpha != null && q.alpha < .97) io.alpha = q.alpha; list.push(io);
        var tu = q.md.tex && q.md.t === 'FileMesh' && assetUrl(q.md.tex); if (tu) toolPics.push({ b: holder, mesh: 1, gk: v.mesh, url: tu, c: q.md.c ? hex(q.md.c) : null, m: pm.m }); return;
      }
      if (q.shape === 'ball') { var k = Math.min(s3[0], s3[1], s3[2]); m = M.chain(W, M.S(k, k, k)); mesh = 'sphere'; }
      else if (q.shape === 'cyl') { var dd = Math.min(s3[1], s3[2]); m = M.chain(W, M.RZ(Math.PI / 2), M.S(dd, s3[0], dd)); mesh = 'cyl'; }
      else if (q.shape === 'wedge') { m = M.chain(W, M.S(s3[0], s3[1], s3[2]), M.RY(Math.PI)); mesh = 'wedge'; }
      else if (q.shape === 'cwedge') { m = M.chain(W, M.S(s3[0], s3[1], s3[2])); mesh = 'cwedge'; }
      else { m = M.chain(W, M.S(s3[0], s3[1], s3[2])); if (q.shape === 'mesh' && SE.hasMesh(q.mesh)) mesh = q.mesh; }
      if (q.alpha != null && q.alpha < .02) return;
      var it = { mesh: mesh, m: m, c: hex(q.c || '#a3a2a5') }; if (q.alpha != null && q.alpha < .97) it.alpha = q.alpha;
      list.push(it);
    });
    return H;
  }

  /* ---------------- camera & input ---------------- */
  var camYaw = 0, camPitch = .32, camDist = 15, shiftLock = false, keys = {}, stick = [0, 0], jumpHeld = false;
  var cam = { eye: [0, 10, 20], target: [0, 0, 0], fov: 1.22, near: .4, far: eng.mode === 'webgl' ? 2000 : 900 };
  var tool = -1, toolList = [], color = 2, brick = 1, undo = [], hover = null;
  var PAL = [['White', '#f2f0e6'], ['Yolk', '#f5a623'], ['Red', '#c4281c'], ['Yellow', '#f5cd30'], ['Green', '#4b974b'], ['Blue', '#0d69ac'], ['Lavender', '#8b6fc9'], ['Brown', '#a0703c'], ['Stone', '#a3a2a5'], ['Charcoal', '#2b2b2e'], ['Pink', '#ff7fb0'], ['Teal', '#1fa39a']];
  var BRICKS = [[2, 1, 2, '2×2'], [4, 1, 2, '4×2'], [4, 1, 4, '4×4'], [8, 1, 2, '8×2'], [2, 3, 2, 'Tall']];
  var TOOLDEF = { build: ['Build', '+'], paint: ['Paint', 'RGB'], delete: ['Delete', '×'], toss: ['Egg Toss', 'O'], sword: ['Sword', 'SW'], blaster: ['Blaster', 'BL'] };
  // gear: tools from a Roblox-style game (its StarterPack), held in the hand; their scripts decide what they do
  var gear = [], gearModels = {}, heldGear = null;
  function baseTools() { return nest.tools.filter(function (k) { return k !== 'walk'; }).concat(nest.gear ? [] : ['toss']); }
  toolList = baseTools();
  function tdef(k) { if (/^gear:/.test(k)) { var g = gearById(+k.slice(5)); return [g ? g.name : 'Tool', 'T', g && g.tip]; } return TOOLDEF[k]; }
  // a tool's picture in the hotbar: its own image (an Eggverse asset id in TextureId), or a drawing of its parts seen from the side
  var gearIcons = {};
  function gearIcon(id) {
    if (gearIcons[id] !== undefined) return gearIcons[id];
    var g = gearById(id), gm = g && g.node != null ? gearModels[g.node] : null;
    if (g && g.icon) return (gearIcons[id] = assetUrl(g.icon));
    if (!gm || !gm.model || !gm.model.length) return (gearIcons[id] = null);
    var polys = [], lo = [1e9, 1e9], hi = [-1e9, -1e9];
    gm.model.forEach(function (q) {
      if (q.alpha != null && q.alpha < .1) return;
      var m = c4(q.m), s = q.s, pts = [], zs = 0;
      for (var i = 0; i < 8; i++) {
        var p = M.pt(m, [(i & 1 ? .5 : -.5) * s[0], (i & 2 ? .5 : -.5) * s[1], (i & 4 ? .5 : -.5) * s[2]]);
        var x = p[2] * .94 + p[0] * .34, y = p[1]; zs += p[0] * .94 - p[2] * .34; pts.push([x, y]);
        lo = [Math.min(lo[0], x), Math.min(lo[1], y)]; hi = [Math.max(hi[0], x), Math.max(hi[1], y)];
      }
      polys.push({ pts: hull(pts), c: q.c || '#a3a2a5', z: zs / 8 });
    });
    if (!polys.length) return (gearIcons[id] = null);
    var cvs = document.createElement('canvas'); cvs.width = cvs.height = 64; var x = cvs.getContext('2d');
    var sc = 54 / Math.max(hi[0] - lo[0], hi[1] - lo[1], .1), ox = 32 - (lo[0] + hi[0]) / 2 * sc, oy = 32 + (lo[1] + hi[1]) / 2 * sc;
    polys.sort(function (a, b) { return a.z - b.z; }).forEach(function (pg) {
      x.beginPath(); pg.pts.forEach(function (p, i) { var px = ox + p[0] * sc, py = oy - p[1] * sc; if (i) x.lineTo(px, py); else x.moveTo(px, py); }); x.closePath();
      x.fillStyle = pg.c; x.fill(); x.strokeStyle = 'rgba(0,0,0,.45)'; x.lineWidth = 1.5; x.stroke();
    });
    return (gearIcons[id] = cvs.toDataURL());
  }
  function hull(p) { // convex hull (monotone chain) of 2D points
    p = p.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    function cr(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
    var L = [], U = [];
    p.forEach(function (q) { while (L.length >= 2 && cr(L[L.length - 2], L[L.length - 1], q) <= 0) L.pop(); L.push(q); });
    for (var i = p.length - 1; i >= 0; i--) { var q = p[i]; while (U.length >= 2 && cr(U[U.length - 2], U[U.length - 1], q) <= 0) U.pop(); U.push(q); }
    return L.slice(0, -1).concat(U.slice(0, -1));
  }
  function gearById(id) { for (var i = 0; i < gear.length; i++) if (gear[i].id === id) return gear[i]; return null; }
  var toolPaths = {
    build: 'M3 8l9-5 9 5v9l-9 5-9-5z M3 8l9 5 9-5 M12 13v9',
    paint: 'M4 4h14v7H4z M18 7h3v7h-9v7',
    delete: 'M4 6h16 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
    toss: 'M12 2C8 2 4 11 4 15a8 7 0 0 0 16 0C20 11 16 2 12 2z',
    sword: 'M7 14L17 4l4-1-1 4-10 10 M4 12l8 8 M8 16l-5 5',
    blaster: 'M3 6h18v7H11l-2 7H4l2-7H3z M17 6v7',
    gear: 'M3 8h18v12H3z M8 8V4h8v4 M3 13h18 M12 12v3'
  };
  function renderHotbar() {
    var scroll = $('hotbar').scrollLeft;
    $('hotbar').innerHTML = toolList.map(function (k, i) {
      var d = tdef(k), imported = /^gear:/.test(k), ic = imported && gearIcon(+k.slice(5));
      var icon = ic ? '<img class="gimg" alt="" src="' + esc(ic) + '">' :
        '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="' + toolPaths[imported ? 'gear' : k] + '"/></svg>';
      return '<button class="slot" data-t="' + i + '" aria-pressed="' + (i === tool) +
        '" title="' + esc(d[2] || d[0]) + (i < 9 ? ' (' + (i + 1) + ')' : '') + '">' +
        (i < 9 ? '<i>' + (i + 1) + '</i>' : '') + icon + '<span>' + esc(d[0]) + '</span></button>';
    }).join('');
    $('hotbar').scrollLeft = scroll;
    revealSlot();
  }
  function revealSlot() {
    var bar = $('hotbar'), slot = bar.children[tool];
    if (!slot) return;
    if (slot.offsetLeft < bar.scrollLeft) bar.scrollLeft = slot.offsetLeft;
    else if (slot.offsetLeft + slot.offsetWidth > bar.scrollLeft + bar.clientWidth)
      bar.scrollLeft = slot.offsetLeft + slot.offsetWidth - bar.clientWidth;
  }
  renderHotbar();
  $('palette').innerHTML = PAL.map(function (p, k) { return '<button data-c="' + k + '" title="' + p[0] + '" aria-label="' + p[0] + '" aria-pressed="' + (k === color) + '" style="background:' + p[1] + '"></button>'; }).join('') +
    BRICKS.map(function (b, k) { return '<button class="sz" data-b="' + k + '" aria-pressed="' + (k === brick) + '">' + b[3] + '</button>'; }).join('');
  function toolName() { return toolList[tool] || 'walk'; }
  function setTool(i, quiet) {
    if (i < 0 || i >= toolList.length) return;
    var before = toolName();
    leaveDetector();
    tool = tool === i ? -1 : i; if (!quiet) sfx('click');
    var after = toolName();
    if (!quiet && luaOn && before !== after && (/^gear:/.test(before) || /^gear:/.test(after))) window.EggLua.equip(/^gear:/.test(after) ? +after.slice(5) : 0);
    Array.prototype.forEach.call($('hotbar').children, function (b) { b.setAttribute('aria-pressed', +b.dataset.t === tool); });
    revealSlot();
    $('palette').hidden = !(toolName() === 'build' || toolName() === 'paint');
    hover = null;
  }
  $('hotbar').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { setTool(+b.dataset.t); cv.focus(); } });
  $('palette').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c != null) { color = +b.dataset.c; Array.prototype.forEach.call($('palette').querySelectorAll('[data-c]'), function (x) { x.setAttribute('aria-pressed', +x.dataset.c === color); }); }
    if (b.dataset.b != null) { brick = +b.dataset.b; Array.prototype.forEach.call($('palette').querySelectorAll('[data-b]'), function (x) { x.setAttribute('aria-pressed', +x.dataset.b === brick); }); }
    sfx('click'); cv.focus();
  });
  var brickRot = false;

  var town = world.stall ? window.EggTown.create(world, eng, Store, sfx,
    function () { staticDirty = true; },
    function (avatar) { me.avatar = avatar; renderPlayers(); }) : null;
  function typing() { var a = document.activeElement; return a === $('msg') || !!(a && a.closest && a.closest('#gui') && /INPUT|TEXTAREA/.test(a.tagName)); }
  addEventListener('keydown', function (e) {
    if (!started) return; // Native button keyboard handling also works for Retry and Leave.
    if (town && town.active()) return;
    if (typing()) {
      if (e.key === 'Enter') { var t = $('msg').value.trim(); if (t) say(t); $('msg').value = ''; $('msg').blur(); cv.focus(); if (touch) $('chat').classList.add('closed'); }
      else if (e.key === 'Escape') { $('msg').value = ''; $('msg').blur(); cv.focus(); }
      return;
    }
    var af = document.activeElement; if (af && /^(TEXTAREA|INPUT|SELECT)$/.test(af.tagName)) return; // typing in the Admin Executor or another field
    if (town && promptNear && !e.repeat && e.code === 'KeyE' && $('menu').hidden) {
      e.preventDefault(); usePrompt(); return;
    }
    if (luaOn && !e.repeat && started) { window.EggLua.key(luaKey(e), true); if (promptNear && luaKey(e) === promptNear.key && $('menu').hidden) { beginPrompt(e.code); return; } }
    if (e.key === 'F9' && started) { e.preventDefault(); openMenu(); var ob = $('menu').querySelector('[data-mt="output"]'); if (ob) ob.click(); return; }
    if (e.key === 'Escape') { if (!$('mconfirm').hidden) askLeave(null); else if (!$('menu').hidden) closeMenu(); else openMenu(); return; }
    if (!$('menu').hidden) { if ($('mconfirm').hidden && !e.repeat && (e.code === 'KeyR' || e.code === 'KeyL')) { e.preventDefault(); askLeave(e.code === 'KeyR' ? 'reset' : 'leave'); } return; }
    if (e.key === '/' || e.key === 'Enter') { e.preventDefault(); $('msg').focus(); return; }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); doUndo(); return; }
    if (e.code === 'KeyR' && toolName() === 'build') { brickRot = !brickRot; sfx('click'); return; }
    if (e.key === 'Shift') { toggleLock(); return; }
    if (/^Digit[1-9]$/.test(e.code)) { if (!e.repeat) setTool(+e.code.slice(5) - 1); return; }
    if (e.code === 'KeyI' || e.code === 'KeyO') { zoom(e.code === 'KeyI' ? .8 : 1.25); return; }
    if (e.code === 'Comma' || e.code === 'Period') { camYaw += (e.code === 'Comma' ? 1 : -1) * Math.PI / 4; return; }
    if (e.code === 'PageUp' || e.code === 'PageDown') { e.preventDefault(); camPitch = clampPitch(camPitch + (e.code === 'PageUp' ? -.26 : .26)); return; }
    if (e.key === 'Tab' && (af === cv || af === document.body)) { e.preventDefault(); $('players').classList.toggle('closed'); return; }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(e.code) >= 0) e.preventDefault();
    keys[e.code] = true;
  });
  function luaKey(e) { return /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit\d$/.test(e.code) ? e.code.slice(5) : e.code; } // E, Q, 1, Space, ShiftLeft…
  addEventListener('keyup', function (e) { keys[e.code] = false; if (luaOn && started) window.EggLua.key(luaKey(e), false); });
  addEventListener('focus', function () { if (started && luaOn) window.EggLua.focus(true); });
  addEventListener('blur', function () {
    for (var k in keys) keys[k] = false;
    if (started && luaOn) window.EggLua.focus(false);
  });
  // zoom all the way in for first person, like the classic camera
  function clampDist(d) { return d < 2.5 ? .5 : Math.min(128, d); }
  function firstPerson() { return camDist < 1; }
  var fpLock = false;
  function setDist(d) {
    var was = firstPerson(); camDist = clampDist(d);
    if (touch || !started || was === firstPerson()) return;
    if (!was && !shiftLock) { fpLock = true; lockMouse(); } else if (was && fpLock) { fpLock = false; if (shiftLock) document.exitPointerLock(); }
  }
  function zoom(f) { setDist(f > 1 && firstPerson() ? 4 : camDist * f); }
  // browsers may refuse the lock (no click yet): the right mouse button still turns the camera
  function lockMouse() { if (!cv.requestPointerLock) return; try { var r = cv.requestPointerLock(); if (r && r.catch) r.catch(function () {}); } catch (e) {} }

  // pointer lock ("shift lock")
  function toggleLock() {
    if (touch) return;
    if (document.pointerLockElement === cv) { document.exitPointerLock(); return; }
    lockMouse();
  }
  document.addEventListener('pointerlockchange', function () { shiftLock = document.pointerLockElement === cv; $('btnLock').classList.toggle('on', shiftLock); $('cross').hidden = !(shiftLock && settings.cross); });
  $('btnLock').onclick = toggleLock;
  document.addEventListener('mousemove', function (e) { if (shiftLock) { camYaw -= e.movementX * .004 * settings.cam; camPitch = clampPitch(camPitch + e.movementY * .0035 * settings.cam * (settings.invert ? -1 : 1)); } });
  function clampPitch(p) { return Math.max(-1.35, Math.min(1.4, p)); }

  // pointers on the canvas: drag to look, tap/click to use tool, pinch to zoom
  var ptrs = {}, pinch = null;
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  cv.addEventListener('pointerdown', function (e) {
    if (!started) return; cv.focus(); try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    ptrs[e.pointerId] = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, b: e.button, type: e.pointerType };
    var ids = Object.keys(ptrs); if (ids.length === 2) { var a = ptrs[ids[0]], b = ptrs[ids[1]]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: camDist }; }
    if (e.button === 0 && heldGear && (shiftLock || e.pointerType === 'mouse')) {
      beginGear(ptrs[e.pointerId], shiftLock ? innerWidth / 2 : e.clientX, shiftLock ? innerHeight / 2 : e.clientY);
    } else if (shiftLock && e.button === 0) useTool(innerWidth / 2, innerHeight / 2);
  });
  cv.addEventListener('pointermove', function (e) {
    var q = ptrs[e.pointerId];
    if (!q && e.pointerType === 'mouse' && !shiftLock) detector(e.clientX, e.clientY, 'MouseHoverEnter');
    if (!q) { if (!touch && toolName() !== 'walk' && toolName() !== 'toss' && !/^gear:/.test(toolName())) hover = pick(e.clientX, e.clientY); else hover = null; return; }
    var dx = e.clientX - q.x, dy = e.clientY - q.y; q.x = e.clientX; q.y = e.clientY;
    if (Math.hypot(q.x - q.sx, q.y - q.sy) > 6) q.moved = true;
    var ids = Object.keys(ptrs);
    if (ids.length === 2 && pinch) { var a = ptrs[ids[0]], b = ptrs[ids[1]]; setDist(Math.max(1, pinch.dist) * pinch.d / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y))); return; }
    if (shiftLock) return;
    var look = q.type !== 'mouse' || q.b === 2;
    if (q.moved && look) { var k = q.type === 'mouse' ? .006 : .008; camYaw -= dx * k * settings.cam; camPitch = clampPitch(camPitch + dy * k * .85 * settings.cam * (settings.invert ? -1 : 1)); }
  });
  function ptrUp(e) {
    var q = ptrs[e.pointerId]; if (!q) return; delete ptrs[e.pointerId];
    if (Object.keys(ptrs).length < 2) pinch = null;
    if (!q.moved && q.b === 2) detector(e.clientX, e.clientY, 'RightMouseClick');
    if (q.gearId) { releaseGear(q); return; }
    if (!q.moved && q.b === 0 && !shiftLock) {
      useTool(e.clientX, e.clientY);
      if (heldGear) { beginGear(q, e.clientX, e.clientY); releaseGear(q); }
    }
  }
  // what the mouse points at (for tool scripts: mouse.Hit, mouse.Target)
  function aimAt(px, py) { var r = rayFrom(px, py), h = SE.rayBoxes(r.o, r.d, boxes.filter(function (b) { return !b.ghost || b.pid; }), 1000); return { hit: h ? h.p : [r.o[0] + r.d[0] * 500, r.o[1] + r.d[1] * 500, r.o[2] + r.d[2] * 500], origin: r.o, target: h && h.box.pid ? h.box.pid : null }; }
  function beginGear(q, px, py) {
    if (!luaOn || !heldGear || !me || me.dead || toolName() !== 'gear:' + heldGear.id) return;
    q.gearId = heldGear.id;
    q.aim = aimAt(px, py);
    window.EggLua.act(q.gearId, true, q.aim);
  }
  function releaseGear(q) {
    if (!q || !q.gearId) return;
    window.EggLua.act(q.gearId, false, q.aim);
    q.gearId = null;
  }
  cv.addEventListener('pointerup', ptrUp);
  cv.addEventListener('pointercancel', function (e) {
    releaseGear(ptrs[e.pointerId]); delete ptrs[e.pointerId]; pinch = null;
  });
  addEventListener('blur', function () {
    Object.keys(ptrs).forEach(function (id) { releaseGear(ptrs[id]); });
    ptrs = {}; pinch = null;
  });
  cv.addEventListener('wheel', function (e) { e.preventDefault(); var w = Math.max(-.3, Math.min(.3, e.deltaY * .0015)); if (w) zoom(1 + w); }, { passive: false });

  // touch joystick: appears where the left thumb lands
  var sz = $('stickzone'), st = $('stick'), kn = $('knob'), stickId = null, stickC = null;
  sz.addEventListener('pointerdown', function (e) {
    if (!started) return; e.preventDefault(); stickId = e.pointerId; try { sz.setPointerCapture(e.pointerId); } catch (_) {}
    stickC = [e.clientX, e.clientY]; st.style.left = (e.clientX - 62) + 'px'; st.style.top = (e.clientY - 62) + 'px'; st.style.bottom = 'auto'; st.classList.add('on'); moveStick(e);
  });
  sz.addEventListener('pointermove', function (e) { if (e.pointerId === stickId) moveStick(e); });
  function endStick() { stickId = null; stick = [0, 0]; kn.style.transform = ''; st.classList.remove('on'); st.style.left = ''; st.style.top = ''; st.style.bottom = ''; }
  sz.addEventListener('pointerup', endStick); sz.addEventListener('pointercancel', endStick);
  function moveStick(e) { var x = (e.clientX - stickC[0]) / 55, y = (e.clientY - stickC[1]) / 55, l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick = [x, -y]; kn.style.transform = 'translate(' + (x * 37) + 'px,' + (y * 37) + 'px)'; }
  var jb = $('jump');
  jb.addEventListener('pointerdown', function (e) { e.preventDefault(); jumpHeld = true; jb.classList.add('on'); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { jb.addEventListener(n, function () { jumpHeld = false; jb.classList.remove('on'); }); });

  /* ---------------- tools ---------------- */
  function rayFrom(px, py) { var r = cv.getBoundingClientRect(); return eng.ray((px - r.left) / r.width * 2 - 1, -((py - r.top) / r.height * 2 - 1)); }
  function pick(px, py) { var r = rayFrom(px, py); return SE.rayBoxes(r.o, r.d, boxes, 600); }
  var hoverPid = null;
  function detector(px, py, event) {
    if (!luaOn || !me || me.dead || toolName() !== 'walk') return;
    var hit = pick(px, py), pid = hit && hit.box.pid;
    if (event !== 'MouseHoverEnter' && nest.sync) { var sg = g3.hit(rayFrom(px, py), hit ? hit.t : 200); if (sg && sg.id && sg.t < 60) { if (event === 'MouseClick') { window.EggLua.gui({ ev: 'down', id: sg.id }); window.EggLua.gui({ ev: 'up', id: sg.id }); window.EggLua.gui({ ev: 'click', id: sg.id }); sfx('click'); } return; } }
    if (event === 'MouseHoverEnter') {
      if (pid === hoverPid) return;
      leaveDetector();
      hoverPid = pid;
    }
    if (pid) window.EggLua.click(pid, event, Math.hypot(hit.p[0] - me.p[0], hit.p[1] - me.p[1] - 3, hit.p[2] - me.p[2]));
  }
  function leaveDetector() {
    if (hoverPid) window.EggLua.click(hoverPid, 'MouseHoverLeave', 0);
    hoverPid = null;
  }
  cv.addEventListener('pointerleave', leaveDetector);
  function useTool(px, py) {
    var k = toolName();
    if (k === 'walk') detector(px, py, 'MouseClick'); // ClickDetectors
    if (k === 'walk' || /^gear:/.test(k) || !me || me.dead) return;
    if (k === 'sword') { swing(); return; }
    if (k === 'blaster') { if (now - lastBlast < .25) return; lastBlast = now; var rb = rayFrom(px, py), hb = SE.rayBoxes(rb.o, rb.d, boxes, 600), aimB = hb ? hb.p : [rb.o[0] + rb.d[0] * 300, rb.o[1] + rb.d[1] * 300, rb.o[2] + rb.d[2] * 300]; toss(me, aimB, 'blast'); if (net) net.send({ t: 'toss', aim: aimB, k: 'blast' }); return; }
    if (k === 'toss') { var r = rayFrom(px, py), h = SE.rayBoxes(r.o, r.d, boxes, 600), aim = h ? h.p : [r.o[0] + r.d[0] * 80, r.o[1] + r.d[1] * 80, r.o[2] + r.d[2] * 80]; toss(me, aim); if (net) net.send({ t: 'toss', aim: aim }); return; }
    var hit = pick(px, py); if (!hit) return;
    if (k === 'build') {
      var B = BRICKS[brick], w = B[0], hh = B[1], d = B[2];
      var side = Math.abs(Math.sin(camYaw)) > Math.abs(Math.cos(camYaw)); if (side !== brickRot) { var tmp = w; w = d; d = tmp; }
      var sz3 = [w, hh, d], c = hit.p.map(function (v, i) { return v + hit.n[i] * (sz3[i] * .5 + .01); });
      var nb = { x: Math.round(c[0] - w / 2), y: Math.round(c[1] - hh / 2), z: Math.round(c[2] - d / 2), w: w, h: hh, d: d, c: hex(PAL[color][1]), hexc: PAL[color][1], user: 1 };
      if (overlap(nb, abox(me))) return;
      for (var i = 0; i < boxes.length; i++) if (!boxes[i].kill && overlap(nb, boxes[i])) return;
      if (boxes.filter(function (b) { return b.user; }).length >= 3000) { toast('Brick limit', '3000 bricks per place'); return; }
      boxes.push(nb); undo.push({ k: 'add', b: nb }); afterEdit({ op: 'add', b: [nb.x, nb.y, nb.z, nb.w, nb.h, nb.d, nb.hexc] }); sfx('place');
    } else if (k === 'paint') {
      var b = hit.box; if (b.kill || b.lava) return;
      undo.push({ k: 'paint', b: b, c: b.c, hc: b.hexc || colorCode(b.c) }); b.c = hex(PAL[color][1]); b.hexc = PAL[color][1]; if (!b.user) b.painted = 1;
      afterEdit({ op: 'paint', at: [b.x, b.y, b.z], c: b.hexc }); sfx('place');
    } else if (k === 'delete') {
      var bb = hit.box; if (bb.base || bb.spawn || bb.kill || bb.win || bb.checkpoint) { toast('Locked', 'That part belongs to the map'); return; }
      boxes.splice(boxes.indexOf(bb), 1); undo.push({ k: 'del', b: bb }); afterEdit({ op: 'del', at: [bb.x, bb.y, bb.z] }); sfx('crack');
    }
  }
  function afterEdit(op) { staticDirty = true; savePlace(); if (net && op) net.send({ t: 'edit', e: op }); }
  function colorCode(rgb) {
    return '#' + rgb.slice(0, 3).map(function (v) {
      return ('0' + Math.round(v * 255).toString(16)).slice(-2);
    }).join('');
  }
  function doUndo() {
    var u = undo.pop(); if (!u) return;
    var index = boxes.indexOf(u.b);
    if (u.k === 'del' ? boxes.some(function (b) { return overlap(b, u.b); }) : index < 0) {
      toast('Cannot undo', 'The build has changed');
      return;
    }
    if (u.k === 'add') { boxes.splice(index, 1); afterEdit({ op: 'del', at: [u.b.x, u.b.y, u.b.z] }); }
    else if (u.k === 'paint') { u.b.c = u.c; u.b.hexc = u.hc; afterEdit(u.hc ? { op: 'paint', at: [u.b.x, u.b.y, u.b.z], c: u.hc } : null); }
    else { boxes.push(u.b); afterEdit({ op: 'add', b: [u.b.x, u.b.y, u.b.z, u.b.w, u.b.h, u.b.d, u.b.hexc || colorCode(u.b.c)] }); }
  }
  function findBoxAt(at) { for (var i = 0; i < boxes.length; i++) { var b = boxes[i]; if (b.x === at[0] && b.y === at[1] && b.z === at[2]) return b; } return null; }
  function applyEdit(e) {
    if (e.op === 'add') { var q = e.b; if (!findBoxAt(q)) boxes.push({ x: q[0], y: q[1], z: q[2], w: q[3], h: q[4], d: q[5], c: hex(q[6]), hexc: q[6], user: 1 }); }
    else if (e.op === 'del') { var b = findBoxAt(e.at); if (b && !b.base && !b.spawn) boxes.splice(boxes.indexOf(b), 1); }
    else if (e.op === 'paint') { var p = findBoxAt(e.at); if (p) {
      // Never undo over someone else's newer paint or remove their edited brick.
      undo = undo.filter(function (u) { return u.b !== p; });
      p.c = hex(e.c); p.hexc = e.c; } }
    staticDirty = true;
  }

  // egg toss projectiles + splats
  var shots = [], bits = [];
  var lastBlast = -9, lastSwing = -9;
  function toss(a, aim, kind) {
    var c = Math.cos(a.yaw), s = Math.sin(a.yaw), from = [a.p[0] + 1.5 * c, a.p[1] + 4.6, a.p[2] - 1.5 * s];
    var d = [aim[0] - from[0], aim[1] - from[1], aim[2] - from[2]], L = Math.hypot(d[0], d[1], d[2]) || 1, blast = kind === 'blast', sp = blast ? 160 : 60;
    shots.push({ p: from, v: [d[0] / L * sp, d[1] / L * sp + (blast ? 0 : 6), d[2] / L * sp], t: blast ? 2 : 3, by: a, blast: blast, c: blast ? [1, .85, .2] : hex(['#ff7fb0', '#3b9be0', '#f5cd30', '#4bd18a'][Math.random() * 4 | 0]) });
    a.emote = null; if (a.isMe) sfx('toss');
  }
  // combat tools: you only ever hurt others through the server (it checks the distance); bots are hurt here
  function hurtOther(a, n, k) {
    if (a.isMe || a.dead) return;
    if (a.remote) { if (net) net.send({ t: 'hit', id: a.id, k: k }); }
    else damage(a, n, 'Hit by ' + me.name);
  }
  function swing() {
    if (now - lastSwing < .45) return; lastSwing = now;
    me.emote = 'cheer'; me.emoteT = 0; sfx('toss');
    var fx = Math.sin(me.yaw), fz = Math.cos(me.yaw);
    actors.forEach(function (a) {
      if (a === me || a.dead) return;
      var dx = a.p[0] - me.p[0], dz = a.p[2] - me.p[2], dist = Math.hypot(dx, dz);
      if (dist < 7 && Math.abs(a.p[1] - me.p[1]) < 5 && (dx * fx + dz * fz) / (dist || 1) > .2) { hurtOther(a, 25, 'sword'); splat([a.p[0], a.p[1] + 3, a.p[2]], [1, 1, 1]); }
    });
  }
  function splat(p, c) { for (var i = 0; i < 10; i++) bits.push({ p: p.slice(), v: [(Math.random() - .5) * 18, Math.random() * 14, (Math.random() - .5) * 18], t: .8 + Math.random() * .4, c: Math.random() < .5 ? c : [1, .9, .3] }); }

  /* ---------------- chat ---------------- */
  var Filter = window.EggFilter, safeOnly = false;
  // each player keeps one chat color, picked from their name
  var NAME_COLORS = ['#ff7a6b', '#6bb8ff', '#6fdc8c', '#c79bff', '#ffb35c', '#ffe066', '#ff9ed2', '#7fe3dc'];
  function nameColor(n) { var h = 0; for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0; return NAME_COLORS[h % NAME_COLORS.length]; }
  // the chat keeps its history: scroll up to read older messages (200 kept)
  function log(who, text, sys) {
    var L = $('log'), atEnd = L.scrollHeight - L.scrollTop - L.clientHeight < 30;
    var p = document.createElement('p'); if (sys) p.className = 'sys'; var b = document.createElement('b'); b.textContent = who + ': '; if (!sys) b.style.color = nameColor(who); if (!sys || who !== 'Eggverse') p.appendChild(b); p.appendChild(document.createTextNode(text)); L.appendChild(p);
    while (L.children.length > 200) L.firstChild.remove();
    if (atEnd) L.scrollTop = L.scrollHeight;
  }
  /* Output: script messages and errors (Game menu > Output, or F9), like a developer console */
  var outLines = 0, outErrs = 0, seenErr = {};
  function output(text, err) {
    var o = $('outlog'); if (!o) return;
    var d = document.createElement('div'); d.className = err ? 'x' : ''; d.textContent = new Date().toLocaleTimeString() + '  ' + text; o.appendChild(d);
    while (o.children.length > 300) o.firstChild.remove();
    o.scrollTop = o.scrollHeight; outLines++;
    if (err) { outErrs++; var t = $('menu').querySelector('[data-mt="output"]'); if (t) t.textContent = 'Output (' + outErrs + ')'; }
  }
  function bubble(a, text) { a.bub.textContent = text; a.bub.hidden = false; a.bubT = 6; }
  var lastSay = 0;
  function say(text) {
    text = String(text).slice(0, 120);
    var em = /^\/e\s+(wave|dance|cheer)$/i.exec(text) || /^\/(wave|dance|cheer)$/i.exec(text);
    if (em) { me.emote = em[1].toLowerCase(); me.emoteT = 0; if (net) net.send({ t: 'emote', e: me.emote }); return; }
    if (now - lastSay < .8) { log('Eggverse', 'Slow down a little!', true); return; }
    if (safeOnly && Filter.SAFE_ALL.indexOf(text) < 0) { openSafe(); return; }
    var r = Filter.check(text);
    if (r.action === 'blocked') { log('Eggverse', Filter.REASONS[r.reason] || 'That message was not sent.', true); return; }
    lastSay = now; text = r.text;
    log(me.name, text); bubble(me, text);
    if (window.EggLua) window.EggLua.chat(me, text);
    if (net) net.send({ t: 'chat', text: text });
    else botsReact(text);
  }
  // Safe Chat: ready-made messages for guests and anyone who turned it on
  function openSafe() {
    var el = $('safe'); el.hidden = !el.hidden; if (el.hidden) return;
    el.innerHTML = Object.keys(Filter.SAFE).map(function (k) { return '<div class="sc"><b>' + esc(k) + '</b>' + Filter.SAFE[k].map(function (t) { return '<button>' + esc(t) + '</button>'; }).join('') + '</div>'; }).join('') + '<p class="sn">' + (profile.guest ? 'Guests use Safe Chat. Create a free account to type.' : 'Safe Chat is on (change it on your Profile).') + '</p>';
  }
  $('safe').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; say(b.textContent); $('safe').hidden = true; cv.focus(); });
  function setSafe(on) { safeOnly = on; $('msg').placeholder = on ? 'Click here for Safe Chat' : 'To chat click here or press "/" key'; $('msg').readOnly = on; }
  $('msg').addEventListener('mousedown', function (e) { if (safeOnly) { e.preventDefault(); openSafe(); } });
  // player menu: profile, friend, block, report
  $('plist').addEventListener('click', function (e) {
    var row = e.target.closest('[data-id]'); if (!row) return;
    var a = null; actors.forEach(function (x) { if (String(x.id) === row.dataset.id) a = x; });
    if (!a || a.isMe || a.bot || !net) return;
    var m = $('pmenu'); m.hidden = false; m.dataset.id = a.id;
    m.innerHTML = '<b>' + esc(a.name) + '</b>' + (a.guest ? '' : '<a href="/profile.html?u=' + encodeURIComponent(a.name) + '" target="_blank">View Profile</a>' + (Store.loggedIn() ? '<button data-pa="friend">Add Friend</button><button data-pa="block">Block</button>' : '')) +
      '<button data-pa="mute">' + (a.muted ? 'Unmute chat' : 'Mute chat') + '</button><button data-pa="report" class="r">Report</button><button data-pa="close">Close</button>';
  });
  $('pmenu').addEventListener('click', function (e) {
    var b = e.target.closest('[data-pa]'); if (!b) return; var m = $('pmenu'), id = m.dataset.id, a = byId(id), act = b.dataset.pa;
    if (act === 'close' || !a) { m.hidden = true; return; }
    if (act === 'mute') { a.muted = !a.muted; log('Eggverse', a.muted ? 'You won\'t see chat from ' + a.name + '.' : 'You can see ' + a.name + '\'s chat again.', true); m.hidden = true; return; }
    if (act === 'friend') { Store.friend(a.name).then(function (r) { log('Eggverse', r.state === 'friend' ? 'You are now friends with ' + a.name + '!' : 'Friend request sent to ' + a.name + '.', true); }).catch(function (x) { log('Eggverse', x.message, true); }); m.hidden = true; return; }
    if (act === 'block') { if (!confirm('Block ' + a.name + '?')) return; Store.block(a.name).then(function () { a.muted = true; log('Eggverse', a.name + ' is blocked.', true); }).catch(function (x) { log('Eggverse', x.message, true); }); m.hidden = true; return; }
    if (act === 'report') {
      m.innerHTML = '<b>Report ' + esc(a.name) + '</b>' + [['bullying', 'Bullying'], ['swearing', 'Swearing'], ['dating', 'Dating'], ['personal-info', 'Personal info'], ['scam', 'Scam'], ['inappropriate-name', 'Bad name'], ['inappropriate-avatar', 'Bad avatar'], ['cheating', 'Cheating'], ['self-harm', 'Someone may be in danger'], ['other', 'Other']].map(function (c) { return '<button data-rc="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '<button data-pa="close">Cancel</button>';
      return;
    }
  });
  $('pmenu').addEventListener('click', function (e) { var b = e.target.closest('[data-rc]'); if (!b) return; var m = $('pmenu'); if (net) net.send({ t: 'report', id: m.dataset.id, category: b.dataset.rc }); m.hidden = true; });
  $('msg').addEventListener('focus', function () { for (var k in keys) keys[k] = false; });
  $('btnChat').onclick = function () { var c = $('chat'); c.classList.toggle('closed'); if (!c.classList.contains('closed')) $('msg').focus(); };
  $('btnPlayers').onclick = function () { $('players').classList.toggle('closed'); };
  if (touch) { $('chat').classList.add('closed'); $('players').classList.add('closed'); }

  /* ---------------- toast / status / health ---------------- */
  var toastT = 0;
  function toast(t, sub) { $('toast').innerHTML = esc(t) + (sub ? '<small>' + esc(sub) + '</small>' : ''); $('toast').classList.add('on'); toastT = 2.6; }
  function status(html) { var s = $('status'); if (!html) { s.hidden = true; return; } s.hidden = false; s.innerHTML = html; }
  function updateHealth() { var h = me ? me.hp : 100; $('hpfill').style.width = h + '%'; $('health').classList.toggle('low', h < 35); if (me) $('tbName').textContent = me.name; }

  /* ---------------- bots (offline practice companions) ---------------- */
  var BOT_NAMES = ['Pip', 'Sunny', 'Omelo', 'Bram', 'Yolanda', 'Scramble', 'Henrietta', 'Cluck'];
  var BOT_LINES = ['hi!', 'nice hat', 'this place is egg-cellent', 'anyone wanna race?', 'lol', 'brb', 'wheee', 'I love this nest', 'who wants to build?', 'cool eggo!', 'o/'];
  function randomAvatar(i) {
    var cols = ['#c4281c', '#0d69ac', '#f5cd30', '#4b974b', '#8b6fc9', '#f5a623', '#1fa39a', '#ff7fb0', '#2b2b2e', '#f2f0e6'], r = function () { return cols[Math.random() * cols.length | 0]; };
    var hats = ['hat_party', 'hat_yolkcap', 'hat_straw', 'hat_chick', 'hat_phones', 'hat_antenna', null, null], shells = ['shell_plain', 'shell_speckled', 'shell_polka', 'shell_striped', 'shell_crack'], faces = ['face_smile', 'face_grin', 'face_cool', 'face_sleepy'];
    var arm = r(), leg = r();
    return { colors: { shell: ['#f2f0e6', '#f7e0b5', '#e9cfa3', '#dff1ff', '#ffe1ec'][i % 5], torso: r(), larm: arm, rarm: arm, lleg: leg, rleg: leg }, hat: hats[Math.random() * hats.length | 0], shell: shells[i % shells.length], face: faces[Math.random() * faces.length | 0], back: Math.random() < .3 ? 'back_pack' : null };
  }
  function spawnBots(n) {
    for (var i = 0; i < n; i++) {
      var name = BOT_NAMES[(i + (Math.random() * 8 | 0)) % BOT_NAMES.length] + '_' + (10 + (Math.random() * 89 | 0));
      makeActor({ id: 'bot' + i, name: name, avatar: randomAvatar(i), bot: true, p: [spawn[0] + (Math.random() - .5) * 30, spawn[1] + 2, spawn[2] + (Math.random() - .5) * 30] });
    }
  }
  function stepBot(a, dt) {
    a.think -= dt;
    if (a.think <= 0) {
      a.think = 2 + Math.random() * 5;
      var r = Math.random();
      if (r < .55) a.target = [spawn[0] + (Math.random() - .5) * 70, spawn[2] + (Math.random() - .5) * 70];
      else if (r < .75) { a.target = null; if (Math.random() < .35) { a.emote = ['wave', 'dance', 'cheer'][Math.random() * 3 | 0]; } }
      else if (me && !me.dead) a.target = [me.p[0] + (Math.random() - .5) * 12, me.p[2] + (Math.random() - .5) * 12];
      if (Math.random() < .08) { var line = BOT_LINES[Math.random() * BOT_LINES.length | 0]; bubble(a, line); log(a.name, line); }
    }
    var ix = 0, iz = 0, jump = false;
    if (a.target) {
      var dx = a.target[0] - a.p[0], dz = a.target[1] - a.p[2], L = Math.hypot(dx, dz);
      if (L < 2) a.target = null; else { ix = dx / L * .75; iz = dz / L * .75; if (Math.hypot(a.v[0], a.v[2]) > 1 && a.ground && Math.random() < dt * .6) jump = true; }
      if (a.stuckT === undefined) a.stuckT = 0;
      var moved = a.lastP ? Math.hypot(a.p[0] - a.lastP[0], a.p[2] - a.lastP[1]) : 1; a.lastP = [a.p[0], a.p[2]];
      if (moved < dt * 2) { a.stuckT += dt; if (a.stuckT > .4) { jump = true; } if (a.stuckT > 1.5) { a.target = null; a.stuckT = 0; } } else a.stuckT = 0;
    }
    stepActor(a, dt, ix, iz, jump);
  }
  function botsReact(text) {
    actors.forEach(function (a) {
      if (!a.bot || Math.random() > .4) return;
      setTimeout(function () {
        if (actors.indexOf(a) < 0) return;
        var reply = /\b(hi|hello|hey|oi|ola|olá)\b/i.test(text) ? ['hi ' + me.name + '!', 'hey!', 'hello :)'][Math.random() * 3 | 0] : BOT_LINES[Math.random() * BOT_LINES.length | 0];
        bubble(a, reply); log(a.name, reply);
      }, 700 + Math.random() * 1600);
    });
  }

  /* ---------------- game modes ---------------- */
  var mode = { won: false, eggs: world.eggs ? world.eggs.map(function (e) { return Object.assign({ got: false }, e); }) : null, found: 0, timer: nest.timer || 0, round: null, roundT: 12, hazards: [], floodY: -5, ended: false };
  // Anchor room time to a monotonic clock so frame drops don't slow the match.
  var roomStart = null, roomSeed, huntIndex, huntReset;
  function syncClock(clock) {
    roomStart = performance.now() - clock.elapsed;
    if (roomSeed === clock.seed) return;
    roomSeed = clock.seed;
    clearTimeout(huntReset);
    huntIndex = null;
    mode.stormIndex = null;
    mode.round = null;
    mode.hazards = [];
    if (nest.rounds) setFlood(-5);
  }
  function roomTime() { return (performance.now() - roomStart) / 1000; }
  function resetHunt() {
    mode.eggs.forEach(function (e) { e.got = false; });
    mode.found = 0;
    mode.timer = nest.timer;
    mode.ended = false;
  }
  function syncHunt() {
    var time = roomTime(), period = nest.timer + 8, index = Math.floor(time / period);
    if (index !== huntIndex) {
      if (huntIndex != null) toast('New hunt!', 'The eggs are back');
      resetHunt();
      huntIndex = index;
    }
    mode.timer = Math.max(0, nest.timer - time % period);
  }
  function modeStep(dt) {
    if (!me) return;
    // touches: kill, win, checkpoint
    if (!me.dead) {
      var bb = abox(me); bb.y -= .05; bb.h += .1; bb.x -= .02; bb.w += .04; bb.z -= .02; bb.d += .04;
      var cand = near(bb.x - 1, bb.z - 1, bb.x + bb.w + 1, bb.z + bb.d + 1, nearA);
      for (var i = 0; i < cand.length; i++) {
        var b = cand[i]; if (!overlap(bb, b)) continue;
        if (b.kill) { if (b.water) crack(me, 'Eggs can\'t swim!'); else crack(me, 'Lava is hot!'); return; }
        if (b.checkpoint && (nest.id === 'lava-leap' ? b.checkpoint > (spawn._cp || 0) : spawn._cp !== b.checkpoint)) { spawn = [b.x + b.w / 2, b.y + b.h, b.z + b.d / 2]; spawn._cp = b.checkpoint; sfx('coin'); toast('Checkpoint ' + b.checkpoint, 'Progress saved'); }
        if (b.win && !mode.won) {
          mode.won = true; sfx('win'); me.emote = 'cheer';
          if (nest.user) { toast('You reached the finish!', nest.name); log('Eggverse', me.name + ' reached the finish!', true); continue; }
          Store.reward(nest.reward || 0, 'win:' + nest.id).then(function (n) { toast('You beat ' + nest.name + '!', n ? '+' + n + ' Crumbs' : 'Great run!'); renderPlayers(); });
          log('Eggverse', me.name + ' reached the golden block!', true);
          if (net) net.send({ t: 'chat', text: 'Reached the golden block!' });
        }
      }
    }
    if (mode.eggs) {
      if (roomStart !== null) syncHunt();
      if (!mode.ended) {
        if (roomStart === null) mode.timer -= dt;
        mode.eggs.forEach(function (e) {
          if (mode.timer <= 0 || e.got || me.dead) return;
          if (Math.hypot(e.p[0] - me.p[0], e.p[1] - (me.p[1] + 2), e.p[2] - me.p[2]) < 3.2) {
            e.got = true; mode.found++; sfx('coin'); splat(e.p, e.c);
            Store.reward(nest.eggReward || 5, 'egg:' + nest.id).then(function (n) { if (n) { toast('Egg found!', '+' + n + ' Crumbs'); renderPlayers(); } });
          }
        });
        if (mode.timer <= 0 || mode.found === mode.eggs.length) { mode.ended = true; toast(mode.found === mode.eggs.length ? 'All eggs found!' : 'Time\'s up!', 'You found ' + mode.found + ' of ' + mode.eggs.length + ' eggs'); sfx('win'); if (roomStart === null) huntReset = setTimeout(function () { resetHunt(); toast('New hunt!', 'The eggs are back'); }, 8000); }
      }
      var s = Math.max(0, Math.ceil(mode.timer)), mm = Math.floor(s / 60), ss = s % 60;
      status('Eggs: <b>' + mode.found + '/' + mode.eggs.length + '</b> &nbsp; Time: <b>' + mm + ':' + (ss < 10 ? '0' : '') + ss + '</b>');
    }
    if (nest.rounds) roundsStep(dt);
  }
  var ROUNDS = [
    { id: 'bricks', name: 'Brick Rain', msg: 'Bricks are falling from the sky!' },
    { id: 'meteors', name: 'Meteor Eggs', msg: 'Giant eggs are crashing down!' },
    { id: 'flood', name: 'Flood', msg: 'The sea is rising! Get up high!' },
    { id: 'wind', name: 'Gusty Wind', msg: 'Hold on to your hats!' }
  ];
  // Give each event its own sequence, independent of FPS and cosmetic randomness.
  function randomStream(seed) {
    return function () {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  function dropHazard(R, rand) {
    if (R === 'bricks') mode.hazards.push({ k: 'brick', p: [(rand() - .5) * 76, 90, (rand() - .5) * 76], v: [0, -20, 0], s: [2 + rand() * 3, 1, 2 + rand() * 3], c: hex(['#c4281c', '#0d69ac', '#f5cd30', '#4b974b', '#a3a2a5'][rand() * 5 | 0]), t: 6 });
    if (R === 'meteors') mode.hazards.push({ k: 'egg', p: [(rand() - .5) * 76, 110, (rand() - .5) * 76], v: [(rand() - .5) * 10, -40, (rand() - .5) * 10], s: [5, 5, 5], c: hex('#ffcf8a'), t: 6 });
  }
  var practiceTime = 0, practiceSeed = Math.floor(Math.random() * 4294967296);
  function roundsStep(dt) {
    practiceTime += dt;
    var time = roomStart === null ? practiceTime : roomTime();
    var seed = roomStart === null ? practiceSeed : roomSeed;
    // First storm after 12s, then 25s of play and a 15s break.
    var index = Math.floor((time - 12) / 40);
    var age = time - 12 - index * 40;
    if (mode.round && (index !== mode.stormIndex || age >= 25)) {
      if (index !== mode.stormIndex) mode.alive = false;
      if (mode.alive && !me.dead) { sfx('win'); Store.reward(nest.reward || 0, 'survive:' + nest.id).then(function (n) { toast('You survived!', n ? '+' + n + ' Crumbs' : ''); renderPlayers(); }); }
      else toast('Round over', 'Survive the next one!');
      mode.round = null;
      mode.hazards = [];
      mode.floodY = -5;
      setFlood(-5);
    }
    if (age >= 25) {
      mode.roundT = 40 - age;
      status('The next storm arrives in <b>' + Math.ceil(mode.roundT) + '</b> seconds');
      return;
    }
    if (!mode.round) {
      mode.stormIndex = index;
      mode.seed = (seed ^ Math.imul(index, 2654435761)) >>> 0;
      mode.round = ROUNDS[Math.floor(randomStream(mode.seed)() * ROUNDS.length)];
      mode.alive = !me.dead && age < 1;
      mode.drop = 0;
      toast(mode.round.name, mode.round.msg);
      log('Eggverse', mode.round.msg, true);
      sfx('hurt');
    }
    mode.roundT = 25 - age;
    status('<b>' + mode.round.name + '</b> · survive <b>' + Math.ceil(mode.roundT) + '</b>s');
    if (me.dead) mode.alive = false;
    var R = mode.round.id;
    if (R === 'bricks' || R === 'meteors') {
      var rate = R === 'bricks' ? 9 : 2.2;
      var due = Math.floor(age * rate);
      // Skip missed impacts after a pause or a late join.
      mode.drop = Math.max(mode.drop, Math.floor((age - .15) * rate));
      while (mode.drop < due) {
        dropHazard(R, randomStream(mode.seed ^ Math.imul(++mode.drop, 2246822519)));
      }
    }
    if (R === 'flood') { mode.floodY = Math.min(2.6, -5 + age * .55); setFlood(mode.floodY); }
    if (R === 'wind') actors.forEach(function (a) {
      if (a.dead || a.remote) return;
      a.p[0] += Math.sin(age * .7) * dt * 9;
      a.p[2] += Math.cos(age * .5) * dt * 4;
    });
  }
  var floodBox = null;
  function setFlood(y) {
    if (!floodBox) { floodBox = boxes.filter(function (b) { return b.water && b.kill; })[0]; if (floodBox) floodBox.baseY = floodBox.y; }
    if (!floodBox) return; var ny = Math.max(floodBox.baseY, y - floodBox.h); if (Math.abs(ny - floodBox.y) > .001) { floodBox.y = ny; staticDirty = true; }
  }
  function hazardsStep(dt) {
    for (var i = mode.hazards.length - 1; i >= 0; i--) {
      var h = mode.hazards[i]; h.t -= dt; h.v[1] -= 40 * dt;
      for (var k = 0; k < 3; k++) h.p[k] += h.v[k] * dt;
      var gy = groundBelow(h.p[0], h.p[1] + 4, h.p[2]);
      if (h.p[1] - h.s[1] / 2 < gy) {
        if (h.k === 'egg') { splat(h.p, h.c); actors.forEach(function (a) { if (a.remote) return; var d = Math.hypot(a.p[0] - h.p[0], a.p[2] - h.p[2]); if (d < 9 && Math.abs(a.p[1] - gy) < 6) { damage(a, 45, 'Squashed by a meteor egg!'); a.v[1] = 30; } }); sfx('crack'); mode.hazards.splice(i, 1); continue; }
        h.p[1] = gy + h.s[1] / 2; h.v = [0, 0, 0];
      }
      if (h.k === 'brick' && h.v[1] < -5) actors.forEach(function (a) { if (a.remote || a.dead) return; if (Math.abs(a.p[0] - h.p[0]) < h.s[0] / 2 + 1 && Math.abs(a.p[2] - h.p[2]) < h.s[2] / 2 + 1 && h.p[1] > a.p[1] && h.p[1] < a.p[1] + HH + 1) { damage(a, 30, 'Bonked by a brick!'); h.v = [0, 0, 0]; } });
      if (h.t <= 0) mode.hazards.splice(i, 1);
    }
  }

  /* ---------------- menu ---------------- */
  // Reset and Leave ask first
  var asked = null;
  function askLeave(k) {
    asked = k; $('mconfirm').hidden = !k; $('menuMain').hidden = !!k; if (!k) return;
    $('mcText').textContent = k === 'leave' ? 'Are you sure you want to leave the game?' : 'Are you sure you want to reset your character?';
    $('mcYes').textContent = k === 'leave' ? 'Leave' : 'Reset'; $('mcNo').textContent = k === 'leave' ? "Don't Leave" : "Don't Reset"; $('mcYes').focus();
  }
  $('mcNo').onclick = function () { askLeave(null); };
  $('mcYes').onclick = function () { if (asked === 'leave') { location.href = '/games.html'; return; } askLeave(null); closeMenu(); crack(me, 'Reset'); };
  function openMenu() { askLeave(null); renderMenuPeople(); $('menu').hidden = false; if (document.pointerLockElement) document.exitPointerLock(); }
  function closeMenu() { $('menu').hidden = true; cv.focus(); }
  $('btnMenu').onclick = openMenu;
  $('optQ').value = settings.q; $('optS').value = settings.sound; $('optCam').value = settings.cam;
  function applyView() { cam.fov = settings.fov * Math.PI / 180; document.body.classList.toggle('nonames', !settings.names); document.body.classList.toggle('nochat', !settings.chat); $('fps').hidden = !settings.fps; $('cross').hidden = !(shiftLock && settings.cross); }
  [['optVol', 'vol', 'v'], ['optFov', 'fov', 'v'], ['optInv', 'invert', 'c'], ['optNames', 'names', 'c'], ['optChat', 'chat', 'c'], ['optCross', 'cross', 'c'], ['optFps', 'fps', 'c']].forEach(function (o) {
    var el = $(o[0]); if (o[2] === 'c') el.checked = !!settings[o[1]]; else el.value = settings[o[1]];
    el[o[2] === 'c' ? 'onchange' : 'oninput'] = function () { settings[o[1]] = o[2] === 'c' ? el.checked : +el.value; saveSettings(); applyView(); if (masterGain) masterGain.gain.value = settings.sound === 'off' ? 0 : settings.vol; };
  });
  applyView();
  $('menu').querySelector('.mtabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-mt]'); if (!b) return;
    Array.prototype.forEach.call(this.children, function (x) { x.classList.toggle('on', x === b); });
    Array.prototype.forEach.call($('menu').querySelectorAll('[data-mp]'), function (p) { p.hidden = p.dataset.mp !== b.dataset.mt; });
    if (b.dataset.mt === 'people') renderMenuPeople();
  });
  function renderMenuPeople() {
    var others = actors.filter(function (a) { return !a.isMe; });
    $('mpeople').innerHTML = others.length ? others.map(function (a) { return '<button data-pid="' + esc(a.id) + '">' + esc(a.name) + (a.bot ? ' (bot)' : '') + (a.team ? ' · ' + esc(a.team.name) : '') + '</button>'; }).join('') : '<p class="mnote">Nobody else is here right now.</p>';
  }
  $('mpeople').addEventListener('click', function (e) { var b = e.target.closest('[data-pid]'); if (!b) return; closeMenu(); var row = $('plist').querySelector('[data-id="' + b.dataset.pid + '"]'); if (row) { $('players').classList.remove('closed'); row.click(); } });
  var fpsN = 0, fpsT = 0, wantShot = false;
  $('optQ').onchange = function () { settings.q = this.value; saveSettings(); resize(); };
  $('optS').onchange = function () { settings.sound = this.value; saveSettings(); if (masterGain) master(); };
  $('optCam').oninput = function () { settings.cam = +this.value; saveSettings(); };
  $('menu').addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) { if (e.target === $('menu')) closeMenu(); return; }
    var a = b.dataset.act;
    if (a === 'resume') closeMenu();
    if (a === 'reset' || a === 'leave') askLeave(a);
    if (a === 'full') { closeMenu(); $('btnFull').click(); }
    if (a === 'shot') { closeMenu(); wantShot = true; }
  });
  $('btnZoomIn').onclick = function () { zoom(.8); };
  $('btnZoomOut').onclick = function () { zoom(1.25); };
  $('btnFull').onclick = function () {
    var d = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    var p = (d.requestFullscreen || d.webkitRequestFullscreen); if (p) { var r = p.call(d); if (r && r.then) r.then(lockLandscape).catch(function () {}); }
  };
  function lockLandscape() { try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {}); } catch (e) {} }

  /* ---------------- networking ---------------- */
  var net = null, kickedMsg = null;
  function showKicked(t) { var k = document.createElement('div'); k.className = 'modal'; k.innerHTML = '<div class="win"><div class="wtitle">Disconnected</div><div class="wbody"><p>' + esc(t) + '</p><a class="mbtn" href="/games.html">Leave</a></div></div>'; document.body.appendChild(k); }
  var netTries = 0;
  function startNet() {
    if (!CFG.server || !window.EggNet || /^local:/.test(nest.id)) return false;
    net = window.EggNet.connect(CFG.server, nest.id, profile, {
      room: function (m) {
        if (m.t === 'slog') { output('[server] ' + m.text, m.err); if (m.err && !seenErr[m.text]) { seenErr[m.text] = 1; log('Script error', m.text.slice(0, 160) + ' (F9 for Output)', true); } return; }
        if (!nest.sync || !luaOn) return;
        if (m.t === 'host') { hostId = m.id; epoch = m.epoch; enter(); } else window.EggLua.room(m);
      },
      welcome: function (m) {
        netTries = 0; welcomed = true;
        if (m.clock) syncClock(m.clock);
        log('Eggverse', 'Connected to server · ' + (m.players.length + 1) + ' in this Clutch', true);
        m.players.forEach(addRemote); (m.edits || []).forEach(applyEdit);
        if (m.you) { me.id = m.you.id; me.name = m.you.name; me.role = m.you.role; setExec(!!m.you.exec); me.el.querySelector('.nm').textContent = me.name; setSafe(!!m.you.safeOnly); renderPlayers(); }
        if (nest.sync && luaOn) { (m.passes || []).forEach(function (q) { window.EggLua.room({ t: 'pass', id: q.id, passes: q.passes }); }); if (m.host) { hostId = m.host; epoch = m.epoch; enter(); } }
        if (m.mutedUntil) log('Eggverse', 'You are muted until ' + new Date(m.mutedUntil).toLocaleTimeString() + '.', true);
      },
      join: function (p) { addRemote(p); log('Eggverse', p.name + ' joined', true); },
      leave: function (id) { var a = byId(id); if (a) { log('Eggverse', a.name + ' left', true); if (window.EggLua) window.EggLua.playerRemoved(a); removeActor(a); } },
      state: function (list) { list.forEach(function (s) { var a = byId(s.id); if (!a) return; a.tp = s.p; a.tyaw = s.yaw; a.walk = s.walk; a.air = s.air; if (s.emote !== undefined) a.emote = s.emote; a.eq = s.eq != null ? s.eq : null; a.climbing = !!s.cl; a.sitting = !!s.si; if (s.hp != null && !a.dead) a.hp = s.hp; var tm = s.tm != null && teams[s.tm] ? teams[s.tm] : null; if (tm !== (a.team || null)) setTeam(a, tm); }); },
      chat: function (m) { var a = byId(m.id); if (a && a.muted) return; var n = a ? a.name : m.name; log(n, m.text); if (a) bubble(a, m.text); if (a && window.EggLua) window.EggLua.chat(a, m.text); },
      kicked: function (text) { kickedMsg = text; },
      ls: function (m) { var a = byId(m.id); if (a) { a.stats = m.stats; renderPlayers(); } },
      sys: function (text) { log('Eggverse', text, true); },
      exec: function (m) { runExec(m); },
      announce: function (m) { log('Notice ' + m.by, m.text, true); luaAnnounce('Notice ' + m.text, 5); },
      execaccess: function (m) { setExec(!!m.on); log('Eggverse', m.on ? 'You now have Admin Executor access.' : 'Your Admin Executor access was removed.', true); },
      emote: function (m) { var a = byId(m.id); if (a) a.emote = m.e; },
      anim: function (m) { var a = byId(m.id); if (!a) return; if (m.a === 'slash') a.swingT = now; else startAnim(a, m.a, m.s, null, m.stop); },
      crack: function (m) { var a = byId(m.id); if (a) crack(a); },
      toss: function (m) { var a = byId(m.id); if (a) toss(a, m.aim, m.k); },
      hit: function (m) { if (me && !me.dead) damage(me, Math.max(0, Math.min(m.k === 'gear' ? 100 : 35, +m.n || 0)), (m.k === 'sword' ? 'Slashed by ' : m.k === 'gear' ? 'Hit by ' : 'Blasted by ') + (m.name || 'someone')); },
      edit: function (m) { applyEdit(m.e); },
      avatar: function (m) { var a = byId(m.id); if (a) a.avatar = m.avatar; },
      close: function () {
        if (nest.sync && luaOn && !kickedMsg) {
          actors.filter(function (a) { return a.remote; }).forEach(removeActor); net = null;
          if (!welcomed) { log('Eggverse', 'The server did not answer: you are playing alone.', true); alone(); } // the shared world can't be put together again half way: start over
          else ask('Connection lost', 'The game lost its server.', 'Reconnect', function () { location.reload(); });
          return;
        }
        actors.filter(function (a) { return a.remote; }).forEach(removeActor); net = null;
        if (kickedMsg) { showKicked(kickedMsg); return; }
        if (netTries >= 8) { log('Eggverse', 'Lost the server. Reload the page to try again.', true); return; }
        var wait = Math.min(30, 2 * Math.pow(2, netTries++));
        log('Eggverse', 'Disconnected from the server. Reconnecting in ' + wait + ' s…', true);
        setTimeout(function () { if (!net) startNet(); }, wait * 1000);
      }
    });
    return true;
  }
  /* ---- shared games: one player's device is the room's host (js/lua-sync.js) ---- */
  var hostId = null, epoch = 0, welcomed = false;
  function enter() { if (me && welcomed) window.EggLua.room({ t: 'net', role: hostId === me.id ? 'host' : 'client', id: me.id, name: me.name, epoch: epoch }); }
  function alone() { if (nest.sync && luaOn) window.EggLua.room({ t: 'net', role: 'solo', name: me.name, epoch: 0 }); }
  function ask(title, text, yes, fn, no) {
    var el = $('ask'); if (el) el.remove(); el = document.createElement('div'); el.id = 'ask'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', title);
    el.innerHTML = '<div><h2>' + esc(title) + '</h2><p>' + esc(text) + '</p><div class="r"><button>' + esc(yes) + '</button>' + (no ? '<button>' + esc(no) + '</button>' : '') + '</div></div>'; document.body.appendChild(el);
    var b = el.querySelectorAll('button'); b[0].onclick = function () { b[0].disabled = true; var r = fn(function (t) { el.querySelector('p').textContent = t; b[0].disabled = false; }); if (r !== false) el.remove(); }; if (b[1]) b[1].onclick = function () { el.remove(); cv.focus(); }; b[0].focus({ preventScroll: true });
  }
  function buyItem(kind, id) {
    var it = (nest.shop || []).filter(function (x) { return x.kind === kind && String(x.id) === String(id); })[0]; if (!it) return;
    var test = /^local:/.test(nest.id);
    ask('Buy ' + it.name + '?', (it.price ? it.price + ' Crumbs' : 'Free') + (test ? ' (test: nothing is charged)' : '. You have ' + (profile.crumbs || 0) + '.'), 'Buy', function (say) {
      if (test) { window.EggLua.room(kind === 'pass' ? { t: 'pass', id: 'me', passes: [String(id)], fresh: String(id) } : { t: 'receipt', id: 'me', product: String(id), rid: 't' + Date.now(), price: it.price }); return true; }
      if (!Store.loggedIn()) { say('Log in to buy.'); return false; }
      Store.api('/nests/buy', { nest: nest.id, kind: kind, id: String(id) }).then(function (j) { profile.crumbs = j.crumbs; $('ask') && $('ask').remove(); toast('Bought ' + it.name, ''); }, function (e) { say(e.message); }); return false;
    }, 'Cancel');
  }
  function goPlace(place, data) {
    var to = (nest.places || {})[place] || (/^[a-f0-9]{10}$/.test(place) ? place : null); if (!to) { toast('This teleport leads nowhere yet', 'Its creator can link the place in Studio'); return; }
    if (/^local:/.test(nest.id)) { toast('Teleport', 'It works in the published Nest'); return; }
    ask('Go to another Nest?', 'This game wants to take you to a different place.', 'Go', function () { try { sessionStorage.setItem('egg_tdata', JSON.stringify({ to: 'u-' + to, data: data || null })); } catch (e) {} location.href = '/play.html?nest=u-' + to; return false; }, 'Stay');
  }
  // moving parts slide to where the last message put them, instead of jumping
  var glides = [];
  function glide(b, o) { if (!b._to) glides.push(b); b._to = { x: o.x + o.w / 2, y: o.y + o.h / 2, z: o.z + o.d / 2, w: o.w, h: o.h, d: o.d, r: o.r || null }; }
  function glideStep(dt) {
    var k = 1 - Math.exp(-dt * 22), n = 0;
    glides.forEach(function (b) {
      var t = b._to; if (!t || b.gone) { b._to = null; return; } var cx = b.x + b.w / 2, cy = b.y + b.h / 2, cz = b.z + b.d / 2, dx = t.x - cx, dy = t.y - cy, dz = t.z - cz, far = Math.hypot(dx, dy, dz), q = far > 30 ? 1 : k, r = b.r || (t.r && [1, 0, 0, 0, 1, 0, 0, 0, 1]), off = 0;
      if (r) { var T = t.r || [1, 0, 0, 0, 1, 0, 0, 0, 1], m = r.map(function (v, i) { off += Math.abs(T[i] - v); return v + (T[i] - v) * q; });
        var a = M.norm([m[0], m[3], m[6]]), c = [m[1], m[4], m[7]], d = a[0] * c[0] + a[1] * c[1] + a[2] * c[2]; c = M.norm([c[0] - a[0] * d, c[1] - a[1] * d, c[2] - a[2] * d]); var e = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]]; b.r = [a[0], c[0], e[0], a[1], c[1], e[1], a[2], c[2], e[2]]; }
      var done = far < .004 && off < .004; if (done) { q = 1; b.r = t.r || undefined; if (!b.r) delete b.r; }
      var s = b.s || [b.w, b.h, b.d], R = b.r; if (R) { b.w = Math.abs(R[0]) * s[0] + Math.abs(R[1]) * s[1] + Math.abs(R[2]) * s[2]; b.h = Math.abs(R[3]) * s[0] + Math.abs(R[4]) * s[1] + Math.abs(R[5]) * s[2]; b.d = Math.abs(R[6]) * s[0] + Math.abs(R[7]) * s[1] + Math.abs(R[8]) * s[2]; } else { b.w = t.w; b.h = t.h; b.d = t.d; }
      b.x = cx + dx * q - b.w / 2; b.y = cy + dy * q - b.h / 2; b.z = cz + dz * q - b.d / 2; delete b._o; shapeUp(b);
      if (me && me.groundBox === b && !me.dead && far < 10) { me.p[0] += dx * q; me.p[2] += dz * q; me.p[1] += dy * q; } // what you stand on carries you
      if (done) b._to = null; else n++;
    });
    if (glides.length !== n) glides = glides.filter(function (b) { return b._to; });
  }
  var effects = window.EggFx.create({ eng: eng, part: function (id) { return luaByPid[id]; }, actor: actorOf, url: function (r) { return assetUrl(r); } });
  var g3 = window.EggGui3.create({ eng: eng, root: $('gui3'), part: function (id) { return luaByPid[id]; }, actor: actorOf, url: function (r) { return CFG.server ? assetUrl(r) : ''; }, onEvent: function (m) { if (luaOn) window.EggLua.gui(m); },
    hidden: function (a, p, part) { var d = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]), h = SE.rayBoxes(a, [d[0] / l, d[1] / l, d[2] / l], near(Math.min(a[0], p[0]) - 1, Math.min(a[2], p[2]) - 1, Math.max(a[0], p[0]) + 1, Math.max(a[2], p[2]) + 1, nearC).filter(function (b) { return b !== part && !b.invis && !(b.alpha < .9); }), l - .3); return !!h; } });
  var rigs = window.EggRigs.create({ eng: eng, tags: $('tags'), part: function (id) { return luaByPid[id]; }, url: function (r) { return CFG.server ? assetUrl(r) : null; }, pose: function (r) { return animPose(r); }, start: function (r, n, s, l, x) { startAnim(r, n, s, l, x); },
    clean: function (t) { var F = window.EggFilter; if (!F || !t) return t; var r = F.check(t, { max: 60 }); return r.action === 'blocked' ? '' : r.text; }, alone: function (b) { if (!b.dynamic) { b.dynamic = 1; b.hidden = 1; dynParts.push(b); staticDirty = true; gridDirty = true; } } });
  var filters = {};
  function effect(o) { // everything the game shows besides parts and GUIs
    if (o.c === 'Humanoid' || (!o.c && rigKeys[o.key])) { rigKeys[o.key] = o.c ? 1 : 0; rigs.set(o); return; } if (o.c === 'Wear') { rigs.dress(o); return; }
    if (o.c === 'Sky' || (!o.c && skyKey === o.key)) { skyKey = o.c ? o.key : null; var l = o.c && Array.isArray(o.sky) ? o.sky.map(assetUrl) : null; eng.skybox = l && l.every(Boolean) ? l : null; return; }
    if (/Effect$/.test(o.c || '') || filters[o.key]) { if (o.c && o.on) filters[o.key] = o; else delete filters[o.key]; look(); return; } effects.set(o);
  }
  // a ViewportFrame: the parts inside it, painted on a canvas of its own when something in it changes
  function drawViewport(el, n, o) {
    var v = n.v, key = JSON.stringify([v.items, v.eye, v.at, v.fov, o.w | 0, o.h | 0]); if (el._vp === key) return; el._vp = key;
    if (!el._cv) { el._cv = document.createElement('canvas'); el._cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none'; el.insertBefore(el._cv, el.firstChild); el._eng = SE.create(el._cv, { forceCanvas: true }); el._eng.clear = true; el._eng.setSky({ fogNear: 5000, fogFar: 9000, ambient: .62, sun: M.norm([-.4, .8, .5]) }); }
    var R = Math.min(2, window.devicePixelRatio || 1); el._cv.width = Math.max(1, Math.min(800, o.w * R)); el._cv.height = Math.max(1, Math.min(800, o.h * R)); if (!v.eye || !Array.isArray(v.items)) { el._cv.getContext('2d').clearRect(0, 0, 800, 800); return; }
    var l = v.items.map(function (p) { var s = p.s, w = p.m, b = { x: w[0] - s[0] / 2, y: w[1] - s[1] / 2, z: w[2] - s[2] / 2, w: s[0], h: s[1], d: s[2], s: s, r: w.slice(3), shape: p.shape || 'block', mesh: p.mesh }; if (p.md) window.EggAssets.look(b, p.md, nest.assets, function () { el._vp = null; }); var pm = SE.partMatrix(b); return { mesh: pm.mesh, m: pm.m, c: hex(p.c), full: 1 }; });
    el._eng.render({ eye: v.eye, target: v.at, fov: (v.fov || 70) * Math.PI / 180, far: 5000 }, l, 0);
  }
  var rigKeys = {}, skyKey = null;
  function look() { // ColorCorrection and Blur, over the 3D picture only
    var b = 1, k = 1, s = 1, blur = 0, tint = null; Object.keys(filters).forEach(function (i) { var f = filters[i]; if (f.c === 'BlurEffect') blur = Math.max(blur, Math.min(56, f.size) / 5); else if (f.c === 'ColorCorrectionEffect') { b *= 1 + f.b; k *= 1 + f.k; s *= 1 + f.s; if (f.tint !== '#ffffff') tint = f.tint; } });
    cv.style.filter = [b !== 1 && 'brightness(' + Math.max(0, b).toFixed(3) + ')', k !== 1 && 'contrast(' + Math.max(0, k).toFixed(3) + ')', s !== 1 && 'saturate(' + Math.max(0, s).toFixed(3) + ')', blur && 'blur(' + blur.toFixed(1) + 'px)'].filter(Boolean).join(' ');
    var t = $('tint'); if (!t) { t = document.createElement('div'); t.id = 'tint'; t.style.cssText = 'position:fixed;inset:0;pointer-events:none;mix-blend-mode:multiply;z-index:1'; cv.parentNode.insertBefore(t, cv.nextSibling); } t.style.background = tint || 'transparent'; t.hidden = !tint;
  }
  function actorOf(id) { if (id === 'me') return me; for (var i = 0; i < actors.length; i++) if (String(actors[i].id) === String(id)) return actors[i]; return null; }
  // a hidden page still takes part in a shared game (the host's page above all): the worker keeps the time
  document.addEventListener('visibilitychange', function () { if (nest.sync && luaOn && started) { window.EggLua.beat(document.hidden); last = performance.now(); } });
  function beat() {
    if (!document.hidden || !started || !me) return; now += .05;
    actors.forEach(function (a) { if (a.remote && a.tp && !a.dead) a.p = a.tp.slice(); else if (a.dead && a.remote) stepActorDead(a, .05); }); glideStep(.05);
    window.EggLua.tick(.05, now, actors); tellMove(.05);
  }
  function tellMove(dt) { if (!net) return; sendT -= dt; if (sendT > 0) return; sendT = .1; net.send({ t: 's', p: me.p.map(function (v) { return Math.round(v * 100) / 100; }), yaw: Math.round(me.yaw * 100) / 100, walk: Math.round(me.walk * 10) / 10, air: me.air, emote: me.emote, tm: me.team ? teams.indexOf(me.team) : null, eq: heldGear && heldGear.node != null ? heldGear.node : null, cl: !!me.climbing, si: !!me.seat, hp: nest.sync ? Math.round(me.hp) : undefined }); }
  var teams = nest.teams || [];
  function setTeam(a, t) { a.team = t || null; var nm = a.el && a.el.querySelector('.nm'); if (nm) nm.style.color = t ? t.color : ''; renderPlayers(); if (window.EggLua && window.EggLua.teamChanged) window.EggLua.teamChanged(a); }
  function byId(id) { for (var i = 0; i < actors.length; i++) if (actors[i].id === id && !actors[i].isMe) return actors[i]; return null; }
  function addRemote(p) { if (byId(p.id)) return; var a = makeActor({ id: p.id, name: p.name, avatar: p.avatar, remote: true, p: p.p || spawn, crumbs: p.crumbs, role: p.role, guest: p.guest }); a.tp = a.p.slice(); if (window.EggLua) window.EggLua.playerAdded(a); }
  var sendT = 0;
  /* the held tool's handle touching other Eggos (sword scripts use Handle.Touched) */
  var handleAt = null, handleTouching = {}, aimT = 0;
  function gearStep(dt) {
    if (!heldGear || !handleAt || me.dead) { handleAt = null; return; }
    var hs = heldGear.model[0] ? heldGear.model[0].s : [1, 1, 1], r = Math.max(hs[0], hs[1], hs[2]) / 2 + .4;
    actors.forEach(function (a) {
      if (a === me || a.dead) return;
      var cx = Math.max(a.p[0] - HX, Math.min(a.p[0] + HX, handleAt[0])), cy = Math.max(a.p[1], Math.min(a.p[1] + HH, handleAt[1])), cz = Math.max(a.p[2] - HX, Math.min(a.p[2] + HX, handleAt[2]));
      var hit = Math.hypot(cx - handleAt[0], cy - handleAt[1], cz - handleAt[2]) < r;
      if (hit && !handleTouching[a.id] && heldGear.handle) window.EggLua.handleTouch(heldGear.handle, a);
      handleTouching[a.id] = hit;
    });
    handleAt = null;
    // tell scripts where the mouse points now and then (mouse.Hit)
    aimT -= dt; if (aimT <= 0 && !touch) { aimT = .25; window.EggLua.aim(aimAt(shiftLock ? innerWidth / 2 : mouseXY[0], shiftLock ? innerHeight / 2 : mouseXY[1])); }
  }
  var mouseXY = [innerWidth / 2, innerHeight / 2];
  addEventListener('mousemove', function (e) { mouseXY = [e.clientX, e.clientY]; });
  /* proximity prompts ("E: Open") from the game's scripts */
  var prompts = {}, promptNear = null, holding = null;
  function beginPrompt(source) {
    if (!promptNear || holding || me.dead) return;
    if (!(promptNear.hold > 0)) { usePrompt(); return; }
    holding = {pr:promptNear, source:source, start:performance.now(), done:false};
    window.EggLua.prompt(promptNear.id, 'begin');
  }
  function releasePrompt(source) {
    if (!holding || (source != null && source !== holding.source)) return;
    window.EggLua.prompt(holding.pr.id, holding.done ? 'release' : 'cancel');
    holding = null;
    $('prompt').style.removeProperty('--held');
  }
  addEventListener('keyup', function (e) { releasePrompt(e.code); });
  addEventListener('blur', function () { releasePrompt(); });
  function promptStep() {
    var best = null, bd = 1e9;
    if (town && !me.dead && Math.hypot(me.p[0]-9.6, me.p[1], me.p[2]+9) < 8) best = town.prompt;
    Object.keys(prompts).forEach(function (id) {
      var pr = prompts[id], b = luaBox(pr.pid); if (!b) return;
      var d = Math.hypot(b.x + b.w / 2 - me.p[0], b.y + b.h / 2 - (me.p[1] + 2.5), b.z + b.d / 2 - me.p[2]);
      if (d <= pr.dist + 1 && d < bd) { bd = d; best = pr; }
    });
    if (me.dead || !$('menu').hidden) best = null;
    if (best !== promptNear) {
      releasePrompt();
      if (promptNear && promptNear.id) window.EggLua.prompt(promptNear.id, 'hidden');
      if (best && best.id) window.EggLua.prompt(best.id, 'shown');
      promptNear = best; var el = $('prompt');
      if (best) { el.innerHTML = '<kbd>' + esc((best.hold > 0 ? 'Hold ' : '') + (touch ? (best.hold > 0 ? '' : 'Tap') : best.key)) + '</kbd><span><b>' + esc(best.text) + '</b>' + (best.obj ? '<small>' + esc(best.obj) + '</small>' : '') + '</span>'; el.hidden = false; }
      else el.hidden = true;
    }
    if (holding && !holding.done) {
      var fraction = Math.min(1,(performance.now()-holding.start)/(holding.pr.hold*1000));
      $('prompt').style.setProperty('--held', (100*fraction)+'%');
      if (fraction === 1) {
        holding.done = true;
        window.EggLua.prompt(holding.pr.id, 'held');
        sfx('click');
      }
    }
  }
  function usePrompt() {
    if (town && promptNear === town.prompt) { keys = {}; endStick(); jumpHeld = false; town.open(catalog); return; }
    if (promptNear && luaOn) { window.EggLua.prompt(promptNear.id); sfx('click'); } }

  /* ---------------- frame loop ---------------- */
  var started = false, now = 0, last = performance.now();
  function shadowItem(a) { if (eng.shadows) return null; var gy = groundBelow(a.p[0], a.p[1] + .5, a.p[2]); if (gy < -1e8 || a.p[1] - gy > 40) return null; var k = Math.max(.3, 1 - (a.p[1] - gy) / 30); return { mesh: 'disc', m: M.chain(M.T(a.p[0], gy + .06, a.p[2]), M.S(3.2 * k, 1, 2.4 * k)), c: [0, 0, 0], alpha: .28 * k }; }
  function frame(t) {
    var dt = Math.min(.05, Math.max(0, (t - last) / 1000)); last = t;
    if (!started) { requestAnimationFrame(frame); return; }
    now += dt;
    if (settings.fps) { fpsN++; fpsT += dt; if (fpsT >= .5) { $('fps').textContent = Math.round(fpsN / fpsT) + ' FPS'; fpsN = 0; fpsT = 0; } }
    if (started && me) {
      var ix = 0, iz = 0;
      if (!typing() && $('menu').hidden) { if (keys.KeyW || keys.ArrowUp) iz += 1; if (keys.KeyS || keys.ArrowDown) iz -= 1; if (keys.KeyA) ix -= 1; if (keys.KeyD) ix += 1; if (keys.ArrowLeft) camYaw += dt * 2.1; if (keys.ArrowRight) camYaw -= dt * 2.1; }
      ix += stick[0]; iz += stick[1]; var l = Math.hypot(ix, iz); if (l > 1) { ix /= l; iz /= l; }
      var fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
      // movers
      movers.forEach(function (b) { var nx = b.mover.ox + Math.sin(now * b.mover.speed) * b.mover.amp; b.mdx = nx - b.x; b.x = nx; });
      me.inp = [ix, iz];
      var mx = fx * iz + rx * ix, mz = fz * iz + rz * ix;
      if (!l && me.scriptMove && !typing() && $('menu').hidden) {
        var motion = me.scriptMove;
        mx = motion.relative ? rx * motion.x - fx * motion.z : motion.x;
        mz = motion.relative ? rz * motion.x - fz * motion.z : motion.z;
      }
      if (me.goal) {
        var dx = me.goal.x - me.p[0], dz = me.goal.z - me.p[2], dist = Math.hypot(dx, dz);
        me.goal.remaining -= dt;
        if (me.dead || l || dist <= 1 || me.goal.remaining <= 0) {
          window.EggLua.arrived(!me.dead && dist <= 1);
          me.goal = null;
        } else { mx = dx / dist; mz = dz / dist; }
      }
      me.direction = [mx, mz];
      stepActor(me, dt, mx, mz, me.luaJump || ((keys.Space || jumpHeld) && !typing()));
      me.luaJump = false;
      if (glides.length) glideStep(dt);
      actors.forEach(function (a) {
        if (a.bot) stepBot(a, dt);
        else if (a.remote) {
          if (a.tp) { var k = Math.min(1, dt * 12); for (var i = 0; i < 3; i++) a.p[i] += (a.tp[i] - a.p[i]) * k; var dy = Math.atan2(Math.sin(a.tyaw - a.yaw), Math.cos(a.tyaw - a.yaw)); a.yaw += dy * k; }
          if (a.walk > .1) a.phase += dt * 9;
          if (a.dead) { stepActorDead(a, dt); }
        }
        if (a.emote) { a.emoteT += dt; if (a.emoteT > 6) { a.emote = null; a.emoteT = 0; } }
        if (!a.dead && a.hp < 100 && !a.remote) { a.hp = Math.min(100, a.hp + dt); if (a.isMe) updateHealth(); }
      });
      modeStep(dt); hazardsStep(dt);
      if (town) promptStep();
      if (luaOn) { window.EggLua.tick(dt, now, actors); gearStep(dt); promptStep(); }
      shots.forEach(function (s) { if (!s.blast) s.v[1] -= 40 * dt; for (var i = 0; i < 3; i++) s.p[i] += s.v[i] * dt; s.t -= dt;
        var hit = null, sc = near(s.p[0] - 1, s.p[2] - 1, s.p[0] + 1, s.p[2] + 1, nearB); for (var k = 0; k < sc.length && !hit; k++) { var b = sc[k]; if (solid(b) && s.p[0] > b.x && s.p[0] < b.x + b.w && s.p[1] > b.y && s.p[1] < b.y + b.h && s.p[2] > b.z && s.p[2] < b.z + b.d) hit = b; }
        actors.forEach(function (a) { if (a !== s.by && !a.dead && Math.abs(a.p[0] - s.p[0]) < 1.4 && Math.abs(a.p[2] - s.p[2]) < 1.4 && s.p[1] > a.p[1] && s.p[1] < a.p[1] + HH + .5) { hit = true; if (s.blast && s.by === me) hurtOther(a, 15, 'blast'); if (a.bot && Math.random() < .6) { var r = ['hey!', 'lol', 'egg fight!', 'rude :P'][Math.random() * 4 | 0]; bubble(a, r); log(a.name, r); } } });
        if (hit) { s.t = 0; splat(s.p, s.c); if (s.by.isMe) sfx('crack'); } });
      shots = shots.filter(function (s) { return s.t > 0; });
      bits.forEach(function (b) { b.v[1] -= 40 * dt; for (var i = 0; i < 3; i++) b.p[i] += b.v[i] * dt; b.t -= dt; var gy = groundBelow(b.p[0], b.p[1] + .5, b.p[2]); if (b.p[1] < gy + .15) { b.p[1] = gy + .15; b.v = [b.v[0] * .5, 0, b.v[2] * .5]; } });
      bits = bits.filter(function (b) { return b.t > 0; });
      tellMove(dt);
    } else { camYaw += dt * .12; }

    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('on'); }
    if (staticDirty) { eng.setStatic(boxes); staticDirty = false; gridDirty = true; }

    // camera
    var focus = me ? me.p : spawn, tgt = [focus[0], Math.max(focus[1], -40) + 4.6, focus[2]];
    if (shiftLock && !firstPerson()) { tgt[0] += Math.cos(camYaw) * 1.6; tgt[2] -= Math.sin(camYaw) * 1.6; }
    var dist = started ? camDist : 34;
    // pull camera in if a wall is between the egg and the camera
    var dir = [Math.cos(camPitch) * Math.sin(camYaw), Math.sin(camPitch), Math.cos(camPitch) * Math.cos(camYaw)];
    var ex = tgt[0] + dir[0] * dist, ez = tgt[2] + dir[2] * dist;
    var occl = SE.rayBoxes(tgt, dir, near(Math.min(tgt[0], ex) - 1, Math.min(tgt[2], ez) - 1, Math.max(tgt[0], ex) + 1, Math.max(tgt[2], ez) + 1, nearC).filter(function (b) { return solid(b) && ((b.h > 2 && !b.base) || dir[1] < .05); }), dist);
    if (occl) dist = Math.max(.5, occl.t - (dir[1] < .05 ? .4 : .8));
    // Retract immediately at walls, ease back as the obstruction clears.
    if (cam.clearance != null && dist > cam.clearance) dist = cam.clearance + (dist-cam.clearance)*(1-Math.exp(-10*dt));
    cam.clearance = dist;
    cam.target = tgt; cam.eye = [tgt[0] + dir[0] * dist, tgt[1] + dir[1] * dist, tgt[2] + dir[2] * dist];

    // draw list
    var list = []; toolPics = [];
    if (town) town.draw(list, Date.now() / 1000 % 600, catalog);
    var dressed = [];
    actors.forEach(function (a) {
      if (a.dead && a.pieces) { list.push.apply(list, Eggo.piecesDraw(a.pieces)); return; }
      if (!catalog) return;
      var ast = actorState(a, now);
      var body = Eggo.build(a.avatar, catalog, ast);
      if (nest.sync && (!a.isMe || dist > 1.5)) dressed.push({ id: a.isMe ? 'me' : a.id, box: { x: a.p[0] - 2, y: a.p[1], z: a.p[2] - 2, w: 4, h: 6, d: 4 }, body: body.slice(0, 5).map(function (i) { return i.m; }) });
      if (!a.isMe || dist > 1.5) list.push.apply(list, body); // not drawn from inside
      var held = heldBy(a);
      if (held && held.model && held.model.length && ast.handM) { var H = heldDraw(ast.handM, held, list); if (a.isMe) { handleAt = [H[12], H[13], H[14]]; heldUp = [H[4], H[5], H[6]]; } }
      var sh = shadowItem(a); if (sh) list.push(sh);
    });
    glassy.forEach(function (b) { if (b.dynamic || b.invis || b.gone) return; var pm = SE.partMatrix(b); list.push({ mesh: pm.mesh, m: pm.m, c: b.c, alpha: b.alpha }); });
    rigs.frame(dt, now); settle(); var VP0 = eng.getVP(), far = 1300;
    dynParts.forEach(function (b) { if (b.invis) return; if (Math.abs(b.x - cam.eye[0]) > far + b.w || Math.abs(b.z - cam.eye[2]) > far + b.d || !SE.boxVisible(VP0, [b.x - 6, b.y - 6, b.z - 6], [b.x + b.w + 6, b.y + b.h + 6, b.z + b.d + 6])) return; var it; if (b.v || SE.shaped(b)) { var pm = SE.partMatrix(b); it = { mesh: pm.mesh, m: b.pose ? M.mul(b.pose, pm.m) : pm.m, c: b.c }; } else it = { mesh: 'cube', m: M.chain(M.T(b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2), M.S(b.w, b.h, b.d)), c: b.c, stud: !b.smooth }; if (b.rigged) { it.stud = false; if (it.mesh === 'cube' && !b.v) it.mesh = 'body'; if (b.pose && !b.v && !SE.shaped(b)) it.m = M.mul(b.pose, it.m); } if (b.mt) it.mt = b.mt; if (b.alpha != null && b.alpha < .97) it.alpha = Math.max(.08, b.alpha); list.push(it); });
    movers.forEach(function (b) { list.push({ mesh: 'cube', m: M.chain(M.T(b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2), M.S(b.w, b.h, b.d)), c: b.c, stud: true }); });
    if (mode.eggs) mode.eggs.forEach(function (e) { if (e.got) return; var bob = Math.sin(now * 2 + e.p[0]) * .25; list.push({ mesh: 'egg', egg: true, face: -1, pat: e.pat, patC: e.patC, m: M.chain(M.T(e.p[0], e.p[1] + bob, e.p[2]), M.RY(now * 1.5 + e.p[2]), M.S(1.2, 1.4, 1.2)), c: e.c, glow: .15 + .1 * Math.sin(now * 4) }); });
    mode.hazards.forEach(function (h) { list.push(h.k === 'egg' ? { mesh: 'egg', egg: true, face: 4, m: M.chain(M.T(h.p[0], h.p[1], h.p[2]), M.RX(now * 3), M.S(h.s[0], h.s[1] * 1.2, h.s[2])), c: h.c, glow: .2 } : { mesh: 'cube', stud: true, m: M.chain(M.T(h.p[0], h.p[1], h.p[2]), M.S(h.s[0], h.s[1], h.s[2])), c: h.c }); });
    shots.forEach(function (s) { list.push({ mesh: 'egg', egg: true, face: -1, m: M.chain(M.T(s.p[0], s.p[1], s.p[2]), M.S(.6, .7, .6)), c: s.c }); });
    bits.forEach(function (b) { var k = Math.min(1, b.t * 2) * .45; list.push({ mesh: 'cube', m: M.chain(M.T(b.p[0], b.p[1], b.p[2]), M.S(k, k, k)), c: b.c }); });
    if (hover && started && toolName() !== 'walk') list.push({ mesh: 'cube', m: M.chain(M.T(hover.box.x + hover.box.w / 2, hover.box.y + hover.box.h / 2, hover.box.z + hover.box.d / 2), M.S(hover.box.w + .12, hover.box.h + .12, hover.box.d + .12)), c: toolName() === 'delete' ? [1, .2, .2] : [1, 1, .4], alpha: .35 });
    if (world.signs) world.signs.forEach(function (s) { /* drawn as DOM tag */ });

    var keepPics = eng.pictures; if (nest.sync) { effects.frame(dt, cam); var worn = rigs.pictures(dressed); if (worn.length) eng.pictures = keepPics.concat(worn); }
    if (toolPics.length) eng.pictures = eng.pictures.concat(toolPics);
    eng.render(cam, list, now); eng.pictures = keepPics;
    if (wantShot) { wantShot = false; try { var link = document.createElement('a'); link.download = 'eggverse-' + Date.now() + '.png'; link.href = cv.toDataURL('image/png'); link.click(); toast('Screenshot saved', ''); } catch (er) { toast('Screenshot failed', ''); } }
    placeTags();
    requestAnimationFrame(frame);
  }
  // a part that scripts changed is drawn by itself; when it has been still for a while it goes back to the big batches
  var settleAt = 0;
  function settle() {
    var t = performance.now(); if (t < settleAt || dynParts.length < 30) return; settleAt = t + 2000; var some = false;
    dynParts = dynParts.filter(function (b) { if (b._to || b.invis || (b.alpha != null && b.alpha < .97) || t - (b._ch || 0) < 4000 || b.loose || b.rigged || (me && me.seat === b)) return true; b.dynamic = 0; b.hidden = 0; some = true; return false; });
    if (some) { staticDirty = true; gridDirty = true; }
  }
  function stepActorDead(a, dt) { a.dead -= dt; if (a.pieces) a.pieces.forEach(function (q) { q.v[1] -= 110 * dt; for (var i = 0; i < 3; i++) { q.p[i] += q.v[i] * dt; q.r[i] += q.w[i] * dt; } var gy = groundBelow(q.p[0], q.p[1] + 1, q.p[2]); if (q.p[1] < gy + .4) { q.p[1] = gy + .4; if (q.v[1] < 0) q.v[1] *= -.3; q.v[0] *= .8; q.v[2] *= .8; } }); if (a.dead <= 0) { a.dead = 0; a.pieces = null; a.hp = 100; } }

  var signEls = [];
  if (world.signs) world.signs.forEach(function (s) { var el = document.createElement('div'); el.innerHTML = '<span style="font:900 40px Arial Black,Arial;color:#e8302a;text-shadow:0 3px 0 #000">' + esc(s.text) + '</span>'; $('tags').appendChild(el); signEls.push({ s: s, el: el }); });
  function placeTags() {
    var VP = eng.getVP(), W = innerWidth, H = innerHeight;
    function put(el, p, maxD) {
      var c = M.xf(VP, p), d = Math.hypot(p[0] - cam.eye[0], p[1] - cam.eye[1], p[2] - cam.eye[2]);
      var vis = c[3] > 0 && Math.abs(c[0]) < 1.1 && Math.abs(c[1]) < 1.2 && d < maxD;
      el.style.display = vis ? '' : 'none';
      if (vis) el.style.transform = 'translate(' + ((c[0] * .5 + .5) * W) + 'px,' + ((-c[1] * .5 + .5) * H) + 'px) translate(-50%,-100%)';
      return vis;
    }
    actors.forEach(function (a) {
      a.el.style.left = '0'; a.el.style.top = '0';
      var vis = !a.dead && put(a.el, [a.p[0], a.p[1] + 7.1, a.p[2]], a.isMe ? 999 : 140);
      if (!vis && a.dead) a.el.style.display = 'none';
      a.hpEl.hidden = a.hp >= 100 || a.remote; if (!a.hpEl.hidden) a.hpEl.firstChild.style.width = a.hp + '%';
      if (a.bubT > 0) { a.bubT -= 1 / 60; if (a.bubT <= 0) a.bub.hidden = true; }
    });
    if (nest.sync) { g3.place(VP, cam, W, H); rigs.tags(put); }
    signEls.forEach(function (o) { o.el.style.left = '0'; o.el.style.top = '0'; put(o.el, o.s.p, 300); });
    if (promptNear) { var pb = promptNear.box || luaBox(promptNear.pid), pe = $('prompt'); if (pb) { pe.style.left = '0'; pe.style.top = '0'; put(pe, [pb.x + pb.w / 2, pb.y + pb.h + 1, pb.z + pb.d / 2], 200); } }
  }
  $('prompt').addEventListener('pointerdown', function (e) {
    if (!promptNear || !(promptNear.hold > 0)) return;
    this.setPointerCapture(e.pointerId); beginPrompt(e.pointerId);
  });
  ['pointerup','pointercancel','lostpointercapture'].forEach(function (event) {
    $('prompt').addEventListener(event,function (e) { releasePrompt(e.pointerId); });
  });
  $('prompt').addEventListener('click', function () {
    if (!promptNear || promptNear.hold > 0) return;
    usePrompt(); if (!town) cv.focus();
  });
  $('outClear').addEventListener('click', function () { $('outlog').innerHTML = ''; outErrs = 0; var t = $('menu').querySelector('[data-mt="output"]'); if (t) t.textContent = 'Output'; });

  /* ---------------- boot ---------------- */
  var loadingLua = false, loadTimeout, startupAudio = [];
  function stage(message) { if ($('loading')) $('loadMsg').textContent = message; }
  function showPlay() {
    clearTimeout(loadTimeout);
    loadingLua = false;
    requestAnimationFrame(function () {
      if (staticDirty) { eng.setStatic(boxes); gridDirty = true; staticDirty = false; }
      requestAnimationFrame(function () {
        stage(outErrs ? outErrs + (outErrs === 1 ? ' startup issue' : ' startup issues') + ' · See Output (F9)' : 'Ready');
        $('loadDial').classList.add('done');
        $('go').hidden = false;
        $('go').focus({preventScroll:true});
      });
    });
  }
  stage('Preparing player and catalog…');
  Store.refresh().then(function () { profile = Store.get(); return Store.catalog(); }).then(function (c) {
    catalog = c;
    me = makeActor({ id: 'me', name: profile.name, avatar: profile.avatar, isMe: true, p: spawn });
    if (initialMotion.CharacterWalkSpeed != null) me.speed = Math.min(100,initialMotion.CharacterWalkSpeed);
    if (importedPhysics) {
      var height = initialMotion.CharacterJumpHeight == null ? 7.2 : initialMotion.CharacterJumpHeight;
      var power = initialMotion.CharacterJumpPower == null ? 50 : initialMotion.CharacterJumpPower;
      me.jumpPower = Math.min(150,initialMotion.CharacterUseJumpPower === false ? Math.sqrt(2*gravity*height) : power);
    }
    me.yaw = world.spawnYaw != null ? world.spawnYaw : Math.PI;
    camYaw = world.spawnYaw != null ? world.spawnYaw - Math.PI : (nest.camYaw || 0);
    if (teams.length) { // join a team that takes new players, then start on its spawn
      var auto = teams.filter(function (t) { return t.auto !== false; }); if (!auto.length) auto = teams;
      setTeam(me, auto[Math.floor(Math.random() * auto.length)]);
      if (world.pickSpawn) respawnActor(me);
      toast('Team ' + me.team.name, 'You joined the ' + me.team.name + ' team');
    }
    loadingLua = true;
    stage('Preparing ' + boxes.length + ' parts and ' + (nest.scripts || []).length + ' scripts…');
    startLua();
    if (!luaOn) {
      if (needsLua()) loadFailed('The script worker could not start.');
      else showPlay();
    } else {
      loadTimeout = setTimeout(function () {
        if (loadingLua) { $('loadBack').hidden = false; $('loadRetry').hidden = false; }
      }, 30000);
    }
  }).catch(function (e) { loadFailed(e.message); });

  $('go').onclick = function () {
    try { var A = window.AudioContext || window.webkitAudioContext; if (A) ac = new A(); } catch (e) {}
    $('loading').remove(); $('hud').hidden = false; started = true; cv.focus();
    Array.from(synths.values()).forEach(playBuiltin);
    startupAudio.splice(0).forEach(function (a) { a.play().catch(function () {}); });
    Store.visit(nest.id);
    log('Eggverse', 'Welcome to ' + nest.name + ', ' + profile.name + '!', true);
    Store.played();
    if (!startNet()) {
      alone();
      if (!nest.user && nest.id !== 'lava-leap' && !town) spawnBots(3);
      log('Eggverse', /^local:/.test(nest.id) ? 'Studio test: only you are in this Nest. Publish it to play with others.' : town ? 'Visit the striped stall by the fountain to buy hats.' : nest.user ? 'Offline mode: only you are here.' : 'Offline mode: these Eggos are practice bots.', true);
    }
    if (eng.mode !== 'webgl') log('Eggverse', 'Running in Canvas compatibility mode.', true);
    if (touch) lockLandscape();
    updateHealth();
  };
  /* ---------------- Lua scripts (Nests made in Eggverse Studio) ---------------- */
  var luaOn = false, dynParts = [], saveKey = 'eggverse_nestdata_' + nest.id, saved = {};
  try { saved = JSON.parse(localStorage.getItem(saveKey) || '{}'); } catch (e) {}
  function luaAnnounce(t, secs) { var el = $('luaui'); if (!t) return; el.innerHTML = '<div class="big">' + esc(t) + '</div>'; el.hidden = false; clearTimeout(el._t); el._t = setTimeout(function () { el.hidden = true; }, Math.max(.5, Math.min(30, secs || 3)) * 1000); }
  var luaByPid = {}, guiR = null;
  function luaBox(pid) { return luaByPid[pid] || null; }
  var loopSounds = {};
  // pictures on parts: the ones in the file, then what scripts add or change
  window.EggAssets.dress({ tree: nest.tree, assets: nest.assets }, boxes, function () { staticDirty = true; });
  eng.pictures = window.EggAssets.pictures({ tree: nest.tree, assets: nest.assets }, boxes);
  var picAt = {}; eng.pictures.forEach(function (q) { picAt[q.key] = q; });
  function setDecal(o) {
    var was = picAt[o.key]; if (was) { eng.pictures.splice(eng.pictures.indexOf(was), 1); delete picAt[o.key]; }
    var q = o.pid && window.EggAssets.picture(luaByPid[o.pid], { pic: o.a, face: o.face, c: o.c, al: o.al, tile: o.tile && [].concat(Array.isArray(o.tile) ? o.tile : Object.values(o.tile)) }, nest.assets);
    if (q) { q.key = o.key; picAt[o.key] = q; eng.pictures.push(q); q.b.pics = 1; }
  }
  // a mesh that a script made, changed or took away
  function setMesh(o) {
    var b = luaByPid[o.pid], key = 'mesh' + o.pid; if (!b) return; var md = o.md && typeof o.md === 'object' ? o.md : null;
    eng.pictures = eng.pictures.filter(function (q) { if (q.b === b && q.mesh) { delete picAt[q.key]; return false; } return true; });
    window.EggAssets.look(b, md, nest.assets, function () { staticDirty = true; }); staticDirty = true;
    var u = md && md.t === 'FileMesh' && md.tex && assetUrl(md.tex); if (u) { var q = { b: b, mesh: 1, url: u, c: md.c ? hex(md.c) : null, key: key }; picAt[key] = q; eng.pictures.push(q); b.pics = 1; }
  }
  function shapeUp(b) { if (b.md) window.EggAssets.look(b, b.md, nest.assets, function () { staticDirty = true; }); if (SE.shaped(b)) { b.obb = 1; if (obbs.indexOf(b) < 0 && !b.ghost && !b.kill) obbs.push(b); } else { b.obb = 0; var i = obbs.indexOf(b); if (i >= 0) obbs.splice(i, 1); } }
  function needsLua() {
    return (nest.scripts || []).length || nest.gear || (nest.tree || []).some(function (n) { return n.c === 'ScreenGui'; });
  }
  function startLua(force) {
    if (!window.EggLua || window.EggLua.running()) return;
    if (!force && !needsLua()) return;
    me.luaId = 'me';
    var byPid = luaByPid; boxes.forEach(function (b) { if (b.pid) byPid[b.pid] = b; });
    var dev = /^local:/.test(nest.id), tdata = null;
    try { var td = JSON.parse(sessionStorage.getItem('egg_tdata') || 'null'); if (td) { sessionStorage.removeItem('egg_tdata'); if (td.to === nest.id) tdata = td.data; } } catch (e) {}
    luaOn = window.EggLua.start(nest.scripts || [], boxes.filter(function (b) { return b.pid; }), actors, {
      progress: stage,
      initialized: function (err) {
        if (!loadingLua) return;
        if (err) { clearTimeout(loadTimeout); loadingLua = false; loadFailed(err); }
        else showPlay();
      },
      gravity: function (g) { if (Number.isFinite(g)) gravity = Math.min(1000,Math.max(0,g)); },
      saved: saved,
      sync: nest.sync, wait: nest.sync && !!CFG.server && !!window.EggNet && !dev, shop: nest.shop, tdata: tdata,
      netSend: function (m) { if (net) net.send(m); }, beat: beat, glide: glide, fx: effect, rigAnim: rigs.anim,
      arm: function (o) { var a = actorOf(o.pl); if (!a) return; a.arms = a.arms || {}; var l = a.arms[o.j] = (a.arms[o.j] || []).filter(function (x) { return x.key !== o.key; }); if (o.q && (!o.motor || Math.abs(o.q[3]) < .9995)) l.push({ key: o.key, q: [-o.q[0], o.q[1], -o.q[2], o.q[3]], p: Array.isArray(o.p) ? [-o.p[0], o.p[1], -o.p[2]] : null, motor: o.motor }); if (!l.length) delete a.arms[o.j]; }, gui3: g3.set, buy: buyItem, go: goPlace,
      ds: function (o) { if (net) net.send({ t: 'ds', rid: o.rid, q: o.k }); },
      begun: function (role, again) { if (again) log('Eggverse', 'The player who ran this game left. It starts again from here, on your device.', true); },
      kicked: function (t) { kickedMsg = t; if (net) net.close(); showKicked(t); }, respawn: function (a) { if (!a.dead) respawnActor(a); },
      tree: nest.tree || null, anims: nest.anims || [], sounds: nest.sounds || {}, assets: nest.assets || {},
      decal: setDecal, mesh: setMesh,
      gearNow: function (o) { var a = actorOf(o.pl), t = { id: o.id, node: o.node, grip: o.grip, handle: o.handle, model: Array.isArray(o.model) ? o.model : [] }; if (a && a.isMe) { if (heldGear && heldGear.id === o.id) heldGear = t; } else if (a) a.gearNow = t; if (o.node != null && !gearModels[o.node]) gearModels[o.node] = t; },
      ground: nest.terrain,
      guiFocus: function (o) {
        requestAnimationFrame(function () { if (guiR) guiR.focus(o.id, o.active, o.enter); });
      },
      gui: function (nodes) { if (!guiR) guiR = window.EggGui.create($('gui'), { assetUrl: function (id) { return CFG.server ? assetUrl(id) : ''; }, viewport: drawViewport, onEvent: function (m) { if (luaOn) window.EggLua.gui(m); } }); guiR.update(nodes); },
      partById: function (id) { return byPid[id] || null; },
      addPart: function (d) { var b = { dynamic: 1, _ch: performance.now(), pics: 0, x: d.x, y: d.y, z: d.z, w: d.w, h: d.h, d: d.d, c: hex(d.c), hexc: d.c, pid: d.id, name: d.name }; if (d.kill) b.kill = 1; if (d.noCollide) b.ghost = 1; b.hidden = 1; if (d.invisible) b.invis = 1; ['shape', 'mesh', 'r', 's', 'alpha', 'climb', 'smooth'].forEach(function (k) { if (d[k] != null) b[k] = d[k]; }); shapeUp(b); if (b.climb) climbs.push(b); byPid[d.id] = b; boxes.push(b); dynParts.push(b); },
      reshape: shapeUp,
      solidChanged: function (b) { if (b.obb) shapeUp(b); var i = obbs.indexOf(b); if (b.ghost && i >= 0) obbs.splice(i, 1); if (b.climb && climbs.indexOf(b) < 0) climbs.push(b); if (!b.climb) { var j = climbs.indexOf(b); if (j >= 0) climbs.splice(j, 1); } },
      removePart: function (b) { b.gone = 1; if (b.pics !== 0) eng.pictures = eng.pictures.filter(function (q) { if (q.b === b) delete picAt[q.key]; return q.b !== b; }); [boxes, dynParts, obbs, climbs].forEach(function (L) { var i = L.indexOf(b); if (i >= 0) L.splice(i, 1); }); delete byPid[b.pid]; if (me && me.seat === b) leaveSeat(me, false); },
      dirty: function () { staticDirty = true; },
      addDynamic: function (b) { dynParts.push(b); gridDirty = true; },
      toast: function (t, sub) { if (t) toast(t, sub); },
      status: function (t) { status(t ? esc(t) : ''); },
      announce: luaAnnounce,
      playBuiltin: playBuiltin,
      playAsset: function (id, v, loop, key) { playAsset(id, v, loop, key); },
      stopSound: function (key) { stopBuiltin(key); var a = loopSounds[key]; if (a) { startupAudio = startupAudio.filter(function (c) { return c !== a; }); try { a.pause(); } catch (e) {} delete loopSounds[key]; } },
      sit: function (pid) { if (!me || me.dead) return; if (!pid) leaveSeat(me, false); else { var sb = byPid[pid]; if (sb) sitOn(me, sb, true); } },
      gear: function (list) {
        var cur = toolName();
        gear = list.map(function (g) { return { id: g.id, name: g.name, tip: g.tip, node: g.node, icon: g.icon }; }); gearIcons = {};
        list.forEach(function (g) { if (g.node != null) gearModels[g.node] = { model: Array.isArray(g.model) ? g.model : [], grip: g.grip }; });
        var b = baseTools(), at = b.indexOf('toss'); if (at < 0) at = b.length;
        toolList = b.slice(0, at).concat(gear.map(function (g) { return 'gear:' + g.id; })).concat(b.slice(at));
        var held = list.filter(function (g) { return g.held; })[0];
        tool = toolList.indexOf(held ? 'gear:' + held.id : cur);
        renderHotbar();
      },
      held: function (o) {
        heldGear = o.id ? { id: o.id, model: Array.isArray(o.model) ? o.model : (gearModels[o.node] && gearModels[o.node].model) || [], grip: o.grip, handle: o.handle, node: o.node } : null;
        if (heldGear && heldGear.node != null) gearModels[heldGear.node] = { model: heldGear.model, grip: heldGear.grip };
        var i = heldGear ? toolList.indexOf('gear:' + o.id) : (/^gear:/.test(toolName()) ? -1 : tool);
        if (i !== tool) { tool = i; Array.prototype.forEach.call($('hotbar').children, function (b) { b.setAttribute('aria-pressed', +b.dataset.t === tool); }); }
      },
      anim: function (o) { startAnim(me, o.name, o.speed, o.loop, o.stop); if (net) net.send({ t: 'anim', a: String(o.name || '').slice(0, 40), s: +o.speed || 1, stop: !!o.stop }); },
      toolAnim: function () { me.swingT = now; if (net) net.send({ t: 'anim', a: 'slash' }); },
      promptAdd: function (o) { prompts[o.id] = o; },
      promptDel: function (id) { delete prompts[id]; },
      boom: function (o) { splat([o.x, o.y, o.z], [1, .55, .1]); splat([o.x, o.y + 1, o.z], [1, .85, .2]); sfx('crack'); },
      hitRemote: function (a, n) { if (net) net.send({ t: 'hit', id: a.id, k: 'gear', n: Math.max(0, Math.min(100, +n || 0)) }); },
      showImage: function (id, secs) { showImage(id, secs); },
      fetchModule: function (id) { return Store.api('/asset?id=' + encodeURIComponent(id)).then(function (j) { if (j.kind !== 'lua') throw new Error('not a Lua module'); return j.source; }); },
      adminOp: function (o) { if (!execOn || !net) return; net.send({ t: 'adminop', op: o.cmd, text: o.text, name: o.name, reason: o.reason, minutes: o.minutes }); },
      sfx: function (n) { if (['jump', 'place', 'coin', 'win', 'hurt', 'toss', 'click', 'crack'].indexOf(n) >= 0) sfx(n); },
      actorById: function (id) { if (id === 'me') return me; for (var i = 0; i < actors.length; i++) if (String(actors[i].id) === id) return actors[i]; return null; },
      damage: function (a, n) { damage(a, Math.max(0, Math.min(1000, +n || 0)), 'Ouch!'); },
      kill: function (a) { crack(a, 'Respawning…'); },
      setSpawn: function (p) { spawn = p; spawn._lua = 1; },
      teams: teams,
      setTeam: function (id, name) { var a = id === 'me' || (me && String(me.luaId || me.id) === id) ? me : null; if (!a) return; var t = teams.filter(function (x) { return x.name === name; })[0]; if (t) { setTeam(a, t); toast('Team ' + t.name, ''); } },
      setSky: function (k) { var S = window.EggNests.SKIES; if (S[k]) eng.setSky(S[k]); },
      save: function (k, v) { if (v === null || v === undefined) delete saved[k]; else saved[k] = v; try { localStorage.setItem(saveKey, JSON.stringify(saved)); } catch (e) {} },
      stats: function (id, st) { if (nest.sync && id !== 'me') { var ra = actorOf(id); if (ra) { ra.stats = st; renderPlayers(); } return; } if (id === 'me') { renderPlayers(); if (net) net.send({ t: 'ls', stats: st }); } },
      log: function (text, err, warn) {
        if (execOn && !$('exec').hidden) execOut(text, err);
        output(text, err);
        // the chat only tells the game's maker and the staff, once per error; everything is in Menu > Output (F9)
        if (err && !warn && (dev || me.role === 'owner' || me.role === 'admin') && !seenErr[text]) { seenErr[text] = 1; log('Script error', text.slice(0, 160) + ' (F9 for Output)', true); }
        if (window.console) console[err ? 'warn' : 'log']('[Lua] ' + text);
      }
    });
  }
  /* ---------------- Eggverse Executor (admins, the owner, and people the owner allows) ---------------- */
  var EXEC_KEY = 'eggverse_executor_v1', exAssets = [], exFiles = [];
  var EXAMPLES = [
    ['Announce', 'admin.announce("Hello from the admins!")'],
    ['Speed boost (everyone)', 'for _, p in ipairs(players.list()) do\n  p:setSpeed(40)\nend\nui.toast("Speed boost!", "Everyone is fast for 20 seconds")\nwait(20)\nfor _, p in ipairs(players.list()) do p:setSpeed(16) end'],
    ['Super jump (Run for me)', 'players.me:setJump(120)\nui.toast("Super jump on")'],
    ['Rainbow world', 'local cols = { color(255,60,60), color(255,150,30), color(255,230,50), color(60,200,80), color(60,130,255), color(150,80,230) }\nlocal list = world.parts()\nfor i = 1, 30 do\n  for j, part in ipairs(list) do part.color = cols[(i + j) % #cols + 1] end\n  wait(0.3)\nend'],
    ['Drop a tower', '-- executor.by is who ran it (players.me is each player)\nlocal me = players.find(executor.by) or players.me\nfor i = 0, 9 do\n  world.create({ name = "Tower", position = vec(me.position.x + 8, 2 + i * 4, me.position.z), size = vec(4, 4, 4), color = color(230, 200, 50) })\n  wait(0.1)\nend'],
    ['Bring everyone to me', 'local me = players.find(executor.by) or players.me\nfor _, p in ipairs(players.list()) do\n  if p ~= me then p:teleport(me.position + vec(0, 3, 0)) end\nend'],
    ['Countdown', 'for i = 10, 1, -1 do\n  ui.announce(tostring(i), 1)\n  wait(1)\nend\nui.announce("GO!", 2)'],
    ['Roblox style: kill bricks', '-- Roblox-style code runs too\nfor _, part in ipairs(workspace:GetChildren()) do\n  if part.Name == "Lava" or part.Name == "KillBrick" then\n    part.Touched:Connect(function(hit)\n      local h = hit.Parent:FindFirstChild("Humanoid")\n      if h then h.Health = 0 end\n    end)\n  end\nend'],
    ['Roblox style: leaderstats', 'local Players = game:GetService("Players")\nfor _, player in ipairs(Players:GetPlayers()) do\n  local stats = Instance.new("Folder")\n  stats.Name = "leaderstats"\n  stats.Parent = player\n  local cash = Instance.new("IntValue")\n  cash.Name = "Cash"\n  cash.Value = 100\n  cash.Parent = stats\nend'],
    ['Roblox style: message', 'local m = Instance.new("Message", workspace)\nm.Text = "Welcome to the server!"\ntask.wait(4)\nm:Destroy()']
  ];
  var execOn = false;
  function setExec(on) { execOn = on; if (me) me.exec = on; $('btnExec').hidden = !on; if (!on) $('exec').hidden = true; }
  function execSaved() { try { return JSON.parse(localStorage.getItem(EXEC_KEY) || '{}'); } catch (e) { return {}; } }
  function exLines() { var n = $('exCode').value.split('\n').length, t = ''; for (var i = 1; i <= n; i++) t += i + '\n'; $('exLines').textContent = t; $('exLines').scrollTop = $('exCode').scrollTop; }
  function execMenu() {
    var sv = execSaved(), h = '<div class="grp">EXAMPLES</div>' + EXAMPLES.map(function (x, i) { return '<div tabindex="0" data-e="' + i + '">' + esc(x[0]) + '</div>'; }).join('');
    if (exFiles.length) h += '<div class="grp">FROM FILE</div>' + exFiles.map(function (x, i) { return '<div tabindex="0" data-f="' + i + '">' + esc(x.name) + '</div>'; }).join('');
    var keys = Object.keys(sv); if (keys.length) h += '<div class="grp">MY SCRIPTS</div>' + keys.map(function (k) { return '<div tabindex="0" data-s="' + esc(k) + '" title="Right-click to delete">' + esc(k) + '</div>'; }).join('');
    h += '<div tabindex="0" data-open="1"> Open .lua / .rbxm…</div>';
    $('exList').innerHTML = h;
  }
  function execOut(t, err) { var d = document.createElement('div'); if (err) d.className = 'x'; d.textContent = t; var o = $('exOut'); o.appendChild(d); while (o.childNodes.length > 80) o.removeChild(o.firstChild); o.scrollTop = 1e9; }
  function runExec(m) {
    startLua(true);
    if (!window.EggLua || !window.EggLua.running()) { if (m.byId === me.id) execOut('Scripts can\'t run on this device.', true); return; }
    var mine = m.byId === me.id;
    if (m.scope !== 'me') log('Eggverse', m.by + ' ran a server script (run ' + m.run + ').', true);
    if (mine) execOut(' Run ' + m.run + (m.scope === 'me' ? ' (only you)' : ' (whole server)'));
    window.EggLua.run(m.source, 'Executor run ' + m.run, m.by, mine);
  }
  function exTab(name) {
    Array.prototype.forEach.call($('exTabs').querySelectorAll('button'), function (b) { b.classList.toggle('on', b.dataset.x === name); });
    Array.prototype.forEach.call($('exec').querySelectorAll('.expane'), function (p) { p.hidden = p.dataset.p !== name; });
    if (name === 'players') exPlayers(); else if (name === 'assets') exLoadAssets(); else if (name === 'admin') $('exPanel').textContent = Store.isStaff() ? 'Open the full Admin Panel ' : 'Admin Panel (staff only) ';
  }
  function exInsert(text) { var t = $('exCode'), a = t.selectionStart; t.value = t.value.slice(0, a) + text + t.value.slice(t.selectionEnd); t.selectionStart = t.selectionEnd = a + text.length; exLines(); exTab('code'); t.focus(); }
  function exPlayers() {
    $('exPlayers').innerHTML = actors.filter(function (a) { return !a.bot; }).map(function (a) {
      return '<div class="exl"><span class="n">' + esc(a.name) + (a.isMe ? ' (you)' : '') + (a.role && a.role !== 'user' ? ' · ' + esc(a.role) : '') + '</span>' + (a.isMe ? '' : '<button data-pa="goto" data-n="' + esc(a.name) + '">Go to</button><button data-pa="bring" data-n="' + esc(a.name) + '">Bring</button><button data-pa="mute" data-n="' + esc(a.name) + '">Mute 10m</button><button data-pa="kick" data-n="' + esc(a.name) + '">Kick</button>') + '</div>';
    }).join('') || '<p>Nobody else is here.</p>';
  }
  $('exPlayers').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || !net) return; var n = b.dataset.n, a = b.dataset.pa, q = JSON.stringify(n);
    if (a === 'goto') { var t = actors.filter(function (x) { return x.name === n; })[0]; if (t) { me.p = [t.p[0] + 2, t.p[1] + 1, t.p[2]]; me.v = [0, 0, 0]; } }
    else if (a === 'bring') net.send({ t: 'exec', scope: 'all', source: 'local p, me = players.find(' + q + '), players.find(executor.by)\nif p and me then p:teleport(me.position + vec(2, 1, 0)) end' });
    else if (a === 'kick') { var r = prompt('Reason for kicking ' + n + ':', 'Breaking the rules'); if (r !== null) net.send({ t: 'adminop', op: 'kick', name: n, reason: r }); }
    else if (a === 'mute') net.send({ t: 'adminop', op: 'mute', name: n, minutes: 10, reason: 'Muted from the Executor' });
  });
  function exLoadAssets() {
    Store.api('/assets').then(function (j) {
      exAssets = j.assets;
      $('exUp').hidden = !j.canUpload;
      $('exAssets').innerHTML = j.assets.map(function (a) {
        var use = a.kind === 'lua' ? 'local M = require("' + a.id + '")' : a.kind === 'sound' ? 'sound.play("' + a.id + '")' : 'ui.image("' + a.id + '", 4)';
        return '<div class="exl"><span class="n">' + (a.kind === 'lua' ? 'Lua' : a.kind === 'sound' ? 'Audio' : 'Image') + ' ' + esc(a.name) + ' <code>' + esc(a.id) + '</code></span><button data-ai="' + esc(use) + '">Insert</button>' + (a.kind === 'sound' ? '<button data-play="' + esc(a.id) + '"></button>' : '') + '<button data-del="' + esc(a.id) + '">×</button></div>';
      }).join('') || '<p>No assets yet. Upload your own Lua modules (.lua), sounds (mp3, ogg, wav) or images (png, jpg, gif, webp). Use them with <code>require("ast_…")</code>, <code>sound.play("ast_…")</code> and <code>ui.image("ast_…")</code>.</p>';
    }).catch(function (e) { $('exAssets').textContent = e.message; });
  }
  $('exAssets').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.ai) exInsert(b.dataset.ai + '\n');
    else if (b.dataset.play) playAsset(b.dataset.play, 1);
    else if (b.dataset.del && confirm('Delete this asset? Scripts that use it will stop finding it.')) Store.api('/assets/delete', { id: b.dataset.del }).then(exLoadAssets).catch(function (x) { execOut(x.message, true); });
  });
  $('exUp').onsubmit = function (e) {
    e.preventDefault(); var f = $('exFile').files[0]; if (!f) return;
    var name = $('exUpName').value.trim() || f.name.replace(/\.[^.]+$/, '');
    var done = function (p) { p.then(function (j) { execOut('Uploaded ' + j.asset.name + ' as ' + j.asset.id); $('exUp').reset(); exLoadAssets(); }).catch(function (x) { execOut('Upload failed: ' + x.message, true); }); };
    var rd = new FileReader();
    if (/\.(lua|luau|txt)$/i.test(f.name)) { rd.onload = function () { done(Store.api('/assets/upload', { kind: 'lua', name: name, source: window.EggLua ? window.EggLua.luau(rd.result) : rd.result })); }; rd.readAsText(f); }
    else if (/\.rbxmx?$/i.test(f.name)) { rd.onload = function () { uploadModules(rd.result, f.name); }; rd.readAsArrayBuffer(f); }
    else { rd.onload = function () { done(Store.api('/assets/upload', { kind: 'media', name: name, mime: f.type, data: String(rd.result).split(',')[1] || '' })); }; rd.readAsDataURL(f); }
  };
  // ModuleScripts and Scripts inside your .rbxm become Lua modules in your asset library
  function uploadModules(buf, fname) {
    var res; try { res = window.EggRbx.extractScripts(buf); } catch (e) { execOut('Could not read ' + fname + ': ' + e.message, true); return; }
    if (!res.length) { execOut('No scripts in ' + fname + '.', true); return; }
    res.slice(0, 20).reduce(function (p, s) { return p.then(function () { return Store.api('/assets/upload', { kind: 'lua', name: s.name, source: window.EggLua.luau(s.source) }).then(function (j) { execOut('Module ' + s.name + ' → ' + j.asset.id); }).catch(function (x) { execOut(s.name + ': ' + x.message, true); }); }); }, Promise.resolve()).then(exLoadAssets);
  }
  // open a file into the editor's script list (nothing is uploaded)
  var exPick = document.createElement('input'); exPick.type = 'file'; exPick.accept = '.lua,.luau,.txt,.rbxm,.rbxmx';
  exPick.onchange = function () {
    var f = exPick.files[0]; exPick.value = ''; if (!f) return; var rd = new FileReader();
    if (/\.rbxmx?$/i.test(f.name)) { rd.onload = function () { try { window.EggRbx.extractScripts(rd.result).forEach(function (s) { exFiles.push(s); }); execMenu(); execOut('Loaded scripts from ' + f.name); } catch (e) { execOut(e.message, true); } }; rd.readAsArrayBuffer(f); }
    else { rd.onload = function () { $('exCode').value = rd.result; exLines(); }; rd.readAsText(f); }
  };
  $('exList').addEventListener('click', function (e) {
    var it = e.target.closest('[data-e],[data-s],[data-f],[data-open]'); if (!it) return;
    if (it.dataset.open) return exPick.click();
    $('exCode').value = it.dataset.e != null ? EXAMPLES[+it.dataset.e][1] : it.dataset.f != null ? exFiles[+it.dataset.f].source : (execSaved()[it.dataset.s] || ''); exLines();
  });
  $('exList').addEventListener('contextmenu', function (e) { var it = e.target.closest('[data-s]'); if (!it) return; e.preventDefault(); if (!confirm('Delete "' + it.dataset.s + '"?')) return; var sv = execSaved(); delete sv[it.dataset.s]; try { localStorage.setItem(EXEC_KEY, JSON.stringify(sv)); } catch (x) {} execMenu(); });
  $('exList').addEventListener('keydown', function (e) { if (e.key === 'Enter') e.target.click(); });
  $('exTabs').onclick = function (e) { var b = e.target.closest('button'); if (b) exTab(b.dataset.x); };
  $('btnExec').onclick = function () { var x = $('exec'); x.hidden = !x.hidden; if (!x.hidden) { execMenu(); exLines(); $('exCode').focus(); } };
  $('exClose').onclick = function () { $('exec').hidden = true; cv.focus(); };
  $('exMin').onclick = function () { $('exec').classList.toggle('min'); };
  $('exSave').onclick = function () { var n = (prompt('Name for this script:') || '').trim().slice(0, 40); if (!n) return; var sv = execSaved(); sv[n] = $('exCode').value; try { localStorage.setItem(EXEC_KEY, JSON.stringify(sv)); } catch (e) {} execMenu(); execOut('Saved "' + n + '" on this device.'); };
  $('exClear').onclick = function () { $('exCode').value = ''; $('exOut').innerHTML = ''; exLines(); };
  $('exAnnGo').onclick = function () { var t = $('exAnn').value.trim(); if (t && net) { net.send({ t: 'adminop', op: 'announce', text: t }); $('exAnn').value = ''; } };
  function sendExec(scope) {
    var src = $('exCode').value; if (!src.trim()) return;
    if (!net) { execOut(/^local:/.test(nest.id) ? 'Studio tests run only on this device. Publish the Nest to use the Executor in it.' : !CFG.server ? 'The Executor needs the online server.' : 'Not connected to the game server yet: wait a few seconds and try again.', true); return; }
    net.send({ t: 'exec', source: src, scope: scope });
  }
  $('exRun').onclick = function () { sendExec('all'); };
  $('exMe').onclick = function () { sendExec('me'); };
  $('exCode').addEventListener('input', exLines);
  $('exCode').addEventListener('scroll', function () { $('exLines').scrollTop = this.scrollTop; });
  $('exCode').addEventListener('keydown', function (e) {
    if (e.key === 'Tab') { e.preventDefault(); var t = this, a = t.selectionStart; t.value = t.value.slice(0, a) + '  ' + t.value.slice(t.selectionEnd); t.selectionStart = t.selectionEnd = a + 2; exLines(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); sendExec(e.shiftKey ? 'me' : 'all'); }
    if (e.key === 'Escape') { $('exec').hidden = true; cv.focus(); }
  });
  $('exCode').addEventListener('focus', function () { for (var k in keys) keys[k] = false; });
  (function () { var hd = $('exHead'), box = $('exec'), sx = null, sy, ox, oy; hd.addEventListener('pointerdown', function (e) { if (e.target.closest('button')) return; sx = e.clientX; sy = e.clientY; var r = box.getBoundingClientRect(); ox = r.left; oy = r.top; hd.setPointerCapture(e.pointerId); }); hd.addEventListener('pointermove', function (e) { if (sx == null) return; box.style.left = Math.max(0, ox + e.clientX - sx) + 'px'; box.style.top = Math.max(0, oy + e.clientY - sy) + 'px'; box.style.right = 'auto'; }); hd.addEventListener('pointerup', function () { sx = null; }); })();
  // assets used by scripts: sounds and images from this server's asset library
  var audioCache = {};
  function assetUrl(id) { return window.EggAssets.url(id, nest.assets); }
  function playAsset(id, vol, loop, key) {
    if (!CFG.server || !assetUrl(id)) return;
    try {
      var a = audioCache[id] || (audioCache[id] = new Audio(assetUrl(id))); var c = a.cloneNode();
      c.volume = settings.sound === 'off' ? 0 : Math.max(0, Math.min(1, (vol == null ? 1 : +vol) * settings.vol));
      if (key) { if (loopSounds[key]) { startupAudio = startupAudio.filter(function (old) { return old !== loopSounds[key]; }); loopSounds[key].pause(); } loopSounds[key] = c; c.addEventListener('ended', function () { if (loopSounds[key] === c) delete loopSounds[key]; }); }
      c.loop = !!loop;
      if (started) c.play().catch(function () {});
      else if (startupAudio.length < 64) startupAudio.push(c);
    } catch (e) {}
  }
  function showImage(id, secs) { if (!CFG.server) return; var im = $('luaimg'); if (!im) { im = document.createElement('img'); im.id = 'luaimg'; im.alt = ''; document.body.appendChild(im); } im.src = assetUrl(id); im.hidden = false; clearTimeout(im._t); im._t = setTimeout(function () { im.hidden = true; }, Math.max(.5, Math.min(30, secs || 4)) * 1000); }
  if (Store.get().exec) setExec(true); // confirmed again by the server when you join

  Store.onChange(function () { renderPlayers(); });
  window.EggGame = { me: function () { return me; }, boxes: boxes, actors: actors, mode: mode, engine: eng, held: function () { var q = heldGear && heldGear.model[0], v = q && q.box && q.box.v; return heldGear ? { mesh: v && v.mesh, up: heldUp, pic: toolPics.length > 0 } : null; } };
  requestAnimationFrame(frame);
  }
})();
