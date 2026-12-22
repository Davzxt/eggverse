'use strict';
// Asset Delivery and client games check: node src/assetdelivery-test.js
const os = require('os'), path = require('path'), fs = require('fs');
process.env.PORT = process.env.PORT || '18084';
process.env.HOST = '127.0.0.1';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eggad-'));
// a fake Roblox: the API gives an address, the address gives the file
const http = require('http');
const rbx = http.createServer((req, res) => {
  const id = req.url.split('/').pop();
  if (req.url.startsWith('/hop/')) { res.writeHead(302, { location: '../file/' + id }); return res.end(); }
  if (req.url.startsWith('/file/')) { if (req.headers['x-api-key']) { res.writeHead(500); return res.end(); } return res.end(FILES[id]); }
  if (req.headers['x-api-key'] !== 'goodkey') { res.writeHead(401); return res.end(); }
  if (id === '901') return res.end(JSON.stringify({ locations: [{ location: 'http://127.0.0.1:18099/hop/501' }] }));
  if (id === '900') return res.end(JSON.stringify({ location: 'http://example.com/evil' }));
  if (!FILES[id]) { res.writeHead(404); return res.end(); }
  res.end(JSON.stringify({ location: 'http://127.0.0.1:18099/file/' + id }));
}).listen(18099, '127.0.0.1');
process.env.EGG_RBX_ASSETS = 'http://127.0.0.1:18099/v1/';
process.env.EGG_ROBLOX_KEY = 'goodkey'; process.env.EGG_CACHE_MB = '0.05';
const FILES = {};
const server = require('./server');
const base = 'http://127.0.0.1:' + process.env.PORT;
const H = (tok) => Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {});
const post = (p, b, tok) => fetch(base + '/api' + p, { method: 'POST', headers: H(tok), body: JSON.stringify(b) }).then(async (r) => ({ status: r.status, body: await r.json() }));
const get = (p, tok) => fetch(base + '/api' + p, { headers: H(tok) }).then(async (r) => ({ status: r.status, body: await r.json() }));
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok -', m); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const OBJ = Buffer.from('# cube\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');
function meshV2() { // one triangle
  const h = Buffer.alloc(12); h.writeUInt16LE(12, 0); h[2] = 36; h[3] = 12; h.writeUInt32LE(3, 4); h.writeUInt32LE(1, 8);
  const v = Buffer.alloc(108); [[0, 0, 0], [2, 0, 0], [0, 4, 0]].forEach((p, i) => { p.forEach((x, k) => v.writeFloatLE(x, i * 36 + k * 4)); v.writeFloatLE(0.25, i * 36 + 24); v.writeFloatLE(0.75, i * 36 + 28); });
  const f = Buffer.alloc(12); f.writeUInt32LE(1, 4); f.writeUInt32LE(2, 8);
  return Buffer.concat([Buffer.from('version 2.00\n'), h, v, f]);
}
Object.assign(FILES, { 501: PNG, 502: Buffer.from('<roblox version="4"><Item class="Decal"><Content name="Texture"><url>http://www.roblox.com/asset/?id=501</url></Content></Item></roblox>'), 503: meshV2(), 504: Buffer.from('<roblox!animation'), 505: Buffer.concat([PNG, Buffer.alloc(90000, 7)]) });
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
  // assets of a converted game, through Roblox's asset delivery
  const rb = (id, kind, tok, k) => post('/ad/roblox', { id: String(id), kind, key: k, mine: true }, tok);
  r = await rb(501, 'image', a, 'badkey'); ok(r.status === 400 && /key/.test(r.body.error), 'Roblox refuses a bad key');
  r = await rb(501, 'image', a); ok(r.status === 400, 'the server key is not for everyone');
  r = await post('/ad/roblox', { id: '501', kind: 'image', key: 'goodkey' }, a); ok(r.status === 400, 'needs the creator\'s word');
  r = await rb(502, 'image', a, 'goodkey'); ok(r.status === 200 && r.body.asset.status === 'pending', 'a decal brings its picture, for review');
  const dec = r.body.asset.id; r = await rb(502, 'image', a, 'goodkey'); ok(r.body.asset.id === dec, 'the same asset is not downloaded twice');
  r = await rb(503, 'mesh', a, 'goodkey'); ok(r.status === 200, 'mesh file'); f = await (await fetch(base + '/asset/?id=' + r.body.asset.id)).text(); ok(f.includes('v 0 4 0') && f.includes('vt 0.25 0.25') && f.includes('f 1/1 2/2 3/3'), 'mesh becomes .obj');
  r = await rb(504, 'animation', a, 'goodkey'); ok(r.body.file && !r.body.asset, 'animations go to the converter');
  r = await rb(901, 'image', a, 'goodkey'); ok(r.status === 200, 'redirects of the file are followed'); const extra = r.body.asset.id; await post('/ad/delete', { id: extra }, a);
  r = await rb(900, 'image', a, 'goodkey'); ok(r.status === 400 && /unknown address/.test(r.body.error), 'only Roblox addresses are followed');
  if (owner) { r = await rb(501, 'image', owner); ok(r.status === 200, 'the owner can use the server key'); }
  if (owner) { // remote assets: the server keeps a note and a small cache, and asks Roblox again when the file is gone
    const cdn = path.join(process.env.DATA_DIR, 'cdn'), n0 = fs.readdirSync(cdn).length;
    r = await rb(505, 'image', owner); ok(r.status === 200, 'remote asset'); const rid = r.body.asset.id;
    ok((await get('/ad/mine?all=1', owner)).body.used === 0, 'a remote asset takes no space');
    const big = async () => { const q = await fetch(base + '/asset/?id=' + rid); return [q.status, (await q.arrayBuffer()).byteLength]; };
    ok((await big())[1] === FILES[505].length, 'served from the cache');
    await get('/ad/rbxkey', owner); ok(fs.readdirSync(cdn).length === n0, 'the cache stays under its limit');
    ok((await big())[1] === FILES[505].length, 'asked from Roblox again');
    await get('/ad/rbxkey', owner); const was = FILES[505]; FILES[505] = PNG; ok((await big())[0] === 502, 'a changed file is not served'); FILES[505] = was;
    ok((await post('/ad/rbxkey', { key: 'x' }, a)).status === 403, 'only the owner keeps a key'); ok((await post('/ad/rbxkey', { key: '_|WARNING:-x' }, owner)).status === 400, 'cookies are refused');
  }
  r = await get('/ad/mine', a); ok(r.body.assets.length === 3, 'converted game assets stay out of the library');
  r = await get('/ad/mine?all=1', a); ok(r.body.assets.length === 5, 'Studio still sees them');
  const mk = (x) => ({ parts: [{ name: 'P', x: 0, y: 0, z: 0, w: 4, h: 4, d: 4, c: '#ffffff', k: 1, mt: 6 }], scripts: [], settings: {}, tree: [{ c: 'Workspace', n: 'Workspace', p: -1 }, { c: 'Part', n: 'P', p: 0, k: 1 }, { c: 'Decal', n: 'D', p: 1, a: { pic: 'rbxassetid://502', face: 5, al: 0.5 } }], assets: x });
  r = await post('/nests/publish', { title: 'Sign Wall', desc: 'signs', tag: 'Build', data: mk({ 'rbxassetid://502': dec, 'http://bad': 1 }) }, a); ok(r.status === 200, 'publish with assets');
  r = await get('/nest?id=' + r.body.nest.id, b); const nd = r.body.nest.data; ok(nd.assets['rbxassetid://502'] === dec && !nd.assets['http://bad'] && nd.tree[2].a.pic === 'rbxassetid://502' && nd.tree[2].a.al === 0.5 && nd.parts[0].mt === 6, 'links, decals and materials are kept');
  const un = mk({}); un.parts[0].shape = 'mesh'; un.parts[0].mesh = 'mesh_u12abcdefg'; un.meshes = { mesh_u12abcdefg: { p: [0, 0, 0, .5, 0, 0, 0, .5, 0], i: [0, 1, 2] } }; r = await post('/nests/publish', { title: 'Union Hall', desc: 'x', tag: 'Build', data: un }, a); ok(r.status === 200, 'a game with unions can be published');
  console.log('assetdelivery: all ok'); process.exit(0);
});
