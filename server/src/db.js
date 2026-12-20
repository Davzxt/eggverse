'use strict';
/*
 * Storage for the Eggverse server.
 * Uses SQLite through Node's built-in `node:sqlite` when it exists (Node 22.5+),
 * otherwise a JSON file that is saved atomically. Same interface either way.
 *
 * users: indexed by id and name; `x` holds everything else about a user as JSON
 *        (role, moderation history, friends, badges, stats, serial numbers...).
 * kv:    small key/value collections (reports, mod log, limited stock, published Nests...).
 */
const fs = require('fs');
const path = require('path');

function open(dir) {
  fs.mkdirSync(dir, { recursive: true });
  let sqlite = null;
  try { sqlite = require('node:sqlite'); } catch (e) { sqlite = null; }
  if (sqlite && sqlite.DatabaseSync && !process.env.EGG_JSON_DB) return openSqlite(sqlite, path.join(dir, 'eggverse.db'));
  return openJson(path.join(dir, 'eggverse.json'));
}

function openSqlite(sqlite, file) {
  const db = new sqlite.DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      pass TEXT NOT NULL,
      crumbs INTEGER NOT NULL DEFAULT 250,
      owned TEXT NOT NULL DEFAULT '[]',
      avatar TEXT NOT NULL DEFAULT '{}',
      created INTEGER NOT NULL,
      banned INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS rewards (user_id INTEGER NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS rewards_idx ON rewards(user_id, reason, at);
    CREATE TABLE IF NOT EXISTS kv (coll TEXT NOT NULL, key TEXT NOT NULL, val TEXT NOT NULL, PRIMARY KEY (coll, key));
  `);
  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!cols.includes('x')) db.exec("ALTER TABLE users ADD COLUMN x TEXT NOT NULL DEFAULT '{}'");
  const row = (r) => r ? { id: r.id, name: r.name, pass: r.pass, crumbs: r.crumbs, owned: JSON.parse(r.owned), avatar: JSON.parse(r.avatar), created: r.created, banned: !!r.banned, x: JSON.parse(r.x || '{}') } : null;
  const q = {
    byName: db.prepare('SELECT * FROM users WHERE name = ?'),
    byId: db.prepare('SELECT * FROM users WHERE id = ?'),
    insert: db.prepare('INSERT INTO users (name, pass, crumbs, owned, avatar, created, x) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    update: db.prepare('UPDATE users SET name = ?, pass = ?, crumbs = ?, owned = ?, avatar = ?, banned = ?, x = ? WHERE id = ?'),
    sIns: db.prepare('INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)'),
    sGet: db.prepare('SELECT * FROM sessions WHERE token = ?'),
    sDel: db.prepare('DELETE FROM sessions WHERE token = ?'),
    sDelUser: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
    sGc: db.prepare('DELETE FROM sessions WHERE expires < ?'),
    rIns: db.prepare('INSERT INTO rewards (user_id, reason, at) VALUES (?, ?, ?)'),
    rCount: db.prepare('SELECT COUNT(*) AS n, MAX(at) AS last FROM rewards WHERE user_id = ? AND reason = ? AND at > ?'),
    rGc: db.prepare('DELETE FROM rewards WHERE at < ?'),
    count: db.prepare('SELECT COUNT(*) AS n FROM users'),
    search: db.prepare('SELECT * FROM users WHERE name LIKE ? ORDER BY id LIMIT 20'),
    list: db.prepare('SELECT * FROM users ORDER BY id DESC LIMIT ? OFFSET ?'),
    kvGet: db.prepare('SELECT val FROM kv WHERE coll = ? AND key = ?'),
    kvSet: db.prepare('INSERT INTO kv (coll, key, val) VALUES (?, ?, ?) ON CONFLICT(coll, key) DO UPDATE SET val = excluded.val'),
    kvDel: db.prepare('DELETE FROM kv WHERE coll = ? AND key = ?'),
    kvAll: db.prepare('SELECT key, val FROM kv WHERE coll = ?')
  };
  return {
    kind: 'sqlite',
    userByName: (n) => row(q.byName.get(String(n))),
    userById: (id) => row(q.byId.get(id)),
    searchUsers: (prefix) => q.search.all(String(prefix).replace(/[%_]/g, '') + '%').map(row),
    createUser: (u) => { const r = q.insert.run(u.name, u.pass, u.crumbs, JSON.stringify(u.owned), JSON.stringify(u.avatar), Date.now(), JSON.stringify(u.x || {})); return row(q.byId.get(Number(r.lastInsertRowid))); },
    saveUser: (u) => { q.update.run(u.name, u.pass, u.crumbs, JSON.stringify(u.owned), JSON.stringify(u.avatar), u.banned ? 1 : 0, JSON.stringify(u.x || {}), u.id); },
    createSession: (token, userId, expires) => q.sIns.run(token, userId, expires),
    getSession: (token) => { const s = q.sGet.get(token); return s ? { token: s.token, userId: s.user_id, expires: s.expires } : null; },
    deleteSession: (token) => q.sDel.run(token),
    deleteUserSessions: (userId) => q.sDelUser.run(userId),
    logReward: (userId, reason) => q.rIns.run(userId, reason, Date.now()),
    rewardStats: (userId, reason, since) => { const r = q.rCount.get(userId, reason, since); return { n: r.n, last: r.last || 0 }; },
    userCount: () => q.count.get().n,
    listUsers: (limit, offset) => q.list.all(limit, offset).map(row),
    kvGet: (coll, key) => { const r = q.kvGet.get(coll, String(key)); return r ? JSON.parse(r.val) : null; },
    kvSet: (coll, key, val) => { q.kvSet.run(coll, String(key), JSON.stringify(val)); },
    kvDel: (coll, key) => { q.kvDel.run(coll, String(key)); },
    kvAll: (coll) => q.kvAll.all(coll).map((r) => ({ key: r.key, val: JSON.parse(r.val) })),
    gc: () => { q.sGc.run(Date.now()); q.rGc.run(Date.now() - 86400000); }
  };
}

function openJson(file) {
  let data = { seq: 0, users: {}, sessions: {}, rewards: [], kv: {} };
  try { data = Object.assign(data, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (e) { /* new database */ }
  let timer = null;
  const flush = () => { timer = null; const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(data)); fs.renameSync(tmp, file); };
  const save = () => { if (!timer) timer = setTimeout(flush, 500); };
  process.on('exit', () => { if (timer) flush(); });
  const clone = (u) => u ? JSON.parse(JSON.stringify(u)) : null;
  const fix = (u) => { if (u && !u.x) u.x = {}; return u; };
  const coll = (c) => data.kv[c] || (data.kv[c] = {});
  return {
    kind: 'json',
    userByName: (n) => fix(clone(Object.values(data.users).find((u) => u.name.toLowerCase() === String(n).toLowerCase()))),
    userById: (id) => fix(clone(data.users[id])),
    searchUsers: (prefix) => Object.values(data.users).filter((u) => u.name.toLowerCase().startsWith(String(prefix).toLowerCase())).slice(0, 20).map((u) => fix(clone(u))),
    createUser: (u) => { const id = ++data.seq; data.users[id] = Object.assign({ id, created: Date.now(), banned: false, x: {} }, u); save(); return fix(clone(data.users[id])); },
    saveUser: (u) => { const cur = data.users[u.id]; if (!cur) return; Object.assign(cur, { name: u.name, pass: u.pass, crumbs: u.crumbs, owned: u.owned, avatar: u.avatar, banned: !!u.banned, x: u.x || {} }); save(); },
    createSession: (token, userId, expires) => { data.sessions[token] = { token, userId, expires }; save(); },
    getSession: (token) => data.sessions[token] || null,
    deleteSession: (token) => { delete data.sessions[token]; save(); },
    deleteUserSessions: (userId) => { for (const k in data.sessions) if (data.sessions[k].userId === userId) delete data.sessions[k]; save(); },
    logReward: (userId, reason) => { data.rewards.push([userId, reason, Date.now()]); save(); },
    rewardStats: (userId, reason, since) => { let n = 0, last = 0; for (const r of data.rewards) if (r[0] === userId && r[1] === reason && r[2] > since) { n++; last = Math.max(last, r[2]); } return { n, last }; },
    userCount: () => Object.keys(data.users).length,
    listUsers: (limit, offset) => Object.values(data.users).sort((a, b) => b.id - a.id).slice(offset, offset + limit).map((u) => fix(clone(u))),
    kvGet: (c, key) => { const v = coll(c)[String(key)]; return v === undefined ? null : clone(v); },
    kvSet: (c, key, val) => { coll(c)[String(key)] = clone(val); save(); },
    kvDel: (c, key) => { delete coll(c)[String(key)]; save(); },
    kvAll: (c) => Object.keys(coll(c)).map((k) => ({ key: k, val: clone(coll(c)[k]) })),
    gc: () => { const now = Date.now(); for (const k in data.sessions) if (data.sessions[k].expires < now) delete data.sessions[k]; data.rewards = data.rewards.filter((r) => r[2] > now - 86400000); save(); }
  };
}

module.exports = { open };
