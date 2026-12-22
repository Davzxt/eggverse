'use strict';
// 120 files from a fake Roblox that answers as slowly as the real one (0.25 s for each of its two answers), in the batches
// Studio sends. One is refused, one is asked again after "slow down".
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const PORT = '18197', FAKE = 18198, base = 'http://127.0.0.1:' + PORT + '/api';
Object.assign(process.env, { PORT, HOST: '127.0.0.1', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'eggspd-')), EGG_RBX_ASSETS: 'http://127.0.0.1:' + FAKE + '/v1/' });
let now = 0, most = 0, slowed = 0;
http.createServer((q, r) => { now++; most = Math.max(most, now); const id = q.url.split('/').pop(); setTimeout(() => { now--; if (q.url.startsWith('/f/')) return r.end(`v 0 0 ${id}\nv 1 0 0\nv 0 1 0\nf 1 2 3\n`); if (id === '532219999') { r.writeHead(403); return r.end(); } if (id === '532219950' && !slowed++) { r.writeHead(429); return r.end(); } r.end(JSON.stringify({ location: 'http://127.0.0.1:' + FAKE + '/f/' + id })); }, 250); }).listen(FAKE, '127.0.0.1').unref();
require('./server').on('listening', async () => {
  try {
    const api = async (p, b, t) => { const r = await fetch(base + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, t && { Authorization: 'Bearer ' + t }), body: JSON.stringify(b) }); return Object.assign(await r.json(), { status: r.status }); };
    const token = (await api('/register', { name: 'HenMaker', password: 'supersecret1' })).token, ids = Array.from({ length: 120 }, (_, i) => String(532219880 + i)), got = {}, from = Date.now();
    const line = ids.slice(); const work = async () => { while (line.length) { const l = line.splice(0, 12), a = await api('/ad/roblox-many', { items: l.map((id) => ({ id, kind: 'mesh' })), key: 'k1', mine: true }, token); assert.equal(a.status, 200); a.items.forEach((x, i) => { assert.equal(x.id, l[i]); if (x.code === 429) line.push(x.id); else got[x.id] = x; }); } };
    await Promise.all([work(), work(), work()]); const secs = (Date.now() - from) / 1000, ok = Object.values(got).filter((x) => x.asset).length;
    assert.equal(ok, 119); assert.match(got['532219999'].error, /did not let this key/); assert(most <= 10, 'never more than 10 requests at once: ' + most); assert(secs < 12, 'took ' + secs);
    const again = await api('/ad/roblox-many', { items: [{ id: ids[0], kind: 'mesh' }], key: 'k1', mine: true }, token); assert.equal(again.items[0].asset.id, got[ids[0]].asset.id, 'the same file is not brought twice');
    assert.equal((await api('/ad/roblox-many', { items: [{ id: ids[0], kind: 'mesh' }], key: 'k1', mine: true })).status, 401);
    console.log('Import speed passed: 120 files in ' + secs.toFixed(1) + ' s'); process.exit(0);
  } catch (e) { console.error(e); process.exit(1); }
});
