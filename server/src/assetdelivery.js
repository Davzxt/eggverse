'use strict';
/* Eggverse Asset Delivery.
 *
 * Creators upload the images, meshes, sounds and animations their games use. The assets of a converted Roblox game can
 * stay at Roblox: when the server has a Roblox API key, it keeps only a note of each one (the id and the file's hash)
 * and a cache of fixed size (EGG_CACHE_MB, 200 by default). Each asset has a numeric id and a list of versions. The bytes are stored once,
 * by content hash, in DATA_DIR/cdn/<sha256>.<ext>.
 *
 *   GET  /asset/<id>.<ext>                 latest approved version
 *   GET  /asset/<id>/v<n>.<ext>            a given version (cached for a long time: it never changes)
 *   GET  /asset/?id=<id>[&version=<n>]     the same, in the classic form
 *   GET  /asset/p/<key>/<id>/v<n>.<ext>    the owner's preview while the asset waits for staff review
 *
 *   POST /api/ad/upload        { kind, name, data(base64) | clip(object), id? }  (id = add a version to your asset)
 *   GET  /api/ad/info?id=N     GET /api/ad/mine     GET /api/ad/queue (staff)     POST /api/ad/review (staff)
 *
 * Games made with the new client are stored as bundles (DATA_DIR/bundles/<nest>.json.gz):
 *   POST /api/nests/publish-bundle  { id?, title, desc, tag, color, bundle }   (gzipped body with ?z=1)
 *   POST /api/nests/assetmap        { id, map: { "<content id in the game>": <asset id> } }
 *   GET  /api/nests/bundle?id=      the bundle, with every content id the creator linked pointing at Asset Delivery
 *
 * Images and sounds wait for staff review before other people get them; meshes and animations are data only and are
 * available right away (staff can still take them down). */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const rbxmesh = require('./rbxmesh');

const KINDS = {
  image: { exts: ['png', 'jpg', 'gif', 'webp'], max: 2e6, review: true },
  sound: { exts: ['mp3', 'ogg', 'wav'], max: 6e6, review: true },
  mesh: { exts: ['glb', 'gltf', 'obj'], max: 6e6, review: false },
  animation: { exts: ['json'], max: 512e3, review: false },
};
const MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', glb: 'model/gltf-binary', gltf: 'model/gltf+json', obj: 'text/plain; charset=utf-8', json: 'application/json' };
const TAGS = ['Obby', 'Build', 'Hangout', 'Survival', 'Hunt', 'Racing', 'Puzzle', 'Fighting', 'Roleplay', 'Other'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const MAX_INSTANCES = 200000, MAX_SCRIPTS = 5000;

/* what kind of file the bytes really are (never trust the name) */
function sniff(b) {
  if (b.length < 4) return null;
  const s4 = b.subarray(0, 4).toString('latin1'), s12 = b.subarray(8, 12).toString('latin1');
  if (b[0] === 0x89 && s4.slice(1) === 'PNG') return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (s4 === 'GIF8') return 'gif';
  if (s4 === 'RIFF' && s12 === 'WEBP') return 'webp';
  if (s4 === 'RIFF' && s12 === 'WAVE') return 'wav';
  if (s4 === 'OggS') return 'ogg';
  if (s4.slice(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'mp3';
  if (s4 === 'glTF') return 'glb';
  const head = b.subarray(0, 4096).toString('utf8');
  if (/^\s*\{/.test(head) && /"asset"\s*:/.test(head)) return 'gltf';
  if (/^(\s*(#.*|o .*|g .*|s .*|mtllib .*|usemtl .*|v( -?[\d.e+-]+){3,}.*|vt .*|vn .*|f .*)?\r?\n)+/.test(head) && /^v\s/m.test(head) && /^f\s/m.test(b.toString('utf8'))) return 'obj';
  return null;
}
/* the same checks the client does when it reads a clip (animation/animation.ts) */
function clipOk(c) {
  if (!c || typeof c !== 'object' || !Array.isArray(c.keyframes) || !c.keyframes.length || c.keyframes.length > 2000) return false;
  let poses = 0;
  const walk = (l) => Array.isArray(l) && l.every((p) => p && typeof p.name === 'string' && p.name && p.name.length < 100 && ++poses <= 20000 && (p.children === undefined || walk(p.children)));
  return c.keyframes.every((k) => k && typeof k.time === 'number' && k.time >= 0 && k.time <= 3600 && walk(k.poses));
}
/* content ids a game can use: rbxassetid://N, ...?id=N (imported games) and eggasset://N (our own) */
const EGG_URI = /^eggasset:\/\/(\d{1,12})$/;

function create(d) {
  const { db, send: send0, limited, F, now, isStaff, nextId, log, modlog, DATA_DIR } = d;
  const send = (res, code, j, origin) => res.got ? res.got(code, j) : send0(res, code, j, origin); // an answer of its own, or one of many
  const CDN = path.join(DATA_DIR, 'cdn'), BUNDLES = path.join(DATA_DIR, 'bundles');
  fs.mkdirSync(CDN, { recursive: true }); fs.mkdirSync(BUNDLES, { recursive: true });
  const get = (id) => db.kvGet('ad', String(id));
  const put = (a) => db.kvSet('ad', String(a.id), a);
  const latest = (a) => a.versions[a.versions.length - 1];
  const live = (a) => a && !a.removed && a.status === 'approved';
  const pathOf = (a, v) => '/gs/asset/' + a.id + '/v' + v.v + '.' + v.ext;
  const previewOf = (a, v) => '/gs/asset/p/' + a.key + '/' + a.id + '/v' + v.v + '.' + v.ext;
  function card(a, viewer) {
    const v = latest(a), mine = viewer && viewer.id === a.owner;
    return { id: a.id, kind: a.kind, name: a.name, owner: a.ownerName, version: v.v, size: v.size, created: a.created, updated: v.at, status: a.removed ? 'removed' : a.status, reason: a.reason || undefined,
      url: live(a) ? pathOf(a, v) : undefined, preview: mine || (viewer && isStaff(viewer)) ? previewOf(a, v) : undefined, uri: 'eggasset://' + a.id };
  }

  /* Assets of a converted game, from Roblox's own asset delivery API (Open Cloud), with the creator's API key.
   * The key is used for this one request and is never stored or logged. Roblox decides what the key may read.
   * The files are kept for the converted game only: they are marked `game` and left out of the asset library. */
  const RBX = process.env.EGG_RBX_ASSETS || 'https://apis.roblox.com/asset-delivery-api/v1/assetId/';
  const TEST = !!process.env.EGG_RBX_ASSETS; // tests use a fake Roblox on this machine
// the file address comes in Roblox's own answer. It is usually on rbxcdn.com, but Roblox may use others: any public https
  // host will do, never an address inside this network. The key is not sent there
  const INSIDE = /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.|^(::1?$|::ffff:|f[cd]|fe[89ab])/i;
  async function address(l, from) {
    let h; try { h = new URL(l, from); } catch (e) { throw new Error('Roblox answered without a file address'); }
    if (TEST) { if (h.hostname !== '127.0.0.1') throw new Error('Roblox answered with an unknown address (' + h.hostname + ')'); return h.href; }
    if (h.protocol === 'http:') h.protocol = 'https:';
    if (h.protocol !== 'https:' || h.port || !/\.[a-z]{2,}$/i.test(h.hostname) || /\.(local|internal|lan|home)$/i.test(h.hostname)) throw new Error('Roblox answered with an unknown address (' + String(h.hostname || h.protocol).slice(0, 80) + ')');
    const ips = await require('dns').promises.lookup(h.hostname, { all: true }).catch(() => []); if (!ips.length || ips.some((x) => INSIDE.test(x.address))) throw new Error('The address of the file can\'t be reached (' + h.hostname.slice(0, 80) + ')');
    return h.href;
  }
  async function bytes(r, max) {
    const out = []; let n = 0;
    for await (const c of r.body) { n += c.length; if (n > max) throw new Error('The file is too big'); out.push(Buffer.from(c)); }
    return Buffer.concat(out);
  }
  async function fromRoblox(id, key) {
    const get = (url, headers) => fetch(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(20000) });
    let r = await get(RBX + id, { 'x-api-key': key }), loc = null;
    if (r.status >= 300 && r.status < 400) loc = r.headers.get('location');
    else if (r.status === 401 || r.status === 403) throw new Error('Roblox did not let this key read the asset. Check the key\'s permissions, and that the asset is yours');
    else if (r.status === 404) throw new Error('Roblox has no such asset');
    else if (r.status === 429) { const e = new Error('Roblox asked to slow down. Try again in a minute'); e.slow = true; throw e; }
    else if (!r.ok) throw new Error('Roblox answered with an error (' + r.status + ')');
    else {
      const b = await bytes(r, 12e6);
      if (b[0] !== 0x7b) return b;
      let j; try { j = JSON.parse(b.toString('utf8')); } catch (e) { return b; }
      loc = j.location || (j.locations && j.locations[0] && j.locations[0].location);
      if (!loc) { const w = j.errors && j.errors[0] && String(j.errors[0].message || '').replace(/[^\x20-\x7e]/g, '').slice(0, 120); throw new Error('Roblox did not give this asset' + (w ? ' (' + w + ')' : '') + '. It is private: only its owner can give your account permission, or upload your own file'); }
    }
    if (!loc) throw new Error('Roblox answered without a file address');
    let at = RBX + id;
    for (let hop = 0; hop < 4; hop++) { at = await address(loc, at); r = await get(at, {}); if (r.status < 300 || r.status >= 400) break; loc = r.headers.get('location') || ''; }
    if (!r.ok) throw new Error('The file could not be downloaded (' + r.status + ')');
    return bytes(r, 12e6);
  }
  /* the server's own key (the site owner's): from the environment, or saved by the owner in Studio */
  const KEYFILE = path.join(DATA_DIR, 'roblox.key'), CACHE_MAX = (process.env.EGG_CACHE_MB === undefined ? 200 : Math.max(0, +process.env.EGG_CACHE_MB || 0)) * 1e6;
  function serverKey() { if (process.env.EGG_ROBLOX_KEY) return process.env.EGG_ROBLOX_KEY; try { return fs.readFileSync(KEYFILE, 'utf8').trim(); } catch (e) { return ''; } }
  const goodKey = (k) => !!k && k.length <= 4000 && !/[^\x21-\x7e]/.test(k) && !/ROBLOSECURITY|_\|WARNING/i.test(k);
  // what Roblox gives for an id, as the file the game uses (a decal becomes its picture, a Roblox mesh an .obj)
  async function material(id, kind, key) {
    let b = await fromRoblox(id, key);
    if (kind === 'image' && b.subarray(0, 7).toString('latin1') === '<roblox') {
      if (b.includes('KeyframeSequence')) return b; // a script did not say what the id was: it is an animation
      const m = /(?:rbxassetid:\/\/|[?&]id=)(\d{1,20})/.exec(b.toString('latin1')); if (!m) throw new Error('This decal has no picture');
      b = await fromRoblox(m[1], key);
    }
    return kind === 'mesh' ? rbxmesh.toObj(b) || b : b;
  }
  /* the cache: files of remote assets can go at any time, the oldest used first; uploaded files always stay */
  function trim() {
    const keep = new Set(), can = new Set();
    for (const { val: a } of db.kvAll('ad')) for (const v of a.versions) (a.remote && !a.removed ? can : keep).add(v.hash + '.' + v.ext);
    const l = [...can].filter((f) => !keep.has(f)).map((f) => { try { const st = fs.statSync(path.join(CDN, f)); return { f, size: st.size, at: st.mtimeMs }; } catch (e) { return null; } }).filter(Boolean).sort((a, b) => a.at - b.at);
    let size = l.reduce((n, x) => n + x.size, 0);
    for (const x of l) { if (size <= CACHE_MAX) break; try { fs.unlinkSync(path.join(CDN, x.f)); size -= x.size; } catch (e) { /* next time */ } }
    return size;
  }
  let trimT = null; const trimSoon = () => { if (!trimT) { trimT = setTimeout(() => { trimT = null; trim(); }, 2000); trimT.unref(); } };
  const coming = new Map(); let failed = new Map();
  // the file of a version on this disk; a remote one that is not in the cache is asked from Roblox again.
  // It must be the very same bytes that were reviewed (same hash), or it is not served.
  function fetchFile(a, v) {
    const file = path.join(CDN, v.hash + '.' + v.ext);
    if (fs.existsSync(file)) { if (a.remote) fs.utimes(file, new Date(), new Date(), () => {}); return Promise.resolve(file); }
    if (!a.remote) return Promise.reject(new Error('Missing'));
    if (coming.has(v.hash)) return coming.get(v.hash);
    if (failed.get(v.hash) > now() - 30e3) return Promise.reject(new Error('Roblox did not give this file'));
    const key = serverKey(); if (!key) return Promise.reject(new Error('The server has no Roblox key'));
    const p = material(a.rbx, a.kind, key).then((b) => {
      if (crypto.createHash('sha256').update(b).digest('hex') !== v.hash) throw new Error('The file changed at Roblox. Bring it again in Studio');
      fs.writeFileSync(file, b); trimSoon(); return file;
    }).catch((e) => { failed.set(v.hash, now()); if (failed.size > 5000) failed = new Map(); log('remote asset', a.id, e.message); throw e; }).finally(() => coming.delete(v.hash));
    coming.set(v.hash, p); return p;
  }
  // many files at once: Roblox is asked for up to 10 at a time for the whole server
  let asking = 0; const line = [];
  function turn(f) { return new Promise((ok, no) => { line.push(() => { asking++; f().then(ok, no).finally(() => { asking--; if (line.length) line.shift()(); }); }); if (asking < 10 && line.length) line.shift()(); }); }
  async function robloxMany(res, origin, u, body) {
    const items = Array.isArray(body.items) ? body.items.slice(0, 20) : [], keep = { owned: null };
    const out = await Promise.all(items.map((it) => turn(() => new Promise((ok) => {
      const got = (code, j) => { ok(Object.assign({ id: String(it && it.id), code }, j)); return true; };
      Promise.resolve(roblox({ got }, origin, u, { id: it && it.id, kind: it && it.kind, key: body.key, mine: body.mine }, keep)).catch(() => got(500, { error: 'The server could not add this file' }));
    }))));
    return send0(res, 200, { items: out }, origin);
  }
  async function roblox(res, origin, u, body, keep) {
    const id = String(body.id || ''), kind = String(body.kind || '');
    const own = d.isOwner(u) ? serverKey() : '', key = String(body.key || own); // the server's own key is for the site owner only
    if (!/^\d{1,20}$/.test(id) || !KINDS[kind]) return send(res, 400, { error: 'Bad asset id' }, origin);
    if (!goodKey(key)) return send(res, 400, { error: 'A Roblox API key is needed' }, origin);
    if (body.mine !== true) return send(res, 400, { error: 'Only bring assets you made or may use' }, origin);
    const all = keep && keep.owned || db.kvAll('ad').map((r) => r.val).filter((a) => a.owner === u.id); if (keep) keep.owned = all; // read once for a whole batch
    const have = all.find((a) => a.rbx === id && a.kind === kind && !a.removed);
    if (have) { // brought before there was a key on the server: from now on it can stay at Roblox too
      if (own && own === key && !have.remote) { have.remote = true; have.bytes = 0; put(have); trimSoon(); }
      return send(res, 200, { asset: card(have, u) }, origin);
    }
    if (limited('rbx:' + u.id, 6000, 3600e3)) return send(res, 429, { error: 'That is a lot of assets. Try again in an hour.' }, origin);
    try {
      const b = await material(id, kind, key);
      if (kind === 'animation' || (kind === 'image' && b.subarray(0, 7).toString('latin1') === '<roblox')) { // turned into Eggo moves by the converter, on the creator's device
        if (b.subarray(0, 7).toString('latin1') !== '<roblox' || b.length > 4e6) throw new Error('That is not an animation');
        return send(res, 200, { file: b.toString('base64') }, origin);
      }
      return upload(res, origin, u, { kind, name: 'Game asset ' + id, data: b.toString('base64') }, id, own && own === key);
    } catch (e) {
      return send(res, e.slow ? 429 : 400, { error: e.name === 'TimeoutError' || e.message === 'fetch failed' ? 'Roblox did not answer. Try again.' : e.message }, origin);
    }
  }

  function upload(res, origin, u, body, rbx, remote) {
    const kind = String(body.kind || ''), K = KINDS[kind];
    if (!K) return send(res, 400, { error: 'Kind must be image, sound, mesh or animation' }, origin);
    if (!rbx && limited('ad:' + u.id, 300, 3600e3)) return send(res, 429, { error: 'Too many uploads. Try again in a while.' }, origin);
    const name = String(body.name || '').trim().slice(0, 50) || 'Asset';
    if (!rbx && F.check(name).action !== 'ok') return send(res, 400, { error: 'That name breaks the Community Rules' }, origin);
    let buf, ext;
    if (kind === 'animation') {
      if (!clipOk(body.clip)) return send(res, 400, { error: 'That is not an animation (it needs keyframes with poses)' }, origin);
      buf = Buffer.from(JSON.stringify(body.clip)); ext = 'json';
    } else {
      try { buf = Buffer.from(String(body.data || ''), 'base64'); } catch (e) { buf = Buffer.alloc(0); }
      ext = sniff(buf);
      if (!ext || !K.exts.includes(ext)) return send(res, 400, { error: 'Use ' + K.exts.join(', ') + ' for a ' + kind }, origin);
    }
    if (!buf.length || buf.length > K.max) return send(res, 400, { error: 'A ' + kind + ' can be up to ' + (K.max >= 1e6 ? K.max / 1e6 + ' MB' : K.max / 1e3 + ' KB') }, origin);
    let a = body.id ? get(body.id) : null;
    if (body.id && (!a || a.owner !== u.id || a.removed)) return send(res, 404, { error: 'That asset is not yours' }, origin);
    if (a && a.kind !== kind) return send(res, 400, { error: 'A new version must be the same kind (' + a.kind + ')' }, origin);
    const used = db.kvAll('ad').reduce((s, r) => s + (r.val.owner === u.id ? r.val.bytes || 0 : 0), 0);
    if (!remote && used + buf.length > (isStaff(u) ? 2e9 : 300e6)) return send(res, 400, { error: 'You used all your space (300 MB). Delete or replace some assets first.' }, origin);
    const hash = crypto.createHash('sha256').update(buf).digest('hex'), file = path.join(CDN, hash + '.' + ext);
    if (!fs.existsSync(file)) fs.writeFileSync(file, buf);
    if (!a) {
      a = { id: nextId('ad'), kind, owner: u.id, ownerName: u.name, created: now(), key: crypto.randomBytes(12).toString('hex'), versions: [], bytes: 0 };
    }
    a.name = name; if (rbx) { a.rbx = rbx; a.game = true; if (remote) a.remote = true; }
    a.versions.push({ v: a.versions.length + 1, hash, ext, size: buf.length, at: now() });
    if (!a.remote) a.bytes = (a.bytes || 0) + buf.length; else trimSoon();
    // staff-made assets and data-only kinds are live at once; images and sounds wait for a reviewer
    a.status = !K.review || isStaff(u) ? 'approved' : 'pending'; delete a.reason;
    put(a);
    log('asset upload', a.id, kind, ext, buf.length, 'by', u.name);
    return send(res, 200, { asset: card(a, u) }, origin);
  }

  /* bundle storage */
  const bundleFile = (id) => path.join(BUNDLES, String(id).replace(/[^a-z0-9]/g, '') + '.json.gz');
  function checkBundle(b) {
    if (!b || typeof b !== 'object' || !Array.isArray(b.instances) || !Array.isArray(b.scripts) || !Array.isArray(b.assets) || !b.meta) return 'That is not an Eggverse game file';
    if (!b.instances.length || b.instances.length > MAX_INSTANCES) return 'A game can have up to ' + MAX_INSTANCES.toLocaleString('en-US') + ' objects';
    if (b.scripts.length > MAX_SCRIPTS) return 'A game can have up to ' + MAX_SCRIPTS + ' scripts';
    const ids = new Set();
    for (const i of b.instances) {
      if (!i || typeof i.id !== 'string' || typeof i.className !== 'string' || typeof i.name !== 'string' || ids.has(i.id)) return 'The game file is damaged';
      ids.add(i.id);
    }
    for (const s of b.scripts) if (!s || !ids.has(s.instanceId) || typeof s.source !== 'string' || s.source.length > 400000) return 'A script is damaged or too long';
    // text people see: object names and the strings inside scripts go through the same filter as chat
    for (const i of b.instances) {
      const t = i.properties && typeof i.properties.Text === 'string' ? i.properties.Text : '';
      if (t && F.check(t.slice(0, 300)).action === 'blocked') return 'Text in "' + i.name.slice(0, 40) + '" breaks the Community Rules';
    }
    for (const s of b.scripts) for (const str of s.source.match(d.LUA_STR) || []) {
      const inner = str.replace(/^\[=*\[|\]=*\]$|^["']|["']$/g, '');
      if (inner.length > 300 || !/[a-z]{3}/i.test(inner)) continue;
      if (F.check(inner).action === 'blocked') return 'Text in a script breaks the Community Rules: ' + inner.slice(0, 40);
    }
    return null;
  }
  function publishBundle(res, origin, u, body) {
    if (limited('publish:' + u.id, 20, 3600e3)) return send(res, 429, { error: 'You published a lot. Try again in a while.' }, origin);
    const title = String(body.title || '').trim(), desc = String(body.desc || '').trim().slice(0, 300);
    if (title.length < 3 || title.length > 40) return send(res, 400, { error: 'Titles use 3 to 40 characters' }, origin);
    if (F.check(title).action !== 'ok') return send(res, 400, { error: 'That title is not allowed' }, origin);
    const dc = F.check(desc, { max: 300 }); if (dc.action === 'blocked') return send(res, 400, { error: 'The description breaks the Community Rules' }, origin);
    const err = checkBundle(body.bundle); if (err) return send(res, 400, { error: err }, origin);
    let n = body.id ? db.kvGet('nests', String(body.id)) : null;
    if (n && n.owner !== u.id) return send(res, 403, { error: 'Not your Nest' }, origin);
    if (!n) {
      if (db.kvAll('nests').filter((r) => r.val.owner === u.id).length >= 25) return send(res, 400, { error: 'You can publish up to 25 Nests' }, origin);
      n = { id: crypto.randomBytes(5).toString('hex'), owner: u.id, ownerName: u.name, created: now(), plays: 0, assetMap: {} };
      d.bump(u, 'published'); db.saveUser(u);
    }
    const b = body.bundle;
    Object.assign(n, { title, desc: dc.text, engine: 'client', data: null, updated: now(), color: HEX.test(body.color) ? body.color : '#1fa39a', tag: TAGS.includes(body.tag) ? body.tag : 'Other',
      stats: { objects: b.instances.length, scripts: b.scripts.length, assets: b.assets.length } });
    fs.writeFileSync(bundleFile(n.id), zlib.gzipSync(JSON.stringify(b)));
    db.kvSet('nests', n.id, n);
    log('publish bundle', n.id, title, b.instances.length, 'objects by', u.name);
    return send(res, 200, { nest: Object.assign(d.nestSummary(n), { engine: 'client' }), missing: missingOf(n, b, u) }, origin);
  }
  /* the content ids the game uses that still have no asset */
  function missingOf(n, b, viewer) {
    return b.assets.filter((x) => !resolve(n, x.assetId, x.kind, viewer)).map((x) => ({ uri: x.assetId, kind: x.kind || 'image' })).slice(0, 2000);
  }
  function resolve(n, uri, kind, viewer) {
    const m = EGG_URI.exec(uri); const id = m ? m[1] : n.assetMap && n.assetMap[uri];
    const a = id && get(id); if (!a || a.removed || (kind && a.kind !== kind)) return null;
    const v = latest(a);
    if (live(a)) return pathOf(a, v);
    if (viewer && (viewer.id === a.owner || isStaff(viewer))) return previewOf(a, v);
    return null;
  }
  function readBundle(n) { try { return JSON.parse(zlib.gunzipSync(fs.readFileSync(bundleFile(n.id))).toString('utf8')); } catch (e) { return null; } }

  function apiGet(req, res, route, origin, q, u) {
    if (route === '/ad/info') {
      const a = get(q.get('id')); if (!a || (a.removed && !(u && isStaff(u)))) return send(res, 404, { error: 'No such asset' }, origin);
      return send(res, 200, { asset: card(a, u) }, origin);
    }
    if (route === '/ad/mine') {
      if (!u) return send(res, 401, { error: 'Unauthorized' }, origin);
      const l = db.kvAll('ad').map((r) => r.val).filter((a) => a.owner === u.id && !a.removed && (!a.game || q.get('all'))).sort((a, b) => latest(b).at - latest(a).at);
      return send(res, 200, { assets: l.slice(0, q.get('all') ? 5000 : 500).map((a) => card(a, u)), used: l.reduce((s, a) => s + (a.bytes || 0), 0), quota: isStaff(u) ? 2e9 : 300e6 }, origin);
    }
    if (route === '/ad/rbxkey') {
      if (!u || !d.isOwner(u)) return send(res, 200, { owner: false }, origin);
      return send(res, 200, { owner: true, saved: !!serverKey(), env: !!process.env.EGG_ROBLOX_KEY, cache: trim(), max: CACHE_MAX }, origin);
    }
    if (route === '/ad/queue') {
      if (!u || !isStaff(u)) return send(res, 403, { error: 'Staff only' }, origin);
      const l = db.kvAll('ad').map((r) => r.val).filter((a) => a.status === 'pending' && !a.removed).sort((a, b) => latest(a).at - latest(b).at);
      return send(res, 200, { assets: l.slice(0, 200).map((a) => card(a, u)) }, origin);
    }
    if (route === '/nests/bundle') {
      const n = db.kvGet('nests', String(q.get('id') || '').replace(/^u-/, ''));
      if (!n || n.engine !== 'client' || (n.hidden && !(u && (u.id === n.owner || isStaff(u))))) return send(res, 404, { error: 'Nest not found' }, origin);
      const b = readBundle(n); if (!b) return send(res, 404, { error: 'This Nest has no game file' }, origin);
      b.assets = b.assets.map((x) => { const p = resolve(n, x.assetId, x.kind, u); return p ? { assetId: x.assetId, kind: x.kind, placeholder: false, localPath: p } : { assetId: x.assetId, kind: x.kind, placeholder: true }; });
      const mine = u && u.id === n.owner;
      return send(res, 200, { nest: Object.assign(d.nestSummary(n, u), { engine: 'client' }), bundle: b, assetMap: mine ? n.assetMap || {} : undefined, missing: mine ? missingOf(n, b, u) : undefined }, origin);
    }
    return false;
  }
  function apiPost(req, res, route, origin, q, u, body) {
    if (!['/ad/upload', '/ad/roblox', '/ad/roblox-many', '/ad/rbxkey', '/ad/review', '/ad/delete', '/nests/publish-bundle', '/nests/assetmap'].includes(route)) return false;
    if (!u) return send(res, 401, { error: 'Log in first' }, origin);
    if (route === '/ad/upload') return upload(res, origin, u, body);
    if (route === '/ad/rbxkey') { // the site owner keeps a key on this server, so their game's files can stay at Roblox
      if (!d.isOwner(u)) return send(res, 403, { error: 'Only the site owner can keep a key on the server' }, origin);
      if (!body.key) { try { fs.unlinkSync(KEYFILE); } catch (e) { /* none */ } return send(res, 200, { saved: !!serverKey() }, origin); }
      if (!goodKey(String(body.key))) return send(res, 400, { error: 'That is not a Roblox API key' }, origin);
      fs.writeFileSync(KEYFILE, String(body.key), { mode: 0o600 }); fs.chmodSync(KEYFILE, 0o600); modlog(u, 'roblox key saved', { name: u.name }, '');
      return send(res, 200, { saved: true }, origin);
    }
    if (route === '/ad/roblox-many') return robloxMany(res, origin, u, body);
    if (route === '/ad/roblox') return roblox(res, origin, u, body);
    if (route === '/nests/publish-bundle') return publishBundle(res, origin, u, body);
    if (route === '/ad/delete') {
      const a = get(body.id); if (!a || (a.owner !== u.id && !isStaff(u))) return send(res, 404, { error: 'No such asset' }, origin);
      a.removed = true; a.reason = a.owner === u.id ? 'Deleted by the owner' : String(body.reason || 'Breaks the Community Rules').slice(0, 120); put(a);
      if (a.owner !== u.id) modlog(u, 'asset remove', { name: a.ownerName }, '#' + a.id + ' ' + a.reason);
      return send(res, 200, { ok: true }, origin);
    }
    if (route === '/ad/review') {
      if (!isStaff(u)) return send(res, 403, { error: 'Staff only' }, origin);
      const a = get(body.id); if (!a) return send(res, 404, { error: 'No such asset' }, origin);
      a.status = body.ok ? 'approved' : 'rejected'; a.reason = body.ok ? undefined : String(body.reason || 'Breaks the Community Rules').slice(0, 120); a.reviewedBy = u.name; put(a);
      modlog(u, body.ok ? 'asset approve' : 'asset reject', { name: a.ownerName }, '#' + a.id + ' ' + a.name + (a.reason ? ' · ' + a.reason : ''));
      return send(res, 200, { asset: card(a, u) }, origin);
    }
    if (route === '/nests/assetmap') {
      const n = db.kvGet('nests', String(body.id || '').replace(/^u-/, ''));
      if (!n || n.owner !== u.id || n.engine !== 'client') return send(res, 404, { error: 'Not your Nest' }, origin);
      const map = Object.assign({}, n.assetMap || {});
      for (const [uri, id] of Object.entries(body.map || {}).slice(0, 2000)) {
        if (typeof uri !== 'string' || uri.length > 300) continue;
        if (id === null || id === 0 || id === '') { delete map[uri]; continue; }
        const a = get(id); if (!a || a.removed) return send(res, 400, { error: 'Asset ' + id + ' does not exist' }, origin);
        if (a.owner !== u.id && a.status !== 'approved') return send(res, 400, { error: 'Asset ' + id + ' is not public yet' }, origin);
        map[uri] = a.id;
      }
      n.assetMap = map; db.kvSet('nests', n.id, n);
      const b = readBundle(n);
      return send(res, 200, { assetMap: map, missing: b ? missingOf(n, b, u) : [] }, origin);
    }
    return false;
  }

  /* the files themselves (outside /api, same origin for the game through the site's /gs relay) */
  function serveFile(req, res, url, u) {
    const p = url.pathname;
    let m, a, v, preview = false;
    if ((m = /^\/asset\/p\/([a-f0-9]{24})\/(\d+)\/v(\d+)\.(\w+)$/.exec(p))) { a = get(m[2]); if (!a || a.key !== m[1] || a.removed) a = null; else { v = a.versions[+m[3] - 1]; preview = true; } }
    else if ((m = /^\/asset\/(\d+)\/v(\d+)\.(\w+)$/.exec(p))) { a = get(m[1]); v = a && a.versions[+m[2] - 1]; }
    else if ((m = /^\/asset\/(\d+)\.(\w+)$/.exec(p))) { a = get(m[1]); v = a && latest(a); }
    else if (p === '/asset/' || p === '/asset') { a = get(url.searchParams.get('id')); const n = +url.searchParams.get('version'); v = a && (n ? a.versions[n - 1] : latest(a)); }
    else return false;
    if (!a || !v || (!preview && !live(a))) { res.writeHead(404, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' }); res.end('No such asset'); return true; }
    fetchFile(a, v).then((file) => {
      const st = fs.statSync(file), fd = fs.openSync(file, 'r'); // open now: the cache may drop the file while it is being sent
      const fixed = /\/v\d+\.\w+$/.test(p) && !preview;
      const h = { 'Content-Type': MIME[v.ext] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': fixed ? 'public, max-age=31536000, immutable' : preview ? 'private, no-store' : 'public, max-age=300',
        ETag: '"' + v.hash.slice(0, 32) + '"', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'cross-origin', 'Access-Control-Allow-Origin': '*' };
      if (fixed) h['CDN-Cache-Control'] = 'max-age=86400'; // the site's CDN answers most players, so this server sends each file about once a day
      res.writeHead(200, h);
      if (req.method === 'HEAD') { fs.closeSync(fd); return res.end(); }
      fs.createReadStream(null, { fd }).on('error', () => res.destroy()).pipe(res);
    }).catch((e) => { if (res.headersSent) return res.destroy(); res.writeHead(a.remote ? 502 : 404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); res.end(a.remote ? 'Not available right now' : 'Missing'); });
    return true;
  }

  return { get: apiGet, post: apiPost, serveFile, sniff, clipOk, KINDS };
}

module.exports = { create, sniff, clipOk };
