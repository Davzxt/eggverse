'use strict';
/*
 * Eggverse game server.
 *  - REST API under /api (accounts, profile, catalog purchases, rewards)
 *  - WebSocket under /ws  (real-time Clutches: positions, chat, emotes, building)
 *  - Optionally serves the website itself (SERVE_SITE=1), so one VPS can host everything.
 *
 * Config (environment variables):
 *   PORT=8080              port to listen on
 *   HOST=0.0.0.0
 *   DATA_DIR=./data        where the database lives
 *   ORIGINS=https://your-site.vercel.app,https://eggverse.example   allowed browser origins ('*' = any)
 *   SITE_DIR=../site       path of the website (catalog.json is read from here)
 *   SERVE_SITE=1           also serve the website files
 *   CLUTCH_SIZE=24         players per Clutch (room)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const DB = require('./db');

const PORT = +process.env.PORT || 8080;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const SITE_DIR = path.resolve(process.env.SITE_DIR || path.join(__dirname, '..', '..', 'site'));
const ORIGINS = (process.env.ORIGINS || '*').split(',').map((s) => s.trim()).filter(Boolean);
const SERVE_SITE = process.env.SERVE_SITE === '1';
const CLUTCH_SIZE = +process.env.CLUTCH_SIZE || 24;
const SESSION_DAYS = 30;

const db = DB.open(DATA_DIR);
const catalog = JSON.parse(fs.readFileSync(path.join(SITE_DIR, 'data', 'catalog.json'), 'utf8'));
const items = new Map(catalog.items.map((i) => [i.id, i]));
const FREE = catalog.items.filter((i) => i.price === 0).map((i) => i.id);
const NESTS = ['sunny-plate', 'lava-leap', 'egg-hunt', 'sky-storm', 'egg-town'];
const BUILD_NESTS = new Set(['sunny-plate']);
// Rewards the server is willing to pay, with limits so they can't be farmed.
const REWARDS = {
  'win:lava-leap': { amount: 60, cooldown: 120e3, perDay: 10 },
  'egg:egg-hunt': { amount: 5, cooldown: 2e3, perDay: 300 },
  'survive:sky-storm': { amount: 25, cooldown: 35e3, perDay: 60 }
};

/* ---------------- helpers ---------------- */
const log = (...a) => console.log(new Date().toISOString(), ...a);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const BAD = /\b(fuck|shit|bitch|cunt|nigg\w*|fag\w*|porra|caralho|puta|merda|buceta|viado)\b/gi;
const cleanText = (t) => String(t || '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 100).replace(BAD, (w) => '#'.repeat(w.length)).trim();
const HEX = /^#[0-9a-fA-F]{6}$/;
const PARTS = ['shell', 'torso', 'larm', 'rarm', 'lleg', 'rleg'];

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
function publicProfile(u) { return { name: u.name, guest: false, crumbs: u.crumbs, owned: u.owned, avatar: u.avatar }; }
function cleanAvatar(a, owned) {
  a = a && typeof a === 'object' ? a : {};
  const colors = {}; const c = a.colors || {};
  for (const p of PARTS) colors[p] = HEX.test(c[p]) ? c[p] : (p === 'shell' ? '#f2f0e6' : '#a3a2a5');
  const ok = (id, type) => (id && items.has(id) && items.get(id).type === type && owned.includes(id)) ? id : null;
  return { colors, hat: ok(a.hat, 'hat'), back: ok(a.back, 'back'), shell: ok(a.shell, 'shell') || 'shell_plain', face: ok(a.face, 'face') || 'face_smile' };
}
// simple fixed-window rate limiter
const buckets = new Map();
function limited(key, max, windowMs) {
  const now = Date.now(); let b = buckets.get(key);
  if (!b || now > b.reset) { b = { n: 0, reset: now + windowMs }; buckets.set(key, b); }
  return ++b.n > max;
}
setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (now > b.reset) buckets.delete(k); db.gc(); }, 60e3).unref();

function originOk(origin) { return !origin || ORIGINS.includes('*') || ORIGINS.includes(origin); }
function ipOf(req) { return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?'; }
function send(res, code, obj, origin) {
  const body = JSON.stringify(obj);
  res.writeHead(code, Object.assign({
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'
  }, corsHeaders(origin)));
  res.end(body);
}
function corsHeaders(origin) {
  if (!origin || !originOk(origin)) return {};
  return { 'Access-Control-Allow-Origin': ORIGINS.includes('*') ? '*' : origin, 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '600', Vary: 'Origin' };
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 16384) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(new Error('bad json')); } });
    req.on('error', reject);
  });
}
function userFromAuth(req) {
  const h = req.headers.authorization || ''; const m = /^Bearer ([a-f0-9]{64})$/.exec(h); if (!m) return null;
  return userFromToken(m[1]);
}
function userFromToken(token) {
  if (!/^[a-f0-9]{64}$/.test(String(token || ''))) return null;
  const s = db.getSession(sha(token)); if (!s || s.expires < Date.now()) return null;
  const u = db.userById(s.userId); return u && !u.banned ? u : null;
}
function newSession(u) { const token = crypto.randomBytes(32).toString('hex'); db.createSession(sha(token), u.id, Date.now() + SESSION_DAYS * 86400e3); return token; }

/* ---------------- REST API ---------------- */
const NAME_RE = /^[A-Za-z][A-Za-z0-9_]{2,19}$/;
async function api(req, res, route, origin) {
  const ip = ipOf(req);
  if (limited('api:' + ip, 120, 60e3)) return send(res, 429, { error: 'Too many requests, slow down' }, origin);
  if (req.method === 'GET' && route === '/status') return send(res, 200, { ok: true, version: '0.2.0', online: onlineCounts(), users: db.userCount() }, origin);
  if (req.method === 'GET' && route === '/me') { const u = userFromAuth(req); return u ? send(res, 200, { profile: publicProfile(u) }, origin) : send(res, 401, { error: 'Unauthorized' }, origin); }
  if (req.method !== 'POST') return send(res, 404, { error: 'Not found' }, origin);
  let body; try { body = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }, origin); }

  if (route === '/register') {
    if (limited('reg:' + ip, 5, 3600e3)) return send(res, 429, { error: 'Too many new accounts from your network. Try later.' }, origin);
    const name = String(body.name || ''), pw = String(body.password || '');
    if (!NAME_RE.test(name) || /^guest/i.test(name) || BAD.test(name)) { BAD.lastIndex = 0; return send(res, 400, { error: 'Names use 3-20 letters, numbers or _ and start with a letter' }, origin); }
    if (pw.length < 8 || pw.length > 200) return send(res, 400, { error: 'Password must be at least 8 characters' }, origin);
    if (db.userByName(name)) return send(res, 409, { error: 'That name is taken' }, origin);
    const owned = FREE.slice();
    const u = db.createUser({ name, pass: hashPassword(pw), crumbs: catalog.startCrumbs || 250, owned, avatar: cleanAvatar(body.guestAvatar, owned) });
    log('register', name);
    return send(res, 200, { token: newSession(u), profile: publicProfile(u) }, origin);
  }
  if (route === '/login') {
    if (limited('login:' + ip, 10, 60e3)) return send(res, 429, { error: 'Too many attempts. Wait a minute.' }, origin);
    const u = db.userByName(String(body.name || ''));
    if (!u || !checkPassword(String(body.password || ''), u.pass)) return send(res, 401, { error: 'Wrong name or password' }, origin);
    if (u.banned) return send(res, 403, { error: 'This account is banned' }, origin);
    return send(res, 200, { token: newSession(u), profile: publicProfile(u) }, origin);
  }
  const u = userFromAuth(req);
  if (!u) return send(res, 401, { error: 'Unauthorized' }, origin);
  if (route === '/logout') { const m = /^Bearer (\w+)$/.exec(req.headers.authorization || ''); if (m) db.deleteSession(sha(m[1])); return send(res, 200, { ok: true }, origin); }
  if (route === '/avatar') { u.avatar = cleanAvatar(body.avatar, u.owned); db.saveUser(u); broadcastAvatar(u); return send(res, 200, { profile: publicProfile(u) }, origin); }
  if (route === '/buy') {
    const it = items.get(String(body.item || ''));
    if (!it) return send(res, 404, { error: 'No such item' }, origin);
    if (u.owned.includes(it.id)) return send(res, 200, { profile: publicProfile(u) }, origin);
    if (u.crumbs < it.price) return send(res, 400, { error: 'Not enough Crumbs' }, origin);
    u.crumbs -= it.price; u.owned.push(it.id); db.saveUser(u);
    return send(res, 200, { profile: publicProfile(u) }, origin);
  }
  if (route === '/reward') {
    const reason = String(body.reason || ''), rule = REWARDS[reason];
    if (!rule) return send(res, 400, { error: 'Unknown reward' }, origin);
    // must actually be connected to that nest right now
    const nest = reason.split(':')[1];
    if (!isPlaying(u.id, nest)) return send(res, 403, { error: 'Join the game first' }, origin);
    const st = db.rewardStats(u.id, reason, Date.now() - 86400e3);
    if (st.n >= rule.perDay || Date.now() - st.last < rule.cooldown) return send(res, 200, { amount: 0, profile: publicProfile(u) }, origin);
    u.crumbs += rule.amount; db.saveUser(u); db.logReward(u.id, reason);
    return send(res, 200, { amount: rule.amount, profile: publicProfile(u) }, origin);
  }
  return send(res, 404, { error: 'Not found' }, origin);
}

/* ---------------- static site (optional) ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain' };
function serveStatic(req, res, urlPath) {
  let p = decodeURIComponent(urlPath.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const file = path.join(SITE_DIR, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(SITE_DIR)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    const f = !err && st.isFile() ? file : (!err && st.isDirectory() ? path.join(file, 'index.html') : (fs.existsSync(file + '.html') ? file + '.html' : null));
    if (!f) { res.writeHead(404, { 'Content-Type': 'text/html' }); return fs.createReadStream(path.join(SITE_DIR, '404.html')).on('error', () => res.end('Not found')).pipe(res); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': /sw\.js$|\.html$/.test(f) ? 'no-cache' : 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(f).pipe(res);
  });
}

/* ---------------- HTTP server ---------------- */
const server = http.createServer((req, res) => {
  const origin = req.headers.origin;
  const url = req.url || '/';
  if (req.method === 'OPTIONS') { res.writeHead(originOk(origin) ? 204 : 403, corsHeaders(origin)); return res.end(); }
  if (url === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  if (url.startsWith('/api/')) {
    if (!originOk(origin)) return send(res, 403, { error: 'Origin not allowed' });
    return api(req, res, url.slice(4).split('?')[0], origin).catch((e) => { log('api error', e); send(res, 500, { error: 'Server error' }, origin); });
  }
  if (SERVE_SITE) return serveStatic(req, res, url);
  res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('Eggverse server is running. API at /api, game at /ws.');
});

/* ---------------- real-time Clutches ---------------- */
const clutches = new Map(); // key -> { nest, idx, players: Map(id -> player), edits: [] }
let nextId = 1;
function clutchFor(nest) {
  for (let i = 0; ; i++) {
    const key = nest + '#' + i; let c = clutches.get(key);
    if (!c) { c = { key, nest, idx: i, players: new Map(), edits: [] }; clutches.set(key, c); }
    if (c.players.size < CLUTCH_SIZE) return c;
  }
}
function onlineCounts() { const o = {}; for (const c of clutches.values()) o[c.nest] = (o[c.nest] || 0) + c.players.size; return o; }
function isPlaying(userId, nest) { for (const c of clutches.values()) if (c.nest === nest) for (const p of c.players.values()) if (p.userId === userId) return true; return false; }
function broadcast(c, msg, except) { const s = JSON.stringify(msg); for (const p of c.players.values()) if (p !== except && p.ws.readyState === 1) p.ws.send(s); }
function broadcastAvatar(u) { for (const c of clutches.values()) for (const p of c.players.values()) if (p.userId === u.id) { p.avatar = u.avatar; broadcast(c, { t: 'avatar', id: p.id, avatar: p.avatar }, p); } }
function info(p) { return { id: p.id, name: p.name, avatar: p.avatar, p: p.s.p, crumbs: p.crumbs }; }
const num = (v, lim) => (typeof v === 'number' && isFinite(v) && Math.abs(v) <= lim) ? v : 0;

const wss = new WebSocketServer({ noServer: true, maxPayload: 8192 });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname !== '/ws' || !originOk(req.headers.origin)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return socket.destroy(); }
  const ip = ipOf(req);
  if (limited('ws:' + ip, 20, 60e3)) { socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n'); return socket.destroy(); }
  wss.handleUpgrade(req, socket, head, (ws) => onConnect(ws, url.searchParams.get('nest'), ip));
});

function onConnect(ws, nest, ip) {
  if (!NESTS.includes(nest)) return ws.close(1008, 'unknown nest');
  let p = null; ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  const hello = setTimeout(() => { if (!p) ws.close(1008, 'no hello'); }, 10e3);
  ws.on('message', (raw) => {
    if (limited('msg:' + (p ? p.id : ip), 60, 1000)) return; // drop floods
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    if (!p) {
      if (m.t !== 'hello') return;
      clearTimeout(hello);
      const u = userFromToken(m.token);
      const c = clutchFor(nest), id = 'p' + (nextId++);
      let name, owned, avatar, crumbs;
      if (u) { name = u.name; owned = u.owned; avatar = u.avatar && u.avatar.colors ? cleanAvatar(u.avatar, owned) : cleanAvatar(m.avatar, owned); crumbs = u.crumbs; }
      else { name = /^guest_\d{5,7}$/.test(m.name) ? m.name : 'guest_' + (10000 + Math.floor(Math.random() * 9989999)); owned = FREE; avatar = cleanAvatar(m.avatar, owned); crumbs = null; }
      for (const q of c.players.values()) if (q.name === name) name = name + '_' + id; // no duplicates in a room
      p = { id, ws, c, userId: u ? u.id : null, name, avatar, crumbs, guest: !u, s: { p: [0, 2, 0], yaw: 0, walk: 0, air: false, emote: null }, lastChat: 0, dirty: false };
      c.players.set(id, p);
      ws.send(JSON.stringify({ t: 'welcome', you: { id, name }, clutch: c.idx, players: [...c.players.values()].filter((q) => q !== p).map(info), edits: c.edits }));
      broadcast(c, { t: 'join', p: info(p) }, p);
      log('join', nest, c.idx, name, u ? '' : '(guest)');
      return;
    }
    const c = p.c;
    switch (m.t) {
      case 's': {
        if (!Array.isArray(m.p) || m.p.length !== 3) return;
        p.s.p = [num(m.p[0], 5000), num(m.p[1], 5000), num(m.p[2], 5000)];
        p.s.yaw = num(m.yaw, 100); p.s.walk = Math.max(0, Math.min(1, num(m.walk, 1))); p.s.air = !!m.air;
        p.s.emote = ['wave', 'dance', 'cheer'].includes(m.emote) ? m.emote : null; p.dirty = true; break;
      }
      case 'chat': {
        const now = Date.now(); if (now - p.lastChat < 700) return; p.lastChat = now;
        const text = cleanText(m.text); if (!text) return;
        if (p.guest && text.length > 60) return; // guests: short chat only
        broadcast(c, { t: 'chat', id: p.id, name: p.name, text }, p); break;
      }
      case 'emote': if (['wave', 'dance', 'cheer'].includes(m.e)) broadcast(c, { t: 'emote', id: p.id, e: m.e }, p); break;
      case 'crack': broadcast(c, { t: 'crack', id: p.id }, p); break;
      case 'toss': if (Array.isArray(m.aim) && m.aim.length === 3 && !limited('toss:' + p.id, 4, 1000)) broadcast(c, { t: 'toss', id: p.id, aim: m.aim.map((v) => num(v, 5000)) }, p); break;
      case 'edit': {
        if (!BUILD_NESTS.has(c.nest) || !m.e || limited('edit:' + p.id, 12, 1000)) return;
        const e = m.e, I = (v) => Number.isInteger(v) && Math.abs(v) <= 2000;
        let clean = null;
        if (e.op === 'add' && Array.isArray(e.b) && e.b.length === 7 && e.b.slice(0, 3).every(I) && e.b.slice(3, 6).every((v) => I(v) && v > 0 && v <= 16) && HEX.test(e.b[6])) {
          if (c.edits.filter((x) => x.op === 'add').length >= 3000) return;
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
    const c = p.c; c.players.delete(p.id); broadcast(c, { t: 'leave', id: p.id });
    if (!c.players.size && c.idx > 0) clutches.delete(c.key);
    if (!c.players.size && c.idx === 0) c.edits = []; // empty rooms reset, like classic servers
  });
  ws.on('error', () => {});
}

// 10 Hz state broadcast per clutch
setInterval(() => {
  for (const c of clutches.values()) {
    const l = []; for (const p of c.players.values()) if (p.dirty) { p.dirty = false; l.push({ id: p.id, p: p.s.p, yaw: p.s.yaw, walk: p.s.walk, air: p.s.air, emote: p.s.emote }); }
    if (l.length) broadcast(c, { t: 'S', l });
  }
}, 100).unref();
// drop dead connections
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch (e) {} } }, 30e3).unref();

server.listen(PORT, HOST, () => log(`Eggverse server on http://${HOST}:${PORT} · db=${db.kind} · origins=${ORIGINS.join(',')} · site=${SERVE_SITE ? SITE_DIR : 'off'}`));
module.exports = server;
