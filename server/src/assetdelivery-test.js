'use strict';
// Asset Delivery and client games check: node src/assetdelivery-test.js
const os = require('os'), path = require('path'), fs = require('fs');
process.env.PORT = process.env.PORT || '18084';
process.env.HOST = '127.0.0.1';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eggad-'));
const server = require('./server');
const base = 'http://127.0.0.1:' + process.env.PORT;
const H = (tok) => Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {});
const post = (p, b, tok) => fetch(base + '/api' + p, { method: 'POST', headers: H(tok), body: JSON.stringify(b) }).then(async (r) => ({ status: r.status, body: await r.json() }));
const get = (p, tok) => fetch(base + '/api' + p, { headers: H(tok) }).then(async (r) => ({ status: r.status, body: await r.json() }));
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok -', m); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const OBJ = Buffer.from('# cube\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');
const CLIP = { name: 'Wave', loop: true, keyframes: [{ time: 0, poses: [{ name: 'HumanoidRootPart', children: [{ name: 'Torso', cframe: { position: [0, 0.5, 0], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }] }] }, { time: 0.5, poses: [] }] };
const bundle = { schemaVersion: 1, meta: { gameName: 'Test' }, instances: [
  { id: 'game', className: 'DataModel', name: 'Test', parentId: null },
  { id: 'game/workspace', className: 'Workspace', name: 'Workspace', parentId: 'game' },
  { id: 'game/workspace/mesh', className: 'MeshPart', name: 'Rock', parentId: 'game/workspace', properties: { MeshId: 'rbxassetid://111' } },
  { id: 'game/workspace/decal', className: 'Decal', name: 'Sign', parentId: 'game/workspace', properties: { Texture: 'rbxassetid://222' } },
  { id: 'game/workspace/s', className: 'Script', name: 'Hello', parentId: 'game/workspace' }],
  scripts: [{ instanceId: 'game/workspace/s', runContext: 'server', source: 'print("hello eggs")' }],
  assets: [{ assetId: 'rbxassetid://111', kind: 'mesh', placeholder: true }, { assetId: 'rbxassetid://222', kind: 'image', placeholder: true }, { assetId: 'eggasset://1', kind: 'mesh', placeholder: true }], warnings: [] };
server.on('listening', async () => {
  const a = (await post('/register', { name: 'HenAlpha', password: 'supersecret1' })).body.token;
  const b = (await post('/register', { name: 'HenBravo', password: 'supersecret1' })).body.token;
  const key = fs.readFileSync(path.join(process.env.DATA_DIR, 'admin.key'), 'utf8').trim();
  await fetch(base + '/api/_admin', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Key': key }, body: JSON.stringify({ cmd: 'create-owner', name: 'EggBoss', password: 'supersecret1' }) });
  let r = await post('/ad/upload', { kind: 'mesh', name: 'Rock', data: OBJ.toString('base64') }, a);
  ok(r.status === 200 && r.body.asset.id === 1 && r.body.asset.status === 'approved' && r.body.asset.url === '/gs/asset/1/v1.obj', 'upload a mesh (live at once)');
  r = await post('/ad/upload', { kind: 'image', name: 'Sign', data: OBJ.toString('base64') }, a); ok(r.status === 400, 'bytes must match the kind');
  r = await post('/ad/upload', { kind: 'image', name: 'Sign', data: PNG.toString('base64') }, a);
  ok(r.status === 200 && r.body.asset.status === 'pending' && !r.body.asset.url && r.body.asset.preview, 'images wait for review');
  const img = r.body.asset;
  r = await post('/ad/upload', { kind: 'animation', name: 'Wave', clip: CLIP }, a); ok(r.status === 200 && r.body.asset.url.endsWith('.json'), 'upload an animation clip');
  r = await post('/ad/upload', { kind: 'animation', name: 'Bad', clip: { keyframes: [] } }, a); ok(r.status === 400, 'broken clips are refused');
  let f = await fetch(base + '/gs/asset/1/v1.obj'); ok(f.status === 200 && (await f.text()).includes('v 1 0 0') && /immutable/.test(f.headers.get('cache-control')), 'serve a version through /gs');
  f = await fetch(base + '/asset/?id=1'); ok(f.status === 200, 'classic /asset/?id= form');
  f = await fetch(base + '/asset/' + img.id + '.png'); ok(f.status === 404, 'pending image is not public');
  f = await fetch(base + img.preview.replace('/gs', '')); ok(f.status === 200 && f.headers.get('content-type') === 'image/png', 'owner preview works');
  r = await post('/ad/upload', { id: 1, kind: 'mesh', name: 'Rock v2', data: Buffer.from('v 0 0 0\nv 2 0 0\nv 0 2 0\nf 1 2 3\n').toString('base64') }, a); ok(r.body.asset.version === 2, 'new version');
  f = await fetch(base + '/asset/1.obj'); ok((await f.text()).includes('v 2 0 0'), 'latest version by default');
  r = await post('/ad/upload', { id: 1, kind: 'mesh', name: 'x', data: OBJ.toString('base64') }, b); ok(r.status === 404, 'cannot add versions to someone else\'s asset');
  r = await post('/nests/publish-bundle', { title: 'Rock Garden', desc: 'rocks', tag: 'Hangout', bundle }, a);
  ok(r.status === 200 && r.body.nest.engine === 'client' && r.body.missing.length === 2, 'publish a client game');
  const nid = r.body.nest.id;
  r = await post('/nests/publish-bundle', { title: 'Bad', bundle: Object.assign({}, bundle, { scripts: [{ instanceId: 'game/workspace/s', source: 'print("add me on discord")' }] }) }, a); ok(r.status === 400, 'script text is filtered');
  r = await post('/nests/assetmap', { id: nid, map: { 'rbxassetid://111': 1, 'rbxassetid://222': img.id } }, a); ok(r.status === 200 && r.body.missing.length === 0, 'link content ids to assets');
  r = await post('/nests/assetmap', { id: nid, map: { 'rbxassetid://111': 1 } }, b); ok(r.status === 404, 'only the owner links assets');
  r = await get('/nests/bundle?id=u-' + nid, b); let byId = Object.fromEntries(r.body.bundle.assets.map((x) => [x.assetId, x]));
  ok(byId['rbxassetid://111'].localPath === '/gs/asset/1/v2.obj' && byId['eggasset://1'].localPath === '/gs/asset/1/v2.obj' && byId['rbxassetid://222'].placeholder, 'others get live assets only');
  r = await get('/nests/bundle?id=' + nid, a); byId = Object.fromEntries(r.body.bundle.assets.map((x) => [x.assetId, x]));
  ok(/^\/gs\/asset\/p\//.test(byId['rbxassetid://222'].localPath) && r.body.assetMap, 'the owner sees previews');
  const owner = (await post('/login', { name: 'EggBoss', password: 'supersecret1' })).body.token;
  if (owner) {
    r = await get('/ad/queue', owner); ok(r.body.assets.some((x) => x.id === img.id), 'review queue');
    r = await post('/ad/review', { id: img.id, ok: true }, owner); ok(r.body.asset.status === 'approved', 'approve');
    r = await get('/nests/bundle?id=' + nid, b); ok(r.body.bundle.assets.find((x) => x.assetId === 'rbxassetid://222').localPath === '/gs/asset/' + img.id + '/v1.png', 'approved image goes live');
  } else console.log('skip - review (no owner account in this setup)');
  r = await get('/ad/queue', b); ok(r.status === 403, 'queue is staff only');
  r = await get('/ad/mine', a); ok(r.body.assets.length === 3 && r.body.used > 0, 'my assets');
  console.log('assetdelivery: all ok'); process.exit(0);
});
