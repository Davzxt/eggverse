'use strict';
/*
 * Eggverse game server.
 *  - REST API under /api (accounts, profiles, catalog, rewards, badges, friends, moderation, published Nests)
 *  - WebSocket under /ws  (real-time Clutches: positions, filtered chat, emotes, building, reports)
 *  - Optionally serves the website itself (SERVE_SITE=1), so one VPS can host everything.
 *
 * Config (environment variables):
 *   PORT=8080              port to listen on
 *   HOST=0.0.0.0
 *   DATA_DIR=./data        where the database lives
 *   ORIGINS=https://your-site.vercel.app,https://eggverse.example   allowed browser origins ('*' = any)
 *   SITE_DIR=../site       path of the website (catalog.json and the chat filter are read from here)
 *   SERVE_SITE=1           also serve the website files
 *   CLUTCH_SIZE=24         players per Clutch (room)
 *
 * Staff accounts are managed from the VPS with `node src/admin.js` (see that file).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { WebSocketServer } = require('ws');
const DB = require('./db');

const VERSION = '0.12.3';
const PORT = +process.env.PORT || 8080;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const SITE_DIR = path.resolve(process.env.SITE_DIR || path.join(__dirname, '..', '..', 'site'));
const ORIGINS = (process.env.ORIGINS || '*').split(',').map((s) => s.trim()).filter(Boolean);
const SERVE_SITE = process.env.SERVE_SITE === '1';
const CLUTCH_SIZE = +process.env.CLUTCH_SIZE || 24;
const SESSION_DAYS = 30;
const DAY = 86400e3;

const db = DB.open(DATA_DIR);
const F = require(path.join(SITE_DIR, 'js', 'filter.js'));
const TERRAIN = require(path.join(SITE_DIR, 'js', 'terrain.js'));
const catalog = JSON.parse(fs.readFileSync(path.join(SITE_DIR, 'data', 'catalog.json'), 'utf8'));
const items = new Map(catalog.items.map((i) => [i.id, i]));
const FREE = catalog.items.filter((i) => i.price === 0 && !i.earn && !i.event && !i.limited).map((i) => i.id);
const BADGES = catalog.badges || [];
const OFFICIAL_NESTS = ['sunny-plate', 'lava-leap', 'egg-hunt', 'sky-storm', 'egg-town'];
const BUILD_NESTS = new Set(['sunny-plate']);
// Rewards the server is willing to pay, with limits so they can't be farmed.
const REWARDS = {
  'win:lava-leap': { amount: 60, cooldown: 120e3, perDay: 10 },
  'egg:egg-hunt': { amount: 5, cooldown: 2e3, perDay: 300 },
  'survive:sky-storm': { amount: 25, cooldown: 35e3, perDay: 60 }
};
const ROLE_RANK = { user: 0, mod: 1, admin: 2, owner: 3 };
const COMMON_PW = new Set(['password', 'password1', 'password12', 'password123', '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '12341234', 'qwertyui', 'qwerty123', 'qwertyuiop', 'iloveyou', 'senha123', 'senha1234', 'abcdefgh', 'abc12345', 'eggverse', 'eggverse1', 'roblox123', 'minecraft', 'aaaaaaaa', 'asdfghjk', 'princess', 'football', 'baseball', 'superman', 'letmein1']);

/* ---------------- helpers ---------------- */
const log = (...a) => console.log(new Date().toISOString(), ...a);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const HEX = /^#[0-9a-fA-F]{6}$/;
const PARTS = ['shell', 'torso', 'larm', 'rarm', 'lleg', 'rleg'];
const now = () => Date.now();
const today = (t) => new Date(t || now()).toISOString().slice(0, 10);
const role = (u) => (u && u.x && u.x.role) || 'user';
const rank = (u) => ROLE_RANK[role(u)] || 0;
const isStaff = (u) => rank(u) >= 1;
const canExec = (u) => !!u && !banState(u) && (rank(u) >= 2 || x(u).exec === true); // Executor: admins and the owner always, others only when the owner grants it

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return 's1$' + salt.toString('hex') + '$' + key.toString('hex');
}
function checkPassword(pw, stored) {
  const [v, s, k] = String(stored).split('$'); if (v !== 's1') return false;
  const key = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(key, Buffer.from(k, 'hex'));
}
function passwordProblem(pw, name) {
  if (pw.length < 8 || pw.length > 200) return 'Password must be at least 8 characters';
  if (COMMON_PW.has(pw.toLowerCase())) return 'That password is too easy to guess';
  if (name && pw.toLowerCase().includes(String(name).toLowerCase())) return 'Your password can\'t contain your username';
  if (/^(.)\1+$/.test(pw)) return 'That password is too easy to guess';
  return null;
}
function x(u) { // make sure the extra data has every field
  const e = u.x || (u.x = {});
  e.role = e.role || 'user'; e.badges = e.badges || {}; e.stats = e.stats || {}; e.serials = e.serials || {};
  e.friends = e.friends || []; e.freq = e.freq || []; e.blocks = e.blocks || []; e.notices = e.notices || []; e.history = e.history || [];
  return e;
}
function itemOnSale(it, t) {
  if (it.earn) return false;
  if (it.event) { const d = today(t); if (d < it.event.from || d > it.event.to) return false; }
  if (it.limited) { const sold = stockSold(it.id); if (sold >= it.limited.stock) return false; }
  return true;
}
function stockSold(id) { return db.kvGet('stock', id) || 0; }
function publicProfile(u) {
  const e = x(u);
  return { name: u.name, guest: false, crumbs: u.crumbs, owned: u.owned, avatar: u.avatar, role: e.role, badges: e.badges, stats: e.stats, serials: e.serials,
    streak: e.streak || null, safeChat: !!e.safeChat, mutedUntil: e.mutedUntil > now() ? e.mutedUntil : 0, notices: e.notices.filter((n) => !n.seen).slice(-10), joined: u.created, friendRequests: e.freq.length, exec: canExec(u) };
}
function userCard(u, viewer) {
  const e = x(u), online = presence(u.id), friend = viewer && x(viewer).friends.includes(u.id);
  const nests = db.kvAll('nests').map((r) => r.val).filter((n) => n.owner === u.id && !n.hidden).map(nestSummary);
  return { name: u.name, avatar: u.avatar, role: e.role, official: e.role === 'owner', badges: e.badges, joined: u.created,
    rare: Object.keys(e.serials).map((id) => ({ id, serial: e.serials[id], stock: items.get(id) && items.get(id).limited ? items.get(id).limited.stock : 0 })),
    items: u.owned.filter((id) => items.has(id) && ['epic', 'legendary'].includes(items.get(id).rarity)), nests,
    online: !!online && !(viewer && x(u).blocks.includes(viewer.id)), playing: friend && online ? online : null,
    friends: e.friends.length, blurb: e.blurb || '', status: e.status || null, flocks: db.kvAll('flocks').map((r) => r.val).filter((f) => f.members && f.members[u.id] && !f.hidden).slice(0, 12).map((f) => ({ id: f.id, name: f.name, emblem: f.emblem })),
    relation: !viewer ? null : viewer.id === u.id ? 'self' : friend ? 'friend' : x(viewer).freq.includes(u.id) ? 'requested-you' : e.freq.includes(viewer.id) ? 'requested' : x(viewer).blocks.includes(u.id) ? 'blocked' : 'none' };
}
function notice(u, type, text, extra) { const e = x(u); e.notices.push(Object.assign({ id: crypto.randomBytes(4).toString('hex'), type, text, at: now(), seen: false }, extra || {})); if (e.notices.length > 30) e.notices.splice(0, e.notices.length - 30); }
function cleanAvatar(a, owned) {
  a = a && typeof a === 'object' ? a : {};
  const colors = {}; const c = a.colors || {};
  for (const p of PARTS) colors[p] = HEX.test(c[p]) ? c[p] : (p === 'shell' ? '#f2f0e6' : '#a3a2a5');
  const ok = (id, type) => (id && items.has(id) && items.get(id).type === type && owned.includes(id)) ? id : null;
  return { colors, hat: ok(a.hat, 'hat'), back: ok(a.back, 'back'), shell: ok(a.shell, 'shell') || 'shell_plain', face: ok(a.face, 'face') || 'face_smile' };
}
function checkBadges(u) {
  const e = x(u), got = [];
  for (const b of BADGES) {
    if (e.badges[b.id] || (e.stats[b.stat] || 0) < b.n) continue;
    e.badges[b.id] = now(); got.push(b.id);
    if (b.item && !u.owned.includes(b.item)) u.owned.push(b.item);
    notice(u, 'badge', 'You earned the ' + b.name + ' badge!' + (b.item ? ' You got the ' + items.get(b.item).name + '.' : ''), { badge: b.id });
  }
  return got;
}
function bump(u, stat, n) { const e = x(u); e.stats[stat] = (e.stats[stat] || 0) + (n || 1); }

// simple fixed-window rate limiter
const buckets = new Map();
function limited(key, max, windowMs) {
  const t = now(); let b = buckets.get(key);
  if (!b || t > b.reset) { b = { n: 0, reset: t + windowMs }; buckets.set(key, b); }
  return ++b.n > max;
}
setInterval(() => { const t = now(); for (const [k, b] of buckets) if (t > b.reset) buckets.delete(k); db.gc(); }, 60e3).unref();

function originOk(origin) { return !origin || ORIGINS.includes('*') || ORIGINS.includes(origin); }
function ipOf(req) { return (req.headers['cf-connecting-ip'] || (req.headers['x-forwarded-for'] || '').split(',')[0]).trim() || req.socket.remoteAddress || '?'; }
const SEC_HEADERS = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'Cross-Origin-Resource-Policy': 'cross-origin' };
function send(res, code, obj, origin) {
  const body = JSON.stringify(obj);
  const h = Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SEC_HEADERS, corsHeaders(origin));
  // big answers (a published game) go gzipped when the browser accepts it
  if (body.length > 65536 && /\bgzip\b/.test((res.req && res.req.headers['accept-encoding']) || '')) { h['Content-Encoding'] = 'gzip'; h.Vary = h.Vary ? h.Vary + ', Accept-Encoding' : 'Accept-Encoding'; res.writeHead(code, h); return res.end(zlib.gzipSync(body)); }
  res.writeHead(code, h);
  res.end(body);
}
function corsHeaders(origin) {
  if (!origin || !originOk(origin)) return {};
  return { 'Access-Control-Allow-Origin': ORIGINS.includes('*') ? '*' : origin, 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '600', Vary: 'Origin' };
}
function readBody(req, max, gz) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > (max || 16384)) { reject(new Error('Too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      try {
        let buf = Buffer.concat(chunks);
        // gzipped by the browser (?z=1): unpacked with the same size limit
        if (gz && buf.length) { try { buf = zlib.gunzipSync(buf, { maxOutputLength: max }); } catch (e) { return reject(new Error(/maxOutputLength|buffer/i.test(e.message) ? 'Too large' : 'Bad data')); } }
        resolve(buf.length ? JSON.parse(buf.toString('utf8')) : {});
      } catch (e) { reject(new Error('Bad JSON')); }
    });
    req.on('error', reject);
  });
}
function tokenOf(req) { const m = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || ''); return m ? m[1] : null; }
function userFromAuth(req) { return userFromToken(tokenOf(req)); }
function banState(u) {
  const e = x(u);
  if (u.banned) return { until: 0, reason: e.banReason || 'Breaking the Community Rules' };
  if (e.bannedUntil && e.bannedUntil > now()) return { until: e.bannedUntil, reason: e.banReason || 'Breaking the Community Rules' };
  return null;
}
function userFromToken(token) {
  if (!/^[a-f0-9]{64}$/.test(String(token || ''))) return null;
  const s = db.getSession(sha(token)); if (!s || s.expires < now()) return null;
  const u = db.userById(s.userId); return u && !banState(u) ? u : null;
}
function newSession(u) { const token = crypto.randomBytes(32).toString('hex'); db.createSession(sha(token), u.id, now() + SESSION_DAYS * DAY); return token; }
function nextId(coll) { const n = (db.kvGet('meta', 'seq:' + coll) || 0) + 1; db.kvSet('meta', 'seq:' + coll, n); return n; }
function modlog(actor, action, target, detail) { const id = nextId('modlog'); db.kvSet('modlog', id, { id, at: now(), actor: actor ? actor.name : 'system', action, target: target ? target.name : null, detail: detail || '' }); }

/* ---------------- moderation ---------------- */
function mute(u, minutes, reason, actor) {
  const e = x(u); e.mutedUntil = now() + minutes * 60e3; e.history.push({ at: now(), action: 'mute', minutes, reason, by: actor ? actor.name : 'system' });
  notice(u, 'mute', 'You were muted for ' + minutes + ' minute' + (minutes === 1 ? '' : 's') + ': ' + reason, { until: e.mutedUntil });
  db.saveUser(u); modlog(actor, 'mute', u, minutes + 'm · ' + reason);
  sysToUser(u.id, 'You are muted for ' + minutes + ' minute' + (minutes === 1 ? '' : 's') + '. Reason: ' + reason);
}
function strike(p) { // p = connected player; automatic mutes for repeated blocked messages
  const t = now(); p.strikes = (p.strikes || []).filter((s) => t - s < 600e3); p.strikes.push(t);
  if (p.strikes.length < 3) return;
  p.strikes = [];
  if (p.userId) {
    const u = db.userById(p.userId); if (!u) return; const e = x(u);
    e.muteLevel = Math.min(8, (e.muteLevel || 0) + 1);
    mute(u, Math.min(1440, 10 * Math.pow(2, e.muteLevel - 1)), 'Repeatedly sending messages that break the Community Rules');
  } else { p.mutedUntil = t + 10 * 60e3; sendTo(p, { t: 'sys', text: 'You are muted for 10 minutes.' }); }
}
function fileReport(reporter, target, category, note, context) {
  const id = nextId('reports');
  const r = { id, at: now(), status: 'open', reporter: reporter ? { id: reporter.userId || reporter.id || null, name: reporter.name } : { id: null, name: 'Eggverse filter' },
    target: { id: target.userId !== undefined ? target.userId : target.id, name: target.name, guest: !!target.guest }, category: String(category || 'other').slice(0, 30),
    note: F.check(String(note || ''), { max: 300 }).text, context: context || null, auto: !reporter };
  db.kvSet('reports', id, r); log('report', id, r.category, r.target.name, r.auto ? '(auto)' : '');
  return r;
}
let AD = null; // Asset Delivery and client games (server/src/assetdelivery.js)
let C = null; // community features (server/src/community.js), set up once the helpers below exist
const REPORT_CATS = ['bullying', 'swearing', 'dating', 'personal-info', 'scam', 'cheating', 'inappropriate-name', 'inappropriate-avatar', 'inappropriate-nest', 'self-harm', 'other'];

/* ---------------- REST API ---------------- */
const NAME_RE = /^[A-Za-z][A-Za-z0-9_]{2,19}$/;
async function api(req, res, route, origin, query) {
  const ip = ipOf(req);
  if (limited('api:' + ip, 180, 60e3)) return send(res, 429, { error: 'Too many requests, slow down' }, origin);
  const G = req.method === 'GET';
  if (G && route === '/status') return send(res, 200, { ok: true, version: VERSION, online: onlineCounts(), users: db.userCount(), motd: motd() ? motd().text : undefined, maintenance: maintenance() ? maintenance().text : undefined }, origin);
  if (G && route === '/stock') { const o = {}; for (const it of catalog.items) if (it.limited) o[it.id] = { sold: stockSold(it.id), stock: it.limited.stock }; return send(res, 200, { stock: o, today: today() }, origin); }
  if (G && route === '/nests') return send(res, 200, { nests: listNests(query, userFromAuth(req)) }, origin);
  if (G && route === '/nest') {
    const n = db.kvGet('nests', String(query.get('id') || '')); const v = userFromAuth(req);
    if (!n || (n.hidden && !(v && (v.id === n.owner || isStaff(v))))) return send(res, 404, { error: 'Nest not found' }, origin);
    return send(res, 200, { nest: Object.assign(nestSummary(n, v), { data: n.data }) }, origin);
  }
  if (G && route === '/user') {
    const u = db.userByName(String(query.get('name') || '')); if (!u) return send(res, 404, { error: 'No such user' }, origin);
    return send(res, 200, { user: userCard(u, userFromAuth(req)) }, origin);
  }
  if (G && route === '/search') { const qn = String(query.get('q') || ''); if (qn.length < 2) return send(res, 200, { users: [] }, origin); return send(res, 200, { users: db.searchUsers(qn).filter((u) => !banState(u)).map((u) => ({ name: u.name, avatar: u.avatar, role: role(u) })) }, origin); }
  if (G && route === '/me') {
    const t = tokenOf(req); const s = t && db.getSession(sha(t)); const u = s && db.userById(s.userId);
    if (u && banState(u)) { const b = banState(u); return send(res, 403, { error: 'banned', ban: b }, origin); }
    return u && s.expires > now() ? send(res, 200, { profile: publicProfile(u) }, origin) : send(res, 401, { error: 'Unauthorized' }, origin);
  }
  if (G && route === '/asset') { // a Lua module's code (JSON) or info about a sound/image
    const a = db.kvGet('assets', String(query.get('id') || '')); if (!a || a.hidden) return send(res, 404, { error: 'No such asset' }, origin);
    if (a.kind === 'lua') { let src = ''; try { src = fs.readFileSync(path.join(ASSET_DIR, a.id + '.lua'), 'utf8'); } catch (e) { return send(res, 404, { error: 'No such asset' }, origin); } return send(res, 200, { id: a.id, kind: a.kind, name: a.name, owner: a.ownerName, source: src }, origin); }
    return send(res, 200, { id: a.id, kind: a.kind, name: a.name, owner: a.ownerName, mime: a.mime, size: a.size }, origin);
  }
  if (G && route === '/asset/raw') { // the sound or image itself
    const a = db.kvGet('assets', String(query.get('id') || '')); if (!a || a.hidden || a.kind === 'lua') return send(res, 404, { error: 'No such asset' }, origin);
    let buf; try { buf = fs.readFileSync(path.join(ASSET_DIR, a.id + '.' + a.ext)); } catch (e) { return send(res, 404, { error: 'No such asset' }, origin); }
    res.writeHead(200, Object.assign({ 'Content-Type': a.mime, 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=86400' }, SEC_HEADERS, corsHeaders(origin) , { 'Access-Control-Allow-Origin': '*' }));
    return res.end(buf);
  }
  const u0 = userFromAuth(req);
  if (G && route === '/assets') { if (!u0) return send(res, 401, { error: 'Unauthorized' }, origin); return send(res, 200, { canUpload: canUpload(u0), assets: db.kvAll('assets').map((r) => r.val).filter((a) => a.owner === u0.id).sort((a, b) => b.at - a.at).map(assetCard) }, origin); }
  if (G && route === '/friends') {
    if (!u0) return send(res, 401, { error: 'Unauthorized' }, origin);
    const e = x(u0), card = (id) => { const f = db.userById(id); if (!f) return null; const on = presence(id); return { name: f.name, avatar: f.avatar, role: role(f), online: !!on, playing: on }; };
    return send(res, 200, { friends: e.friends.map(card).filter(Boolean), requests: e.freq.map(card).filter(Boolean).map((c) => ({ name: c.name, avatar: c.avatar })), blocked: e.blocks.map((id) => { const b = db.userById(id); return b ? b.name : null; }).filter(Boolean) }, origin);
  }
  if (G) { const r = AD.get(req, res, route, origin, query, u0); if (r !== false) return r; }
  if (G) { const r = C.get(req, res, route, origin, query, u0); if (r !== false) return r; }
  if (G && route.startsWith('/mod/')) return modGet(req, res, route, origin, query, u0);
  if (req.method !== 'POST') return send(res, 404, { error: 'Not found' }, origin);
  const big = route === '/nests/publish' || route === '/nests/publish-bundle';
  let body; try { body = await readBody(req, big ? 60e6 : route === '/assets/upload' ? 4400000 : route === '/ad/upload' ? 8.5e6 : route === '/nests/assetmap' ? 262144 : 16384, big && query.get('z') === '1'); } catch (e) { return send(res, 400, { error: e.message }, origin); }

  if (route === '/register') {
    if (limited('regtry:' + ip, 30, 3600e3)) return send(res, 429, { error: 'Too many tries. Try later.' }, origin);
    const name = String(body.name || ''), pw = String(body.password || '');
    if (!NAME_RE.test(name) || /^guest/i.test(name)) return send(res, 400, { error: 'Names use 3-20 letters, numbers or _ and start with a letter' }, origin);
    if (!F.nameOk(name)) return send(res, 400, { error: 'That name is not allowed. Pick a friendly name that doesn\'t include personal info.' }, origin);
    const pp = passwordProblem(pw, name); if (pp) return send(res, 400, { error: pp }, origin);
    if (db.userByName(name)) return send(res, 409, { error: 'That name is taken' }, origin);
    if (limited('reg:' + ip, 5, 3600e3)) return send(res, 429, { error: 'Too many new accounts from your network. Try later.' }, origin);
    const owned = FREE.slice();
    const u = db.createUser({ name, pass: hashPassword(pw), crumbs: catalog.startCrumbs || 250, owned, avatar: cleanAvatar(body.guestAvatar, owned), x: { role: 'user', safeChat: !!body.safeChat } });
    log('register', name); C.ledger('mint', null, u, u.crumbs, 'Welcome Crumbs');
    return send(res, 200, { token: newSession(u), profile: publicProfile(u) }, origin);
  }
  if (route === '/login') {
    if (limited('login:' + ip, 10, 60e3)) return send(res, 429, { error: 'Too many attempts. Wait a minute.' }, origin);
    const u = db.userByName(String(body.name || ''));
    if (u) { const e = x(u); if (e.lockUntil > now()) return send(res, 429, { error: 'This account is locked for a few minutes after too many wrong passwords.' }, origin); }
    if (!u || !checkPassword(String(body.password || ''), u.pass)) {
      if (u) { const e = x(u); e.fails = (e.fails || 0) + 1; if (e.fails >= 8) { e.fails = 0; e.lockUntil = now() + 15 * 60e3; log('lock', u.name); } db.saveUser(u); }
      return send(res, 401, { error: 'Wrong name or password' }, origin);
    }
    const b = banState(u); if (b) return send(res, 403, { error: 'banned', ban: b }, origin);
    x(u).fails = 0; db.saveUser(u);
    return send(res, 200, { token: newSession(u), profile: publicProfile(u) }, origin);
  }
  if (route === '/_admin') return adminApi(req, res, body, origin);
  const u = u0;
  if (!u) return send(res, 401, { error: 'Unauthorized' }, origin);
  const e = x(u);
  if (route === '/logout') { const t = tokenOf(req); if (t) db.deleteSession(sha(t)); return send(res, 200, { ok: true }, origin); }
  if (route === '/logout-all') { db.deleteUserSessions(u.id); return send(res, 200, { ok: true }, origin); }
  if (route === '/password') {
    if (limited('pw:' + u.id, 5, 3600e3)) return send(res, 429, { error: 'Try again later' }, origin);
    if (!checkPassword(String(body.old || ''), u.pass)) return send(res, 400, { error: 'Your current password is wrong' }, origin);
    const pp = passwordProblem(String(body.password || ''), u.name); if (pp) return send(res, 400, { error: pp }, origin);
    u.pass = hashPassword(String(body.password)); db.saveUser(u); db.deleteUserSessions(u.id);
    return send(res, 200, { token: newSession(u), profile: publicProfile(u) }, origin);
  }
  if (route === '/settings') { if (typeof body.safeChat === 'boolean') e.safeChat = body.safeChat; db.saveUser(u); return send(res, 200, { profile: publicProfile(u) }, origin); }
  if (route === '/notices/seen') { e.notices.forEach((n) => { n.seen = true; }); db.saveUser(u); return send(res, 200, { profile: publicProfile(u) }, origin); }
  if (route === '/avatar') { u.avatar = cleanAvatar(body.avatar, u.owned); db.saveUser(u); broadcastAvatar(u); return send(res, 200, { profile: publicProfile(u) }, origin); }
  if (route === '/nests/buy') return ROOMS.buy(res, origin, u, body, send, C.ledger);
  if (route === '/buy') {
    const it = items.get(String(body.item || ''));
    if (!it) return send(res, 404, { error: 'No such item' }, origin);
    if (u.owned.includes(it.id)) return send(res, 200, { profile: publicProfile(u) }, origin);
    if (it.earn) return send(res, 400, { error: 'This item can only be earned with a badge' }, origin);
    if (it.event && !itemOnSale(it)) return send(res, 400, { error: 'This event item is not for sale right now' }, origin);
    if (u.crumbs < it.price) return send(res, 400, { error: 'Not enough Crumbs' }, origin);
    if (it.limited) {
      if (now() - u.created < 3 * DAY && rank(u) < 2) return send(res, 400, { error: 'Accounts can buy Limited items after they are 3 days old' }, origin);
      const sold = stockSold(it.id); if (sold >= it.limited.stock) return send(res, 400, { error: 'Sold out! Limited items never come back.' }, origin);
      db.kvSet('stock', it.id, sold + 1); e.serials[it.id] = sold + 1; log('limited', it.id, '#' + (sold + 1), u.name);
    }
    u.crumbs -= it.price; u.owned.push(it.id); db.saveUser(u); C.ledger('burn', u, null, it.price, 'Bought ' + it.name);
    return send(res, 200, { profile: publicProfile(u), serial: e.serials[it.id] || null }, origin);
  }
  if (route === '/daily') {
    const d = today(), last = e.streak && e.streak.day;
    if (last === d) return send(res, 200, { amount: 0, profile: publicProfile(u) }, origin);
    const yest = today(now() - DAY);
    const count = last === yest ? e.streak.count + 1 : 1;
    e.streak = { day: d, count, best: Math.max(count, (e.streak && e.streak.best) || 0) };
    const D = catalog.daily || { base: 20, perDay: 10, maxDays: 7 };
    const amount = D.base + D.perDay * (Math.min(count, D.maxDays) - 1);
    u.crumbs += amount; C.ledger('mint', null, u, amount, 'Daily reward, day ' + count); e.stats.streak = Math.max(e.stats.streak || 0, count);
    const badges = checkBadges(u); db.saveUser(u);
    return send(res, 200, { amount, streak: count, badges, profile: publicProfile(u) }, origin);
  }
  if (route === '/reward') {
    const reason = String(body.reason || ''), rule = REWARDS[reason];
    if (!rule) return send(res, 400, { error: 'Unknown reward' }, origin);
    const nest = reason.split(':')[1];
    if (!isPlaying(u.id, nest)) return send(res, 403, { error: 'Join the game first' }, origin);
    const st = db.rewardStats(u.id, reason, now() - DAY);
    if (st.n >= rule.perDay || now() - st.last < rule.cooldown) return send(res, 200, { amount: 0, profile: publicProfile(u) }, origin);
    u.crumbs += rule.amount; db.logReward(u.id, reason); C.ledger('mint', null, u, rule.amount, 'Reward: ' + reason);
    if (reason === 'egg:egg-hunt') { // a "hunt" = eggs found within one 3-minute round
      const h = e.hunt && now() - e.hunt.start < 200e3 ? e.hunt : { start: now(), n: 0 };
      h.n++; e.hunt = h; bump(u, 'eggs');
      if (h.n === 30) bump(u, 'fullhunt');
    } else bump(u, reason);
    const badges = checkBadges(u); db.saveUser(u);
    return send(res, 200, { amount: rule.amount, badges, profile: publicProfile(u) }, origin);
  }
  if (route === '/report') {
    if (limited('report:' + u.id, 15, 3600e3)) return send(res, 429, { error: 'You sent a lot of reports. Thank you! Try again later.' }, origin);
    const cat = REPORT_CATS.includes(body.category) ? body.category : 'other';
    let target = null, ctx = null;
    if (body.nest) { const n = db.kvGet('nests', String(body.nest)); if (!n) return send(res, 404, { error: 'Nest not found' }, origin); target = { id: n.owner, name: n.ownerName }; ctx = { nest: n.id, title: n.title }; }
    else { const t = db.userByName(String(body.name || '')); if (!t) return send(res, 404, { error: 'No such user' }, origin); target = { id: t.id, name: t.name }; ctx = { profile: true, avatar: t.avatar }; }
    fileReport({ userId: u.id, name: u.name }, target, cat, body.note, ctx);
    return send(res, 200, { ok: true }, origin);
  }
  if (route === '/friend' || route === '/friend/decline' || route === '/unfriend' || route === '/block' || route === '/unblock') return social(req, res, route, origin, u, body);
  if (route === '/nests/publish') return publishNest(res, origin, u, body);
  if (route === '/nests/vote' || route === '/nests/fav') {
    const n = db.kvGet('nests', String(body.id || '')); if (!n || n.hidden) return send(res, 404, { error: 'Nest not found' }, origin);
    if (limited('vote:' + u.id, 60, 60e3)) return send(res, 429, { error: 'Slow down' }, origin);
    if (route === '/nests/vote') {
      if (!(x(u).visited || []).includes(n.id)) return send(res, 400, { error: 'Play the Nest before you rate it' }, origin);
      n.votes = n.votes || {}; const v = +body.vote; if (v === 1 || v === -1) n.votes[u.id] = v; else delete n.votes[u.id]; db.kvSet('nests', n.id, n);
    } else { const f = e.favs || (e.favs = []); const i = f.indexOf(n.id); if (body.on && i < 0) { f.push(n.id); if (f.length > 200) f.shift(); } if (!body.on && i >= 0) f.splice(i, 1); db.saveUser(u); }
    return send(res, 200, { nest: nestSummary(n, u) }, origin);
  }
  if (route === '/nests/delete') {
    const n = db.kvGet('nests', String(body.id || '')); if (!n) return send(res, 404, { error: 'Nest not found' }, origin);
    if (n.owner !== u.id && !isStaff(u)) return send(res, 403, { error: 'Not your Nest' }, origin);
    db.kvDel('nests', n.id); try { fs.unlinkSync(path.join(DATA_DIR, 'bundles', n.id + '.json.gz')); } catch (e) { /* not a client game */ }
    if (n.owner !== u.id) modlog(u, 'delete-nest', { name: n.ownerName }, n.title);
    return send(res, 200, { ok: true }, origin);
  }
  if (route === '/assets/upload') return uploadAsset(res, origin, u, body);
  if (route === '/assets/delete') {
    const a = db.kvGet('assets', String(body.id || '')); if (!a) return send(res, 404, { error: 'No such asset' }, origin);
    if (a.owner !== u.id && rank(u) < 2) return send(res, 403, { error: 'Not your asset' }, origin);
    try { fs.unlinkSync(path.join(ASSET_DIR, a.id + '.' + a.ext)); } catch (e) { /* already gone */ }
    db.kvDel('assets', a.id); if (a.owner !== u.id) modlog(u, 'asset-delete', { name: a.ownerName }, a.kind + ' ' + a.name + ' (' + a.id + ')');
    return send(res, 200, { ok: true }, origin);
  }
  { const r = AD.post(req, res, route, origin, query, u, body); if (r !== false) return r; }
  { const r = C.post(req, res, route, origin, u, body); if (r !== false) return r; }
  if (route.startsWith('/mod/')) return modPost(req, res, route, origin, u, body);
  return send(res, 404, { error: 'Not found' }, origin);
}

/* ---------------- friends & blocking ---------------- */
function social(req, res, route, origin, u, body) {
  const t = db.userByName(String(body.name || ''));
  if (!t || t.id === u.id) return send(res, 404, { error: 'No such user' }, origin);
  const me = x(u), them = x(t), del = (arr, id) => { const i = arr.indexOf(id); if (i >= 0) arr.splice(i, 1); };
  if (route === '/friend') {
    if (me.blocks.includes(t.id)) return send(res, 400, { error: 'Unblock them first' }, origin);
    if (them.blocks.includes(u.id)) return send(res, 200, { ok: true, state: 'requested' }, origin); // don't reveal blocks
    if (me.friends.includes(t.id)) return send(res, 200, { ok: true, state: 'friend' }, origin);
    if (me.freq.includes(t.id)) { del(me.freq, t.id); me.friends.push(t.id); them.friends.push(u.id); notice(t, 'friend', u.name + ' accepted your friend request.'); db.saveUser(u); db.saveUser(t); return send(res, 200, { ok: true, state: 'friend' }, origin); }
    if (me.friends.length >= 200) return send(res, 400, { error: 'You have 200 friends, the most allowed' }, origin);
    if (limited('freq:' + u.id, 30, 3600e3)) return send(res, 429, { error: 'Too many friend requests. Try later.' }, origin);
    if (!them.freq.includes(u.id)) { them.freq.push(u.id); if (them.freq.length > 100) them.freq.shift(); db.saveUser(t); }
    return send(res, 200, { ok: true, state: 'requested' }, origin);
  }
  if (route === '/friend/decline') { del(me.freq, t.id); db.saveUser(u); return send(res, 200, { ok: true }, origin); }
  if (route === '/unfriend') { del(me.friends, t.id); del(them.friends, u.id); db.saveUser(u); db.saveUser(t); return send(res, 200, { ok: true }, origin); }
  if (route === '/block') {
    if (!me.blocks.includes(t.id)) me.blocks.push(t.id);
    del(me.friends, t.id); del(them.friends, u.id); del(me.freq, t.id); del(them.freq, u.id);
    db.saveUser(u); db.saveUser(t); refreshBlocks(u); return send(res, 200, { ok: true }, origin);
  }
  if (route === '/unblock') { del(me.blocks, t.id); db.saveUser(u); refreshBlocks(u); return send(res, 200, { ok: true }, origin); }
}

/* ---------------- published Nests (Eggverse Studio) ---------------- */
function votesOf(n) { let up = 0, down = 0; for (const k in n.votes || {}) { if (n.votes[k] > 0) up++; else if (n.votes[k] < 0) down++; } return { up, down }; }
function nestSummary(n, viewer) { const v = votesOf(n); return { id: n.id, engine: n.engine || 'shell', title: n.title, desc: n.desc, owner: n.ownerName, created: n.created, updated: n.updated, plays: n.plays || 0, color: n.color, tag: n.tag, hidden: !!n.hidden, online: (onlineCounts()['u-' + n.id] || 0), likes: v.up, dislikes: v.down, myVote: viewer && n.votes ? n.votes[viewer.id] || 0 : 0, fav: viewer ? x(viewer).favs && x(viewer).favs.includes(n.id) : false }; }
function listNests(q, viewer) {
  const s = String(q.get('q') || '').toLowerCase(), by = String(q.get('by') || ''), sort = String(q.get('sort') || 'popular'), favs = sort === 'favorites' && viewer ? x(viewer).favs || [] : null;
  let l = db.kvAll('nests').map((r) => r.val).filter((n) => !n.hidden && (!by || n.ownerName.toLowerCase() === by.toLowerCase()) && (!s || (n.title + ' ' + n.desc + ' ' + n.tag).toLowerCase().includes(s)) && (!favs || favs.includes(n.id)));
  const score = (n) => { const v = votesOf(n); return (v.up + 1) / (v.up + v.down + 2); };
  if (sort === 'new') l.sort((a, b) => b.updated - a.updated);
  else if (sort === 'top') l.sort((a, b) => score(b) - score(a) || (b.plays || 0) - (a.plays || 0));
  else if (sort === 'online') l.sort((a, b) => (onlineCounts()['u-' + b.id] || 0) - (onlineCounts()['u-' + a.id] || 0) || (b.plays || 0) - (a.plays || 0));
  else l.sort((a, b) => (b.plays || 0) - (a.plays || 0) || b.updated - a.updated);
  return l.slice(0, 60).map((n) => nestSummary(n, viewer));
}
// String literals in Lua source (to run them through the chat filter)
// content ids in imported scripts (rbxassetid://123, roblox.com/asset/?id=123) are engine references, not links shown in chat
const CONTENT_ID = /^\s*(?:rbxassetid:\/\/\d+|rbxasset:\/\/[\w./-]+|https?:\/\/(?:www\.)?roblox\.com\/(?:asset\/?\?id=\d+|Thumbs\/[\w.]+\.ashx\?[\w=&%.-]*))\s*$/i;
const LUA_STR = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\[(=*)\[[\s\S]*?\]\1\]/g;
const GAME_TOOLS = ['build', 'paint', 'delete', 'sword', 'blaster'], BUILD_TOOLS = ['build', 'paint', 'delete'], COMBAT_TOOLS = ['sword', 'blaster'];
// meshes from the creator's own files (positions in a unit box, triangles as indexes)
const MESH_KEY = /^mesh_[0-9a-z]{1,24}$/;
function validateMeshes(ms) {
  if (ms === undefined || ms === null) return {};
  if (typeof ms !== 'object' || Array.isArray(ms)) return 'The meshes are broken';
  const out = {}; let verts = 0, count = 0;
  for (const k of Object.keys(ms)) {
    if (++count > 2000) return 'A Nest can have up to 2,000 meshes';
    const m = ms[k];
    if (!MESH_KEY.test(k) || !m || !Array.isArray(m.p) || !Array.isArray(m.i)) return 'A mesh is broken';
    const nv = m.p.length / 3;
    if (!nv || m.p.length % 3 || m.i.length % 3 || nv > 20000 || m.i.length > 120000) return 'A mesh is too big (20,000 vertices max)';
    if (!m.p.every((v) => typeof v === 'number' && isFinite(v) && Math.abs(v) <= 0.6)) return 'A mesh is broken';
    if (!m.i.every((v) => Number.isInteger(v) && v >= 0 && v < nv)) return 'A mesh is broken';
    verts += nv; if (verts > 1500000) return 'The meshes are too big (1,500,000 vertices in all)';
    out[k] = { p: m.p.map((v) => Math.round(v * 1e4) / 1e4), i: m.i.slice() };
  }
  return out;
}
function validateNest(d) {
  if (!d || typeof d !== 'object') return 'Missing Nest data';
  if (!Array.isArray(d.parts) || d.parts.length > 50000) return 'A Nest can have up to 50,000 parts';
  const n = (v, lim) => typeof v === 'number' && isFinite(v) && Math.abs(v) <= lim;
  const parts = [];
  for (const p of d.parts) {
    if (!p || !n(p.x, 20000) || !n(p.y, 20000) || !n(p.z, 20000) || !n(p.w, 4096) || !n(p.h, 4096) || !n(p.d, 4096) || p.w <= 0 || p.h <= 0 || p.d <= 0 || !HEX.test(p.c)) return 'A part has a bad size, position or color';
    const name = String(p.name || 'Part').slice(0, 40);
    if (F.check(name).action === 'blocked') return 'A part name breaks the Community Rules: ' + name;
    const q = { name, x: p.x, y: p.y, z: p.z, w: p.w, h: p.h, d: p.d, c: p.c };
    for (const k of ['spawn', 'kill', 'win', 'noCollide', 'invisible', 'smooth', 'lava', 'water', 'loose']) if (p[k]) q[k] = 1;
    if (n(p.checkpoint, 1000) && p.checkpoint > 0) q.checkpoint = Math.floor(p.checkpoint);
    if (['block', 'wedge', 'cwedge', 'ball', 'cyl'].includes(p.shape)) q.shape = p.shape;
    if (p.shape === 'mesh' && MESH_KEY.test(p.mesh)) { q.shape = 'mesh'; q.mesh = p.mesh; }
    if (p.seat === 1 || p.seat === 2) q.seat = p.seat;
    if (n(p.alpha, 1)) q.alpha = Math.max(0, Math.min(1, p.alpha));
    // rotated parts: x..d is the box around the part, r its rotation (3x3, row by row), s its real size
    if (Array.isArray(p.r) && p.r.length === 9 && p.r.every((v) => n(v, 1.001))) q.r = p.r.map((v) => Math.round(v * 1e4) / 1e4);
    if (Array.isArray(p.s) && p.s.length === 3 && p.s.every((v) => n(v, 2048) && v > 0)) q.s = p.s.map((v) => Math.round(v * 1000) / 1000);
    if (n(p.yaw, 7)) q.yaw = Math.round(p.yaw * 1000) / 1000;
    if (typeof p.team === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.team)) q.team = p.team;
    if (p.glass) q.glass = 1;
    if (p.neon) q.neon = 1;
    if (Number.isInteger(p.mt) && p.mt >= 4 && p.mt <= 10) q.mt = p.mt;
    if (p.climb) q.climb = 1;
    if (typeof p.sf === 'string' && /^[0-8]{6}$/.test(p.sf)) q.sf = p.sf;
    if (Number.isInteger(p.k) && p.k >= 0) q.k = p.k;
    parts.push(q);
  }
  const scripts = [];
  if (!Array.isArray(d.scripts || []) || (d.scripts || []).length > 1000) return 'A Nest can have up to 1,000 scripts';
  let total = 0;
  for (const s of d.scripts || []) {
    const src = String(s && s.source || ''); total += src.length;
    if (src.length > 200000 || total > 4000000) return 'Scripts are too long (200,000 characters each, 4 million total)';
    const strs = src.match(LUA_STR) || [];
    for (const lit of strs) { const body = lit.replace(/^\[=*\[|\]=*\]$|^["']|["']$/g, ''); if (CONTENT_ID.test(body)) continue; const r = F.check(body, { max: 2000 }); if (r.action === 'blocked') return 'A text in script "' + String(s.name || '').slice(0, 30) + '" breaks the Community Rules'; }
    const sc = { name: String(s.name || 'Script').slice(0, 40), source: src };
    if (['Script', 'LocalScript', 'ModuleScript'].includes(s.cls)) sc.cls = s.cls;
    if (Number.isInteger(s.node) && s.node >= 0 && s.node < 100000) sc.node = s.node;
    scripts.push(sc);
  }
  // the object tree of an imported game (models, folders, values, tools, scripts...): see site/js/rbx-import.js
  const tree = [];
  if (d.tree !== undefined) {
    if (!Array.isArray(d.tree) || d.tree.length > 100000) return 'A Nest can have up to 100,000 objects';
    for (let i = 0; i < d.tree.length; i++) {
      const t = d.tree[i];
      if (!t || typeof t.c !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(t.c) || !Number.isInteger(t.p) || t.p < -1 || t.p >= i) return 'The object tree is broken';
      const nm = String(t.n || t.c).slice(0, 60);
      if (F.check(nm).action === 'blocked') return 'An object name breaks the Community Rules: ' + nm;
      const q = { c: t.c, n: nm, p: t.p };
      if (Number.isInteger(t.k) && t.k >= 0) q.k = t.k;
      if (Number.isInteger(t.s) && t.s >= 0 && t.s < 1000) q.s = t.s;
      if (t.g && typeof t.g === 'object') { const g = t.g; if (!n(g.x, 20000) || !n(g.y, 20000) || !n(g.z, 20000) || !n(g.w, 4096) || !n(g.h, 4096) || !n(g.d, 4096) || !HEX.test(g.c)) return 'An object has a bad size or color'; const gg = { x: g.x, y: g.y, z: g.z, w: g.w, h: g.h, d: g.d, c: g.c }; for (const k of ['invisible', 'noCollide', 'smooth', 'neon', 'climb', 'loose']) if (g[k]) gg[k] = 1; if (typeof g.sf === 'string' && /^[0-8]{6}$/.test(g.sf)) gg.sf = g.sf; if (['wedge', 'cwedge', 'ball', 'cyl'].includes(g.shape)) gg.shape = g.shape; if (g.shape === 'mesh' && MESH_KEY.test(g.mesh)) { gg.shape = 'mesh'; gg.mesh = g.mesh; } if (n(g.alpha, 1)) gg.alpha = g.alpha; if (Array.isArray(g.r) && g.r.length === 9 && g.r.every((v) => n(v, 1.001))) gg.r = g.r; if (Array.isArray(g.s) && g.s.length === 3 && g.s.every((v) => n(v, 2048))) gg.s = g.s; q.g = gg; }
      if (t.a && typeof t.a === 'object') {
        const a = {}, src = t.a;
        if (typeof src.v === 'string') { const r = F.check(src.v.slice(0, 2000), { max: 2000 }); if (r.action === 'blocked') return 'A text value breaks the Community Rules'; a.v = src.v.slice(0, 2000); }
        else if (typeof src.v === 'number' && isFinite(src.v)) a.v = src.v; else if (typeof src.v === 'boolean') a.v = src.v;
        else if (Array.isArray(src.v) && src.v.length === 3 && src.v.every((v) => n(v, 1e6))) a.v = src.v;
        if (typeof src.meshId === 'string' && ['MeshPart', 'SpecialMesh'].includes(t.c)) a.meshId = src.meshId.slice(0, 256);
        if (Array.isArray(src.rot) && src.rot.length === 9 && src.rot.every(v => n(v,1.001))) a.rot = src.rot;
        if (src.links && typeof src.links === 'object') {
          a.links = {};
          for (const key of ['PrimaryPart','Part0','Part1','Attachment0','Attachment1','Adornee','CurrentCamera']) {
            const ref = src.links[key];
            if (Number.isInteger(ref) && ref >= 0 && ref < d.tree.length) a.links[key] = ref;
          }
        }
        if (Array.isArray(src.tags)) a.tags = src.tags.slice(0,64).filter(v => typeof v === 'string' && v.length <= 100 && F.check(v).action !== 'blocked');
        if (Array.isArray(src.attrs)) {
          a.attrs = [];
          for (const attr of src.attrs.slice(0,64)) {
            if (!Array.isArray(attr)) continue;
            const [name,type,v] = attr;
            if (typeof name !== 'string' || !name.length || name.length > 100 || F.check(name).action === 'blocked') continue;
            if (type === 2 && typeof v === 'string' && v.length <= 2000 && F.check(v,{max:2000}).action !== 'blocked' ||
                type === 3 && typeof v === 'boolean' || [5,6].includes(type) && Number.isFinite(v) ||
                [15,16,17].includes(type) && Array.isArray(v) && v.length === (type === 16 ? 2 : 3) && v.every(Number.isFinite))
              a.attrs.push([name,type,v]);
          }
        }
        for (const k of ['health','jump','hour']) if (n(src[k],1e6)) a[k] = src[k];
        for (const k of ['Gravity','CharacterWalkSpeed','CharacterJumpPower','CharacterJumpHeight']) {
          if (Number.isFinite(src[k]) && src[k] >= 0) a[k] = Math.min(1000,src[k]);
        }
        if (typeof src.CharacterUseJumpPower === 'boolean') a.CharacterUseJumpPower = src.CharacterUseJumpPower;
        if (typeof src.key === 'string' && /^[A-Z]$/.test(src.key)) a.key = src.key;
        if (Number.isInteger(src.ref) && src.ref >= 0 && src.ref < 100000) a.ref = src.ref;
        for (const k of ['off', 'loop', 'play', 'noHandle']) if (src[k]) a[k] = 1;
        for (const k of ['vol', 'spd', 'mh', 'ws', 'dist', 'hold']) if (n(src[k], 1e6)) a[k] = src[k];
        for (const k of ['act', 'obj']) if (typeof src[k] === 'string' && F.check(src[k]).action !== 'blocked') a[k] = src[k].slice(0, 40);
        for (const k of ['sid', 'aid']) if (typeof src[k] === 'string') a[k] = src[k].slice(0, 120);
        if (typeof src.tip === 'string' && F.check(src.tip).action !== 'blocked') a.tip = src.tip.slice(0, 60);
        // pictures and mesh looks: content ids, answered by the creator's own files (data.assets below)
        for (const k of ['pic', 'tex']) if (typeof src[k] === 'string') a[k] = src[k].slice(0, 256);
        if (Number.isInteger(src.face) && src.face >= 0 && src.face <= 5) a.face = src.face;
        if (n(src.al, 1)) a.al = src.al;
        if (typeof src.c === 'string' && HEX.test(src.c)) a.c = src.c;
        if (typeof src.mt === 'string' && /^[A-Z][A-Za-z]{2,20}$/.test(src.mt)) a.mt = src.mt;
        for (const k of ['of', 'ms']) if (Array.isArray(src[k]) && src[k].length === 3 && src[k].every((v) => n(v, 1e5))) a[k] = src[k];
        if (typeof src.mk === 'string' && MESH_KEY.test(src.mk)) a.mk = src.mk;
        if (Array.isArray(src.sc) && src.sc.length === 3 && src.sc.every((v) => n(v, 1e4))) a.sc = src.sc;
        if (Array.isArray(src.tile) && src.tile.length === 4 && src.tile.every((v) => n(v, 1e4)) && src.tile[0] > 0 && src.tile[1] > 0) a.tile = src.tile;
        if (src.rc === 'server' || src.rc === 'client') a.rc = src.rc;
        if (Array.isArray(src.grip) && src.grip.length === 12 && src.grip.every((v) => n(v, 1e4))) a.grip = src.grip;
        if (src.gui && typeof src.gui === 'object') { // screen GUI properties (see site/js/rbx-import.js)
          const g = {};
          for (const k of Object.keys(src.gui).slice(0, 80)) {
            if (!/^[A-Za-z0-9]{1,30}$/.test(k)) continue;
            const v = src.gui[k];
            if (typeof v === 'boolean') g[k] = v;
            else if (typeof v === 'number' && isFinite(v) && Math.abs(v) <= 1e5) g[k] = v;
            else if (Array.isArray(v) && (v.length === 2 || v.length === 4) && v.every((x) => n(x, 1e5))) g[k] = v;
            else if (typeof v === 'string') { const sv = v.slice(0, 2000); if (/Text$/.test(k) && sv && F.check(sv, { max: 2000 }).action === 'blocked') return 'A GUI text breaks the Community Rules: ' + sv.slice(0, 40); g[k] = sv; }
          }
          if (Object.keys(g).length) a.gui = g;
        }
        if (src.px && typeof src.px === 'object') { // other Roblox properties, as {name: value}: see X.px in site/js/lua-roblox.js
          const px = {};
          for (const [k, v] of Object.entries(src.px).slice(0, 40)) {
            if (!/^[A-Za-z][A-Za-z0-9]{0,39}$/.test(k)) continue;
            if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) px[k] = v;
            else if (typeof v === 'string' && v.length <= 256 && F.check(v).action !== 'blocked') px[k] = v;
            else if (Array.isArray(v) && v.length <= 90 && ['cf', 'v', 'v2', 'u', 'nr', 'ns', 'cs'].includes(v[0]) && v.slice(1).every(Number.isFinite)) px[k] = v;
            else if (Array.isArray(v) && v.length === 2 && v[0] === 'c' && HEX.test(v[1])) px[k] = v;
          }
          if (Object.keys(px).length) a.px = px;
        }
        if (Object.keys(a).length) q.a = a;
      }
      tree.push(q);
    }
  }
  // animations saved in the file (joint tracks for the Eggo)
  const anims = [];
  if (Array.isArray(d.anims)) {
    let keys = 0;
    for (const an of d.anims.slice(0, 200)) {
      if (!an || typeof an.tracks !== 'object') continue;
      const tr = {};
      for (const j of ['torso', 'head', 'larm', 'rarm', 'lleg', 'rleg']) {
        const l = an.tracks[j]; if (!Array.isArray(l)) continue;
        tr[j] = l.slice(0, 600).filter((k) => Array.isArray(k) && k.length === 5 && k.every((v) => n(v, 1e4))); keys += tr[j].length;
      }
      if (keys > 20000) return 'The animations are too big';
      anims.push({ name: String(an.name || 'Animation').slice(0, 40), len: n(an.len, 600) ? an.len : 1, loop: !!an.loop, tracks: tr });
    }
  }
  // sounds: your own uploaded audio (Eggverse asset ids) for the sounds of an imported game
  const sounds = {};
  if (d.sounds && typeof d.sounds === 'object') { let k = 0; for (const key of Object.keys(d.sounds)) { if (++k > 300) break; const v = d.sounds[key]; if (typeof v === 'string' && /^ast_[a-f0-9]{10}$/.test(v)) sounds[String(key).slice(0, 120)] = v; } }
  // the creator's own files for the game's content ids (see site/js/assets.js and assetdelivery.js)
  const assets = {};
  if (d.assets && typeof d.assets === 'object') for (const [k, v] of Object.entries(d.assets).slice(0, 5000)) if (/^rbxassetid:\/\/\d{1,20}$/.test(k) && Number.isInteger(v) && v > 0 && v < 1e12) assets[k] = v;
  const set = d.settings && typeof d.settings === 'object' ? d.settings : {};
  const settings = { sky: ['day', 'warm', 'storm', 'lava', 'night'].includes(set.sky) ? set.sky : 'day', maxPlayers: Math.max(1, Math.min(CLUTCH_SIZE, +set.maxPlayers || 12)), tools: Array.isArray(set.tools) ? set.tools.filter((t, i, a) => GAME_TOOLS.includes(t) && a.indexOf(t) === i) : [] };
  if (Array.isArray(set.teams)) {
    settings.teams = [];
    for (const t of set.teams.slice(0, 8)) {
      if (!t || !/^#[0-9a-fA-F]{6}$/.test(t.color)) continue;
      const nm = F.check(String(t.name || 'Team').slice(0, 24));
      if (nm.action === 'blocked') return 'A team name breaks the Community Rules';
      settings.teams.push({ name: nm.text, color: t.color, auto: t.auto !== false });
    }
  }
  if (Number.isInteger(set.gear) && set.gear > 0) settings.gear = Math.min(set.gear, 200);
  if (set.sync === false) settings.sync = false;
  if (Array.isArray(set.shop)) { // passes and products the game's scripts sell, by the id they had in Roblox
    settings.shop = [];
    for (const it of set.shop.slice(0, 100)) {
      if (!it || !['pass', 'product'].includes(it.kind) || !/^\d{1,20}$/.test(it.id) || !Number.isInteger(it.price) || it.price < 0 || it.price > 100000) return 'A shop item needs an id and a price from 0 to 100,000 Crumbs';
      const nm = F.check(String(it.name || 'Item').slice(0, 40)); if (nm.action !== 'ok') return 'A shop item name breaks the Community Rules';
      settings.shop.push({ kind: it.kind, id: String(it.id), name: nm.text, price: it.price });
    }
  }
  if (set.places && typeof set.places === 'object') { settings.places = {}; for (const [k, v] of Object.entries(set.places).slice(0, 50)) if (/^\d{1,20}$/.test(k) && /^[a-f0-9]{10}$/.test(v)) settings.places[k] = v; }
  if (set.terrain !== undefined && set.terrain !== null) { const t = TERRAIN.validate(set.terrain); if (typeof t === 'string') return t; settings.terrain = t; }
  const meshes = validateMeshes(d.meshes); if (typeof meshes === 'string') return meshes;
  const out = { parts, scripts, settings };
  if (Object.keys(meshes).length) out.meshes = meshes;
  if (tree.length) out.tree = tree;
  if (anims.length) out.anims = anims;
  if (Object.keys(sounds).length) out.sounds = sounds;
  if (Object.keys(assets).length) out.assets = assets;
  return out;
}
function publishNest(res, origin, u, body) {
  if (limited('publish:' + u.id, 20, 3600e3)) return send(res, 429, { error: 'You published a lot. Try again in a while.' }, origin);
  const title = String(body.title || '').trim(), desc = String(body.desc || '').trim().slice(0, 300);
  if (title.length < 3 || title.length > 40) return send(res, 400, { error: 'Titles use 3 to 40 characters' }, origin);
  if (F.check(title).action !== 'ok' || !F.nameOk(title.replace(/\s+/g, '').replace(/^(eggverse|official)/i, 'x'))) return send(res, 400, { error: 'That title is not allowed' }, origin);
  const dc = F.check(desc, { max: 300 }); if (dc.action === 'blocked') return send(res, 400, { error: 'The description breaks the Community Rules' }, origin);
  const data = validateNest(body.data); if (typeof data === 'string') return send(res, 400, { error: data }, origin);
  let n = body.id ? db.kvGet('nests', String(body.id)) : null;
  if (n && n.owner !== u.id) return send(res, 403, { error: 'Not your Nest' }, origin);
  if (!n) {
    if (db.kvAll('nests').filter((r) => r.val.owner === u.id).length >= 25) return send(res, 400, { error: 'You can publish up to 25 Nests' }, origin);
    n = { id: crypto.randomBytes(5).toString('hex'), owner: u.id, ownerName: u.name, created: now(), plays: 0 };
    bump(u, 'published');
  }
  Object.assign(n, { title, desc: dc.text, data, updated: now(), color: HEX.test(body.color) ? body.color : '#1fa39a', tag: ['Obby', 'Build', 'Hangout', 'Survival', 'Hunt', 'Racing', 'Puzzle', 'Fighting', 'Roleplay', 'Other'].includes(body.tag) ? body.tag : 'Other' });
  db.kvSet('nests', n.id, n);
  const badges = checkBadges(u); db.saveUser(u);
  log('publish', n.id, title, 'by', u.name);
  return send(res, 200, { nest: nestSummary(n), badges, profile: publicProfile(u) }, origin);
}

/* ---------------- asset library: your own Lua modules, sounds and images ----------------
 * Stored on this server (data/assets). Scripts use them by id: require("ast_..."), sound.play("ast_..."), ui.image("ast_...").
 * Uploading is for admins and people with Admin Executor access; files are checked by type and size. */
const ASSET_DIR = path.join(DATA_DIR, 'assets');
fs.mkdirSync(ASSET_DIR, { recursive: true });
const MEDIA = { 'audio/mpeg': ['sound', 'mp3'], 'audio/ogg': ['sound', 'ogg'], 'audio/wav': ['sound', 'wav'], 'audio/x-wav': ['sound', 'wav'], 'image/png': ['image', 'png'], 'image/jpeg': ['image', 'jpg'], 'image/gif': ['image', 'gif'], 'image/webp': ['image', 'webp'] };
const canUpload = (u) => !!u && !banState(u) && (rank(u) >= 2 || canExec(u));
function assetCard(a) { return { id: a.id, kind: a.kind, name: a.name, size: a.size, at: a.at, mime: a.mime || 'text/plain' }; }
function magicOk(ext, b) {
  const s4 = b.subarray(0, 4).toString('latin1'), s12 = b.subarray(8, 12).toString('latin1');
  if (ext === 'png') return b[0] === 0x89 && s4.slice(1) === 'PNG';
  if (ext === 'jpg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (ext === 'gif') return s4 === 'GIF8';
  if (ext === 'webp') return s4 === 'RIFF' && s12 === 'WEBP';
  if (ext === 'wav') return s4 === 'RIFF' && s12 === 'WAVE';
  if (ext === 'ogg') return s4 === 'OggS';
  if (ext === 'mp3') return s4.slice(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
  return false;
}
function uploadAsset(res, origin, u, body) {
  if (!canUpload(u)) return send(res, 403, { error: 'Uploading assets is for admins and people with Admin Executor access' }, origin);
  if (limited('upload:' + u.id, 30, 3600e3)) return send(res, 429, { error: 'Too many uploads. Try again later.' }, origin);
  const mine = db.kvAll('assets').filter((r) => r.val.owner === u.id);
  if (mine.length >= 300) return send(res, 400, { error: 'You have 300 assets. Delete some first.' }, origin);
  const name = String(body.name || '').trim().slice(0, 40) || 'Asset';
  if (F.check(name).action !== 'ok') return send(res, 400, { error: 'That name breaks the Community Rules' }, origin);
  const id = 'ast_' + crypto.randomBytes(5).toString('hex');
  let a;
  if (body.kind === 'lua') {
    const src = String(body.source || '');
    if (!src.trim() || src.length > 60000) return send(res, 400, { error: 'A Lua module must have code (60,000 characters max)' }, origin);
    for (const str of src.match(LUA_STR) || []) { const r = F.check(str.slice(1, -1).slice(0, 300)); if (r.action === 'blocked') return send(res, 400, { error: 'Text in the module breaks the Community Rules: ' + str.slice(0, 40) }, origin); }
    fs.writeFileSync(path.join(ASSET_DIR, id + '.lua'), src);
    a = { id, kind: 'lua', ext: 'lua', name, owner: u.id, ownerName: u.name, size: Buffer.byteLength(src), at: now() };
  } else {
    const t = MEDIA[String(body.mime || '')]; if (!t) return send(res, 400, { error: 'Use mp3, ogg or wav for sounds and png, jpg, gif or webp for images' }, origin);
    let buf; try { buf = Buffer.from(String(body.data || ''), 'base64'); } catch (e) { buf = Buffer.alloc(0); }
    const max = t[0] === 'sound' ? 3e6 : 1.5e6;
    if (!buf.length || buf.length > max) return send(res, 400, { error: (t[0] === 'sound' ? 'Sounds' : 'Images') + ' can be up to ' + (max / 1e6) + ' MB' }, origin);
    if (!magicOk(t[1], buf)) return send(res, 400, { error: 'That file is not really a ' + t[1] + ' file' }, origin);
    fs.writeFileSync(path.join(ASSET_DIR, id + '.' + t[1]), buf);
    a = { id, kind: t[0], ext: t[1], mime: body.mime === 'audio/x-wav' ? 'audio/wav' : body.mime, name, owner: u.id, ownerName: u.name, size: buf.length, at: now() };
  }
  db.kvSet('assets', id, a); modlog(u, 'asset-upload', null, a.kind + ' ' + a.name + ' (' + id + ', ' + a.size + ' bytes)');
  return send(res, 200, { asset: assetCard(a) }, origin);
}

/* extra blocked words the admins add in the Admin Panel (on top of the built-in filter) */
function extraWords() { const w = db.kvGet('settings', 'words'); return Array.isArray(w) ? w : []; }
function extraWordHit(text) { const t = ' ' + String(text).toLowerCase().replace(/[^a-z0-9\u00c0-\u024f]+/g, ' ') + ' ', squeezed = t.replace(/ /g, ''); return extraWords().some((w) => t.includes(' ' + w + ' ') || (w.length >= 5 && squeezed.includes(w))); }
function maintenance() { const m = db.kvGet('settings', 'maintenance'); return m && m.on ? m : null; }
function motd() { const m = db.kvGet('settings', 'motd'); return m && m.text && (!m.until || m.until > now()) ? m : null; }

/* ---------------- moderation API (mods, admins, owner) ---------------- */
function modGet(req, res, route, origin, query, u) {
  if (!u || !isStaff(u)) return send(res, 403, { error: 'Staff only' }, origin);
  if (route === '/mod/reports') {
    const st = String(query.get('status') || 'open');
    const l = db.kvAll('reports').map((r) => r.val).filter((r) => st === 'all' || r.status === st).sort((a, b) => b.at - a.at).slice(0, 200);
    return send(res, 200, { reports: l }, origin);
  }
  if (route === '/mod/user') {
    const t = db.userByName(String(query.get('name') || '')); if (!t) return send(res, 404, { error: 'No such user' }, origin);
    const e = x(t);
    return send(res, 200, { user: { name: t.name, id: t.id, role: e.role, created: t.created, crumbs: t.crumbs, avatar: t.avatar, history: e.history.slice(-50), mutedUntil: e.mutedUntil || 0, ban: banState(t), online: presence(t.id), safeChat: !!e.safeChat,
      reports: db.kvAll('reports').map((r) => r.val).filter((r) => r.target.id === t.id).sort((a, b) => b.at - a.at).slice(0, 30) } }, origin);
  }
  if (route === '/mod/log') return send(res, 200, { log: db.kvAll('modlog').map((r) => r.val).sort((a, b) => b.at - a.at).slice(0, 300) }, origin);
  if (route === '/mod/stats' && rank(u) >= 2) {
    const nests = db.kvAll('nests').map((r) => r.val), reps = db.kvAll('reports').map((r) => r.val);
    let players = 0, clutchN = 0; for (const c of clutches.values()) if (c.players.size) { clutchN++; players += c.players.size; }
    return send(res, 200, { version: VERSION, db: db.kind, users: db.userCount(), online: players, clutches: clutchN, onlineByNest: onlineCounts(), nests: nests.length, hiddenNests: nests.filter((n) => n.hidden).length, openReports: reps.filter((r) => r.status === 'open').length, uptime: Math.round(process.uptime()), memoryMB: Math.round(process.memoryUsage().rss / 1048576) }, origin);
  }
  if (route === '/mod/users' && rank(u) >= 2) {
    const q2 = String(query.get('q') || '').trim(), page = Math.max(0, Math.floor(+query.get('page') || 0));
    const l = q2 ? db.searchUsers(q2) : db.listUsers(50, page * 50);
    return send(res, 200, { users: l.map((t) => ({ name: t.name, role: role(t), created: t.created, crumbs: t.crumbs, ban: banState(t), muted: (x(t).mutedUntil || 0) > now(), online: presence(t.id), exec: canExec(t), safeChat: !!x(t).safeChat })), page }, origin);
  }
  if (route === '/mod/nests' && rank(u) >= 2) {
    const l = db.kvAll('nests').map((r) => r.val).sort((a, b) => b.updated - a.updated).slice(0, 300);
    return send(res, 200, { nests: l.map((n) => Object.assign(nestSummary(n, null), { hidden: !!n.hidden, hiddenReason: n.hiddenReason || '', parts: n.data && n.data.parts ? n.data.parts.length : 0, scripts: n.data && n.data.scripts ? n.data.scripts.length : 0 })) }, origin);
  }
  if (route === '/mod/assets' && rank(u) >= 2) return send(res, 200, { assets: db.kvAll('assets').map((r) => r.val).sort((a, b) => b.at - a.at).slice(0, 300).map((a) => Object.assign(assetCard(a), { owner: a.ownerName })) }, origin);
  if (route === '/mod/exec' && rank(u) >= 2) {
    const l = []; for (const r of db.kvAll('execaccess')) { const t = db.userById(+r.key); if (t && canExec(t)) l.push({ name: t.name, role: role(t), since: r.val.at, by: r.val.by }); }
    const runs = db.kvAll('execlog').map((r) => r.val).sort((a, b) => b.at - a.at).slice(0, 100);
    return send(res, 200, { access: l, runs }, origin);
  }
  if (route === '/mod/servers' && rank(u) >= 2) {
    const l = []; for (const c of clutches.values()) if (c.players.size) l.push({ key: c.key, nest: c.nest, idx: c.idx, edits: c.edits.length, players: [...c.players.values()].map((p) => ({ id: p.id, name: p.name, role: p.role, guest: p.guest, exec: !!p.exec })) });
    return send(res, 200, { servers: l, maintenance: maintenance(), motd: motd() }, origin);
  }
  if (route === '/mod/chat' && rank(u) >= 2) {
    const l = []; for (const c of clutches.values()) for (const m of c.chat) l.push({ at: m.at, nest: c.nest, clutch: c.idx, name: m.name, text: m.text, action: m.action });
    return send(res, 200, { chat: l.sort((a, b) => b.at - a.at).slice(0, 300) }, origin);
  }
  if (route === '/mod/settings' && rank(u) >= 2) return send(res, 200, { words: extraWords(), maintenance: maintenance(), motd: motd(), items: catalog.items.map((it) => ({ id: it.id, name: it.name, limited: !!it.limited })) }, origin);
  if (route === '/mod/staff') { const l = []; for (const r of db.kvAll('staff')) { const s = db.userById(+r.key); if (s && isStaff(s)) l.push({ name: s.name, role: role(s) }); } return send(res, 200, { staff: l }, origin); }
  return send(res, 404, { error: 'Not found' }, origin);
}
function adminPost(req, res, route, origin, u, body) {
  if (route === '/mod/broadcast') { // a message on every server right now
    const r = F.check(String(body.text || '').slice(0, 160)); if (!r.text.trim() || r.action === 'blocked') return send(res, 400, { error: 'Write a message that follows the Community Rules' }, origin);
    let n = 0; for (const c of clutches.values()) if (c.players.size) { broadcast(c, { t: 'announce', by: u.name, text: r.text }); n += c.players.size; }
    modlog(u, 'broadcast', null, r.text); return send(res, 200, { ok: true, reached: n }, origin);
  }
  if (route === '/mod/motd') { // the banner on top of the website
    const text = String(body.text || '').slice(0, 200).trim(), hours = Math.max(0, Math.min(24 * 30, +body.hours || 0));
    if (!text) { db.kvDel('settings', 'motd'); modlog(u, 'motd', null, '(removed)'); return send(res, 200, { ok: true }, origin); }
    const r = F.check(text, { max: 200 }); if (r.action === 'blocked') return send(res, 400, { error: 'That banner breaks the Community Rules' }, origin);
    db.kvSet('settings', 'motd', { text: r.text, by: u.name, at: now(), until: hours ? now() + hours * 3600e3 : 0 }); modlog(u, 'motd', null, r.text); return send(res, 200, { ok: true }, origin);
  }
  if (route === '/mod/server') { // close one server, or all of them
    const action = String(body.action || ''), reason = String(body.reason || 'The server was restarted by an admin.').slice(0, 160);
    const list = body.key === '*' ? [...clutches.values()] : [clutches.get(String(body.key || ''))].filter(Boolean);
    if (!list.length) return send(res, 404, { error: 'No such server' }, origin);
    if (action !== 'close') return send(res, 400, { error: 'Unknown action' }, origin);
    let n = 0; for (const c of list) for (const p of c.players.values()) { if (p.userId === u.id) continue; n++; sendTo(p, { t: 'kicked', text: reason }); setTimeout(() => p.ws.close(4001, 'server closed'), 200); }
    modlog(u, 'server-close', null, (body.key === '*' ? 'all servers' : String(body.key)) + ' · ' + n + ' players · ' + reason); return send(res, 200, { ok: true, players: n }, origin);
  }
  if (route === '/mod/give') { // Crumbs or an item, for events and prizes
    const t = db.userByName(String(body.name || '')); if (!t) return send(res, 404, { error: 'No such user' }, origin);
    const crumbs = Math.max(-1e6, Math.min(1e6, Math.floor(+body.crumbs || 0))), item = String(body.item || '');
    if (!crumbs && !item) return send(res, 400, { error: 'Give some Crumbs or an item' }, origin);
    let it = null;
    if (item) {
      it = catalog.items.find((i) => i.id === item); if (!it) return send(res, 404, { error: 'No such item' }, origin);
      if (it.limited && role(u) !== 'owner') return send(res, 403, { error: 'Only the owner can give Limiteds' }, origin);
      if (t.owned.includes(it.id)) return send(res, 400, { error: t.name + ' already has it' }, origin);
      t.owned.push(it.id);
    }
    if (crumbs) { const before = t.crumbs || 0; t.crumbs = Math.max(0, before + crumbs); C.ledger(crumbs > 0 ? 'mint' : 'burn', crumbs > 0 ? null : t, crumbs > 0 ? t : null, Math.abs(t.crumbs - before), 'Staff gift by ' + u.name); }
    notice(t, 'badge', 'Gift from the Eggverse team: ' + [crumbs > 0 ? crumbs + ' Crumbs' : '', it ? it.name : ''].filter(Boolean).join(' and ') + '!'); db.saveUser(t);
    modlog(u, 'give', t, [crumbs ? crumbs + ' Crumbs' : '', it ? it.name : ''].filter(Boolean).join(' + ')); return send(res, 200, { ok: true, crumbs: t.crumbs }, origin);
  }
  if (route === '/mod/words') {
    const list = (Array.isArray(body.words) ? body.words : String(body.words || '').split(/[\n,]+/)).map((w) => String(w).toLowerCase().trim().replace(/[^a-z0-9\u00c0-\u024f]+/g, '')).filter((w) => w.length >= 2).slice(0, 500);
    db.kvSet('settings', 'words', [...new Set(list)]); modlog(u, 'words', null, list.length + ' words'); return send(res, 200, { ok: true, words: extraWords() }, origin);
  }
  if (route === '/mod/maintenance') { // only staff can join while it's on
    const on = !!body.on, text = String(body.text || 'Eggverse is getting an update. Come back in a few minutes!').slice(0, 160);
    db.kvSet('settings', 'maintenance', { on, text, by: u.name, at: now() });
    if (on && body.kick) for (const c of clutches.values()) for (const p of c.players.values()) if (!['mod', 'admin', 'owner'].includes(p.role)) { sendTo(p, { t: 'kicked', text }); setTimeout(() => p.ws.close(4001, 'maintenance'), 200); }
    modlog(u, on ? 'maintenance-on' : 'maintenance-off', null, on ? text : ''); return send(res, 200, { ok: true }, origin);
  }
  return send(res, 404, { error: 'Not found' }, origin);
}
function modPost(req, res, route, origin, u, body) {
  if (!isStaff(u)) return send(res, 403, { error: 'Staff only' }, origin);
  if (route === '/mod/resolve') {
    const r = db.kvGet('reports', String(body.id || '')); if (!r) return send(res, 404, { error: 'No such report' }, origin);
    r.status = body.status === 'open' ? 'open' : 'closed'; r.resolvedBy = u.name; r.resolution = String(body.note || '').slice(0, 300); r.resolvedAt = now();
    db.kvSet('reports', r.id, r); modlog(u, 'resolve', { name: r.target.name }, '#' + r.id + ' ' + r.resolution);
    return send(res, 200, { report: r }, origin);
  }
  if (route === '/mod/role') {
    const t = db.userByName(String(body.name || '')); const to = String(body.role || '');
    if (!t || !(to in ROLE_RANK) || to === 'owner') return send(res, 400, { error: 'Bad user or role' }, origin);
    if (rank(u) < 2 || ROLE_RANK[to] >= rank(u) || rank(t) >= rank(u)) return send(res, 403, { error: 'You can\'t give that role' }, origin);
    x(t).role = to; db.saveUser(t); if (to === 'user') db.kvDel('staff', t.id); else db.kvSet('staff', t.id, to);
    modlog(u, 'role', t, to); return send(res, 200, { ok: true }, origin);
  }
  if (route === '/mod/exec') { // only the owner gives or takes Admin Executor access
    if (role(u) !== 'owner') return send(res, 403, { error: 'Only the owner can give Admin Executor access' }, origin);
    const t = db.userByName(String(body.name || '')); if (!t) return send(res, 404, { error: 'No such user' }, origin);
    if (rank(t) >= 2) return send(res, 400, { error: 'Admins and the owner always have it' }, origin);
    const on = !!body.on; x(t).exec = on;
    if (on) db.kvSet('execaccess', t.id, { at: now(), by: u.name }); else db.kvDel('execaccess', t.id);
    eachPlayer((p) => { if (p.userId === t.id) { p.exec = on; sendTo(p, { t: 'execaccess', on }); } });
    notice(t, on ? 'badge' : 'warn', on ? 'The owner gave you Admin Executor access. Every run is logged.' : 'Your Admin Executor access was removed.'); db.saveUser(t);
    modlog(u, on ? 'exec-grant' : 'exec-revoke', t, ''); return send(res, 200, { ok: true }, origin);
  }
  if (route === '/mod/nest') { // admins: hide, show or delete any Nest
    if (rank(u) < 2) return send(res, 403, { error: 'Admins only' }, origin);
    const n = db.kvGet('nests', String(body.id || '')); if (!n) return send(res, 404, { error: 'No such Nest' }, origin);
    const a = String(body.action || ''), reason = String(body.reason || '').slice(0, 200);
    if (a === 'hide') { n.hidden = true; n.hiddenReason = reason; db.kvSet('nests', n.id, n); for (const c of clutches.values()) if (c.nest === 'u-' + n.id) for (const p of c.players.values()) { sendTo(p, { t: 'kicked', text: 'This Nest was taken down by the moderators.' }); setTimeout(() => p.ws.close(4001, 'nest hidden'), 200); } }
    else if (a === 'show') { n.hidden = false; n.hiddenReason = ''; db.kvSet('nests', n.id, n); }
    else if (a === 'delete') db.kvDel('nests', n.id);
    else return send(res, 400, { error: 'Unknown action' }, origin);
    const owner = db.userById(n.owner); if (owner && a !== 'show') notice(owner, 'warn', 'Your Nest "' + n.title + '" was ' + (a === 'hide' ? 'taken down' : 'deleted') + ' by the moderators' + (reason ? ': ' + reason : '.')); if (owner && a !== 'show') db.saveUser(owner);
    modlog(u, 'nest-' + a, owner ? { name: owner.name } : null, n.title + ' (' + n.id + ')' + (reason ? ' · ' + reason : '')); return send(res, 200, { ok: true }, origin);
  }
  if (rank(u) >= 2 && ['/mod/broadcast', '/mod/server', '/mod/give', '/mod/words', '/mod/maintenance', '/mod/motd'].includes(route)) return adminPost(req, res, route, origin, u, body);
  if (route !== '/mod/action') return send(res, 404, { error: 'Not found' }, origin);
  const t = db.userByName(String(body.name || '')); if (!t) return send(res, 404, { error: 'No such user' }, origin);
  if (t.id === u.id) return send(res, 400, { error: 'You can\'t moderate yourself' }, origin);
  if (rank(t) >= rank(u)) return send(res, 403, { error: 'You can\'t moderate someone with the same or a higher role' }, origin);
  const action = String(body.action || ''), reason = String(body.reason || '').trim().slice(0, 200), minutes = Math.max(0, Math.floor(+body.minutes || 0)), e = x(t);
  if (!reason && action !== 'unmute' && action !== 'unban') return send(res, 400, { error: 'Write a reason. The user will see it.' }, origin);
  if (action === 'warn') { e.history.push({ at: now(), action: 'warn', reason, by: u.name }); notice(t, 'warn', 'Warning from a moderator: ' + reason); db.saveUser(t); modlog(u, 'warn', t, reason); sysToUser(t.id, 'Warning from a moderator: ' + reason); }
  else if (action === 'mute') { if (!minutes) return send(res, 400, { error: 'How many minutes?' }, origin); mute(t, Math.min(minutes, rank(u) >= 2 ? 525600 : 10080), reason, u); }
  else if (action === 'unmute') { e.mutedUntil = 0; e.history.push({ at: now(), action: 'unmute', by: u.name }); db.saveUser(t); modlog(u, 'unmute', t, reason); }
  else if (action === 'kick') { e.history.push({ at: now(), action: 'kick', reason, by: u.name }); db.saveUser(t); modlog(u, 'kick', t, reason); kickUser(t.id, 'You were removed from the game by a moderator: ' + reason); }
  else if (action === 'ban') {
    if (!minutes && rank(u) < 2) return send(res, 403, { error: 'Only admins can ban forever. Pick a time (up to 7 days).' }, origin);
    if (minutes > 10080 && rank(u) < 2) return send(res, 403, { error: 'Moderators can ban for up to 7 days' }, origin);
    if (minutes) { e.bannedUntil = now() + minutes * 60e3; t.banned = false; } else t.banned = true;
    e.banReason = reason; e.history.push({ at: now(), action: 'ban', minutes, reason, by: u.name });
    db.saveUser(t); db.deleteUserSessions(t.id); modlog(u, 'ban', t, (minutes ? minutes + 'm' : 'forever') + ' · ' + reason); kickUser(t.id, 'Your account was banned: ' + reason);
  } else if (action === 'unban') { t.banned = false; e.bannedUntil = 0; e.history.push({ at: now(), action: 'unban', reason, by: u.name }); notice(t, 'unban', 'Your ban was lifted.'); db.saveUser(t); modlog(u, 'unban', t, reason); }
  else if (action === 'rename') {
    const nn = 'Egg' + t.id + crypto.randomBytes(2).toString('hex'); const old = t.name; t.name = nn; e.history.push({ at: now(), action: 'rename', from: old, reason, by: u.name });
    notice(t, 'warn', 'Your username was changed to ' + nn + ' because it broke the rules: ' + reason); db.saveUser(t); modlog(u, 'rename', { name: old }, nn + ' · ' + reason);
  } else if (action === 'reset-avatar') { t.avatar = cleanAvatar({}, t.owned); e.history.push({ at: now(), action: 'reset-avatar', reason, by: u.name }); db.saveUser(t); broadcastAvatar(t); modlog(u, 'reset-avatar', t, reason); }
  else return send(res, 400, { error: 'Unknown action' }, origin);
  if (body.report) { const r = db.kvGet('reports', String(body.report)); if (r) { r.status = 'closed'; r.resolvedBy = u.name; r.resolution = action + ': ' + reason; r.resolvedAt = now(); db.kvSet('reports', r.id, r); } }
  return send(res, 200, { ok: true }, origin);
}

/* ---------------- local admin (used by src/admin.js on the VPS) ---------------- */
const ADMIN_KEY_FILE = path.join(DATA_DIR, 'admin.key');
let ADMIN_KEY = null;
try { ADMIN_KEY = fs.readFileSync(ADMIN_KEY_FILE, 'utf8').trim(); } catch (e) { /* create below */ }
if (!/^[a-f0-9]{64}$/.test(ADMIN_KEY || '')) { ADMIN_KEY = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(ADMIN_KEY_FILE, ADMIN_KEY + '\n', { mode: 0o600 }); }
function adminApi(req, res, body, origin) {
  const k = String(req.headers['x-admin-key'] || '');
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && !req.headers['cf-connecting-ip'] && !req.headers['x-forwarded-for'] && !req.headers.origin;
  if (!local || k.length !== 64 || !crypto.timingSafeEqual(Buffer.from(k), Buffer.from(ADMIN_KEY))) return send(res, 404, { error: 'Not found' }, origin);
  const cmd = String(body.cmd || ''), name = String(body.name || '');
  if (cmd === 'create-owner' || cmd === 'create-admin') {
    if (!NAME_RE.test(name)) return send(res, 400, { error: 'Bad name' }, origin);
    const pp = passwordProblem(String(body.password || ''), name); if (pp) return send(res, 400, { error: pp }, origin);
    if (db.userByName(name)) return send(res, 409, { error: 'That name already exists. Use promote instead.' }, origin);
    const owned = catalog.items.map((i) => i.id).filter((id) => FREE.includes(id));
    const r = cmd === 'create-owner' ? 'owner' : 'admin';
    const u = db.createUser({ name, pass: hashPassword(String(body.password)), crumbs: catalog.startCrumbs || 250, owned, avatar: cleanAvatar({}, owned), x: { role: r } });
    db.kvSet('staff', u.id, r); log('admin: created', r, name); modlog(null, 'role', u, r + ' (VPS)');
    return send(res, 200, { ok: true, name, role: r }, origin);
  }
  const t = db.userByName(name); if (!t) return send(res, 404, { error: 'No such user' }, origin);
  if (cmd === 'promote') { const to = String(body.role || ''); if (!(to in ROLE_RANK)) return send(res, 400, { error: 'Role must be user, mod, admin or owner' }, origin); x(t).role = to; db.saveUser(t); if (to === 'user') db.kvDel('staff', t.id); else db.kvSet('staff', t.id, to); modlog(null, 'role', t, to + ' (VPS)'); return send(res, 200, { ok: true, name: t.name, role: to }, origin); }
  if (cmd === 'reset-password') { const pp = passwordProblem(String(body.password || ''), t.name); if (pp) return send(res, 400, { error: pp }, origin); t.pass = hashPassword(String(body.password)); x(t).fails = 0; x(t).lockUntil = 0; db.saveUser(t); db.deleteUserSessions(t.id); return send(res, 200, { ok: true }, origin); }
  if (cmd === 'unban') { t.banned = false; x(t).bannedUntil = 0; db.saveUser(t); modlog(null, 'unban', t, 'VPS'); return send(res, 200, { ok: true }, origin); }
  return send(res, 400, { error: 'Unknown command' }, origin);
}

AD = require('./assetdelivery').create({ db, send, limited, F, now, isStaff, isOwner: (u) => role(u) === 'owner', nextId, log, modlog, bump, nestSummary, LUA_STR, DATA_DIR });
C = require('./community').create({ db, x, send, limited, F, notice, items, catalog, rank, isStaff, modlog, nextId, now, role, presence, nestSummary, userCard, DATA_DIR });

/* ---------------- static site (optional) ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain', '.wasm': 'application/wasm' };
function serveStatic(req, res, urlPath) {
  let p; try { p = decodeURIComponent(urlPath.split('?')[0]); } catch (e) { res.writeHead(400); return res.end(); }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(SITE_DIR, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(SITE_DIR)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    const f = !err && st.isFile() ? file : (!err && st.isDirectory() ? path.join(file, 'index.html') : (fs.existsSync(file + '.html') ? file + '.html' : null));
    if (!f) { res.writeHead(404, { 'Content-Type': 'text/html' }); return fs.createReadStream(path.join(SITE_DIR, '404.html')).on('error', () => res.end('Not found')).pipe(res); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': /sw\.js$|\.html$/.test(f) ? 'no-cache' : 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
    fs.createReadStream(f).pipe(res);
  });
}

/* ---------------- HTTP server ---------------- */
const server = http.createServer((req, res) => {
  const origin = req.headers.origin;
  let url = req.url || '/';
  // the website reaches this server through its own /gs path (vercel.json); when this server hosts the site too, /gs is the same thing
  if (url.startsWith('/gs/')) url = url.slice(3);
  if (url.startsWith('/asset/') || url.startsWith('/asset?')) { if (AD.serveFile(req, res, new URL(url, 'http://x'))) return; }
  if (req.method === 'OPTIONS') { res.writeHead(originOk(origin) ? 204 : 403, corsHeaders(origin)); return res.end(); }
  if (url === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  if (url.startsWith('/api/')) {
    if (!originOk(origin)) return send(res, 403, { error: 'Origin not allowed' });
    const u = new URL(url, 'http://x');
    if (u.pathname.startsWith('/api/rt/')) return rtHttp(req, res, u, origin).catch((e) => { log('rt error', e); send(res, 500, { error: 'Server error' }, origin); });
    return api(req, res, u.pathname.slice(4), origin, u.searchParams).catch((e) => { log('api error', e); send(res, 500, { error: 'Server error' }, origin); });
  }
  if (SERVE_SITE) return serveStatic(req, res, url);
  res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('Eggverse server is running. API at /api, game at /ws.');
});

/* ---------------- real-time Clutches ---------------- */
const clutches = new Map(); // key -> { nest, idx, players: Map(id -> player), edits: [], chat: [] }
let nextPid = 1;
function clutchFor(nest, max) {
  for (let i = 0; ; i++) {
    const key = nest + '#' + i; let c = clutches.get(key);
    if (!c) { c = { key, nest, idx: i, players: new Map(), edits: [], chat: [] }; clutches.set(key, c); }
    if (c.players.size < (max || CLUTCH_SIZE)) return c;
  }
}
function onlineCounts() { const o = {}; for (const c of clutches.values()) o[c.nest] = (o[c.nest] || 0) + c.players.size; return o; }
function eachPlayer(fn) { for (const c of clutches.values()) for (const p of c.players.values()) fn(p, c); }
function presence(userId) { let r = null; eachPlayer((p, c) => { if (p.userId === userId) r = c.nest; }); return r; }
function isPlaying(userId, nest) { let r = false; eachPlayer((p, c) => { if (p.userId === userId && c.nest === nest) r = true; }); return r; }
function sendTo(p, msg) { if (p.ws.readyState === 1) p.ws.send(JSON.stringify(msg)); }
function blocked(a, b) { return (a.blocks && b.userId && a.blocks.has(b.userId)) || (b.blocks && a.userId && b.blocks.has(a.userId)); }
function broadcast(c, msg, except, from) { const s = JSON.stringify(msg); for (const p of c.players.values()) if (p !== except && p.ws.readyState === 1 && !(from && blocked(p, from))) p.ws.send(s); }
function broadcastAvatar(u) { eachPlayer((p, c) => { if (p.userId === u.id) { p.avatar = u.avatar; broadcast(c, { t: 'avatar', id: p.id, avatar: p.avatar }, p); } }); }
function sysToUser(userId, text) { eachPlayer((p) => { if (p.userId === userId) sendTo(p, { t: 'sys', text }); }); }
function kickUser(userId, text) { eachPlayer((p) => { if (p.userId === userId) { sendTo(p, { t: 'kicked', text }); setTimeout(() => p.ws.close(4001, 'kicked'), 200); } }); }
function refreshBlocks(u) { eachPlayer((p) => { if (p.userId === u.id) p.blocks = new Set(x(u).blocks); }); }
function info(p) { return { id: p.id, name: p.name, avatar: p.avatar, p: p.s.p, crumbs: p.crumbs, role: p.role === 'owner' || p.role === 'admin' || p.role === 'mod' ? p.role : undefined, guest: p.guest || undefined }; }
const num = (v, lim) => (typeof v === 'number' && isFinite(v) && Math.abs(v) <= lim) ? v : 0;

const wss = new WebSocketServer({ noServer: true, maxPayload: 40000 });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname !== '/ws' || !originOk(req.headers.origin)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return socket.destroy(); }
  const ip = ipOf(req);
  if (limited('ws:' + ip, 20, 60e3)) { socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n'); return socket.destroy(); }
  wss.handleUpgrade(req, socket, head, (ws) => onConnect(ws, url.searchParams.get('nest'), ip));
});

/* ---------------- real-time over plain HTTP ----------------
   For browsers or networks where WebSockets don't get through (and for the site's own relay, which can't carry
   WebSockets): the same messages as /ws, sent in small batches and received by long polling. */
const EventEmitter = require('events');
class PollSocket extends EventEmitter {
  constructor(ip) { super(); this.id = crypto.randomBytes(16).toString('hex'); this.ip = ip; this.readyState = 1; this.q = []; this.waiter = null; this.seen = Date.now(); this.alive = true; }
  send(str) { if (this.readyState !== 1) return; this.q.push(String(str)); if (this.q.length > 2000) this.q.splice(0, this.q.length - 2000); this.flush(); }
  flush() { if (this.waiter && (this.q.length || this.readyState !== 1)) { const w = this.waiter; this.waiter = null; w(); } }
  close() { if (this.readyState !== 1) return; this.readyState = 3; this.flush(); setTimeout(() => rtSockets.delete(this.id), 60e3).unref(); this.emit('close'); }
  terminate() { this.close(); }
  ping() {}
}
const rtSockets = new Map();
setInterval(() => { const t = Date.now(); for (const s of rtSockets.values()) if (s.readyState === 1 && !s.waiter && t - s.seen > 40e3) s.close(); }, 10e3).unref();
async function rtHttp(req, res, u, origin) {
  const ip = ipOf(req), route = u.pathname.slice(7);
  if (route === '/open' && req.method === 'POST') {
    if (limited('ws:' + ip, 20, 60e3)) return send(res, 429, { error: 'Too many connections, slow down' }, origin);
    const sock = new PollSocket(ip); rtSockets.set(sock.id, sock);
    onConnect(sock, u.searchParams.get('nest'), ip);
    return send(res, 200, { sid: sock.id }, origin);
  }
  const sock = rtSockets.get(String(u.searchParams.get('sid') || ''));
  if (!sock) return send(res, 404, { error: 'closed' }, origin);
  sock.seen = Date.now();
  if (route === '/send' && req.method === 'POST') {
    if (limited('rtsend:' + sock.id, 40, 1000)) return send(res, 429, { error: 'slow down' }, origin);
    let body; try { body = await readBody(req, 48000); } catch (e) { return send(res, 400, { error: e.message }, origin); }
    const list = Array.isArray(body && body.m) ? body.m.slice(0, 30) : [];
    if (sock.readyState === 1) for (const m of list) sock.emit('message', typeof m === 'string' ? m : JSON.stringify(m));
    return send(res, 200, { ok: true, closed: sock.readyState !== 1 }, origin);
  }
  if (route === '/poll' && req.method === 'GET') {
    if (limited('rtpoll:' + sock.id, 20, 1000)) return send(res, 429, { error: 'slow down' }, origin);
    if (sock.waiter) { const w = sock.waiter; sock.waiter = null; w(); } // one poll at a time
    if (!sock.q.length && sock.readyState === 1) {
      await new Promise((ok) => { const t = setTimeout(() => { if (sock.waiter === done) sock.waiter = null; ok(); }, 14e3); function done() { clearTimeout(t); ok(); } sock.waiter = done; req.on('close', () => { if (sock.waiter === done) { sock.waiter = null; clearTimeout(t); ok(); } }); });
    }
    sock.seen = Date.now();
    const out = sock.q.splice(0, sock.q.length);
    return send(res, 200, { m: out, closed: sock.readyState !== 1 }, origin);
  }
  if (route === '/close' && req.method === 'POST') { sock.close(); return send(res, 200, { ok: true }, origin); }
  return send(res, 404, { error: 'Not found' }, origin);
}

/* ---------------- Admin Executor ----------------
 * People the owner trusts can run Lua in a game for everyone in their Clutch (or only for themselves).
 * The code still runs in every player's Lua sandbox (no access to accounts, files or the network),
 * and every run is written to the action log with its full source. */
function execUser(p) { const u = p.userId ? db.userById(p.userId) : null; p.exec = canExec(u); return p.exec ? u : null; }
function onExec(p, c, m) {
  const u = execUser(p);
  if (!u) return sendTo(p, { t: 'sys', text: 'You don\'t have Admin Executor access.' });
  const src = String(m.source || '');
  if (!src.trim() || src.length > 20000) return sendTo(p, { t: 'sys', text: 'Script is empty or too long (20,000 characters max).' });
  if (limited('exec:' + u.id, 20, 60e3)) return sendTo(p, { t: 'sys', text: 'Slow down: 20 runs per minute max.' });
  const scope = m.scope === 'me' ? 'me' : 'all', runId = nextId('execrun');
  const entry = { id: runId, at: now(), by: u.name, nest: c.nest, clutch: c.idx, scope, players: c.players.size, source: src.slice(0, 20000) };
  db.kvSet('execlog', runId, entry);
  modlog(u, 'exec', null, c.nest + '#' + c.idx + ' · ' + scope + ' · run ' + runId + ' · ' + src.replace(/\s+/g, ' ').slice(0, 120));
  const msg = { t: 'exec', run: runId, by: u.name, byId: p.id, scope, source: src };
  if (scope === 'me') sendTo(p, msg); else broadcast(c, msg);
}
function onAdminOp(p, c, m) {
  const u = execUser(p); if (!u) return;
  if (limited('adminop:' + u.id, 30, 60e3)) return;
  const op = String(m.op || '');
  if (op === 'announce') {
    const r = F.check(String(m.text || '').slice(0, 200), { max: 200 }); if (r.action === 'blocked' || !r.text.trim()) return sendTo(p, { t: 'sys', text: 'Announcement blocked by the filter.' });
    modlog(u, 'exec-announce', null, c.nest + ' · ' + r.text);
    return broadcast(c, { t: 'announce', text: r.text, by: u.name });
  }
  const t = [...c.players.values()].find((q) => q.name.toLowerCase() === String(m.name || '').toLowerCase());
  if (!t || t === p) return sendTo(p, { t: 'sys', text: 'No player called ' + String(m.name || '').slice(0, 20) + ' here.' });
  const tu = t.userId ? db.userById(t.userId) : null;
  if (tu && rank(tu) >= Math.max(rank(u), 1)) return sendTo(p, { t: 'sys', text: 'You can\'t use the executor on staff.' });
  const reason = String(m.reason || 'Removed by an admin').slice(0, 200);
  if (op === 'kick') {
    if (tu) { x(tu).history.push({ at: now(), action: 'kick', reason: reason + ' (executor)', by: u.name }); db.saveUser(tu); }
    modlog(u, 'exec-kick', { name: t.name }, reason);
    sendTo(t, { t: 'kicked', text: 'You were removed from the game: ' + reason }); setTimeout(() => t.ws.close(4001, 'kicked'), 200);
  } else if (op === 'mute' && tu) {
    mute(tu, Math.max(1, Math.min(rank(u) >= 2 ? 1440 : 60, Math.floor(+m.minutes || 10))), reason + ' (executor)', u);
  }
}

function nestAllowed(nest) {
  if (OFFICIAL_NESTS.includes(nest)) return { max: CLUTCH_SIZE };
  const m = /^u-([a-f0-9]{10})$/.exec(String(nest || '')); if (!m) return null;
  const n = db.kvGet('nests', m[1]); if (!n || n.hidden) return null;
  n.plays = (n.plays || 0) + 1; db.kvSet('nests', n.id, n);
  const st = n.data && n.data.settings ? n.data.settings : {};
  return { max: st.maxPlayers || 12, user: true, tools: st.tools || [], gear: st.gear || 0, sync: !!(n.data && n.data.tree && n.data.tree.length) && st.sync !== false };
}

const ROOMS = require('./rooms').create({ db, sendTo, broadcast, limited, now, log, eachPlayer });
setInterval(() => ROOMS.watch(clutches), 3000).unref();

function onConnect(ws, nest, ip) {
  const allow = nestAllowed(nest);
  if (!allow) return ws.close(1008, 'unknown nest');
  let p = null; ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  const hello = setTimeout(() => { if (!p) ws.close(1008, 'no hello'); }, 10e3);
  ws.on('message', (raw) => {
    if (p && allow.sync && raw.length < 34000) { p.seen = now(); if (limited('sync:' + p.id, p.id === p.c.host ? 240 : 90, 1000)) return; } else if (limited('msg:' + (p ? p.id : ip), 60, 1000)) return; // drop floods
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    if (!p) {
      if (m.t !== 'hello') return;
      clearTimeout(hello);
      let u = null;
      if (m.token) {
        const s = /^[a-f0-9]{64}$/.test(String(m.token)) && db.getSession(sha(m.token)); const cand = s && s.expires > now() && db.userById(s.userId);
        if (cand && banState(cand)) { ws.send(JSON.stringify({ t: 'kicked', text: 'Your account is banned: ' + banState(cand).reason })); return ws.close(4003, 'banned'); }
        u = cand || null;
      }
      const mt = maintenance(); if (mt && !(u && isStaff(u))) { ws.send(JSON.stringify({ t: 'kicked', text: mt.text })); return ws.close(4001, 'maintenance'); }
      const c = clutchFor(nest, allow.max), id = 'p' + (nextPid++);
      let name, owned, avatar, crumbs, e = null;
      if (u) { e = x(u); name = u.name; owned = u.owned; avatar = cleanAvatar(u.avatar && u.avatar.colors ? u.avatar : m.avatar, owned); crumbs = u.crumbs; bump(u, 'plays'); if (allow.user) { const vis = e.visited || (e.visited = []); const nid = nest.slice(2); if (!vis.includes(nid)) { vis.push(nid); if (vis.length > 500) vis.shift(); } } checkBadges(u); db.saveUser(u); }
      else { name = /^guest_\d{5,7}$/.test(m.name) ? m.name : 'guest_' + (10000 + Math.floor(Math.random() * 9989999)); owned = FREE; avatar = cleanAvatar(m.avatar, owned); crumbs = null; }
      for (const q of c.players.values()) if (q.name === name) name = name + '_' + id; // no duplicates in a room
      p = { id, ws, c, ip, userId: u ? u.id : null, name, avatar, crumbs, guest: !u, role: e ? e.role : 'user', safeOnly: !u || !!(e && e.safeChat), blocks: new Set(e ? e.blocks : []),
        s: { p: [0, 2, 0], yaw: 0, walk: 0, air: false, emote: null }, lastChat: 0, dirty: false, stats: null, exec: u ? canExec(u) : false };
      if (!c.players.size) {
        c.startedAt = now();
        c.roundSeed = Math.floor(Math.random() * 0x100000000);
      }
      const clock = nest === 'sky-storm' || nest === 'egg-hunt'
        ? { elapsed: now() - c.startedAt, seed: c.roundSeed } : undefined;
      c.players.set(id, p); if (allow.sync) c.sync = true;
      ws.send(JSON.stringify({ t: 'welcome', ...(allow.sync ? ROOMS.hello(c, p) : {}), clock, you: { id, name, safeOnly: p.safeOnly, role: p.role, exec: p.exec }, clutch: c.idx, players: [...c.players.values()].filter((q) => q !== p && !blocked(p, q)).map(info), edits: c.edits, mutedUntil: e && e.mutedUntil > now() ? e.mutedUntil : 0 }));
      broadcast(c, { t: 'join', p: info(p) }, p, p);
      if (allow.sync) ROOMS.joined(c, p);
      log('join', nest, c.idx, name, u ? '' : '(guest)');
      return;
    }
    const c = p.c;
    switch (m.t) {
      case 's': {
        if (!Array.isArray(m.p) || m.p.length !== 3) return;
        p.s.p = [num(m.p[0], 25000), num(m.p[1], 25000), num(m.p[2], 25000)];
        p.s.yaw = num(m.yaw, 100); p.s.walk = Math.max(0, Math.min(1, num(m.walk, 1))); p.s.air = !!m.air;
        p.s.emote = ['wave', 'dance', 'cheer'].includes(m.emote) ? m.emote : null;
        p.s.tm = Number.isInteger(m.tm) && m.tm >= 0 && m.tm < 8 ? m.tm : null;
        p.s.eq = allow.gear && Number.isInteger(m.eq) && m.eq >= 0 && m.eq < 100000 ? m.eq : null; // the tool in the hand (its place in the Nest's object tree)
        p.s.hp = allow.sync ? Math.max(0, Math.min(1000, num(m.hp, 1000))) : undefined;
        p.s.cl = !!m.cl; p.s.si = !!m.si; p.dirty = true; break;
      }
      case 'rp': if (allow.sync) ROOMS.relay(c, p, m); return;
      case 'ds': if (allow.sync) ROOMS.data(c, p, m); return;
      case 'granted': if (allow.sync) ROOMS.granted(c, p, m); return;
      case 'chat': return onChat(p, c, m);
      case 'report': {
        if (limited('wsreport:' + (p.userId || p.ip), 10, 3600e3)) return sendTo(p, { t: 'sys', text: 'You sent a lot of reports. Thank you! Try again later.' });
        const t = c.players.get(String(m.id || '')); if (!t || t === p) return;
        fileReport(p, t, REPORT_CATS.includes(m.category) ? m.category : 'other', m.note, { nest: c.nest, clutch: c.idx, chat: c.chat.slice(-40) });
        return sendTo(p, { t: 'sys', text: 'Thanks! Your report about ' + t.name + ' was sent to the moderators.' });
      }
      case 'exec': return onExec(p, c, m);
      case 'adminop': return onAdminOp(p, c, m);
      case 'emote': if (['wave', 'dance', 'cheer'].includes(m.e)) broadcast(c, { t: 'emote', id: p.id, e: m.e }, p, p); break;
      case 'crack': p.deadAt = now(); broadcast(c, { t: 'crack', id: p.id }, p, p); break;
      case 'toss': {
        const blast = m.k === 'blast' && (allow.tools || []).includes('blaster');
        if (Array.isArray(m.aim) && m.aim.length === 3 && !limited('toss:' + p.id, blast ? 6 : 4, 1000)) broadcast(c, { t: 'toss', id: p.id, aim: m.aim.map((v) => num(v, 25000)), k: blast ? 'blast' : undefined }, p, p);
        break;
      }
      case 'anim': { // an animation saved in the Nest (or a tool swing) played on your Eggo, shown to the others
        if (limited('anim:' + p.id, 12, 1000)) return;
        const a = String(m.a || '').slice(0, 40); if (a && F.check(a).action === 'blocked') return;
        broadcast(c, { t: 'anim', id: p.id, a, s: Math.max(0, Math.min(5, num(m.s, 5) || 1)), stop: !!m.stop }, p, p); break;
      }
      case 'hit': { // combat Nests only: each player keeps their own health, the server checks the hit could be real
        const tools = allow.tools || [];
        if (m.k === 'gear') { // tools from an imported game: their scripts choose the damage, the server keeps it believable
          if (!allow.gear || limited('hit:' + p.id, 8, 1000)) return;
          const t = c.players.get(String(m.id || '')); if (!t || t === p || !t.s.p || !p.s.p) return;
          const d = Math.hypot(t.s.p[0] - p.s.p[0], t.s.p[1] - p.s.p[1], t.s.p[2] - p.s.p[2]); if (d > 30) return;
          const dmg = Math.max(0, Math.min(100, num(m.n, 100))); if (!dmg) return;
          sendTo(t, { t: 'hit', by: p.id, name: p.name, n: dmg, k: 'gear' }); break;
        }
        if (!tools.some((t) => COMBAT_TOOLS.includes(t)) || limited('hit:' + p.id, 6, 1000)) return;
        const t = c.players.get(String(m.id || '')); if (!t || t === p || !t.s.p || !p.s.p) return;
        const melee = m.k === 'sword', range = melee ? 14 : 400;
        if ((melee && !tools.includes('sword')) || (!melee && !tools.includes('blaster'))) return;
        const d = Math.hypot(t.s.p[0] - p.s.p[0], t.s.p[1] - p.s.p[1], t.s.p[2] - p.s.p[2]); if (d > range) return;
        sendTo(t, { t: 'hit', by: p.id, name: p.name, n: melee ? 25 : 15, k: melee ? 'sword' : 'blast' }); break;
      }
      case 'ls': { // leaderboard stats set by a Nest's Lua scripts (shown in the player list)
        if (!m.stats || typeof m.stats !== 'object' || limited('ls:' + p.id, 10, 1000)) return;
        const st = {}; let k = 0;
        for (const key of Object.keys(m.stats)) { if (++k > 4) break; const nm = F.check(String(key).slice(0, 16)); const v = m.stats[key]; if (nm.action === 'ok' && (typeof v === 'number' && isFinite(v))) st[nm.text] = Math.round(v * 100) / 100; }
        p.stats = st; broadcast(c, { t: 'ls', id: p.id, stats: st }, p); break;
      }
      case 'edit': {
        const can = BUILD_NESTS.has(c.nest) || (allow.user && (allow.tools || []).some((t) => BUILD_TOOLS.includes(t)));
        if (!can || !m.e || limited('edit:' + p.id, 12, 1000)) return;
        const e = m.e, I = (v) => Number.isInteger(v) && Math.abs(v) <= 2000;
        let clean = null;
        if (e.op === 'add' && Array.isArray(e.b) && e.b.length === 7 && e.b.slice(0, 3).every(I) && e.b.slice(3, 6).every((v) => I(v) && v > 0 && v <= 16) && HEX.test(e.b[6])) {
          if (c.edits.filter((q) => q.op === 'add').length >= 3000) return;
          clean = { op: 'add', b: e.b.slice(0, 7) };
        } else if ((e.op === 'del' || e.op === 'paint') && Array.isArray(e.at) && e.at.length === 3 && e.at.every((v) => typeof v === 'number' && Math.abs(v) <= 2000)) {
          clean = { op: e.op, at: e.at.slice(0, 3) }; if (e.op === 'paint') { if (!HEX.test(e.c)) return; clean.c = e.c; }
        }
        if (!clean) return;
        c.edits.push(clean); if (c.edits.length > 6000) c.edits.splice(0, c.edits.length - 6000);
        broadcast(c, { t: 'edit', e: clean }, p); break;
      }
    }
  });
  ws.on('close', () => {
    clearTimeout(hello);
    if (!p) return;
    const c = p.c; c.players.delete(p.id); broadcast(c, { t: 'leave', id: p.id }); if (c.sync) ROOMS.left(c, p);
    if (!c.players.size && c.idx > 0) clutches.delete(c.key);
    if (!c.players.size && c.idx === 0) { c.edits = []; c.chat = []; } // empty rooms reset, like classic servers
  });
  ws.on('error', () => {});
}

function onChat(p, c, m) {
  const t = now(); if (t - p.lastChat < 700) return; p.lastChat = t;
  const raw = String(m.text || '').slice(0, 120).trim(); if (!raw) return;
  if (p.userId) { const u = db.userById(p.userId); const e = u && x(u); if (e && e.mutedUntil > t) return sendTo(p, { t: 'sys', text: 'You are muted for ' + Math.ceil((e.mutedUntil - t) / 60e3) + ' more minute(s).' }); }
  else if (p.mutedUntil > t) return sendTo(p, { t: 'sys', text: 'You are muted for a few minutes.' });
  if (p.safeOnly && !F.SAFE_ALL.includes(raw)) return sendTo(p, { t: 'sys', text: p.guest ? 'Guests can only use Safe Chat. Sign up to type your own messages.' : 'Safe Chat is on. Turn it off in Settings to type.' });
  let r = F.check(raw);
  if (r.action !== 'blocked' && extraWordHit(raw)) r = { action: 'blocked', reason: 'words', text: raw };
  c.chat.push({ at: t, id: p.id, userId: p.userId, name: p.name, text: raw, action: r.action }); if (c.chat.length > 80) c.chat.splice(0, c.chat.length - 80);
  if (r.action === 'blocked') {
    sendTo(p, { t: 'sys', text: F.REASONS[r.reason] || 'That message was not sent.' });
    strike(p);
    if (r.flag) fileReport(null, p, r.reason === 'harm' ? 'self-harm' : 'personal-info', 'Automatic: the chat filter blocked a message', { nest: c.nest, clutch: c.idx, chat: c.chat.slice(-40) });
    return;
  }
  broadcast(c, { t: 'chat', id: p.id, name: p.name, text: r.text }, p, p); if (c.kid) ROOMS.chat(c, p, r.text);
}

// 10 Hz state broadcast per clutch
setInterval(() => {
  for (const c of clutches.values()) {
    const l = []; for (const p of c.players.values()) if (p.dirty) { p.dirty = false; l.push({ id: p.id, p: p.s.p, yaw: p.s.yaw, walk: p.s.walk, air: p.s.air, emote: p.s.emote, tm: p.s.tm, eq: p.s.eq, hp: p.s.hp, cl: p.s.cl || undefined, si: p.s.si || undefined }); }
    if (l.length) { broadcast(c, { t: 'S', l }); if (c.kid) ROOMS.states(c, l); }
  }
}, 100).unref();
// drop dead connections
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch (e) {} } }, 30e3).unref();

server.listen(PORT, HOST, () => log(`Eggverse server ${VERSION} on http://${HOST}:${PORT} · db=${db.kind} · origins=${ORIGINS.join(',')} · site=${SERVE_SITE ? SITE_DIR : 'off'}`));
module.exports = server;
