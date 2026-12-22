'use strict';
/*
 * Shared games (converted from Roblox): the server side of site/js/lua-sync.js.
 *
 * Every room has a host, the player whose browser runs the game's server Scripts. This server never runs a game's code:
 * it chooses the host, passes the host's messages to the players and theirs to the host, keeps the game's DataStores,
 * and sells passes and products for Crumbs. Only the host of a room can read or write that game's DataStores. The host
 * is a player's own device, so a creator should not treat this data as proof of anything of value outside the game.
 */
const DS = { value: 30000, bytes: 20e6, keys: 20000 }, SILENT = 12e3;

function create(d) {
  const { db, sendTo, broadcast, limited, now, log } = d;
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
    p.seen = now(); if (!c.host || !c.players.has(c.host)) elect(c);
    return { host: c.host, epoch: c.epoch, passes: [...c.players.values()].map((q) => ({ id: q.id, passes: passesOf(nestId(c), q) })).filter((q) => q.passes.length) };
  }
  function joined(c, p) { const l = passesOf(nestId(c), p); if (l.length) broadcast(c, { t: 'pass', id: p.id, passes: l }, p); setTimeout(() => receipts(c, p), 4000).unref(); }
  function left(c, p) { if (c.host === p.id) { elect(c, p.id); if (c.host) { say(c); for (const q of c.players.values()) setTimeout(() => receipts(c, q), 4000).unref(); } } }
  function relay(c, p, m) {
    if (typeof m.d !== 'string' || m.d.length > 32000) return;
    if (p.id === c.host) {
      const msg = { t: 'rp', d: m.d };
      if (m.to === undefined || m.to === null) broadcast(c, msg, p); else { const t = c.players.get(String(m.to)); if (t && t !== p) sendTo(t, msg); }
    } else { const h = c.players.get(c.host); if (h) sendTo(h, { t: 'rp', from: p.id, d: m.d }); }
  }
  /* DataStores: collection "ds", key "<nest>/<store>/<key>", value the JSON text the game saved */
  function use(nest) { let u = usage.get(nest); if (!u) { u = { bytes: 0, keys: 0 }; for (const r of db.kvAll('ds:' + nest)) { u.bytes += r.key.length + String(r.val).length; u.keys++; } usage.set(nest, u); } return u; }
  function data(c, p, m) {
    const rid = Number.isInteger(m.rid) ? m.rid : 0, q = m.q || {}, reply = (ok, v) => sendTo(p, { t: 'ds', rid, ok, v });
    if (p.id !== c.host) return reply(false, 'Only server scripts can use DataStores');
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
  function receipts(c, p) {
    if (!p.userId || !c.players.has(p.id) || !c.host) return; const h = c.players.get(c.host), nest = nestId(c);
    for (const r of db.kvAll('receipts')) if (r.val.user === p.userId && r.val.nest === nest) sendTo(h, { t: 'receipt', id: p.id, product: r.val.product, rid: r.key, price: r.val.price });
  }
  function granted(c, p, m) { if (p.id !== c.host) return; const r = db.kvGet('receipts', String(m.rid || '')); if (r && r.nest === nestId(c)) db.kvDel('receipts', String(m.rid)); }
  function buy(res, origin, u, body, send, ledger) {
    const nest = String(body.nest || '').replace(/^u-/, ''), n = /^[a-f0-9]{10}$/.test(nest) && db.kvGet('nests', nest), kind = String(body.kind), id = String(body.id);
    const it = n && !n.hidden && n.data && ((n.data.settings || {}).shop || []).find((x) => x.kind === kind && x.id === id);
    if (!it) return send(res, 404, { error: 'This is not for sale' }, origin);
    if (limited('buy:' + u.id, 30, 60e3)) return send(res, 429, { error: 'Slow down a little' }, origin);
    const at = find(u.id, nest); if (!at) return send(res, 400, { error: 'You need to be in the game to buy this' }, origin);
    const key = nest + ':' + u.id, own = db.kvGet('passes', key) || {}; if (kind === 'pass' && own[id]) return send(res, 400, { error: 'You already have this' }, origin);
    if (u.crumbs < it.price) return send(res, 400, { error: 'Not enough Crumbs' }, origin);
    if (it.price) { u.crumbs -= it.price; db.saveUser(u); ledger('burn', u, null, it.price, 'Bought ' + it.name + ' in ' + n.title); }
    if (kind === 'pass') { own[id] = now(); db.kvSet('passes', key, own); broadcast(at.c, { t: 'pass', id: at.p.id, passes: [id], fresh: id }); }
    else { const rid = require('crypto').randomBytes(10).toString('hex'); db.kvSet('receipts', rid, { user: u.id, nest, product: id, price: it.price, at: now() }); const h = at.c.players.get(at.c.host); if (h) sendTo(h, { t: 'receipt', id: at.p.id, product: id, rid, price: it.price }); }
    return send(res, 200, { ok: true, crumbs: u.crumbs }, origin);
  }
  // a host that went quiet (a phone that fell asleep) gives its place to someone else
  function watch(clutches) { for (const c of clutches.values()) { if (!c.sync || !c.host || c.players.size < 2) continue; const h = c.players.get(c.host); if (h && h.seen > now() - SILENT) continue; const was = c.host; elect(c, was); if (c.host && c.host !== was) say(c); } }
  return { hello, joined, left, relay, data, granted, buy, watch };
}
module.exports = { create };
