/* Eggverse client start-up: picks what to play before the engine starts.
 *
 *   /client/?nest=<id>   a published Nest (its game file comes from the Eggverse server, assets from Asset Delivery)
 *   /client/?demo=1      Yolk Park, the built-in demo
 *   /client/             the launcher: play the demo or open a place file from this device (.rbxl, .rbxlx, .rbxm,
 *                        .rbxmx or an Eggverse .json game file), then play it here or publish it as a Nest
 *
 * The page loads /js/config.js and /js/store.js from the site, so the player's login and Eggo colors come along. */
import type { PlaytestBundle } from '../bundle/validateBundle';
import { rbxToBundle, type ExtractedClip } from './rbxToBundle';
import { demoBundle } from './demo';
import { shellToBundle, type ShellNest } from './shellNest';

interface EggStoreApi {
  get(): { token: string | null; name: string; guest: boolean; avatar?: { colors?: Record<string, string> } };
  api(path: string, body?: unknown): Promise<any>;
  loggedIn?(): boolean;
}
interface ClassicApi { EggNests?: { byId(id: string): ShellNest | null }; EggUserNests?: { load(id: string): Promise<ShellNest>; toNest(id: string, meta: Record<string, unknown>, data: unknown): ShellNest }; EggNet?: { connect(server: string, nest: string, profile: unknown, h: Record<string, (...a: any[]) => void>): { send(m: unknown): void; close(): void } } }
declare global { interface Window extends ClassicApi { EggStore?: EggStoreApi & { reward?(amount: number, reason: string): Promise<number> }; EGG_CONFIG?: { server?: string } } }

export interface BootResult { bundle: PlaytestBundle; title: string; nestId?: string; classic?: { key: string; reward: number; eggReward: number }; nest?: { desc?: string; tag?: string; color?: string; mine?: boolean } }
let current: BootResult | null = null;
const STASH = 'egg:studioSource';
interface Missing { uri: string; kind: string }

const store = () => window.EggStore;
const loggedIn = () => { const s = store(); return !!(s && s.get().token && !s.get().guest); };
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const TAGS = ['Obby', 'Build', 'Hangout', 'Survival', 'Hunt', 'Racing', 'Puzzle', 'Fighting', 'Roleplay', 'Other'];

function el(html: string): HTMLElement { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild as HTMLElement; }
function overlay(): HTMLElement {
  let o = document.getElementById('egg-launch');
  if (!o) { o = el('<div id="egg-launch"></div>'); document.body.append(o); }
  o.hidden = false;
  return o;
}
function closeOverlay() { const o = document.getElementById('egg-launch'); if (o) { o.hidden = true; o.innerHTML = ''; } }
export function setTitle(title: string) {
  document.title = title + ' · Eggverse';
  const h = document.getElementById('gameTitle'); if (h) h.textContent = title;
}
function b64(buf: ArrayBuffer): string {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

/* ---------------- reading a file from this device ---------------- */
async function readGameFile(file: File): Promise<{ bundle: PlaytestBundle; clips: ExtractedClip[]; note: string }> {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (/\.json$/i.test(file.name)) {
    const b = JSON.parse(new TextDecoder().decode(buf)) as PlaytestBundle;
    if (!Array.isArray(b.instances)) throw new Error('That JSON file is not an Eggverse game file');
    return { bundle: b, clips: [], note: '' };
  }
  const r = rbxToBundle(buf, { fileName: file.name });
  const s = r.stats;
  return { bundle: r.bundle, clips: r.clips, note: s.instances.toLocaleString('en-US') + ' objects · ' + s.scripts + ' scripts · ' + s.placeholders + ' assets to upload' + (r.clips.length ? ' · ' + r.clips.length + ' animations found in the file' : '') };
}

/* ---------------- launcher ---------------- */
function launcher(): Promise<BootResult> {
  return new Promise((done) => {
    const o = overlay();
    o.innerHTML = `<div class="eg-box">
      <h2>Eggverse Player</h2>
      <p>Play the demo, or open a place file from this device. Files never leave your device unless you publish them.</p>
      <div class="eg-row"><button class="eg-btn green" id="egDemo">Play Yolk Park (demo)</button></div>
      <div class="eg-drop" id="egDrop"><b>Open a place file</b><br><span>.rbxl · .rbxlx · .rbxm · .rbxmx · Eggverse .json</span>
        <input type="file" id="egFile" accept=".rbxl,.rbxlx,.rbxm,.rbxmx,.json"></div>
      <p class="eg-err" id="egErr"></p>
      <p class="eg-small"><a href="/games.html">Back to Games</a> · Only open files you made or have the rights to use.</p>
    </div>`;
    const err = o.querySelector<HTMLElement>('#egErr')!;
    o.querySelector<HTMLButtonElement>('#egDemo')!.onclick = () => { closeOverlay(); done({ bundle: demoBundle(), title: 'Yolk Park' }); };
    const pick = async (f: File | undefined) => {
      if (!f) return;
      err.textContent = 'Reading ' + f.name + '…';
      await new Promise((r) => setTimeout(r, 30));
      try {
        const g = await readGameFile(f);
        err.textContent = '';
        imported(f.name.replace(/\.[^.]+$/, ''), g, done);
      } catch (e) { err.textContent = 'Could not read that file: ' + (e instanceof Error ? e.message : String(e)); }
    };
    const input = o.querySelector<HTMLInputElement>('#egFile')!;
    input.onchange = () => pick(input.files?.[0]);
    const drop = o.querySelector<HTMLElement>('#egDrop')!;
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('on'); };
    drop.ondragleave = () => drop.classList.remove('on');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('on'); pick(e.dataTransfer?.files[0]); };
  });
}

function imported(name: string, g: { bundle: PlaytestBundle; clips: ExtractedClip[]; note: string }, done: (r: BootResult) => void) {
  const o = overlay();
  o.innerHTML = `<div class="eg-box">
    <h2>${esc(name)}</h2><p>${esc(g.note)}</p>
    <div class="eg-row"><button class="eg-btn green" id="egPlay">Play here</button>
    <button class="eg-btn blue" id="egPub"${loggedIn() ? '' : ' disabled title="Log in on the site to publish"'}>Publish as a Nest</button></div>
    ${loggedIn() ? '' : '<p class="eg-small">Log in on the <a href="/">Eggverse site</a> to publish.</p>'}
    <p class="eg-small">Meshes, images, sounds and animations are not inside place files. After you publish, upload your own copies to Eggverse Asset Delivery and link them; until then they show as plain blocks.</p>
  </div>`;
  o.querySelector<HTMLButtonElement>('#egPlay')!.onclick = () => { closeOverlay(); done({ bundle: g.bundle, title: name }); };
  o.querySelector<HTMLButtonElement>('#egPub')!.onclick = () => publishForm(name, g);
}

function publishForm(name: string, g: { bundle: PlaytestBundle; clips: ExtractedClip[] }) {
  const o = overlay();
  o.innerHTML = `<div class="eg-box"><h2>Publish as a Nest</h2>
    <label>Title<input id="egT" maxlength="40" value="${esc(name.slice(0, 40))}"></label>
    <label>Description<textarea id="egD" maxlength="300" rows="3"></textarea></label>
    <label>Genre<select id="egG">${TAGS.map((t) => `<option>${t}</option>`).join('')}</select></label>
    <div class="eg-row"><button class="eg-btn green" id="egGo">Publish</button><button class="eg-btn" id="egBack">Cancel</button></div>
    <p class="eg-err" id="egErr"></p></div>`;
  const err = o.querySelector<HTMLElement>('#egErr')!;
  o.querySelector<HTMLButtonElement>('#egBack')!.onclick = () => imported(name, { ...g, note: '' }, () => location.reload());
  o.querySelector<HTMLButtonElement>('#egGo')!.onclick = async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement; btn.disabled = true; err.textContent = 'Publishing…';
    try {
      const j = await store()!.api('/nests/publish-bundle', {
        title: (o.querySelector('#egT') as HTMLInputElement).value, desc: (o.querySelector('#egD') as HTMLTextAreaElement).value,
        tag: (o.querySelector('#egG') as HTMLSelectElement).value, bundle: g.bundle,
      });
      assetPanel(j.nest.id, j.nest.title, j.missing || [], g.clips);
    } catch (e) { btn.disabled = false; err.textContent = e instanceof Error ? e.message : String(e); }
  };
}

/* ---------------- linking assets (the Nest's owner) ---------------- */
const ACCEPT: Record<string, string> = { image: '.png,.jpg,.jpeg,.gif,.webp', mesh: '.obj,.glb,.gltf', sound: '.mp3,.ogg,.wav', animation: '.rbxm,.rbxmx,.json' };
export function assetPanel(nestId: string, title: string, missing: Missing[], clips: ExtractedClip[] = []) {
  const o = overlay();
  const clipOpts = clips.map((c, i) => `<option value="${i}">${esc(c.name)}</option>`).join('');
  const rows = missing.map((m, i) => `<tr data-i="${i}"><td><code>${esc(m.uri)}</code></td><td>${esc(m.kind)}</td><td>
      ${m.kind === 'animation' && clips.length ? `<select class="egClip"><option value="">From this file…</option>${clipOpts}</select> or ` : ''}
      <input type="file" class="egF" accept="${ACCEPT[m.kind] || ''}"> or id <input class="egId" size="6" inputmode="numeric">
      <button class="eg-btn small egUp">Link</button> <span class="egS"></span></td></tr>`).join('');
  o.innerHTML = `<div class="eg-box wide"><h2>Assets for ${esc(title)}</h2>
    <p>${missing.length ? missing.length + ' content ids in this game have no asset yet. Upload your own file for each one (or type the id of an asset you already uploaded). Images and sounds are checked by staff before other players see them.' : 'Every asset in this game is linked.'}</p>
    ${missing.length ? `<div class="eg-scroll"><table class="eg-t"><tr><th>Content id</th><th>Kind</th><th>Asset</th></tr>${rows}</table></div>` : ''}
    <p class="eg-small">Meshes: export them as .obj or .glb (for example from Blender). Animations: save the KeyframeSequence as .rbxm/.rbxmx.</p>
    <div class="eg-row"><a class="eg-btn green" href="?nest=${encodeURIComponent(nestId)}">Play my Nest</a><a class="eg-btn" href="/nest.html?id=${encodeURIComponent(nestId)}">Nest page</a></div></div>`;
  o.querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => {
    const m = missing[+tr.dataset.i!]!, st = tr.querySelector<HTMLElement>('.egS')!;
    tr.querySelector<HTMLButtonElement>('.egUp')!.onclick = async () => {
      st.textContent = 'Working…';
      try {
        let id = +(tr.querySelector<HTMLInputElement>('.egId')!.value || 0);
        const sel = tr.querySelector<HTMLSelectElement>('.egClip'), file = tr.querySelector<HTMLInputElement>('.egF')!.files?.[0];
        if (!id) {
          let body: Record<string, unknown>;
          if (m.kind === 'animation') {
            let clip: ExtractedClip | undefined = sel && sel.value !== '' ? clips[+sel.value] : undefined;
            if (!clip && file) {
              if (/\.json$/i.test(file.name)) clip = { instanceId: '', name: file.name.replace(/\.[^.]+$/, ''), clip: JSON.parse(await file.text()) };
              else clip = rbxToBundle(new Uint8Array(await file.arrayBuffer()), { fileName: file.name }).clips[0];
              if (!clip) throw new Error('No KeyframeSequence in that file');
            }
            if (!clip) throw new Error('Pick an animation');
            body = { kind: 'animation', name: clip.name, clip: clip.clip };
          } else {
            if (!file) throw new Error('Pick a file');
            body = { kind: m.kind, name: file.name.replace(/\.[^.]+$/, '').slice(0, 50), data: b64(await file.arrayBuffer()) };
          }
          const up = await store()!.api('/ad/upload', body);
          id = up.asset.id;
        }
        await store()!.api('/nests/assetmap', { id: nestId, map: { [m.uri]: id } });
        const info = await store()!.api('/ad/info?id=' + id);
        st.textContent = 'Linked to asset #' + id + (info.asset.status === 'pending' ? ' (waiting for review; you can already see it)' : '');
        st.className = 'egS ok';
      } catch (e) { st.textContent = e instanceof Error ? e.message : String(e); st.className = 'egS bad'; }
    };
  });
}

/* ---------------- classic Nests (the five Eggverse Nests and the first Studio's Nests) ---------------- */
let classicWarnings: string[] = [];
function classic(n: ShellNest, nestKey: string, extra: Partial<BootResult> = {}): BootResult {
  const r = shellToBundle(n);
  classicWarnings = r.warnings;
  if (r.warnings.length) {
    const bar = el(`<div class="eg-note">${esc(r.warnings.join(' '))} <a href="/play.html?nest=${encodeURIComponent(nestKey)}&amp;classic=1">Classic Player</a> <button type="button" aria-label="Close">×</button></div>`);
    bar.querySelector('button')!.addEventListener('click', () => bar.remove());
    document.body.append(bar);
  }
  return { bundle: r.bundle, title: n.name, classic: { key: nestKey, reward: n.reward || 0, eggReward: n.eggReward || 0 }, ...extra } as BootResult;
}

/* ---------------- a published Nest ---------------- */
async function loadNest(id0: string): Promise<BootResult> {
  const builtin = window.EggNests?.byId(id0);
  if (builtin) return classic(builtin, id0);
  if (/^local:/.test(id0)) {
    if (!window.EggUserNests) throw new Error('Drafts need the Eggverse site');
    return classic(await window.EggUserNests.load(id0), id0);
  }
  const id = id0.replace(/^u-/, '');
  const s = store();
  if (!s || !window.EGG_CONFIG?.server) throw new Error('This Nest is on the Eggverse server, which is not set up on this site');
  const info = await s.api('/nest?id=' + encodeURIComponent(id));
  if (info.nest.engine !== 'client') {
    const n = window.EggUserNests!.toNest('u-' + info.nest.id, { title: info.nest.title, desc: info.nest.desc, color: info.nest.color, tag: info.nest.tag, owner: info.nest.owner }, info.nest.data);
    return classic(n, 'u-' + info.nest.id, { nestId: info.nest.id });
  }
  const j = await s.api('/nests/bundle?id=' + encodeURIComponent(id));
  if (j.missing && j.missing.length) {
    const b = document.getElementById('assetsBtn');
    if (b) { b.hidden = false; b.textContent = 'Assets (' + j.missing.length + ' missing)'; b.onclick = () => assetPanel(j.nest.id, j.nest.title, j.missing); }
  } else if (j.assetMap) {
    const b = document.getElementById('assetsBtn');
    if (b) { b.hidden = false; b.textContent = 'Assets'; b.onclick = () => assetPanel(j.nest.id, j.nest.title, []); }
  }
  const mine = !!j.assetMap;
  if (mine) document.getElementById('studioToggle')?.classList.add('show');
  return { bundle: j.bundle as PlaytestBundle, title: j.nest.title, nestId: j.nest.id, nest: { desc: j.nest.desc, tag: j.nest.tag, color: j.nest.color, mine } };
}

/** Returns null when the page was opened with the engine's own dev parameters (?bundle=, ?place=). */
export async function eggverseBoot(params: URLSearchParams): Promise<BootResult | null> {
  if (params.get('bundle') || params.get('place')) return null;
  const nest = params.get('nest');
  let r: BootResult;
  if (nest) {
    try { r = await loadNest(nest); }
    catch (e) {
      const o = overlay();
      o.innerHTML = `<div class="eg-box"><h2>Can't open this Nest</h2><p>${esc(e instanceof Error ? e.message : String(e))}</p><div class="eg-row"><a class="eg-btn" href="/games.html">Back to Games</a><a class="eg-btn green" href="?">Open the launcher</a></div></div>`;
      throw e;
    }
  } else if (params.get('demo') === '1') r = { bundle: demoBundle(), title: 'Yolk Park' };
  else {
    let stashed: BootResult | null = null;
    if (params.get('studio') === '1') { try { stashed = JSON.parse(sessionStorage.getItem(STASH) || 'null'); } catch { stashed = null; } }
    r = stashed && Array.isArray(stashed.bundle?.instances) ? stashed : await launcher();
  }
  if (!nest) document.getElementById('studioToggle')?.classList.add('show');
  current = r;
  if (nest) joinClutch(r);
  setTitle(r.title);
  return r;
}

/* ---------------- Studio ---------------- */
/** A file opened on this device is kept for the session, so Studio's Play/Stop reloads find it again. */
export function stashForStudio() {
  if (!current || current.nestId || new URLSearchParams(location.search).get('demo') === '1') return;
  try { sessionStorage.setItem(STASH, JSON.stringify({ title: current.title, bundle: current.bundle })); } catch { /* too big: Studio still opens, but a reload asks for the file again */ }
}
export function downloadGame(bundle: PlaytestBundle) {
  const name = (current?.title || 'game').replace(/[^\w -]+/g, '').trim() || 'game';
  const url = URL.createObjectURL(new Blob([JSON.stringify(bundle)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = name + '.eggverse.json';
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export async function publishFromStudio(bundle: PlaytestBundle) {
  const title = current?.title || bundle.meta?.gameName || 'My Nest';
  if (!loggedIn()) {
    const o = overlay();
    o.innerHTML = `<div class="eg-box"><h2>Publish</h2><p>Log in on the <a href="/" target="_blank">Eggverse site</a> first, then press Publish again. Your edits stay here.</p><div class="eg-row"><button class="eg-btn" id="egX">OK</button></div></div>`;
    o.querySelector<HTMLButtonElement>('#egX')!.onclick = closeOverlay;
    return;
  }
  if (current?.nestId && current.nest?.mine) {
    const o = overlay();
    o.innerHTML = `<div class="eg-box"><h2>Update ${esc(title)}</h2><p id="egMsg">Publishing…</p><div class="eg-row"><button class="eg-btn" id="egX">Close</button></div></div>`;
    o.querySelector<HTMLButtonElement>('#egX')!.onclick = closeOverlay;
    try {
      const j = await store()!.api('/nests/publish-bundle', { id: current.nestId, title, desc: current.nest.desc || '', tag: current.nest.tag, color: current.nest.color, bundle });
      o.querySelector('#egMsg')!.innerHTML = 'Published. ' + (j.missing && j.missing.length ? j.missing.length + ' content ids still need an asset (use Assets).' : 'Everyone now plays this version.');
    } catch (e) { o.querySelector('#egMsg')!.textContent = e instanceof Error ? e.message : String(e); }
    return;
  }
  publishForm(title, { bundle, clips: [] });
}

/* ---------------- being in the game on the server ----------------
 * The Player joins the Nest's Clutch on the game server, like the classic player did: it counts as playing (online
 * numbers, visits) and lets the server pay the Crumbs that the rules give out. Seeing other players comes later. */
function joinClutch(r: BootResult) {
  const s = store(), cfg = window.EGG_CONFIG;
  if (!s || !cfg?.server || !window.EggNet) return;
  const key = r.classic?.key || (r.nestId ? 'u-' + r.nestId : null);
  if (!key) return;
  try { window.EggNet.connect(cfg.server, key, s.get(), { kicked: (text: string) => { const o = overlay(); o.innerHTML = `<div class="eg-box"><h2>Disconnected</h2><p>${esc(text)}</p><div class="eg-row"><a class="eg-btn" href="/games.html">Leave</a></div></div>`; } }); } catch { /* offline: single player */ }
  if (r.classic && s.reward) watchRewards(r.classic);
}
function watchRewards(c: { key: string; reward: number; eggReward: number }) {
  let seen = 0;
  setInterval(() => {
    const pt = (window as unknown as { __playtest?: { output?: () => string[] } }).__playtest;
    const out = pt?.output?.() ?? [];
    if (out.length < seen) seen = 0;
    for (; seen < out.length; seen++) {
      const m = /EGGVERSE_REWARD:(\w+):([\w:-]+)/.exec(out[seen] || '');
      if (!m) continue;
      const kind = m[1]!, amount = kind === 'egg' ? c.eggReward : c.reward;
      void store()!.reward!(amount, kind + ':' + c.key);
    }
  }, 1000);
}
/** Lines for the Output panel about a classic Nest (shown once the game runs). */
export function bootWarnings(): string[] { return classicWarnings; }
