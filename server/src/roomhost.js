'use strict';
/*
 * Runs the server Scripts and the physics of one room of a converted game, in a process of its own (started by rooms.js).
 *
 * The game's code is not trusted. It is Lua inside a WebAssembly machine that only knows the functions of site/js/lua-*.js:
 * no files, network, processes or JavaScript. Around it, this process gets no environment (so no secrets), may only read
 * the runtime's own files (Node's permission model), runs at low priority, and is stopped when it hangs or grows too big.
 */
const path = require('path'), SITE = path.join(__dirname, '../../site/js/'), VENDOR = path.join(__dirname, '../../site/vendor/');
global.self = global.window = global;
require(SITE + 'lua-roblox.js'); const Core = require(SITE + 'lua-core.js'), Physics = require(SITE + 'physics.js'), RAPIER = require(VENDOR + 'rapier.js'), { LuaWasm } = require(VENDOR + 'wasmoon.js');
require(SITE + 'lua.js'); const luau = global.window.EggLua.luau;
const TERRAIN = require(SITE + 'terrain.js');
let vm = null, phys = null, timer = null, last = 0, time = 0, logs = 0;
const parts = new Map(), watched = new Set(), touching = new Set(), players = new Map();
const tell = (m) => { if (process.connected) process.send(m); };
function give(ops) {
  phys.ops(ops); const net = [];
  for (const o of ops) {
    if (!o || o.op === 'phys') continue; const p = parts.get(o.id);
    if (o.op === 'path') { setTimeout(() => { const r = phys.path(o.a, o.b, o.o); vm.dispatch({ t: 'path', rid: o.rid, ok: r.ok, pts: r.pts }); }, 0); continue; }
    if (o.op === 'net') net.push({ to: o.to, d: o.d }); else if (o.op === 'ds') tell({ t: 'ds', rid: o.rid, q: o.k }); else if (o.op === 'granted') tell({ t: 'granted', rid: o.rid });
    else if ((o.op === 'log' || o.op === 'error') && ++logs <= 60) tell({ t: 'log', err: o.op === 'error', text: ((o.op === 'error' && o.script ? o.script + ': ' : '') + String(o.text)).slice(0, 400) });
    else if (o.op === 'watch') watched.add(o.id); else if (o.op === 'new') parts.set(o.part.id, o.part); else if (o.op === 'del') { parts.delete(o.id); watched.delete(o.id); }
    else if (p && (o.op === 'place' || o.op === 'move' || o.op === 'resize')) { p.x = o.x; p.y = o.y; p.z = o.z; if (o.op !== 'move') { p.w = o.w; p.h = o.h; p.d = o.d; } }
  }
  if (net.length) tell({ t: 'net', l: net });
}
function touches() { // players over parts whose Touched someone listens to
  for (const a of players.values()) {
    if (a.dead || !a.seen) continue;
    for (const id of watched) {
      const b = parts.get(id); if (!b) continue; const k = id + ':' + a.id;
      const hit = a.x + 1.1 > b.x && a.x - 1.1 < b.x + b.w && a.y + 5.7 > b.y && a.y - .3 < b.y + b.h && a.z + 1.1 > b.z && a.z - 1.1 < b.z + b.d;
      if (hit && !touching.has(k)) { touching.add(k); vm.dispatch({ t: 'touch', part: id, player: a.id }); } else if (!hit) touching.delete(k);
    }
  }
}
function tick() {
  const t = performance.now(), dt = Math.min(.25, (t - last) / 1000); last = t; time += dt; logs = Math.max(0, logs - 1);
  const l = [...players.values()].map((a) => ({ id: a.id, x: a.x, y: a.y, z: a.z, health: a.hp, dead: a.dead, airborne: a.air, speed: a.walk ? 16 : 0 }));
  touches(); vm.dispatch({ t: 'tick', dt, time, players: l }); const r = phys.step(dt, l.filter((a) => players.get(a.id).seen)); if (r) { r.t = 'phys'; vm.dispatch(r); }
}
function loop() { tick(); tell({ t: 'tock' }); timer = setTimeout(loop, Math.max(4, 50 - (performance.now() - last))); } // 20 times a second, and always a breath for the messages
async function start(m) {
  const wasm = await LuaWasm.initialize(VENDOR + 'wasmoon.wasm'); await RAPIER.init(); phys = Physics.create(RAPIER);
  vm = Core.createWasm(wasm, give, { memory: m.memory }); const d = m.data, S = d.settings || {};
  const list = d.parts.map((p, i) => { const q = { id: i + 1, k: p.k, name: p.name || 'Part', x: p.x, y: p.y, z: p.z, w: p.w, h: p.h, d: p.d, c: p.c, kill: !!(p.kill || p.lava), noCollide: !!p.noCollide, invisible: !!p.invisible }; for (const k of ['r', 's', 'shape', 'mesh', 'alpha', 'loose', 'sf']) if (p[k] != null) q[k] = p[k]; if (p.climb) q.climb = true; return q; });
  list.forEach((p) => parts.set(p.id, Object.assign({}, p))); phys.init(list); if (S.terrain) phys.ground(TERRAIN.ground(S.terrain));
  const teams = (S.teams || []).map((t) => ({ name: t.name, color: t.color }));
  const err = vm.dispatch({ t: 'init', sync: true, wait: true, shop: S.shop || [], teams, players: m.players, parts: list, tree: d.tree, anims: d.anims || [], sounds: d.sounds || {}, assets: d.assets || {}, scripts: d.scripts.map((s) => ({ name: s.name, cls: s.cls, node: s.node, source: luau(s.source) })) });
  if (err) throw new Error(err);
  m.players.forEach((p) => players.set(p.id, { id: p.id, x: 0, y: 0, z: 0, hp: 100 }));
  vm.dispatch({ t: 'net', role: 'host', epoch: m.epoch }); last = performance.now(); tell({ t: 'ready' }); loop();
}
let queue = Promise.resolve();
process.on('message', (m) => { queue = queue.then(() => on(m)).catch((e) => { tell({ t: 'log', err: true, text: 'Room: ' + e.message }); setTimeout(() => process.exit(1), 50); }); });
function on(m) {
  if (m.t === 'start') return start(m);
  if (m.t === 'S') { for (const s of m.l) { const a = players.get(s.id); if (a) Object.assign(a, s, { seen: true }); } return; }
  if (m.t === 'padd') players.set(m.p.id, { id: m.p.id, x: 0, y: 0, z: 0, hp: 100 });
  if (m.t === 'prem') { players.delete(m.id); for (const k of touching) if (k.endsWith(':' + m.id)) touching.delete(k); }
  vm.dispatch(m); if (m.t === 'close') { setTimeout(() => process.exit(0), 4000); }
}
process.on('disconnect', () => process.exit(0));
