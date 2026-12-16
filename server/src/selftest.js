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
  let r = await post('/register', { name: 'TestEgg', password: 'supersecret1' });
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
  ok(b.msgs.some((m) => m.t === 'S' && m.l[0].p[0] === 1), 'positions relayed');
  a.ws.close(); await wait(200); ok(b.msgs.some((m) => m.t === 'leave'), 'leave relayed');
  b.ws.close();
  console.log('all good'); process.exit(0);
});
