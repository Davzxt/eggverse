'use strict';
// A converted Roblox game with two real browsers in one room, against a real server: joints, effects, GUIs on parts, saved
// data, the shop, and the host leaving. Part of npm run test:browser. SHOTS=folder saves screenshots.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const PORT = '18097', base = 'http://127.0.0.1:' + PORT;
Object.assign(process.env, { PORT, HOST: '127.0.0.1', SERVE_SITE: '1', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'eggsync-')) });
global.window = global; global.DOMParser = require('@xmldom/xmldom').DOMParser; require('../../site/js/csg.js'); const { convert } = require('../../site/js/rbx-import.js'); delete global.window;
let refs = 0;
const item = (c, n, p = '', ch = '', id = 'R' + ++refs) => `<Item class="${c}" referent="${id}"><Properties><string name="Name">${n}</string>${p}</Properties>${ch}</Item>`;
const cf = (n, x, y, z) => `<CoordinateFrame name="${n}"><X>${x}</X><Y>${y}</Y><Z>${z}</Z><R00>1</R00><R11>1</R11><R22>1</R22></CoordinateFrame>`;
const at = (x, y, z, a, b, c, col, more = '') => cf('CFrame', x, y, z) + `<Vector3 name="size"><X>${a}</X><Y>${b}</Y><Z>${c}</Z></Vector3><Color3uint8 name="Color3uint8">${col}</Color3uint8>${more}`;
const tok = (n, v) => `<token name="${n}">${v}</token>`, fl = (n, v) => `<float name="${n}">${v}</float>`, bo = (n, v) => `<bool name="${n}">${v}</bool>`, ref = (n, v) => `<Ref name="${n}">${v}</Ref>`, col = (n, r, g, b) => `<Color3 name="${n}"><R>${r}</R><G>${g}</G><B>${b}</B></Color3>`, ud = (n, a, b, c, d) => `<UDim2 name="${n}"><XS>${a}</XS><XO>${b}</XO><YS>${c}</YS><YO>${d}</YO></UDim2>`, src = (s) => `<ProtectedString name="Source"><![CDATA[${s}]]></ProtectedString>`;
const text = (t, more) => `<string name="Text">${t}</string>` + ud('Size', 1, 0, 1, 0) + bo('TextScaled', true) + col('TextColor3', 1, 1, 1) + col('BackgroundColor3', .1, .2, .5) + (more || '');
const loose = bo('Anchored', false), fixed = bo('Anchored', true);
const MAIN = `
local Players, MPS = game:GetService("Players"), game:GetService("MarketplaceService")
local store = game:GetService("DataStoreService"):GetDataStore("wins")
local function setup(p)
  local s = Instance.new("Folder") s.Name = "leaderstats" local c = Instance.new("IntValue") c.Name = "Wins" c.Parent = s s.Parent = p
  c.Value = (store:GetAsync(p.Name) or 0)
end
Players.PlayerAdded:Connect(setup)
workspace.Screen.Gui.Button.MouseButton1Click:Connect(function(p)
  p.leaderstats.Wins.Value = p.leaderstats.Wins.Value + 1 store:SetAsync(p.Name, p.leaderstats.Wins.Value)
  workspace.Screen.Gui.Button.Text = p.Name .. " " .. p.leaderstats.Wins.Value
end)
MPS.ProcessReceipt = function(r) for _, p in ipairs(Players:GetPlayers()) do if p.UserId == r.PlayerId then p.leaderstats.Wins.Value = p.leaderstats.Wins.Value + 100 return Enum.ProductPurchaseDecision.PurchaseGranted end end return Enum.ProductPurchaseDecision.NotProcessedYet end
game.ReplicatedStorage.Buy.OnServerEvent:Connect(function(p, id) MPS:PromptProductPurchase(p, id) end)`;
const place = '<roblox version="4">' + item('Workspace', 'Workspace', '', item('SpawnLocation', 'Base', at(0, -1, 0, 80, 2, 80, 4954955, tok('Material', 1280) + fixed)) +
  item('Part', 'Screen', at(0, 6, -16, 12, 8, 1, 3355443, fixed), item('SurfaceGui', 'Gui', tok('Face', 2) + `<Vector2 name="CanvasSize"><X>600</X><Y>400</Y></Vector2>`, item('TextButton', 'Button', text('Click me')))) +
  item('Part', 'Lamp', at(-10, 1, -10, 2, 2, 2, 16776960, fixed), item('PointLight', 'Light', col('Color', 1, .6, .1) + fl('Range', 16) + fl('Brightness', 3)) + item('BillboardGui', 'Label', ud('Size', 6, 0, 1.5, 0) + `<Vector3 name="StudsOffset"><X>0</X><Y>5</Y><Z>0</Z></Vector3>`, item('TextLabel', 'T', text('Camp fire'))) + item('Fire', 'Fire', fl('size_xml', 6) + fl('heat_xml', 9))) +
  item('Part', 'Magic', at(10, 1, -10, 2, 2, 2, 10066431, fixed), item('ParticleEmitter', 'P', `<ColorSequence name="Color">0 0.2 1 1 0 1 1 0.2 1 0</ColorSequence><NumberSequence name="Size">0 1 0 1 0.2 0</NumberSequence><NumberSequence name="Transparency">0 0 0 1 1 0</NumberSequence><NumberRange name="Lifetime">1 2</NumberRange><NumberRange name="Speed">4 6</NumberRange>` + fl('Rate', 30) + `<Vector2 name="SpreadAngle"><X>25</X><Y>25</Y></Vector2>`) + item('Attachment', 'A1', cf('CFrame', 0, 6, 0), '', 'ATT1')) +
  item('Part', 'Post', at(18, 7, -14, 1, 16, 1, 6710886, fixed), item('Attachment', 'A0', cf('CFrame', 0, 7, 0), '', 'ATT0') + item('Beam', 'Beam', ref('Attachment0', 'ATT0') + ref('Attachment1', 'ATT1') + fl('Width0', .6) + fl('Width1', .6) + fl('CurveSize0', 0) + `<ColorSequence name="Color">0 0 1 0.4 0 1 1 1 0 0</ColorSequence><NumberSequence name="Transparency">0 0.1 0 1 0.1 0</NumberSequence>`)) +
  item('Part', 'Hub', at(-18, 8, -14, 2, 2, 2, 6710886, fixed), item('Attachment', 'H0', cf('CFrame', 0, 0, 1.5), '', 'HA'), 'HUB') + item('Part', 'Blade', at(-18, 8, -12.5, 1, 12, 1, 16711680, loose), item('Attachment', 'H1', `<CoordinateFrame name="CFrame"><X>0</X><Y>0</Y><Z>0</Z><R00>0</R00><R01>-1</R01><R02>0</R02><R10>0</R10><R11>0</R11><R12>-1</R12><R20>1</R20><R21>0</R21><R22>0</R22></CoordinateFrame>`, '', 'HB') + item('HingeConstraint', 'Motor', ref('Attachment0', 'HA') + ref('Attachment1', 'HB') + tok('ActuatorType', 1) + fl('AngularVelocity', 3) + fl('MotorMaxTorque', 1000000))) +
  item('Part', 'Crate', at(5, 12, -8, 3, 3, 3, 12881992, loose + tok('Material', 528)))) +
  item('ReplicatedStorage', 'ReplicatedStorage', '', item('RemoteEvent', 'Buy')) + item('ServerScriptService', 'ServerScriptService', '', item('Script', 'Main', src(MAIN))) + item('Lighting', 'Lighting', `<string name="TimeOfDay">20:00:00</string>`) + '</roblox>';
const conv = convert(Buffer.from(place), 'Room.rbxlx'); conv.data.settings.shop = [{ kind: 'product', id: '777', name: 'Hundred', price: 20 }];
// the hinge's attachment 0 turns like attachment 1, so that both axes look the same way
const HA = conv.data.tree.find((n) => n.n === 'H0'), HB = conv.data.tree.find((n) => n.n === 'H1'); HA.a.px.CFrame = HA.a.px.CFrame.slice(0, 4).concat(HB.a.px.CFrame.slice(4));
require('./server').on('listening', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); let code = 0;
  try {
    const api = async (p, b, t) => { const r = await fetch(base + '/api' + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, t && { Authorization: 'Bearer ' + t }), body: JSON.stringify(b) }); const j = await r.json(); if (!r.ok) throw new Error(p + ': ' + j.error); return j; };
    const tok1 = (await api('/register', { name: 'HenOne', password: 'supersecret1' })).token, tok2 = (await api('/register', { name: 'HenTwo', password: 'supersecret1' })).token;
    const id = (await api('/nests/publish', { title: 'Night Camp', desc: 'test', tag: 'Build', data: conv.data }, tok1)).nest.id, errs = []; global.errs = errs;
    async function open(token, name) {
      const page = await (await browser.newContext({ viewport: { width: 1000, height: 620 }, serviceWorkers: 'block' })).newPage(); page.setDefaultTimeout(15000); if (process.env.DEBUG) page.on('console', (m) => console.log(name, m.text().slice(0, 300))); page.on('pageerror', (e) => errs.push(name + ': ' + e.message));
      await page.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.EGG_CONFIG={server:'" + base + "'}" }));
      await page.goto(base + '/about.html'); await page.evaluate(([t, n]) => { const q = window.EggStore.get(); q.token = t; q.guest = false; q.name = n; localStorage.setItem('eggverse_profile_v2', JSON.stringify(q)); }, [token, name]);
      await page.goto(base + '/play.html?nest=u-' + id); await page.waitForSelector('#go:visible'); await page.click('#go'); return page;
    }
    const A = await open(tok1, 'HenOne'); await A.waitForTimeout(1500); const B = await open(tok2, 'HenTwo'); 
    for (const p of [A, B]) await p.waitForFunction(() => { const b = window.EggGame.boxes.find((x) => x.name === 'Crate'); return b && Math.abs(b.y) < .05; });
    await B.waitForTimeout(500);
    const look = (p) => p.evaluate(() => { const g = window.EggGame, f = (n) => g.boxes.find((b) => b.name === n), q = (b) => [b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2]; return { me: g.me() && g.me().name, crate: q(f('Crate')), blade: q(f('Blade')), r: f('Blade').r, lamps: g.engine.lamps.length, quads: g.engine.sprites.reduce((n, s) => n + s.n, 0), label: getComputedStyle(document.querySelector('#gui3 .bbg') || document.body).display, screens: g.engine.pictures.filter((x) => x.cv).length, list: document.getElementById('plist').innerText, mode: g.engine.mode }; });
    const shot = async (p, n) => { if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }); };
    let a = await look(A), b = await look(B); await shot(A, 'room-host'); await shot(B, 'room-guest');
    assert.equal(a.me, 'HenOne'); assert.equal(b.me, 'HenTwo');
    for (const s of [a, b]) { assert(Math.abs(s.crate[1] - 1.5) < .1, 'the crate fell to the floor: ' + s.crate); assert(s.r && Math.hypot(s.blade[0] + 18, s.blade[1] - 8) < .3, 'the blade turns on its hinge: ' + s.blade); assert.equal(s.screens, 1); if (s.mode === 'webgl') { assert.equal(s.lamps, 1); assert(s.quads > 20, 'fire, particles and the beam: ' + s.quads); } }
    // the second player clicks the button on the part: the host's script counts it and saves it
    const point = await B.evaluate(() => { const g = window.EggGame, b = g.boxes.find((x) => x.name === 'Screen'), c = window.ShellEngine.M.xf(g.engine.getVP(), [b.x + b.w / 2, b.y + b.h / 2, b.z + b.d]); const r = document.querySelector('canvas').getBoundingClientRect(); return [r.left + (c[0] * .5 + .5) * r.width, r.top + (-c[1] * .5 + .5) * r.height]; });
    await B.mouse.click(point[0], point[1]); for (const p of [A, B]) await p.waitForFunction(() => /HenTwo\s*1\b/.test(document.getElementById('plist').innerText));
    a = await look(A); b = await look(B); assert.match(a.list, /HenTwo\s*1\b/); assert.match(b.list, /HenTwo\s*1\b/); assert.match(b.list, /HenOne\s*0\b/);
    // the shop: a product paid with Crumbs, given by the game's script on the host
    const before = await B.evaluate(() => window.EggStore.get().crumbs); await B.evaluate(() => window.EggLua.run('game.ReplicatedStorage.Buy:FireServer(777)', 'check', '', true)); await B.waitForSelector('#ask button'); await shot(B, 'room-shop'); await B.click('#ask button'); await A.waitForFunction(() => /HenTwo\s*101\b/.test(document.getElementById('plist').innerText));
    assert.equal(await B.evaluate(() => window.EggStore.get().crumbs), before - 20); assert.match((await look(A)).list, /HenTwo\s*101\b/);
    // the host leaves: the second browser takes over, and the saved wins come back
    await A.context().close(); await B.waitForFunction(() => { const b = window.EggGame.boxes.find((x) => x.name === 'Crate'); return /HenTwo\s*1\b/.test(document.getElementById('plist').innerText) && Math.abs(b.y) < .05; }); await shot(B, 'room-new-host'); b = await look(B); assert.match(b.list, /HenTwo\s*1\b/); assert(!/HenOne/.test(b.list)); assert(Math.abs(b.crate[1] - 1.5) < .1);
    assert.deepEqual(errs, []); console.log('Two browsers in one room passed (' + b.mode + ')');
  } catch (e) { console.error(e, global.errs); code = 1; } finally { await browser.close(); process.exit(code); }
});
