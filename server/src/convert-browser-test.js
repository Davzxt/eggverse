'use strict';
// Studio in a real browser against a real server: converts a Roblox place, brings its assets from a fake Roblox, plays it.
// Run with npm run test:browser. SHOTS=folder saves screenshots.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const http = require('node:http'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');
const PORT = '18095', FAKE = 18096, base = 'http://127.0.0.1:' + PORT;
Object.assign(process.env, { PORT, HOST: '127.0.0.1', SERVE_SITE: '1', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'eggconv-')), EGG_RBX_ASSETS: 'http://127.0.0.1:' + FAKE + '/v1/' });
function png(w, h, px) { // a real PNG, for textures
  const raw = Buffer.concat(Array.from({ length: h }, (_, y) => Buffer.concat([Buffer.from([0]), ...Array.from({ length: w }, (_, x) => Buffer.from(px(x, y)))])));
  const ch = (t, b) => { const d = Buffer.concat([Buffer.from(t), b]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(b.length); c.writeUInt32BE(zlib.crc32(d) >>> 0); return Buffer.concat([n, d, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]);
}
const wav = Buffer.alloc(44 + 800); wav.write('RIFF', 0); wav.writeUInt32LE(836, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(800, 40);
const pyramid = 'version 1.01\n4\n' + [[[-1, 0, -1], [0, 2, 0], [1, 0, -1]], [[1, 0, -1], [0, 2, 0], [1, 0, 1]], [[1, 0, 1], [0, 2, 0], [-1, 0, 1]], [[-1, 0, 1], [0, 2, 0], [-1, 0, -1]]].map((t) => t.map((p) => '[' + p + '][0,1,0][' + (p[1] ? .5 : 0) + ',' + (p[1] ? 1 : 0) + ',0]').join('')).join('');
const FILES = { 7001: png(32, 32, (x, y) => (x < 16 ? (y < 16 ? [220, 30, 30, 255] : [30, 200, 60, 255]) : (y < 16 ? [30, 80, 230, 255] : [250, 220, 40, 255]))), 7002: png(16, 16, (x, y) => ((x < 8) === (y < 8) ? [255, 255, 255, 255] : [20, 20, 20, 255])), 7003: Buffer.from(pyramid), 7004: wav };
http.createServer((q, r) => { const id = q.url.split('/').pop(); if (q.url.startsWith('/f/')) return r.end(FILES[id]); if (q.headers['x-api-key'] !== 'k1' || !FILES[id]) { r.writeHead(403); return r.end(); } r.end(JSON.stringify({ location: 'http://127.0.0.1:' + FAKE + '/f/' + id })); }).listen(FAKE, '127.0.0.1').unref();
const item = (c, n, p = '', ch = '') => `<Item class="${c}"><Properties><string name="Name">${n}</string>${p}</Properties>${ch}</Item>`;
const at = (x, y, z, a, b, c, col, more = '') => `<CoordinateFrame name="CFrame"><X>${x}</X><Y>${y}</Y><Z>${z}</Z><R00>1</R00><R11>1</R11><R22>1</R22></CoordinateFrame><Vector3 name="size"><X>${a}</X><Y>${b}</Y><Z>${c}</Z></Vector3><Color3uint8 name="Color3uint8">${col}</Color3uint8>${more}`;
const con = (n, id) => `<Content name="${n}"><url>rbxassetid://${id}</url></Content>`, mat = (m) => `<token name="Material">${m}</token>`, tok = (n, v) => `<token name="${n}">${v}</token>`;
const place = '<roblox version="4">' + item('Workspace', 'Workspace', '', item('SpawnLocation', 'Base', at(0, -1, 0, 60, 2, 60, 4954955, mat(1280))) +
  item('Part', 'Billboard', at(0, 6, -14, 10, 10, 1, 16777215), item('Decal', 'Picture', con('Texture', 7001) + tok('Face', 2))) +
  item('Part', 'Checks', at(-13, 5, -14, 10, 8, 1, 16777215), item('Texture', 'Tiles', con('Texture', 7002) + tok('Face', 2) + '<float name="StudsPerTileU">4</float><float name="StudsPerTileV">4</float>')) +
  item('Part', 'Wall', at(13, 5, -14, 10, 8, 1, 10506797, mat(848))) + item('Part', 'Crate', at(-8, 2, -6, 4, 4, 4, 12881992, mat(528))) +
  item('MeshPart', 'Pyramid', at(9, 3, -6, 6, 6, 6, 16776960, con('MeshId', 7003) + con('TextureID', 7001))) + item('Part', 'Lamp', at(0, 1, -6, 2, 2, 2, 65535, mat(288)), item('PointLight', 'Glow')) +
  item('Sound', 'Song', con('SoundId', 7004)) +
  item('Script', 'Main', `<ProtectedString name="Source">workspace.Song:Play() local d=Instance.new("Decal") d.Texture="rbxassetid://7001" d.Face=Enum.NormalId.Top d.Parent=workspace.Crate wait(0.2) workspace.Billboard.Picture.Transparency=0.5 print("made", d.Parent.Name, workspace.Billboard.Picture.Face)</ProtectedString>`) +
  // a slab that looks thin and lies on the pillar only by its real size, and a loose one on the ground that looks huge
  item('Part', 'Pillar', at(-20, 3, 4, 2, 6, 2, 8421504, tok('TopSurface', 3))) + item('Part', 'Slab', at(-17, 6.5, 4, 8, 1, 2, 255, '<bool name="Anchored">false</bool>' + tok('BottomSurface', 4)), item('BlockMesh', 'Mesh', '<Vector3 name="Scale"><X>1</X><Y>0.2</Y><Z>1</Z></Vector3>'))) +
  // a balloon like the classic ones: its script sets the grip column by column and changes the mesh, another one raises the arm
  item('StarterPack', 'StarterPack', '', item('Tool', 'Balloon', '', item('Part', 'Handle', at(0, 50, 0, 1, 1, 1, 16711680), item('SpecialMesh', 'Mesh', tok('MeshType', 5) + con('TextureId', 7001))) + item('Script', 'Hold', `<ProtectedString name="Source">local T = script.Parent
T.Equipped:connect(function() T.Handle.Mesh.MeshId = "http://www.roblox.com/asset/?id=7003" T.GripPos = Vector3.new(0,-1,0) T.GripForward = Vector3.new(0,1,0) T.GripRight = Vector3.new(0,0,-1) T.GripUp = Vector3.new(1,0,0)
  local b = T.Parent.Torso b["Right Shoulder"].Part1 = nil local w = Instance.new("Weld") w.Part0 = b w.Part1 = T.Parent["Right Arm"] w.C0 = CFrame.new(1.5, 1.5, 0) * CFrame.Angles(math.rad(180), 0, 0) w.Parent = b end)</ProtectedString>`))) +'</roblox>';
require('./server').on('listening', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  let code = 0, errs0 = () => '';
  try {
    const api = (p, b, t) => fetch(base + '/api' + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, t && { Authorization: 'Bearer ' + t }), body: JSON.stringify(b) }).then((r) => r.json());
    const token = (await api('/register', { name: 'HenMaker', password: 'supersecret1' })).token; assert(token);
    const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1200, height: 720 } }), errs = [];
    errs0 = () => errs.join(' | '); page.setDefaultTimeout(12000); page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept());
    const shot = async (n) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }); };
    await page.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.EGG_CONFIG={server:'" + base + "'}" }));
    await page.goto(base + '/studio.html');
    await page.evaluate((t) => { const p = window.EggStore.get(); p.token = t; p.guest = false; p.name = 'HenMaker'; window.EggStore.save && window.EggStore.save(); return window.EggStore.refresh && window.EggStore.refresh(); }, token);
    await page.click('#homeConv'); await shot('1-convert');
    await page.check('#rbxOk');
    await page.setInputFiles('#rbxImp', { name: 'MyPlace.rbxlx', mimeType: 'text/xml', buffer: Buffer.from(place) });
    await page.waitForSelector('#convOut:visible'); await shot('2-report');
    assert.match(await page.innerText('#convOut'), /2 pictures, 1 meshes, 1 sounds|pictures/); assert.match(await page.innerText('#convOut'), /Server scripts run once per room/);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-go=nest]')]);
    assert.equal(dl.suggestedFilename(), 'MyPlace.nest'); const nest = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); assert.equal(nest.format, 'eggverse-nest');
    await page.click('[data-go=assets]'); await page.waitForSelector('.arow'); assert.equal(await page.locator('.arow').count(), 4); await shot('3-assets');
    await page.fill('#adKey', 'k1'); await page.click('#adGo'); assert.match(await page.innerText('#adMsg'), /Tick the box/);
    await page.check('#adOk'); await page.click('#adGo'); await page.waitForFunction(() => /4 of 4 assets added in \d+ s/.test(document.getElementById('adMsg').textContent)); await shot('4-linked');
    assert.equal((await page.evaluate(() => JSON.stringify(window.EggUserNests.projects()))).includes('k1"'), false, 'the key is never saved');
    await page.click('#assets [data-close]'); await page.waitForTimeout(900);
    await page.locator('.xi', { hasText: 'Billboard' }).first().click(); await shot('5-studio');
    assert.equal(await page.locator('.xi.on').count(), 1);
    assert.equal(await page.inputValue('#props [data-k=name]'), 'Billboard');
    const id = await page.evaluate(async () => { await window.EggUserNests.flush(); return Object.keys(window.EggUserNests.projects().projects)[0]; });
    await page.goto(base + '/play.html?nest=local:' + id); await page.waitForSelector('#go:visible'); await page.click('#go'); await page.waitForTimeout(2500);
    const got = await page.evaluate(() => { const g = window.EggGame, p = g.engine.pictures; return { n: p.length, half: p.some((q) => q.b.name === 'Billboard' && Math.abs(q.alpha - .5) < .01), top: p.some((q) => q.b.name === 'Crate' && q.face === 1), mesh: (g.boxes.find((b) => b.name === 'Pyramid').v || {}).mesh, slab: g.boxes.filter((b) => b.name === 'Slab').map((b) => [b.y, b.h, b.v.s[1]])[0], mode: g.engine.mode }; });
    await shot('6-play');
    assert.deepEqual([got.n, got.half, got.top], [4, true, true]); assert.match(got.mesh, /^ad/); assert.deepEqual(got.slab.map((v) => Math.round(v * 100) / 100), [6, 1, .2], 'the slab stays on the pillar: ' + got.slab);
    await page.keyboard.press('1'); await page.waitForTimeout(1500); await shot('7-balloon');
    const bal = await page.evaluate(() => window.EggGame.held()); assert.match(bal.mesh, /^ad/); assert(bal.up[1] > .95, 'the balloon points up: ' + bal.up); assert(bal.pic, 'and has its picture');
    assert.deepEqual(errs, []); console.log('Convert, bring assets, edit and play passed (' + got.mode + ')');
  } catch (e) { console.error(e); console.error(errs0(), await browser.contexts()[0].pages()[0].innerText('#rbxMsg').catch(() => '')); code = 1; } finally { await browser.close(); process.exit(code); }
});
