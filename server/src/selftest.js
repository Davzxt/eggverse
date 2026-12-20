'use strict';
// Quick end-to-end check: node src/selftest.js
const os = require('os'), path = require('path'), fs = require('fs');
process.env.PORT = process.env.PORT || '18080';
process.env.HOST = '127.0.0.1';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eggtest-'));
const WebSocket = require('ws');
const server = require('./server');
const base = 'http://127.0.0.1:' + process.env.PORT;
const post = (p, b, tok) => fetch(base + '/api' + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}), body: JSON.stringify(b) }).then(async (r) => ({ status: r.status, body: await r.json() }));
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok -', m); };
function client(nest, hello) {
  return new Promise((res) => {
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws?nest=' + nest); const msgs = [];
    ws.on('open', () => ws.send(JSON.stringify(Object.assign({ t: 'hello' }, hello))));
    ws.on('message', (d) => { const m = JSON.parse(d); msgs.push(m); if (m.t === 'welcome') res({ ws, msgs, me: m.you }); });
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
server.on('listening', async () => {
  let r = await post('/register', { name: 'Eggverse', password: 'supersecret1' }); ok(r.status === 400, 'official name reserved');
  r = await post('/register', { name: 'Sh1tHead', password: 'supersecret1' }); ok(r.status === 400, 'bad name refused');
  r = await post('/register', { name: 'NewEgg', password: 'password1' }); ok(r.status === 400, 'common password refused');
  r = await post('/register', { name: 'TestEgg', password: 'supersecret1' });
  ok(r.status === 200 && r.body.token && r.body.profile.crumbs === 250, 'register');
  const tok = r.body.token;
  r = await post('/register', { name: 'TestEgg', password: 'supersecret1' }); ok(r.status === 409, 'duplicate name refused');
  r = await post('/login', { name: 'testegg', password: 'wrongpass' }); ok(r.status === 401, 'wrong password refused');
  r = await post('/login', { name: 'testegg', password: 'supersecret1' }); ok(r.status === 200, 'login');
  r = await post('/buy', { item: 'hat_party' }, tok); ok(r.status === 200 && r.body.profile.crumbs === 215 && r.body.profile.owned.includes('hat_party'), 'buy item');
  r = await post('/buy', { item: 'shell_rainbow' }, tok); ok(r.status === 400, 'cannot buy without crumbs');
  r = await post('/avatar', { avatar: { hat: 'hat_party', shell: 'shell_rainbow', colors: { torso: '#ff0000' } } }, tok);
  ok(r.body.profile.avatar.hat === 'hat_party' && r.body.profile.avatar.shell === 'shell_plain', 'avatar only uses owned items');
  r = await post('/reward', { reason: 'win:lava-leap' }, tok); ok(r.status === 403, 'reward needs to be in game');
  const a = await client('lava-leap', { token: tok });
  const b = await client('lava-leap', { name: 'guest_123456' });
  ok(a.me.name === 'TestEgg' && b.me.name === 'guest_123456', 'two players joined the same clutch');
  r = await post('/reward', { reason: 'win:lava-leap' }, tok); ok(r.body.amount === 60, 'reward paid');
  r = await post('/reward', { reason: 'win:lava-leap' }, tok); ok(r.body.amount === 0, 'reward cooldown');
  a.ws.send(JSON.stringify({ t: 'chat', text: 'hello shit world' }));
  a.ws.send(JSON.stringify({ t: 's', p: [1, 2, 3], yaw: 1, walk: 1, air: false }));
  await wait(300);
  const chat = b.msgs.find((m) => m.t === 'chat'); ok(chat && chat.text === 'hello #### world', 'chat relayed and filtered');
  b.ws.send(JSON.stringify({ t: 'chat', text: 'i can type anything' })); await wait(800);
  ok(a.msgs.some((m) => m.t === 'sys' && /Safe Chat/.test(m.text)) === false && b.msgs.some((m) => m.t === 'sys' && /Safe Chat/.test(m.text)), 'guests limited to Safe Chat');
  b.ws.send(JSON.stringify({ t: 'chat', text: 'Hi!' })); await wait(300);
  ok(a.msgs.some((m) => m.t === 'chat' && m.text === 'Hi!'), 'Safe Chat phrase delivered');
  for (const t of ['add me on discord', 'how old are you', 'my number is 11 98765 4321']) { a.ws.send(JSON.stringify({ t: 'chat', text: t })); await wait(750); }
  ok(!b.msgs.some((m) => m.t === 'chat' && /discord|old|number/.test(m.text)), 'personal info blocked');
  r = await fetch(base + '/api/me', { headers: { Authorization: 'Bearer ' + tok } }).then((x) => x.json());
  ok(r.profile.mutedUntil > Date.now(), 'auto-mute after 3 blocked messages');
  // owner account through the local admin key
  const key = fs.readFileSync(path.join(process.env.DATA_DIR, 'admin.key'), 'utf8').trim();
  const adm = (b2) => fetch(base + '/api/_admin', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Key': key }, body: JSON.stringify(b2) }).then(async (x) => ({ status: x.status, body: await x.json() }));
  r = await adm({ cmd: 'create-owner', name: 'Eggverse', password: 'owner-pass-123' }); ok(r.status === 200 && r.body.role === 'owner', 'owner account created on the VPS');
  r = await fetch(base + '/api/_admin', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Key': 'f'.repeat(64) }, body: '{"cmd":"promote","name":"TestEgg","role":"owner"}' }); ok(r.status === 404, 'admin key required');
  r = await post('/login', { name: 'Eggverse', password: 'owner-pass-123' }); const otok = r.body.token; ok(r.body.profile.role === 'owner', 'owner login');
  r = await fetch(base + '/api/mod/reports', { headers: { Authorization: 'Bearer ' + otok } }).then((x) => x.json());
  ok(r.reports.some((x) => x.auto && x.target.name === 'TestEgg' && x.context.chat.length), 'automatic report with server chat log');
  r = await fetch(base + '/api/mod/reports', { headers: { Authorization: 'Bearer ' + tok } }); ok(r.status === 403, 'mod panel is staff only');
  a.ws.send(JSON.stringify({ t: 'report', id: b.me.id, category: 'bullying', note: 'test' })); await wait(300);
  ok(a.msgs.some((m) => m.t === 'sys' && /report/.test(m.text)), 'in-game report');
  r = await post('/mod/action', { name: 'TestEgg', action: 'warn', reason: 'Be nice' }, otok); ok(r.status === 200, 'warn');
  r = await post('/mod/role', { name: 'TestEgg', role: 'mod' }, otok); ok(r.status === 200, 'owner makes a mod');
  r = await post('/mod/action', { name: 'Eggverse', action: 'ban', minutes: 60, reason: 'x' }, tok); ok(r.status === 403, 'mod cannot ban the owner');
  r = await post('/mod/role', { name: 'TestEgg', role: 'user' }, otok);
  // economy: daily, limited rules, earn-only
  r = await post('/daily', {}, tok); ok(r.body.amount === 20 && r.body.streak === 1, 'daily reward');
  r = await post('/daily', {}, tok); ok(r.body.amount === 0, 'daily once a day');
  r = await post('/buy', { item: 'hat_lava_crown' }, tok); ok(r.status === 400, 'earn-only items cannot be bought');
  r = await post('/buy', { item: 'hat_frost_crown' }, tok); ok(r.status === 400, 'limited needs crumbs / account age');
  r = await fetch(base + '/api/stock').then((x) => x.json()); ok(r.stock.hat_frost_crown.stock === 50, 'stock endpoint');
  // friends
  r = await post('/register', { name: 'PalEgg', password: 'supersecret2' }); const ptok = r.body.token;
  r = await post('/friend', { name: 'TestEgg' }, ptok); ok(r.body.state === 'requested', 'friend request');
  r = await post('/friend', { name: 'PalEgg' }, tok); ok(r.body.state === 'friend', 'friend accepted');
  r = await fetch(base + '/api/friends', { headers: { Authorization: 'Bearer ' + ptok } }).then((x) => x.json()); ok(r.friends[0].name === 'TestEgg' && r.friends[0].online, 'friends list with presence');
  // publish a Nest
  const nestData = { parts: [{ name: 'Base', x: -20, y: -1, z: -20, w: 40, h: 1, d: 40, c: '#4b974b' }, { name: 'Spawn', x: -2, y: 0, z: -2, w: 4, h: 1, d: 4, c: '#a3a2a5', spawn: 1 }], scripts: [{ name: 'Main', source: 'ui.toast("Hello!")' }], settings: { sky: 'day' } };
  r = await post('/nests/publish', { title: 'My First Nest', desc: 'fun', data: nestData }, ptok); ok(r.status === 200 && r.body.badges.includes('builder'), 'publish Nest and earn Builder badge');
  const nid = r.body.nest.id;
  r = await post('/nests/publish', { title: 'Bad Nest', data: Object.assign({}, nestData, { scripts: [{ name: 'x', source: 'ui.toast("add me on discord")' }] }) }, ptok); ok(r.status === 400, 'script text is filtered');
  r = await fetch(base + '/api/nests').then((x) => x.json()); ok(r.nests.length === 1, 'list Nests');
  r = await post('/nests/vote', { id: nid, vote: 1 }, ptok); ok(r.status === 400, 'must play before rating');
  const c3 = await client('u-' + nid, { token: ptok }); ok(c3.me.name === 'PalEgg', 'join a published Nest');
  r = await post('/nests/vote', { id: nid, vote: 1 }, ptok); ok(r.body.nest.likes === 1, 'like a Nest');
  r = await post('/nests/fav', { id: nid, on: true }, ptok); ok(r.body.nest.fav === true, 'favorite a Nest');
  r = await fetch(base + '/api/nests?sort=favorites', { headers: { Authorization: 'Bearer ' + ptok } }).then((x) => x.json()); ok(r.nests.length === 1, 'favorites list');
  c3.ws.close();
  // admin panel
  r = await fetch(base + '/api/mod/stats', { headers: { Authorization: 'Bearer ' + otok } }).then((x) => x.json()); ok(r.users >= 3 && r.version, 'admin dashboard');
  r = await fetch(base + '/api/mod/stats', { headers: { Authorization: 'Bearer ' + ptok } }); ok(r.status === 403, 'dashboard is staff only');
  r = await fetch(base + '/api/mod/users', { headers: { Authorization: 'Bearer ' + otok } }).then((x) => x.json()); ok(r.users.some((u) => u.name === 'PalEgg'), 'admin user list');
  r = await fetch(base + '/api/mod/nests', { headers: { Authorization: 'Bearer ' + otok } }).then((x) => x.json()); ok(r.nests[0].id === nid, 'admin Nest list');
  // Executor: only admins/owner, or people the owner allows
  r = await post('/mod/exec', { name: 'PalEgg', on: true }, tok); ok(r.status === 403, 'only the owner gives Executor access');
  r = await post('/mod/exec', { name: 'PalEgg', on: true }, otok); ok(r.status === 200, 'owner gives Executor access');
  r = await fetch(base + '/api/me', { headers: { Authorization: 'Bearer ' + ptok } }).then((x) => x.json()); ok(r.profile.exec === true, 'profile shows Executor access');
  const e1 = await client('egg-town', { token: ptok }), e2 = await client('egg-town', { token: tok });
  ok(e1.me.exec === true && !e2.me.exec, 'welcome tells who has the Executor');
  e2.ws.send(JSON.stringify({ t: 'exec', source: 'print(1)' })); await wait(150); ok(e2.msgs.some((m) => m.t === 'sys' && /don't have/.test(m.text)) && !e2.msgs.some((m) => m.t === 'exec'), 'Executor refused without access');
  e1.ws.send(JSON.stringify({ t: 'exec', source: 'admin.announce("hi")', scope: 'all' })); await wait(150); ok(e2.msgs.some((m) => m.t === 'exec' && m.by === 'PalEgg'), 'Executor run reaches everyone in the server');
  r = await fetch(base + '/api/mod/exec', { headers: { Authorization: 'Bearer ' + otok } }).then((x) => x.json()); ok(r.runs[0].source === 'admin.announce("hi")' && r.access[0].name === 'PalEgg', 'Executor runs are logged with code');
  e1.ws.send(JSON.stringify({ t: 'adminop', op: 'announce', text: 'Server event!' })); await wait(150); ok(e2.msgs.some((m) => m.t === 'announce' && m.text === 'Server event!'), 'Executor announce');
  e1.ws.send(JSON.stringify({ t: 'adminop', op: 'kick', name: 'TestEgg', reason: 'test' })); await wait(400); ok(e2.msgs.some((m) => m.t === 'kicked'), 'Executor kick');
  // asset library
  r = await post('/assets/upload', { kind: 'lua', name: 'Utils', source: 'return { hi = function() return "hi" end }' }, ptok); ok(r.status === 200 && /^ast_[a-f0-9]{10}$/.test(r.body.asset.id), 'upload a Lua module');
  const aid = r.body.asset.id;
  r = await fetch(base + '/api/asset?id=' + aid).then((x) => x.json()); ok(/hi/.test(r.source), 'read a Lua module');
  r = await post('/assets/upload', { kind: 'media', name: 'Fake', mime: 'image/png', data: Buffer.from('not a png').toString('base64') }, ptok); ok(r.status === 400, 'fake image refused');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  r = await post('/assets/upload', { kind: 'media', name: 'Dot', mime: 'image/png', data: png.toString('base64') }, ptok); ok(r.status === 200 && r.body.asset.kind === 'image', 'upload an image');
  r = await fetch(base + '/api/asset/raw?id=' + r.body.asset.id); ok(r.headers.get('content-type') === 'image/png' && (await r.arrayBuffer()).byteLength === png.length, 'serve an image');
  r = await post('/assets/upload', { kind: 'lua', name: 'x', source: 'return 1' }, tok); ok(r.status === 403, 'normal users cannot upload assets');
  r = await post('/mod/exec', { name: 'PalEgg', on: false }, otok); r = await post('/assets/upload', { kind: 'lua', name: 'x', source: 'return 1' }, ptok); ok(r.status === 403, 'access removed');
  r = await post('/mod/nest', { id: nid, action: 'hide', reason: 'test' }, otok); ok(r.status === 200, 'admin takes a Nest down');
  r = await fetch(base + '/api/nests').then((x) => x.json()); ok(r.nests.length === 0, 'taken-down Nest is hidden');
  e1.ws.close(); e2.ws.close();
  ok(b.msgs.some((m) => m.t === 'S' && m.l[0].p[0] === 1), 'positions relayed');
  a.ws.close(); await wait(200); ok(b.msgs.some((m) => m.t === 'leave'), 'leave relayed');
  b.ws.close();
  console.log('all good'); process.exit(0);
});
