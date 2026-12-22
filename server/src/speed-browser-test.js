'use strict';
// A big, busy imported game in a real browser, with the same security headers the site has on Vercel: the scripts must run on
// WebAssembly, answer quickly, and leave the page fluid. Part of npm run test:browser. SHOTS=folder saves a screenshot.
const { chromium } = require('playwright-core'), assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const SITE = path.join(__dirname, '../../site'), PORT = 18098, base = 'http://127.0.0.1:' + PORT;
const H = {}; JSON.parse(fs.readFileSync(path.join(__dirname, '../../vercel.json'), 'utf8')).headers.filter((h) => h.source === '/(.*)').forEach((h) => h.headers.forEach((x) => { H[x.key] = x.value.replace('; upgrade-insecure-requests', ''); })); delete H['Strict-Transport-Security'];
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
http.createServer((q, r) => { let f = path.join(SITE, path.normalize(new URL(q.url, base).pathname)); if (f.endsWith('/')) f += 'index.html'; if (/js\/config\.js$/.test(f)) { r.writeHead(200, { ...H, 'Content-Type': T['.js'] }); return r.end("window.EGG_CONFIG={server:''}"); } fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { ...H, 'Content-Type': T[path.extname(f)] || 'text/plain' }); r.end(e ? '' : b); }); }).listen(PORT, '127.0.0.1');
const parts = [], tree = [{ c: 'Workspace', n: 'Workspace', p: -1 }], scripts = [];
const add = (n, p, o) => { const k = tree.length; tree.push({ c: 'Part', n, p, k }); parts.push(Object.assign({ name: n, k, c: '#888888', smooth: 1 }, o)); return k; };
add('Base', 0, { x: -400, y: -2, z: -400, w: 800, h: 2, d: 800, spawn: 1, c: '#4b974b' });
for (let m = 0; m < 250; m++) { const mi = tree.length; tree.push({ c: 'Model', n: 'Shop' + m, p: 0 }); for (let i = 0; i < 40; i++) add('P' + i, mi, { x: (m % 16) * 26 - 200 + (i % 5) * 3, y: Math.floor(i / 10) * 3, z: Math.floor(m / 16) * 26 - 200 + (i % 10) * 2, w: 2.6, h: 2.6, d: 1.6 }); if (m < 120) { scripts.push({ name: 'Loop' + m, cls: 'Script', node: tree.length, source: 'while true do wait(0.1) script.Parent.P5.BrickColor = BrickColor.Random() end' }); tree.push({ c: 'Script', n: 'Loop' + m, p: mi }); } }
const sss = tree.length; tree.push({ c: 'ServerScriptService', n: 'ServerScriptService', p: -1 }); scripts.push({ name: 'Main', cls: 'Script', node: sss + 1, source: `
local n = 0 for i = 1, 12 do for _, d in pairs(workspace:GetDescendants()) do if d:IsA("BasePart") and d.Name == "P3" then n = n + d.Size.X end end end
for _, m in pairs(workspace:GetChildren()) do if m:FindFirstChild("P9") then for i = 10, 30 do m["P" .. i].BrickColor = BrickColor.new("Bright blue") end end end
workspace.Base.BrickColor = BrickColor.new("Bright blue")
game:GetService("UserInputService").InputBegan:Connect(function(k) if k.KeyCode == "K" then workspace.Shop0.P0.BrickColor = BrickColor.new("Bright red") end end)` }); tree.push({ c: 'Script', n: 'Main', p: sss });
tree.push({ c: 'StarterGui', n: 'StarterGui', p: -1 }); const sg = tree.length; tree.push({ c: 'ScreenGui', n: 'G', p: sg - 1 }); tree.push({ c: 'TextLabel', n: 'L', p: sg, a: { gui: { Text: 'Manage', ZIndex: 2, Size: [0, 160, 0, 40], Position: [0, 20, 0, 300], BackgroundTransparency: 1, TextColor3: '#ff0000', TextSize: 24 } } }); tree.push({ c: 'Frame', n: 'Back', p: sg + 1, a: { gui: { ZIndex: 1, Size: [1, 0, 1, 0], BackgroundColor3: '#ffffff' } } });
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); let code = 0; const errs = [], logs = [];
  try {
    const page = await browser.newPage({ viewport: { width: 240, height: 150 }, serviceWorkers: 'block' }); page.setDefaultTimeout(25000); page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (/Lua|Security/.test(m.text())) logs.push(m.text().slice(0, 300)); });
    await page.goto(base + '/studio.html'); await page.evaluate(async (d) => { const s = window.EggUserNests.projects(); s.projects.big = { id: 'big', title: 'Big', data: d, updated: Date.now() }; window.EggUserNests.saveProjects(s); await window.EggUserNests.flush(); }, { parts, tree, scripts, settings: { sky: 'day', maxPlayers: 12, tools: [] }, anims: [] });
    const t0 = Date.now(); await page.goto(base + '/play.html?nest=local:big'); await page.waitForSelector('#go:visible'); const load = Date.now() - t0; await page.evaluate(() => document.getElementById('go').click());
    await page.waitForFunction(() => window.EggGame.boxes.some((b) => b.name === "Base" && b.hexc === "#0d69ac")); const ready = Date.now() - t0; await page.waitForTimeout(7000);
    const wait = await page.evaluate(async () => { const b = window.EggGame.boxes.find((x) => x.name === 'P0'), was = b.hexc, t = performance.now(); window.EggLua.key('K', true); while (b.hexc === was && performance.now() - t < 5000) await new Promise((ok) => setTimeout(ok, 4)); return performance.now() - t; });
    const z = await page.evaluate(() => { const e = document.querySelector('#gui .g-TextLabel'); return [+e.style.zIndex > +document.querySelector('#gui .g-Frame').style.zIndex]; });
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'big.png') });
    const drawn = await page.evaluate(() => window.EggGame.boxes.filter((b) => b.dynamic).length);
    assert.deepEqual(errs, []); assert.deepEqual(logs, []); assert(wait < 400, 'a key press took ' + wait + ' ms'); assert.deepEqual(z, [true], 'a text with a higher ZIndex is over the frame inside it'); assert(drawn < 400, drawn + ' parts are still drawn one by one');
    console.log('Big game passed: ' + parts.length + ' parts, ' + scripts.length + ' scripts, loaded in ' + load + ' ms, scripts ready at ' + ready + ' ms, a key answered in ' + Math.round(wait) + ' ms, ' + drawn + ' parts drawn alone');
  } catch (e) { console.error(e, errs, logs); code = 1; } finally { await browser.close(); process.exit(code); }
})();
