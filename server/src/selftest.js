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
  for (const nest of ['sky-storm', 'egg-hunt']) {
    const first = await client(nest, {name:'guest_81523'});
    const second = await client(nest, {name:'guest_81524'});
    const [x,y] = [first,second].map(c=>c.msgs.find(m=>m.t==='welcome').clock);
    ok(x && y && x.seed === y.seed && x.elapsed <= y.elapsed, nest + ' shared clock');
    first.ws.close(); second.ws.close();
  }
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
  // rotated and shaped parts, teams and combat tools survive publishing
  const combat = { parts: [{ name: 'Ramp', x: 0, y: 0, z: 0, w: 4, h: 2, d: 8, c: '#a3a2a5', shape: 'wedge', r: [0, 0, 1, 0, 1, 0, -1, 0, 0], s: [8, 2, 4] }, { name: 'Spawn', x: 10, y: 0, z: 0, w: 4, h: 1, d: 4, c: '#ff0000', spawn: 1, yaw: 1.57, team: '#ff0000' }],
    scripts: [], settings: { tools: ['sword', 'blaster', 'hack'], teams: [{ name: 'Red', color: '#ff0000' }, { name: 'Blue', color: '#0000ff', auto: false }] } };
  r = await post('/nests/publish', { title: 'Arena', data: combat }, ptok); ok(r.status === 200, 'publish a combat Nest');
  const cid = r.body.nest ? r.body.nest.id : r.body.id;
  r = await fetch(base + '/api/nest?id=' + cid).then((x) => x.json());
  ok(r.nest.data.parts[0].shape === 'wedge' && r.nest.data.parts[0].r[2] === 1 && r.nest.data.parts[0].s[0] === 8 && r.nest.data.parts[1].yaw === 1.57 && r.nest.data.parts[1].team === '#ff0000', 'shape, rotation, size, spawn facing and team kept');
  ok(r.nest.data.settings.tools.join() === 'sword,blaster' && r.nest.data.settings.teams.length === 2 && r.nest.data.settings.teams[1].auto === false, 'tools and teams kept');
  const k1 = await client('u-' + cid, { token: ptok }), k2 = await client('u-' + cid, { name: 'guest_765432' });
  k1.ws.send(JSON.stringify({ t: 's', p: [0, 2, 0], yaw: 0, walk: 0, air: false, tm: 0 })); k2.ws.send(JSON.stringify({ t: 's', p: [3, 2, 0], yaw: 0, walk: 0, air: false })); await wait(250);
  ok(k2.msgs.some((m) => m.t === 'S' && m.l.some((q) => q.tm === 0)), 'team relayed');
  k1.ws.send(JSON.stringify({ t: 'hit', id: k2.me.id, k: 'sword' })); await wait(150); ok(k2.msgs.some((m) => m.t === 'hit' && m.n === 25 && m.name === 'PalEgg'), 'sword hit reaches the target');
  k2.ws.send(JSON.stringify({ t: 's', p: [300, 2, 0], yaw: 0, walk: 0, air: false })); await wait(150);
  const before = k2.msgs.filter((m) => m.t === 'hit').length; k1.ws.send(JSON.stringify({ t: 'hit', id: k2.me.id, k: 'sword' })); await wait(150);
  ok(k2.msgs.filter((m) => m.t === 'hit').length === before, 'sword hit from too far refused');
  e1.ws.send(JSON.stringify({ t: 'hit', id: e2.me.id, k: 'sword' })); await wait(100); ok(!e2.msgs.some((m) => m.t === 'hit'), 'no hits in Nests without combat tools');
  // imported games: object tree, Tools (gear), animations, sounds and Script/LocalScript kinds survive publishing
  const gearNest = { parts: [{ name: 'Floor', x: -20, y: -1, z: -20, w: 40, h: 1, d: 40, c: '#a3a2a5', k: 3 }, { name: 'Truss', x: 5, y: 0, z: 5, w: 2, h: 20, d: 2, c: '#888888', climb: 1, k: 4 }],
    scripts: [{ name: 'Sword', cls: 'LocalScript', node: 2, source: 'script.Parent.Activated:Connect(function() end)' }, { name: 'Main', cls: 'Script', node: 5, source: 'local m = "http://www.roblox.com/asset/?id=2549856" local t = "rbxassetid://12" print(1)' }],
    tree: [{ c: 'StarterPack', n: 'StarterPack', p: -1 }, { c: 'Tool', n: 'Sword', p: 0, a: { grip: [0, 0, -1, 1, 0, 0, 0, 1, 0, 0, 0, 1], tip: 'Slash!' } }, { c: 'LocalScript', n: 'Sword', p: 1 }, { c: 'Part', n: 'Floor', p: -1, k: 3 }, { c: 'TrussPart', n: 'Truss', p: -1, k: 4 }, { c: 'Script', n: 'Main', p: -1 }, { c: 'Part', n: 'Handle', p: 1, g: { x: 0, y: 0, z: 0, w: 1, h: 4, d: 1, c: '#cccccc' } }, { c: 'Sound', n: 'Slash', p: 1, a: { sid: 'rbxassetid://12345', vol: 0.5 } }],
    anims: [{ name: 'Swing', len: 0.5, loop: false, tracks: { rarm: [[0, 0, 0, 0, 1], [0.5, 0.7, 0, 0, 0.7]] } }], sounds: { 'rbxassetid://12345': aid, bad: 'http://x' }, settings: { gear: 1 } };
  r = await post('/nests/publish', { title: 'Gear Test', data: gearNest }, ptok); ok(r.status === 200, 'publish an imported game with Tools' + (r.status !== 200 ? ' ' + JSON.stringify(r.body) : ''));
  const gid = r.body.nest ? r.body.nest.id : r.body.id;
  r = await fetch(base + '/api/nest?id=' + gid).then((x) => x.json()); const gd = r.nest.data;
  ok(gd.tree.length === 8 && gd.tree[1].c === 'Tool' && gd.tree[6].g.h === 4 && gd.scripts[0].cls === 'LocalScript' && gd.scripts[0].node === 2 && gd.parts[1].climb === 1 && gd.parts[0].k === 3, 'object tree, script kinds and climbable parts kept');
  ok(gd.anims[0].tracks.rarm.length === 2 && gd.sounds['rbxassetid://12345'] === aid && !gd.sounds.bad && gd.settings.gear === 1, 'animations, linked sounds and gear kept');
  const g1 = await client('u-' + gid, { token: ptok }), g2 = await client('u-' + gid, { name: 'guest_765433' });
  g1.ws.send(JSON.stringify({ t: 's', p: [0, 2, 0], yaw: 0, walk: 0, air: false, eq: 1, cl: true })); g2.ws.send(JSON.stringify({ t: 's', p: [3, 2, 0], yaw: 0, walk: 0, air: false })); await wait(250);
  ok(g2.msgs.some((m) => m.t === 'S' && m.l.some((q) => q.eq === 1 && q.cl)), 'held tool and climbing relayed');
  g1.ws.send(JSON.stringify({ t: 'anim', a: 'Swing', s: 1 })); await wait(150); ok(g2.msgs.some((m) => m.t === 'anim' && m.a === 'Swing' && m.id === g1.me.id), 'animation relayed');
  g1.ws.send(JSON.stringify({ t: 'hit', id: g2.me.id, k: 'gear', n: 40 })); await wait(150); ok(g2.msgs.some((m) => m.t === 'hit' && m.k === 'gear' && m.n === 40), 'tool hit reaches the target');
  g1.ws.send(JSON.stringify({ t: 'hit', id: g2.me.id, k: 'gear', n: 5000 })); await wait(150); ok(!g2.msgs.some((m) => m.t === 'hit' && m.n > 100), 'tool damage capped');
  // terrain and screen GUIs
  const TER = require('../../site/js/terrain.js');
  const tv = new Uint8Array(8 * 2 * 8); tv.fill(1, 0, 64); tv.fill(5, 64, 72);
  const terNest = { parts: [], scripts: [], settings: { terrain: { r: 4, o: [-16, -8, -16], n: [8, 2, 8], d: TER.encode(tv) } },
    tree: [{ c: 'StarterGui', n: 'StarterGui', p: -1 }, { c: 'ScreenGui', n: 'Hud', p: 0 }, { c: 'TextLabel', n: 'Title', p: 1, a: { gui: { Text: 'Welcome!', Size: [0, 200, 0, 50], BackgroundColor3: '#112233', Visible: true, Bad: { x: 1 } } } }] };
  terNest.tree.push({c:'Motor6D',n:'Joint',p:0,a:{links:{Part0:1,Part1:999},attrs:[['Score',6,2.5],['On',3,false]],tags:['Music']}});
  r = await post('/nests/publish', { title: 'Terrain Test', data: terNest }, ptok); ok(r.status === 200, 'publish terrain and GUI' + (r.status !== 200 ? ' ' + JSON.stringify(r.body) : ''));
  r = await fetch(base + '/api/nest?id=' + (r.body.nest ? r.body.nest.id : r.body.id)).then((x) => x.json());
  ok(r.nest.data.settings.terrain.d === terNest.settings.terrain.d && r.nest.data.tree[2].a.gui.Text === 'Welcome!' && r.nest.data.tree[2].a.gui.Size[1] === 200 && !r.nest.data.tree[2].a.gui.Bad, 'terrain and GUI kept, bad GUI values dropped');
  const joint = r.nest.data.tree[3].a;
  ok(joint.links.Part0 === 1 && !('Part1' in joint.links) && joint.attrs[1][2] === false && joint.tags[0] === 'Music', 'publish preserves tags, attributes and valid links');
  r = await post('/nests/publish', { title: 'Bad Terrain', data: { parts: [], scripts: [], settings: { terrain: { r: 4, o: [0, 0, 0], n: [2, 2, 2], d: '1*9' } } } }, ptok); ok(r.status === 400, 'broken terrain refused');
  // meshes from the creator's own files, seats
  const meshNest = { parts: [{ name: 'Blade', x: 0, y: 0, z: 0, w: 1, h: 4, d: 1, c: '#cccccc', shape: 'mesh', mesh: 'mesh_abc12', s: [1, 4, 1] }, { name: 'Chair', x: 4, y: 0, z: 0, w: 2, h: 1, d: 2, c: '#884422', seat: 1, yaw: 3.14 }], scripts: [], settings: {},
    meshes: { mesh_abc12: { p: [-0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0, 0.5, 0], i: [0, 1, 2] } } };
  r = await post('/nests/publish', { title: 'Mesh Test', data: meshNest }, ptok); ok(r.status === 200, 'publish meshes and seats' + (r.status !== 200 ? ' ' + JSON.stringify(r.body) : ''));
  r = await fetch(base + '/api/nest?id=' + (r.body.nest ? r.body.nest.id : r.body.id)).then((x) => x.json());
  ok(r.nest.data.parts[0].mesh === 'mesh_abc12' && r.nest.data.meshes.mesh_abc12.i.length === 3 && r.nest.data.parts[1].seat === 1, 'meshes and seats kept');
  r = await post('/nests/publish', { title: 'Bad Mesh', data: { parts: [], scripts: [], settings: {}, meshes: { mesh_x: { p: [0, 0, 0], i: [0, 0, 5] } } } }, ptok); ok(r.status === 400, 'broken mesh refused');
  // big games: 20,000 parts sent gzipped, and the answer comes back gzipped
  const big = { parts: [], scripts: [], settings: {} }; for (let i = 0; i < 20000; i++) big.parts.push({ name: 'P', x: (i % 200) * 4, y: 0, z: Math.floor(i / 200) * 4, w: 4, h: 1, d: 4, c: '#a3a2a5' });
  const gzBody = require('zlib').gzipSync(JSON.stringify({ title: 'Big World', data: big }));
  r = await fetch(base + '/api/nests/publish?z=1', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ptok }, body: gzBody }).then(async (x) => ({ status: x.status, body: await x.json() }));
  ok(r.status === 200, 'publish 20,000 parts gzipped (' + gzBody.length + ' bytes)' + (r.status !== 200 ? ' ' + JSON.stringify(r.body) : ''));
  const bid = r.body.nest ? r.body.nest.id : r.body.id;
  const gres = await fetch(base + '/api/nest?id=' + bid, { headers: { 'Accept-Encoding': 'gzip' } });
  ok(gres.headers.get('content-encoding') === 'gzip' && (await gres.json()).nest.data.parts.length === 20000, 'big game answer is gzipped');
  r = await fetch(base + '/api/nests/publish?z=1', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ptok }, body: Buffer.from('not gzip') }).then((x) => x.status); ok(r === 400, 'bad gzip refused');
  k1.ws.send(JSON.stringify({ t: 'hit', id: k2.me.id, k: 'gear', n: 40 })); await wait(100); ok(!k2.msgs.some((m) => m.t === 'hit' && m.k === 'gear'), 'no tool hits in Nests without Tools');
  // real-time over plain HTTP (for networks that block WebSockets)
  const rt = (p2, b2) => fetch(base + '/api/rt' + p2, b2 === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b2) }).then((x) => x.json());
  let o = await rt('/open?nest=u-' + cid, {}); ok(/^[a-f0-9]{32}$/.test(o.sid), 'HTTP real-time opens');
  await rt('/send?sid=' + o.sid, { m: [JSON.stringify({ t: 'hello', name: 'guest_555555' })] });
  let pl = await rt('/poll?sid=' + o.sid); ok(pl.m.some((x) => JSON.parse(x).t === 'welcome'), 'HTTP real-time welcome');
  k1.ws.send(JSON.stringify({ t: 'chat', text: 'Hi!' })); await wait(800);
  pl = await rt('/poll?sid=' + o.sid); ok(pl.m.some((x) => JSON.parse(x).t === 'chat'), 'HTTP real-time gets chat');
  const welcomeId = k1.msgs.filter((m) => m.t === 'join').pop(); ok(welcomeId && welcomeId.p.name === 'guest_555555', 'HTTP player seen by WebSocket players');
  await rt('/close?sid=' + o.sid, {}); await wait(150); ok(k1.msgs.some((m) => m.t === 'leave'), 'HTTP real-time leaves');
  // admin panel tools
  r = await fetch(base + '/api/mod/servers', { headers: { Authorization: 'Bearer ' + otok } }).then((x) => x.json()); ok(r.servers.some((c) => c.nest === 'u-' + cid && c.players.length === 2), 'live servers list');
  r = await fetch(base + '/api/mod/chat', { headers: { Authorization: 'Bearer ' + otok } }).then((x) => x.json()); ok(r.chat.some((m) => m.text === 'Hi!'), 'chat log');
  r = await post('/mod/broadcast', { text: 'Event in 5 minutes!' }, otok); await wait(100); ok(r.body.reached >= 2 && k2.msgs.some((m) => m.t === 'announce' && m.text === 'Event in 5 minutes!'), 'broadcast to every server');
  r = await post('/mod/give', { name: 'TestEgg', crumbs: 500, item: 'hat_party' }, otok); ok(r.status === 400, 'cannot give an item someone has');
  r = await post('/mod/give', { name: 'TestEgg', crumbs: 500 }, otok); ok(r.status === 200 && r.body.crumbs >= 500, 'give Crumbs');
  r = await post('/mod/words', { words: 'pineapple\nbanana' }, otok); ok(r.body.words.length === 2, 'extra blocked words saved');
  k1.ws.send(JSON.stringify({ t: 'chat', text: 'i like pineapple' })); await wait(800); ok(!k2.msgs.some((m) => m.t === 'chat' && /pineapple/.test(m.text)), 'extra word blocked in chat');
  r = await post('/mod/motd', { text: 'New update!', hours: 1 }, otok); r = await fetch(base + '/api/status').then((x) => x.json()); ok(r.motd === 'New update!', 'website banner');
  r = await post('/mod/maintenance', { on: true, text: 'Updating', kick: false }, otok);
  const blocked = await new Promise((res) => { const w = new WebSocket(base.replace('http', 'ws') + '/ws?nest=egg-town'); w.on('open', () => w.send(JSON.stringify({ t: 'hello', name: 'guest_444444' }))); w.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'kicked') res(m.text); if (m.t === 'welcome') res('joined'); }); });
  ok(blocked === 'Updating', 'maintenance keeps players out');
  await post('/mod/maintenance', { on: false }, otok);
  r = await post('/mod/broadcast', { text: 'x' }, tok); ok(r.status === 403, 'normal users cannot broadcast');
  r = await post('/mod/server', { key: 'u-' + cid + '#0', action: 'close', reason: 'Restart' }, otok); await wait(300); ok(k2.msgs.some((m) => m.t === 'kicked' && m.text === 'Restart'), 'admin closes a server');
  k1.ws.close(); k2.ws.close();
  e1.ws.close(); e2.ws.close();
  ok(b.msgs.some((m) => m.t === 'S' && m.l[0].p[0] === 1), 'positions relayed');
  a.ws.close(); await wait(200); ok(b.msgs.some((m) => m.t === 'leave'), 'leave relayed');
  b.ws.close();
  console.log('all good'); process.exit(0);
});
