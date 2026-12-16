'use strict';
/*
 * Storage for the Eggverse server.
 * Uses SQLite through Node's built-in `node:sqlite` when it exists (Node 22.5+),
 * otherwise a JSON file that is saved atomically. Same interface either way.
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
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS rewards (
      user_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS rewards_idx ON rewards(user_id, reason, at);
  `);
  const row = (r) => r ? { id: r.id, name: r.name, pass: r.pass, crumbs: r.crumbs, owned: JSON.parse(r.owned), avatar: JSON.parse(r.avatar), created: r.created, banned: !!r.banned } : null;
  const q = {
    byName: db.prepare('SELECT * FROM users WHERE name = ?'),
    byId: db.prepare('SELECT * FROM users WHERE id = ?'),
    insert: db.prepare('INSERT INTO users (name, pass, crumbs, owned, avatar, created) VALUES (?, ?, ?, ?, ?, ?)'),
    update: db.prepare('UPDATE users SET crumbs = ?, owned = ?, avatar = ? WHERE id = ?'),
    sIns: db.prepare('INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)'),
    sGet: db.prepare('SELECT * FROM sessions WHERE token = ?'),
    sDel: db.prepare('DELETE FROM sessions WHERE token = ?'),
    sGc: db.prepare('DELETE FROM sessions WHERE expires < ?'),
    rIns: db.prepare('INSERT INTO rewards (user_id, reason, at) VALUES (?, ?, ?)'),
    rCount: db.prepare('SELECT COUNT(*) AS n, MAX(at) AS last FROM rewards WHERE user_id = ? AND reason = ? AND at > ?'),
    rGc: db.prepare('DELETE FROM rewards WHERE at < ?'),
    count: db.prepare('SELECT COUNT(*) AS n FROM users')
  };
  return {
    kind: 'sqlite',
    userByName: (n) => row(q.byName.get(n)),
    userById: (id) => row(q.byId.get(id)),
    createUser: (u) => { const r = q.insert.run(u.name, u.pass, u.crumbs, JSON.stringify(u.owned), JSON.stringify(u.avatar), Date.now()); return row(q.byId.get(Number(r.lastInsertRowid))); },
    saveUser: (u) => { q.update.run(u.crumbs, JSON.stringify(u.owned), JSON.stringify(u.avatar), u.id); },
    createSession: (token, userId, expires) => q.sIns.run(token, userId, expires),
    getSession: (token) => { const s = q.sGet.get(token); return s ? { token: s.token, userId: s.user_id, expires: s.expires } : null; },
    deleteSession: (token) => q.sDel.run(token),
    logReward: (userId, reason) => q.rIns.run(userId, reason, Date.now()),
    rewardStats: (userId, reason, since) => { const r = q.rCount.get(userId, reason, since); return { n: r.n, last: r.last || 0 }; },
    userCount: () => q.count.get().n,
    gc: () => { q.sGc.run(Date.now()); q.rGc.run(Date.now() - 86400000); }
  };
}

function openJson(file) {
  let data = { seq: 0, users: {}, sessions: {}, rewards: [] };
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* new database */ }
  let timer = null;
  const flush = () => { timer = null; const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(data)); fs.renameSync(tmp, file); };
  const save = () => { if (!timer) timer = setTimeout(flush, 500); };
  process.on('exit', () => { if (timer) flush(); });
  const clone = (u) => u ? JSON.parse(JSON.stringify(u)) : null;
  return {
    kind: 'json',
    userByName: (n) => clone(Object.values(data.users).find((u) => u.name.toLowerCase() === String(n).toLowerCase())),
    userById: (id) => clone(data.users[id]),
    createUser: (u) => { const id = ++data.seq; data.users[id] = Object.assign({ id, created: Date.now(), banned: false }, u); save(); return clone(data.users[id]); },
    saveUser: (u) => { const cur = data.users[u.id]; if (!cur) return; cur.crumbs = u.crumbs; cur.owned = u.owned; cur.avatar = u.avatar; save(); },
    createSession: (token, userId, expires) => { data.sessions[token] = { token, userId, expires }; save(); },
    getSession: (token) => data.sessions[token] || null,
    deleteSession: (token) => { delete data.sessions[token]; save(); },
    logReward: (userId, reason) => { data.rewards.push([userId, reason, Date.now()]); save(); },
    rewardStats: (userId, reason, since) => { let n = 0, last = 0; for (const r of data.rewards) if (r[0] === userId && r[1] === reason && r[2] > since) { n++; last = Math.max(last, r[2]); } return { n, last }; },
    userCount: () => Object.keys(data.users).length,
    gc: () => { const now = Date.now(); for (const k in data.sessions) if (data.sessions[k].expires < now) delete data.sessions[k]; data.rewards = data.rewards.filter((r) => r[2] > now - 86400000); save(); }
  };
}

module.exports = { open };
