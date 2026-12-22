'use strict';
/*
 * Shared games (converted from Roblox): the server side of site/js/lua-sync.js.
 *
 * Every room has a host that runs the game's server Scripts. Normally it is "srv": a locked-down process of its own
 * (roomhost.js), so a round outlives any player and nobody can tamper with it. When this machine is out of room for one
 * more (EGG_ROOMS, free memory), or that process fails, a player's browser is the host, as before.
 * This file starts and watches those processes, passes messages between the host and the players, keeps the game's
 * DataStores, and sells passes and products for Crumbs. Only the host of a room can use that game's DataStores.
 */
const { fork } = require('child_process'), os = require('os'), path = require('path');
const MAX_ROOMS = process.env.EGG_ROOMS === undefined ? Math.max(2, os.cpus().length * 2) : Math.max(0, +process.env.EGG_ROOMS || 0), MEMORY = 256e6;
const DS = { value: 30000, bytes: 20e6, keys: 20000 }, SILENT = 12e3;

function create(d) {
  const { db, sendTo, broadcast, limited, now, log } = d;
  const kids = new Set();
  const free = () => (process.availableMemory ? process.availableMemory() : os.freemem());
  const flag = ['--permission', '--experimental-permission'].find((f) => process.allowedNodeEnvironmentFlags.has(f));
  function launch(c) { // the room's own process
    if (kids.size >= MAX_ROOMS || !flag || c.noServer || free() < 350e6) return false; const n = nestOf(c); if (!n || !n.data) return false;
    const kid = fork(path.join(__dirname, 'roomhost.js'), [], { env: {}, serialization: 'json', stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
      execArgv: [flag, '--allow-fs-read=' + path.join(__dirname, '*'), '--allow-fs-read=' + path.join(__dirname, '../../site/js/*'), '--allow-fs-read=' + path.join(__dirname, '../../site/vendor/*'), '--allow-fs-read=' + path.join(__dirname, '../package.json'), '--no-warnings', '--max-old-space-size=256'] });
    try { os.setPriority(kid.pid, 10); } catch (e) { /* not allowed here */ }
    kids.add(kid); c.kid = kid; c.host = 'srv'; c.epoch = (c.epoch || 0) + 1; kid.beat = now(); log('room process', c.nest, c.idx, kid.pid);
    kid.on('message', (m) => {
      kid.beat = now(); if (c.kid !== kid && m.t !== 'ds') return;
      if (m.t === 'net') { for (const o of m.l) { const msg = { t: 'rp', d: o.d }; if (o.to == null) broadcast(c, msg); else { const t = c.players.get(String(o.to)); if (t) sendTo(t, msg); } } }
      else if (m.t === 'ds') data(c, (x) => { if (kid.connected) kid.send(x); }, m); else if (m.t === 'granted') grant(c, m.rid);
      else if (m.t === 'log') { for (const p of c.players.values()) if (p.userId && (p.userId === n.owner || p.role === 'owner' || p.role === 'admin')) sendTo(p, { t: 'slog', text: m.text, err: !!m.err }); }
    });
    kid.on('error', () => {}); kid.on('exit', (code) => { kids.delete(kid); if (c.kid !== kid) return; c.kid = null; log('room process ended', c.nest, c.idx, code); if (c.players.size) { c.noServer = true; elect(c); if (c.host) say(c); } });
    kid.send({ t: 'start', memory: MEMORY, epoch: c.epoch, data: n.data, players: [...c.players.values()].map((p) => ({ id: p.id, name: p.name })) }); return true;
  }
  const toKid = (c, m) => { if (c.kid && c.kid.connected) c.kid.send(m); };
  function close(c) { const kid = c.kid; if (!kid) return; c.kid = null; c.host = null; if (kid.connected) kid.send({ t: 'close' }); setTimeout(() => { if (kids.has(kid)) kid.kill('SIGKILL'); }, 8000).unref(); }
  process.on('exit', () => { for (const k of kids) k.kill('SIGKILL'); });
  // 10 times a second: where the players are, for the rooms that run here
  function states(c, l) { if (c.kid && l.length) toKid(c, { t: 'S', l: l.map((s) => { const p = c.players.get(s.id); return { id: s.id, x: s.p[0], y: s.p[1], z: s.p[2], hp: s.hp == null ? 100 : s.hp, air: s.air, walk: s.walk > .1, dead: !!(p && p.deadAt > now() - 3000) }; }) }); }
  const usage = new Map(); // nest id -> { bytes, keys }
  const nestId = (c) => c.nest.slice(2);
  const nestOf = (c) => db.kvGet('nests', nestId(c));
  const say = (c) => broadcast(c, { t: 'host', id: c.host, epoch: c.epoch });
  function elect(c, not) {
    const l = [...c.players.values()].filter((p) => p.id !== not && p.ws.readyState === 1); if (!l.length) { c.host = null; return; }
    // the one who has been here longest, but someone who answered lately before someone who went quiet
    const p = l.find((q) => q.seen > now() - 5000) || l[0];
    c.host = p.id; c.epoch = (c.epoch || 0) + 1; p.seen = now(); c.pending = null; log('host', c.nest, c.idx, p.name);
  }
  const passesOf = (nest, p) => (p.userId ? Object.keys(db.kvGet('passes', nest + ':' + p.userId) || {}) : []);
  function hello(c, p) { // extra fields of the welcome message
    p.seen = now(); if (c.kid) toKid(c, { t: 'padd', p: { id: p.id, name: p.name } }); else if (!c.host || !c.players.has(c.host)) { if (!launch(c)) elect(c); }
    return { host: c.host, epoch: c.epoch, passes: [...c.players.values()].map((q) => ({ id: q.id, passes: passesOf(nestId(c), q) })).filter((q) => q.passes.length) };
  }
  function joined(c, p) { const l = passesOf(nestId(c), p); if (c.kid) for (const q of c.players.values()) { const o = passesOf(nestId(c), q); if (o.length) toKid(c, { t: 'pass', id: q.id, passes: o }); } if (l.length) broadcast(c, { t: 'pass', id: p.id, passes: l }, p); setTimeout(() => receipts(c, p), 4000).unref(); }
  function left(c, p) { if (!c.players.size) c.noServer = false; if (c.kid) { toKid(c, { t: 'prem', id: p.id }); if (!c.players.size) close(c); return; } if (c.host === p.id) { elect(c, p.id); if (c.host) { say(c); for (const q of c.players.values()) setTimeout(() => receipts(c, q), 4000).unref(); } } }
  function relay(c, p, m) {
    if (typeof m.d !== 'string' || m.d.length > 32000) return;
    if (c.kid) { toKid(c, { t: 'rp', from: p.id, d: m.d }); return; }
    if (p.id === c.host) {
      const msg = { t: 'rp', d: m.d };
      if (m.to === undefined || m.to === null) broadcast(c, msg, p); else { const t = c.players.get(String(m.to)); if (t && t !== p) sendTo(t, msg); }
    } else { const h = c.players.get(c.host); if (h) sendTo(h, { t: 'rp', from: p.id, d: m.d }); }
  }
  /* DataStores: collection "ds", key "<nest>/<store>/<key>", value the JSON text the game saved */
  function use(nest) { let u = usage.get(nest); if (!u) { u = { bytes: 0, keys: 0 }; for (const r of db.kvAll('ds:' + nest)) { u.bytes += r.key.length + String(r.val).length; u.keys++; } usage.set(nest, u); } return u; }
  function data(c, to, m) {
    const rid = Number.isInteger(m.rid) ? m.rid : 0, q = m.q || {}, reply = (ok, v) => to({ t: 'ds', rid, ok, v });
    const nest = nestId(c); if (limited('ds:' + c.key, 600, 60e3)) return reply(false, 'Too many requests. Wait a little');
    const s = String(q.s || '').replace(/\n/g, ' ').slice(0, 60), k = String(q.k === undefined ? '' : q.k).slice(0, 100), id = s + '\n' + k, coll = 'ds:' + nest, u = use(nest);
    if (q.op === 'get') { const v = db.kvGet(coll, id); return reply(true, v === null || v === undefined ? null : v); }
    if (q.op === 'del') { const v = db.kvGet(coll, id); if (v != null) { db.kvDel(coll, id); u.bytes -= id.length + v.length; u.keys--; } return reply(true, null); }
    if (q.op === 'set') {
      const v = q.v; if (typeof v !== 'string' || v.length > DS.value) return reply(false, 'The value is too big');
      try { JSON.parse(v); } catch (e) { return reply(false, 'The value is broken'); }
      const old = db.kvGet(coll, id), grow = v.length - (old == null ? -id.length : old.length); if (u.bytes + grow > DS.bytes || (old == null && u.keys >= DS.keys)) return reply(false, 'This game used all its saved-data space');
      db.kvSet(coll, id, v); u.bytes += grow; if (old == null) u.keys++; return reply(true, null);
    }
    if (q.op === 'list') {
      let o = {}; try { o = JSON.parse(q.v) || {}; } catch (e) { /* no options */ }
      if (limited('dsl:' + c.key, 30, 60e3)) return reply(false, 'Too many requests. Wait a little');
      const l = []; for (const r of db.kvAll(coll)) { if (!r.key.startsWith(s + '\n')) continue; let v; try { v = JSON.parse(r.val).v; } catch (e) { continue; } if (typeof v === 'number' && !(v < o.lo) && !(v > o.hi)) l.push([r.key.slice(s.length + 1), v]); }
      l.sort((a, b) => (o.asc ? a[1] - b[1] : b[1] - a[1])); return reply(true, JSON.stringify(l.slice(0, 200)));
    }
    return reply(false, 'Unknown request');
  }
  /* shop: a product waits as a receipt until the game says it gave it (ProcessReceipt) */
  function find(userId, nest) { let r = null; d.eachPlayer((p, c) => { if (p.userId === userId && c.nest === 'u-' + nest) r = { p, c }; }); return r; }
  const toHost = (c, m) => { if (c.kid) toKid(c, m); else { const h = c.players.get(c.host); if (h) sendTo(h, m); } };
  function receipts(c, p) {
    if (!p.userId || !c.players.has(p.id) || !c.host) return; const nest = nestId(c);
    for (const r of db.kvAll('receipts')) if (r.val.user === p.userId && r.val.nest === nest) toHost(c, { t: 'receipt', id: p.id, product: r.val.product, rid: r.key, price: r.val.price });
  }
  function grant(c, rid) { const r = db.kvGet('receipts', String(rid || '')); if (r && r.nest === nestId(c)) db.kvDel('receipts', String(rid)); }
  function granted(c, p, m) { if (p.id === c.host) grant(c, m.rid); }
  function buy(res, origin, u, body, send, ledger) {
    const nest = String(body.nest || '').replace(/^u-/, ''), n = /^[a-f0-9]{10}$/.test(nest) && db.kvGet('nests', nest), kind = String(body.kind), id = String(body.id);
    const it = n && !n.hidden && n.data && ((n.data.settings || {}).shop || []).find((x) => x.kind === kind && x.id === id);
    if (!it) return send(res, 404, { error: 'This is not for sale' }, origin);
    if (limited('buy:' + u.id, 30, 60e3)) return send(res, 429, { error: 'Slow down a little' }, origin);
    const at = find(u.id, nest); if (!at) return send(res, 400, { error: 'You need to be in the game to buy this' }, origin);
    const key = nest + ':' + u.id, own = db.kvGet('passes', key) || {}; if (kind === 'pass' && own[id]) return send(res, 400, { error: 'You already have this' }, origin);
    if (u.crumbs < it.price) return send(res, 400, { error: 'Not enough Crumbs' }, origin);
    if (it.price) { u.crumbs -= it.price; db.saveUser(u); ledger('burn', u, null, it.price, 'Bought ' + it.name + ' in ' + n.title); }
    if (kind === 'pass') { own[id] = now(); db.kvSet('passes', key, own); const pm = { t: 'pass', id: at.p.id, passes: [id], fresh: id }; broadcast(at.c, pm); toKid(at.c, pm); }
    else { const rid = require('crypto').randomBytes(10).toString('hex'); db.kvSet('receipts', rid, { user: u.id, nest, product: id, price: it.price, at: now() }); toHost(at.c, { t: 'receipt', id: at.p.id, product: id, rid, price: it.price }); }
    return send(res, 200, { ok: true, crumbs: u.crumbs }, origin);
  }
  // a host that went quiet (a phone that fell asleep) gives its place to someone else
  function watch(clutches) { for (const c of clutches.values()) { if (c.kid) { if (now() - c.kid.beat > 25e3) { log('room process hangs', c.nest, c.idx); c.kid.kill('SIGKILL'); } continue; } if (!c.sync || !c.host || c.players.size < 2) continue; const h = c.players.get(c.host); if (h && h.seen > now() - SILENT) continue; const was = c.host; elect(c, was); if (c.host && c.host !== was) say(c); } }
  return { hello, joined, left, relay, granted, buy, watch, states, chat: (c, p, text) => toKid(c, { t: 'chat', id: p.id, text }),
    data: (c, p, m) => (p.id === c.host ? data(c, (x) => sendTo(p, x), m) : sendTo(p, { t: 'ds', rid: +m.rid || 0, ok: false, v: 'Only server scripts can use DataStores' })) };
}
module.exports = { create };
