'use strict';
// Run with npm run test:browser. Override CHROMIUM_PATH if Chromium is elsewhere.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '../../site');
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.json': 'application/json',
};
const server = http.createServer(async (req, res) => {
  try {
    const file = path.join(root, new URL(req.url, 'http://localhost').pathname);
    if (!file.startsWith(root + path.sep)) throw Error('Invalid path');
    const body =
      file === path.join(root, 'js/config.js') ? "window.EGG_CONFIG={server:''}" : await fs.readFile(file);
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--disable-webgl'],
  });
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    for (const mobile of [false, true]) {
      const page = await browser.newPage({
        serviceWorkers: 'block',
        hasTouch: mobile,
        viewport: mobile ? { width: 740, height: 360 } : { width: 1024, height: 640 },
      });
      const errs = [];
      page.on('pageerror', (e) => {
        errs.push(e.message);
        console.log(e.stack?.slice(0, 220));
      });
      page.setDefaultTimeout(8500);
      await page.goto(base + '/play.html?nest=egg-town&classic=1');
      await page.click('#go');
      // Start near the counter without relying on frame rate or walking time.
      await page.evaluate(() => {
        window.EggGame.me().p = [5, 1.5, -5];
      });
      await page.waitForSelector('#prompt:visible');
      if (mobile) await page.tap('#prompt');
      else await page.keyboard.press('e');
      await page.waitForSelector('#market[open]');
      const button = page.locator('#marketItems button').filter({ hasText: 'Buy' }).first();
      const cost = Number((await button.innerText()).split('·')[1]);
      const start = parseInt(await page.innerText('#marketBalance'));
      await button.click();
      assert.equal(parseInt(await page.innerText('#marketBalance')), start);
      await page.getByRole('button', { name: /Confirm/ }).click();
      await page.waitForSelector('#marketItems button:text("Remove")');
      assert.equal(parseInt(await page.innerText('#marketBalance')), start - cost);
      await page.click('#market header button');
      assert.equal(await page.locator('#market').isVisible(), false);
      assert.deepEqual(errs, []);
      console.log('Yolkton', mobile ? 'touch' : 'desktop', 'passed');
      await page.close();
    }
    const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 960, height: 600 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(base + '/studio.html');
    await page.evaluate(async () => {
      const item = (c, n, p = '', ch = '') =>
        '<Item class="' +
        c +
        '"><Properties><string name="Name">' +
        n +
        '</string>' +
        p +
        '</Properties>' +
        ch +
        '</Item>';
      const size = (x, y) =>
        '<UDim2 name="Size"><XS>0</XS><XO>' + x + '</XO><YS>0</YS><YO>' + y + '</YO></UDim2>';
      const pad = item(
        'SpawnLocation',
        'Pad',
        '<CoordinateFrame name="CFrame"><R00>1</R00><R11>1</R11><R22>1</R22></CoordinateFrame><Vector3 name="size"><X>12</X><Y>1</Y><Z>12</Z></Vector3>',
        item(
          'ProximityPrompt',
          'Bell',
          '<token name="KeyboardKeyCode">102</token><float name="HoldDuration">0.4</float>',
        ),
      );
      const script = item(
        'LocalScript',
        'Ring',
        '<ProtectedString name="Source">local label=script.Parent.Panel.First workspace.Pad.Bell.Triggered:Connect(function() label.Text="Done" end)</ProtectedString>',
      );
      const panel = item(
        'CanvasGroup',
        'Panel',
        size(240, 100),
        item(
          'UIGridLayout',
          'Grid',
          '<UDim2 name="CellSize"><XS>0</XS><XO>100</XO><YS>0</YS><YO>32</YO></UDim2><token name="FillDirection">0</token>',
        ) +
          item('TextLabel', 'First', '<string name="Text">Ready</string>') +
          item('TextLabel', 'Second', '<string name="Text">Next</string>'),
      );
      const xml =
        '<roblox version="4">' +
        item('Workspace', 'Workspace', '', pad) +
        item('StarterGui', 'StarterGui', '', item('ScreenGui', 'Screen', '', panel + script)) +
        '</roblox>';
      let data = EggRbx.convert(new TextEncoder().encode(xml), 'Test.rbxlx').data;
      await EggUserNests.ready();
      const db = EggUserNests.projects();
      db.projects.check = { id: 'check', title: 'Test', data };
      EggUserNests.saveProjects(db);
      await EggUserNests.flush();
    });
    await page.goto(base + '/play.html?nest=local:check&classic=1');
    await page.waitForSelector('#go:visible');
    assert.equal(await page.textContent('#loadMsg'), 'Ready');
    assert.equal(await page.locator('#gui .g-TextLabel').count(), 2);
    await page.click('#go');
    assert.equal(await page.locator('#loading').count(), 0);
    await page.waitForSelector('#prompt:visible');
    const bounds = await page
      .locator('#gui .g-TextLabel')
      .evaluateAll((els) => els.map((e) => [e.offsetLeft, e.offsetWidth]));
    assert.equal(bounds[0][1], 100);
    assert(bounds[1][0] > bounds[0][0]);
    await page.keyboard.press('f');
    await page.waitForTimeout(500);
    assert((await page.locator('#gui').innerText()).includes('Ready'));
    await page.keyboard.down('f');
    await page.waitForTimeout(700);
    await page.keyboard.up('f');
    await page.locator('#gui').getByText('Done').waitFor();
    assert.deepEqual(errors, []);
    console.log('Studio to player, grid, short tap, long press passed');
    await page.route('**/js/lua-worker.js', (route) => route.fulfill({
      contentType: 'text/javascript',
      body: "self.onmessage = () => self.postMessage({ t: 'initialized', error: 'Test failure' });",
    }));
    await page.reload();
    await page.waitForSelector('#loadRetry:visible');
    assert.match(await page.textContent('#loadMsg'), /Test failure/);
    assert.equal(await page.locator('#go').isVisible(), false);
    assert.deepEqual(errors, []);
    console.log('Worker failure keeps Play locked and provides retry');
  } finally {
    await browser.close();
  }
}
server.listen(0, '127.0.0.1', () => {
  run()
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => server.close());
});
