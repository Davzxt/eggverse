'use strict';
/*
 * Eggverse community features: Flocks (groups), the Forum, comments on Nests and items,
 * status posts and the home feed, inventories, search and the Crumbs ledger.
 *
 * The feature set and the ledger design follow Mercury Core (public domain, Unlicense,
 * https://github.com/oldrobloxproyects/MercuryCore): an append-only list of every Crumbs
 * movement (mint, burn, transfer) kept next to the balance, so staff can audit the economy.
 * Everything here is written for Eggverse's own server (Node, node:sqlite or JSON).
 */
const fs = require('fs');
const path = require('path');

const FORUM = [
  { id: 'news', name: 'Eggverse News', desc: 'Updates from the Eggverse team.', staffOnly: true },
  { id: 'general', name: 'General', desc: 'Talk about anything Eggverse.' },
  { id: 'nests', name: 'Nest Showcase', desc: 'Show off the Nests you made.' },
  { id: 'studio', name: 'Studio & Lua', desc: 'Help with building and scripting in Eggverse Studio.' },
  { id: 'catalog', name: 'Catalog & Trading Talk', desc: 'Items, Limiteds and outfits.' },
  { id: 'ideas', name: 'Ideas', desc: 'Suggest new features.' },
  { id: 'help', name: 'Help', desc: 'Questions about your account or the site.' },
  { id: 'offtopic', name: 'Off Topic', desc: 'Anything that is not about Eggverse (keep it friendly).' }
];
const FLOCK_PRICE = 100;
const FLOCK_RANKS = [{ id: 1, name: 'Member' }, { id: 50, name: 'Officer' }, { id: 100, name: 'Admin' }, { id: 255, name: 'Owner' }];
const EMBLEMS = ['egg', 'star', 'heart', 'bolt', 'crown', 'leaf', 'flame', 'drop', 'moon', 'brick'];
const GIFT = { min: 1, max: 500, perDay: 1000, minAgeDays: 3 };

function create(d) {
  const { db, x, send, limited, F, notice, items, catalog, rank, isStaff, modlog, nextId, now, role, presence, nestSummary, userCard, DATA_DIR } = d;
  const DAY = 86400e3;

  /* ---------- Crumbs ledger (append-only JSONL) ---------- */
  const LEDGER = path.join(DATA_DIR, 'ledger.jsonl');
  let recent = []; // newest last, kept in memory for the pages
  try { recent = fs.readFileSync(LEDGER, 'utf8').trim().split('\n').slice(-5000).filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { recent = []; }
  function ledger(kind, from, to, amount, note) { // kind: mint | burn | transfer
    if (!amount) return;
    const tx = { id: nextId('tx'), at: now(), kind, from: from ? { id: from.id, name: from.name } : null, to: to ? { id: to.id, name: to.name } : null, amount: Math.round(amount), note: String(note || '').slice(0, 120) };
    recent.push(tx); if (recent.length > 5000) recent.splice(0, recent.length - 5000);
    try { fs.appendFileSync(LEDGER, JSON.stringify(tx) + '\n'); } catch (e) { /* disk full: balances are still right */ }
    return tx;
  }
  const txFor = (uid, n) => recent.filter((t) => (t.from && t.from.id === uid) || (t.to && t.to.id === uid)).slice(-(n || 100)).reverse();

  /* ---------- helpers ---------- */
  const clean = (s, max) => F.check(String(s == null ? '' : s), { max: max || 300 });
  const say = (s, max) => { const r = clean(s, max); return r.action === 'blocked' ? null : r.text; };
  const sayLines = (s, max) => { // like say(), but keeps line breaks (forum posts, descriptions)
    const lines = String(s == null ? '' : s).replace(/\r/g, '').slice(0, max || 4000).split('\n').slice(0, 80), out = [];
    for (const l of lines) { if (!l.trim()) { out.push(''); continue; } const r = clean(l, max); if (r.action === 'blocked') return null; out.push(r.text); }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  };
  const userName = (id) => { const u = db.userById(id); return u ? u.name : '[deleted]'; };
  const mini = (id) => { const u = db.userById(id); return u ? { name: u.name, avatar: u.avatar, role: role(u) } : null; };
  const all = (coll) => db.kvAll(coll).map((r) => r.val);
  const page = (q, list, size) => { const p = Math.max(1, +q.get('page') || 1); return { page: p, pages: Math.max(1, Math.ceil(list.length / size)), list: list.slice((p - 1) * size, p * size) }; };

  /* ---------- Flocks ---------- */
  function flockCard(f, viewer) {
    const me = viewer && f.members[viewer.id];
    return { id: f.id, name: f.name, desc: f.desc, owner: userName(f.owner), created: f.created, members: Object.keys(f.members).length, emblem: f.emblem,
      shout: f.shout || null, open: f.open !== false, myRank: me || 0, myRankName: me ? (FLOCK_RANKS.find((r) => r.id === me) || {}).name : null,
      requested: !!(viewer && (f.requests || []).includes(viewer.id)), hidden: !!f.hidden };
  }
  const flockById = (id) => { const f = db.kvGet('flocks', String(id || '')); return f && (f.members ? f : null); };
  const myFlocks = (u) => all('flocks').filter((f) => !f.hidden && f.members[u.id]);

  /* ---------- Forum ---------- */
  function postCard(p, viewer, full) {
    const v = p.votes || {}; let up = 0, down = 0; for (const k in v) v[k] > 0 ? up++ : down++;
    const o = { id: p.id, cat: p.cat, title: p.title, by: userName(p.by), byRole: role(db.userById(p.by)), at: p.at, last: p.last || p.at, replies: p.replies || 0, pinned: !!p.pinned, locked: !!p.locked, up, down, myVote: viewer ? v[viewer.id] || 0 : 0 };
    if (full) o.body = p.body;
    return o;
  }

  /* ---------- comments on Nests / items ---------- */
  const targetOk = (t) => { const [k, id] = String(t || '').split(':'); if (k === 'item') return items.has(id); if (k === 'nest') { const n = db.kvGet('nests', id); return !!(n && !n.hidden); } return false; };

  /* ---------- GET ---------- */
  function get(req, res, route, origin, q, v) {
    if (route === '/forum') {
      const posts = all('fposts').filter((p) => !p.deleted);
      return send(res, 200, { categories: FORUM.map((c) => { const l = posts.filter((p) => p.cat === c.id).sort((a, b) => (b.last || b.at) - (a.last || a.at)); return Object.assign({}, c, { posts: l.length, last: l[0] ? postCard(l[0], v) : null }); }) }, origin);
    }
    if (route === '/forum/category') {
      const c = FORUM.find((k) => k.id === q.get('id')); if (!c) return send(res, 404, { error: 'No such category' }, origin);
      const s = String(q.get('q') || '').toLowerCase();
      const l = all('fposts').filter((p) => !p.deleted && p.cat === c.id && (!s || (p.title + ' ' + p.body).toLowerCase().includes(s))).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.last || b.at) - (a.last || a.at));
      const pg = page(q, l, 25); return send(res, 200, { category: c, page: pg.page, pages: pg.pages, posts: pg.list.map((p) => postCard(p, v)) }, origin);
    }
    if (route === '/forum/post') {
      const p = db.kvGet('fposts', String(q.get('id') || '')); if (!p || p.deleted) return send(res, 404, { error: 'Post not found' }, origin);
      const l = all('freplies').filter((r) => r.post === p.id && !r.deleted).sort((a, b) => a.at - b.at);
      const pg = page(q, l, 30);
      return send(res, 200, { post: Object.assign(postCard(p, v, true), { author: mini(p.by) }), category: FORUM.find((c) => c.id === p.cat), page: pg.page, pages: pg.pages,
        replies: pg.list.map((r) => ({ id: r.id, by: userName(r.by), author: mini(r.by), body: r.body, at: r.at })) }, origin);
    }
    if (route === '/flocks') {
      const s = String(q.get('q') || '').toLowerCase();
      const l = all('flocks').filter((f) => !f.hidden && (!s || (f.name + ' ' + f.desc).toLowerCase().includes(s))).sort((a, b) => Object.keys(b.members).length - Object.keys(a.members).length);
      return send(res, 200, { flocks: l.slice(0, 60).map((f) => flockCard(f, v)), mine: v ? myFlocks(v).map((f) => flockCard(f, v)) : [], price: FLOCK_PRICE, emblems: EMBLEMS }, origin);
    }
    if (route === '/flock') {
      const f = flockById(q.get('id')); if (!f || (f.hidden && !(v && isStaff(v)))) return send(res, 404, { error: 'Flock not found' }, origin);
      const mem = Object.keys(f.members).map((id) => ({ id: +id, r: f.members[id] })).sort((a, b) => b.r - a.r).slice(0, 60).map((m) => Object.assign(mini(m.id) || { name: '[deleted]' }, { rank: m.r, online: !!presence(m.id) }));
      const wall = all('flockwall').filter((w) => w.flock === f.id && !w.deleted).sort((a, b) => b.at - a.at).slice(0, 40).map((w) => ({ id: w.id, by: userName(w.by), author: mini(w.by), text: w.text, at: w.at }));
      const me = v && f.members[v.id];
      return send(res, 200, { flock: flockCard(f, v), ranks: FLOCK_RANKS, members: mem, wall, requests: me >= 100 ? (f.requests || []).map(mini).filter(Boolean) : [] }, origin);
    }
    if (route === '/comments') {
      const t = String(q.get('target') || ''); if (!targetOk(t)) return send(res, 404, { error: 'Not found' }, origin);
      const l = all('comments').filter((c) => c.target === t && !c.deleted).sort((a, b) => b.at - a.at);
      const pg = page(q, l, 20); return send(res, 200, { page: pg.page, pages: pg.pages, comments: pg.list.map((c) => ({ id: c.id, by: userName(c.by), author: mini(c.by), text: c.text, at: c.at })) }, origin);
    }
    if (route === '/item') {
      const it = items.get(String(q.get('id') || '')); if (!it) return send(res, 404, { error: 'No such item' }, origin);
      let owners = 0; // counted on demand; fine for a community server
      for (let off = 0; ; off += 500) { const l = db.listUsers(500, off); if (!l.length) break; for (const u of l) if (u.owned.includes(it.id)) owners++; }
      return send(res, 200, { item: it, owners, owned: !!(v && v.owned.includes(it.id)), serial: v && x(v).serials[it.id] || null, sold: it.limited ? db.kvGet('stock', it.id) || 0 : null, favorite: !!(v && (x(v).itemFavs || []).includes(it.id)) }, origin);
    }
    if (route === '/inventory') {
      const u = db.userByName(String(q.get('name') || '')) || v; if (!u) return send(res, 404, { error: 'No such user' }, origin);
      const self = v && v.id === u.id; if (x(u).invPrivate && !self && !(v && isStaff(v))) return send(res, 200, { name: u.name, private: true, items: [] }, origin);
      return send(res, 200, { name: u.name, private: false, items: u.owned.filter((id) => items.has(id)).map((id) => ({ id, serial: x(u).serials[id] || null })), wearing: u.avatar }, origin);
    }
    if (route === '/feed') {
      if (!v) return send(res, 401, { error: 'Unauthorized' }, origin);
      const e = x(v), out = [];
      for (const id of e.friends.concat([v.id])) { const f = db.userById(id); if (f && x(f).status && x(f).status.text) out.push({ kind: 'status', by: f.name, author: mini(id), text: x(f).status.text, at: x(f).status.at }); }
      for (const f of myFlocks(v)) if (f.shout) out.push({ kind: 'shout', flock: { id: f.id, name: f.name, emblem: f.emblem }, by: f.shout.by, text: f.shout.text, at: f.shout.at });
      const news = all('fposts').filter((p) => p.cat === 'news' && !p.deleted).sort((a, b) => b.at - a.at).slice(0, 3).map((p) => ({ kind: 'news', id: p.id, title: p.title, at: p.at }));
      out.sort((a, b) => b.at - a.at);
      const friends = e.friends.map((id) => { const f = db.userById(id); if (!f) return null; const on = presence(id); return { name: f.name, avatar: f.avatar, online: !!on, playing: on }; }).filter(Boolean).sort((a, b) => b.online - a.online);
      const recentNests = (e.visited || []).slice(-8).reverse().map((id) => db.kvGet('nests', id)).filter((n) => n && !n.hidden).map((n) => nestSummary(n, v));
      return send(res, 200, { feed: out.slice(0, 40), news, friends, recent: recentNests, status: e.status || null, flocks: myFlocks(v).map((f) => flockCard(f, v)) }, origin);
    }
    if (route === '/notifications') {
      if (!v) return send(res, 401, { error: 'Unauthorized' }, origin);
      const e = x(v); const flockReq = [];
      for (const f of myFlocks(v)) if (f.members[v.id] >= 100) for (const id of f.requests || []) { const m = mini(id); if (m) flockReq.push({ flock: { id: f.id, name: f.name }, user: m }); }
      return send(res, 200, { notices: e.notices.slice().reverse(), friendRequests: e.freq.map(mini).filter(Boolean), flockRequests: flockReq }, origin);
    }
    if (route === '/crumbs') {
      if (!v) return send(res, 401, { error: 'Unauthorized' }, origin);
      const sentToday = recent.filter((t) => t.kind === 'transfer' && t.from && t.from.id === v.id && t.at > now() - DAY).reduce((s, t) => s + t.amount, 0);
      return send(res, 200, { balance: v.crumbs, transactions: txFor(v.id, 100), gift: Object.assign({}, GIFT, { leftToday: Math.max(0, GIFT.perDay - sentToday), canGift: now() - v.created >= GIFT.minAgeDays * DAY }) }, origin);
    }
    if (route === '/search/all') {
      const s = String(q.get('q') || '').trim().toLowerCase(); if (s.length < 2) return send(res, 200, { users: [], nests: [], items: [], flocks: [], posts: [] }, origin);
      return send(res, 200, {
        users: db.searchUsers(s).filter((u) => !u.banned).slice(0, 12).map((u) => ({ name: u.name, avatar: u.avatar, role: role(u), online: !!presence(u.id) })),
        nests: all('nests').filter((n) => !n.hidden && (n.title + ' ' + n.desc).toLowerCase().includes(s)).slice(0, 12).map((n) => nestSummary(n, v)),
        items: catalog.items.filter((i) => (i.name + ' ' + (i.desc || '')).toLowerCase().includes(s)).slice(0, 12).map((i) => ({ id: i.id, name: i.name, type: i.type, price: i.price, rarity: i.rarity })),
        flocks: all('flocks').filter((f) => !f.hidden && f.name.toLowerCase().includes(s)).slice(0, 12).map((f) => flockCard(f, v)),
        posts: all('fposts').filter((p) => !p.deleted && p.title.toLowerCase().includes(s)).slice(0, 12).map((p) => postCard(p, v))
      }, origin);
    }
    if (route === '/mod/transactions' && v && rank(v) >= 2) {
      const who = String(q.get('name') || ''); const u = who && db.userByName(who);
      return send(res, 200, { transactions: (u ? txFor(u.id, 300) : recent.slice(-300).reverse()) }, origin);
    }
    if (route === '/mod/forum' && v && isStaff(v)) {
      return send(res, 200, { posts: all('fposts').sort((a, b) => b.at - a.at).slice(0, 100).map((p) => Object.assign(postCard(p, v), { deleted: !!p.deleted })), flocks: all('flocks').sort((a, b) => b.created - a.created).slice(0, 100).map((f) => flockCard(f, v)) }, origin);
    }
    return false;
  }

  /* ---------- POST ---------- */
  function post(req, res, route, origin, u, body) {
    const e = x(u);
    const slow = (k, n, ms) => limited(k + ':' + u.id, n, ms);
    const muted = () => e.mutedUntil > now();
    if (route === '/me/status') {
      if (muted()) return send(res, 403, { error: 'You are muted' }, origin);
      if (slow('status', 10, 3600e3)) return send(res, 429, { error: 'Slow down' }, origin);
      const t = say(body.text, 140); if (t === null) return send(res, 400, { error: 'That status breaks the Community Rules' }, origin);
      e.status = t ? { text: t, at: now() } : null; db.saveUser(u); return send(res, 200, { status: e.status }, origin);
    }
    if (route === '/profile/settings') {
      if (typeof body.invPrivate === 'boolean') e.invPrivate = body.invPrivate;
      if (body.blurb !== undefined) { const t = sayLines(body.blurb, 400); if (t === null) return send(res, 400, { error: 'That description breaks the Community Rules' }, origin); e.blurb = t; }
      db.saveUser(u); return send(res, 200, { ok: true, invPrivate: !!e.invPrivate, blurb: e.blurb || '' }, origin);
    }
    if (route === '/item/fav') {
      const it = items.get(String(body.id || '')); if (!it) return send(res, 404, { error: 'No such item' }, origin);
      const l = e.itemFavs || (e.itemFavs = []); const i = l.indexOf(it.id); if (body.on && i < 0) l.push(it.id); if (!body.on && i >= 0) l.splice(i, 1); db.saveUser(u); return send(res, 200, { favorite: !!body.on }, origin);
    }
    if (route === '/comments') {
      if (muted()) return send(res, 403, { error: 'You are muted' }, origin);
      if (!targetOk(body.target)) return send(res, 404, { error: 'Not found' }, origin);
      if (slow('comment', 6, 60e3) || slow('commentH', 60, 3600e3)) return send(res, 429, { error: 'You are commenting too fast' }, origin);
      const t = say(body.text, 300); if (!t) return send(res, 400, { error: t === null ? 'That comment breaks the Community Rules' : 'Write something first' }, origin);
      const id = nextId('comments'); db.kvSet('comments', id, { id, target: String(body.target), by: u.id, text: t, at: now() });
      return send(res, 200, { ok: true, id }, origin);
    }
    if (route === '/comments/delete') {
      const c = db.kvGet('comments', String(body.id || '')); if (!c) return send(res, 404, { error: 'Not found' }, origin);
      if (c.by !== u.id && !isStaff(u)) return send(res, 403, { error: 'Not yours' }, origin);
      c.deleted = true; db.kvSet('comments', c.id, c); if (c.by !== u.id) modlog(u, 'delete-comment', { name: userName(c.by) }, c.text.slice(0, 60)); return send(res, 200, { ok: true }, origin);
    }
    /* forum */
    if (route === '/forum/post') {
      const c = FORUM.find((k) => k.id === body.cat); if (!c) return send(res, 404, { error: 'No such category' }, origin);
      if (c.staffOnly && !isStaff(u)) return send(res, 403, { error: 'Only staff can post here' }, origin);
      if (muted()) return send(res, 403, { error: 'You are muted' }, origin);
      if (now() - u.created < DAY && !isStaff(u)) return send(res, 403, { error: 'New accounts can post on the forum after one day. You can still reply.' }, origin);
      if (slow('fpost', 5, 3600e3)) return send(res, 429, { error: 'You made a lot of posts. Try again later.' }, origin);
      const title = say(body.title, 80), text = sayLines(body.body, 4000);
      if (title === null || text === null) return send(res, 400, { error: 'Your post breaks the Community Rules' }, origin);
      if (title.length < 3 || text.length < 3) return send(res, 400, { error: 'Write a title and a message' }, origin);
      const id = nextId('fposts'); db.kvSet('fposts', id, { id, cat: c.id, title, body: text, by: u.id, at: now(), last: now(), replies: 0, votes: {} });
      return send(res, 200, { ok: true, id }, origin);
    }
    if (route === '/forum/reply') {
      const p = db.kvGet('fposts', String(body.post || '')); if (!p || p.deleted) return send(res, 404, { error: 'Post not found' }, origin);
      if (p.locked && !isStaff(u)) return send(res, 403, { error: 'This post is locked' }, origin);
      if (muted()) return send(res, 403, { error: 'You are muted' }, origin);
      if (slow('freply', 8, 60e3) || slow('freplyH', 120, 3600e3)) return send(res, 429, { error: 'You are replying too fast' }, origin);
      const text = sayLines(body.body, 2000); if (!text) return send(res, 400, { error: text === null ? 'Your reply breaks the Community Rules' : 'Write something first' }, origin);
      const id = nextId('freplies'); db.kvSet('freplies', id, { id, post: p.id, body: text, by: u.id, at: now() });
      p.replies = (p.replies || 0) + 1; p.last = now(); db.kvSet('fposts', p.id, p);
      if (p.by !== u.id) { const a = db.userById(p.by); if (a) { notice(a, 'forum', u.name + ' replied to your post "' + p.title + '".', { post: p.id }); db.saveUser(a); } }
      return send(res, 200, { ok: true, id }, origin);
    }
    if (route === '/forum/vote') {
      const p = db.kvGet('fposts', String(body.post || '')); if (!p || p.deleted) return send(res, 404, { error: 'Post not found' }, origin);
      p.votes = p.votes || {}; const vv = +body.vote; if (vv === 1 || vv === -1) p.votes[u.id] = vv; else delete p.votes[u.id]; db.kvSet('fposts', p.id, p);
      return send(res, 200, { post: postCard(p, u) }, origin);
    }
    if (route === '/forum/moderate') { // staff: pin, lock, delete posts and replies; authors can delete their own
      const kind = body.reply ? 'freplies' : 'fposts', it = db.kvGet(kind, String(body.reply || body.post || '')); if (!it) return send(res, 404, { error: 'Not found' }, origin);
      const act = String(body.action || '');
      if (act === 'delete' && (it.by === u.id || isStaff(u))) { it.deleted = true; if (kind === 'freplies') { const p = db.kvGet('fposts', it.post); if (p) { p.replies = Math.max(0, (p.replies || 1) - 1); db.kvSet('fposts', p.id, p); } } }
      else if (isStaff(u) && (act === 'pin' || act === 'unpin') && kind === 'fposts') it.pinned = act === 'pin';
      else if (isStaff(u) && (act === 'lock' || act === 'unlock') && kind === 'fposts') it.locked = act === 'lock';
      else return send(res, 403, { error: 'Not allowed' }, origin);
      db.kvSet(kind, it.id, it); if (it.by !== u.id) modlog(u, 'forum-' + act, { name: userName(it.by) }, (it.title || it.body || '').slice(0, 60));
      return send(res, 200, { ok: true }, origin);
    }
    /* flocks */
    if (route === '/flocks/create') {
      if (muted()) return send(res, 403, { error: 'You are muted' }, origin);
      if (myFlocks(u).length >= 50) return send(res, 400, { error: 'You are in 50 Flocks, the most allowed' }, origin);
      if (all('flocks').filter((f) => f.owner === u.id).length >= 5) return send(res, 400, { error: 'You can own up to 5 Flocks' }, origin);
      const name = String(body.name || '').trim();
      if (!/^[A-Za-z0-9 _'-]{3,40}$/.test(name) || !F.nameOk(name.replace(/[ '-]/g, '_'))) return send(res, 400, { error: 'Flock names use 3-40 letters, numbers, spaces, _ \' or -, and must follow the Community Rules' }, origin);
      if (all('flocks').some((f) => f.name.toLowerCase() === name.toLowerCase())) return send(res, 409, { error: 'That name is taken' }, origin);
      const desc = sayLines(body.desc, 500); if (desc === null) return send(res, 400, { error: 'The description breaks the Community Rules' }, origin);
      if (u.crumbs < FLOCK_PRICE) return send(res, 400, { error: 'Making a Flock costs ' + FLOCK_PRICE + ' Crumbs' }, origin);
      if (slow('flockmk', 3, DAY)) return send(res, 429, { error: 'Try again tomorrow' }, origin);
      u.crumbs -= FLOCK_PRICE; db.saveUser(u); ledger('burn', u, null, FLOCK_PRICE, 'Made the Flock ' + name);
      const id = nextId('flocks');
      const em = body.emblem && typeof body.emblem === 'object' ? body.emblem : {};
      db.kvSet('flocks', id, { id, name, desc, owner: u.id, created: now(), members: { [u.id]: 255 }, requests: [], open: body.open !== false,
        emblem: { icon: EMBLEMS.includes(em.icon) ? em.icon : 'egg', color: /^#[0-9a-f]{6}$/i.test(em.color) ? em.color : '#1b5fc6' } });
      return send(res, 200, { ok: true, id, crumbs: u.crumbs }, origin);
    }
    if (route.startsWith('/flock/')) {
      const f = flockById(body.id); if (!f || f.hidden) return send(res, 404, { error: 'Flock not found' }, origin);
      const me = f.members[u.id] || 0, save = () => db.kvSet('flocks', f.id, f);
      if (route === '/flock/join') {
        if (me) return send(res, 200, { ok: true, state: 'member' }, origin);
        if (myFlocks(u).length >= 50) return send(res, 400, { error: 'You are in 50 Flocks, the most allowed' }, origin);
        if (Object.keys(f.members).length >= 5000) return send(res, 400, { error: 'This Flock is full' }, origin);
        if (f.open !== false) { f.members[u.id] = 1; save(); return send(res, 200, { ok: true, state: 'member' }, origin); }
        f.requests = f.requests || []; if (!f.requests.includes(u.id)) { f.requests.push(u.id); if (f.requests.length > 500) f.requests.shift(); save(); }
        return send(res, 200, { ok: true, state: 'requested' }, origin);
      }
      if (route === '/flock/leave') {
        if (!me) return send(res, 200, { ok: true }, origin);
        if (me === 255) return send(res, 400, { error: 'Give the Flock to another member before you leave' }, origin);
        delete f.members[u.id]; save(); return send(res, 200, { ok: true }, origin);
      }
      if (route === '/flock/wall') {
        if (!me) return send(res, 403, { error: 'Join the Flock to post on its wall' }, origin);
        if (muted()) return send(res, 403, { error: 'You are muted' }, origin);
        if (slow('fwall', 6, 60e3)) return send(res, 429, { error: 'Slow down' }, origin);
        const t = say(body.text, 300); if (!t) return send(res, 400, { error: t === null ? 'That post breaks the Community Rules' : 'Write something first' }, origin);
        const id = nextId('flockwall'); db.kvSet('flockwall', id, { id, flock: f.id, by: u.id, text: t, at: now() }); return send(res, 200, { ok: true }, origin);
      }
      if (route === '/flock/wall/delete') {
        const w = db.kvGet('flockwall', String(body.post || '')); if (!w || w.flock !== f.id) return send(res, 404, { error: 'Not found' }, origin);
        if (w.by !== u.id && me < 50 && !isStaff(u)) return send(res, 403, { error: 'Not allowed' }, origin);
        w.deleted = true; db.kvSet('flockwall', w.id, w); return send(res, 200, { ok: true }, origin);
      }
      if (route === '/flock/shout') {
        if (me < 50) return send(res, 403, { error: 'Only officers can shout' }, origin);
        const t = say(body.text, 200); if (t === null) return send(res, 400, { error: 'That shout breaks the Community Rules' }, origin);
        f.shout = t ? { text: t, by: u.name, at: now() } : null; save(); return send(res, 200, { ok: true }, origin);
      }
      if (route === '/flock/edit') {
        if (me < 100) return send(res, 403, { error: 'Only admins can edit the Flock' }, origin);
        if (body.desc !== undefined) { const t = sayLines(body.desc, 500); if (t === null) return send(res, 400, { error: 'The description breaks the Community Rules' }, origin); f.desc = t; }
        if (typeof body.open === 'boolean') f.open = body.open;
        if (body.emblem) { if (EMBLEMS.includes(body.emblem.icon)) f.emblem.icon = body.emblem.icon; if (/^#[0-9a-f]{6}$/i.test(body.emblem.color)) f.emblem.color = body.emblem.color; }
        save(); return send(res, 200, { ok: true }, origin);
      }
      if (route === '/flock/request') { // accept or decline a join request
        if (me < 100) return send(res, 403, { error: 'Only admins can accept members' }, origin);
        const t = db.userByName(String(body.name || '')); if (!t) return send(res, 404, { error: 'No such user' }, origin);
        f.requests = (f.requests || []).filter((id) => id !== t.id); if (body.accept) { f.members[t.id] = 1; notice(t, 'flock', 'You joined the Flock ' + f.name + '.'); db.saveUser(t); }
        save(); return send(res, 200, { ok: true }, origin);
      }
      if (route === '/flock/rank') { // set a member's rank, kick, or hand over ownership
        const t = db.userByName(String(body.name || '')); if (!t || !f.members[t.id]) return send(res, 404, { error: 'Not a member' }, origin);
        const theirs = f.members[t.id], to = +body.rank;
        if (t.id === u.id || me < 100 || theirs >= me) return send(res, 403, { error: 'Not allowed' }, origin);
        if (body.kick) { delete f.members[t.id]; save(); return send(res, 200, { ok: true }, origin); }
        if (to === 255) { if (me !== 255) return send(res, 403, { error: 'Only the owner can give the Flock away' }, origin); f.members[t.id] = 255; f.members[u.id] = 100; f.owner = t.id; save(); return send(res, 200, { ok: true }, origin); }
        if (!FLOCK_RANKS.some((r) => r.id === to) || to >= me) return send(res, 400, { error: 'Bad rank' }, origin);
        f.members[t.id] = to; save(); return send(res, 200, { ok: true }, origin);
      }
      return send(res, 404, { error: 'Not found' }, origin);
    }
    /* Crumbs gifts between friends */
    if (route === '/crumbs/gift') {
      const t = db.userByName(String(body.name || '')), amount = Math.floor(+body.amount);
      if (!t || t.id === u.id) return send(res, 404, { error: 'No such user' }, origin);
      if (!e.friends.includes(t.id)) return send(res, 403, { error: 'You can only send Crumbs to friends' }, origin);
      if (now() - u.created < GIFT.minAgeDays * DAY) return send(res, 403, { error: 'Accounts can send Crumbs after they are ' + GIFT.minAgeDays + ' days old' }, origin);
      if (!(amount >= GIFT.min && amount <= GIFT.max)) return send(res, 400, { error: 'Send between ' + GIFT.min + ' and ' + GIFT.max + ' Crumbs' }, origin);
      const sentToday = recent.filter((k) => k.kind === 'transfer' && k.from && k.from.id === u.id && k.at > now() - DAY).reduce((s, k) => s + k.amount, 0);
      if (sentToday + amount > GIFT.perDay) return send(res, 400, { error: 'You can send up to ' + GIFT.perDay + ' Crumbs a day' }, origin);
      if (u.crumbs < amount) return send(res, 400, { error: 'Not enough Crumbs' }, origin);
      const note = say(body.note, 80) || '';
      u.crumbs -= amount; t.crumbs += amount; db.saveUser(u);
      notice(t, 'crumbs', u.name + ' sent you ' + amount + ' Crumbs.' + (note ? ' "' + note + '"' : '')); db.saveUser(t);
      ledger('transfer', u, t, amount, note || 'Gift');
      return send(res, 200, { ok: true, crumbs: u.crumbs }, origin);
    }
    if (route === '/mod/flock' && isStaff(u)) {
      const f = flockById(body.id); if (!f) return send(res, 404, { error: 'Flock not found' }, origin);
      if (body.action === 'hide') f.hidden = true; else if (body.action === 'show') f.hidden = false; else if (body.action === 'clear-shout') f.shout = null; else return send(res, 400, { error: 'Unknown action' }, origin);
      db.kvSet('flocks', f.id, f); modlog(u, 'flock-' + body.action, { name: userName(f.owner) }, f.name); return send(res, 200, { ok: true }, origin);
    }
    return false;
  }

  return { get, post, ledger, FORUM };
}

module.exports = { create };
