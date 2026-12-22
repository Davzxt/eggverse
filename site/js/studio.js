/* Eggverse Studio: build Nests with parts, write Lua scripts, play-test and publish. */
window.EggUserNests.ready().then(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var SE = window.ShellEngine, M = SE.M, hex = SE.hex, Store = window.EggStore, UN = window.EggUserNests, F = window.EggFilter, CFG = window.EGG_CONFIG || {}, AS = window.EggAssets;
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var PALETTE = ['#f2f0e6', '#a3a2a5', '#5f6064', '#2b2b2e', '#c4281c', '#e84a5f', '#ff7fb0', '#f06414', '#f5a623', '#f5cd30', '#fff6b0', '#e8b923', '#a0703c', '#5e3d22', '#e4cf8f', '#4b974b', '#3f8f3a', '#4bd18a', '#1fa39a', '#3b8fd6', '#0d69ac', '#2c3e74', '#8b6fc9', '#ff4a1c'];
  var FLAGS = [['spawn', 'Spawn point'], ['win', 'Finish (win)'], ['kill', 'Deadly'], ['lava', 'Lava look + deadly'], ['water', 'Water look'], ['noCollide', 'Walk through'], ['invisible', 'Invisible'], ['smooth', 'Smooth (no studs)'], ['loose', 'Can fall and be pushed (games from Roblox)']];

  /* ---------------- icons and ribbon ---------------- */
  var ICON = {
    select: '<path d="M7 3v17l5-4 3 7 3-1-3-7h6z" fill="#fff" stroke="#333"/>', move: '<path d="M14 2l4 5h-3v6h6v-3l5 4-5 4v-3h-6v6h3l-4 5-4-5h3v-6H7v3l-5-4 5-4v3h6V7h-3z" fill="#00a2ff"/>',
    part: '<path d="M14 3l10 5v12l-10 5-10-5V8z" fill="#b9bdc4"/><path d="M4 8l10 5 10-5-10-5z" fill="#dfe2e7"/><path d="M14 13v12l10-5V8z" fill="#8f959f"/>', wedge: '<path d="M4 22L24 7v15z" fill="#b9bdc4"/><path d="M4 22L20 5l4 2z" fill="#dfe2e7"/>', cwedge: '<path d="M4 22L22 5l2 17z" fill="#b9bdc4"/><path d="M4 22L22 5 14 24z" fill="#dfe2e7"/>', ball: '<circle cx="14" cy="14" r="10" fill="#b9bdc4"/><circle cx="11" cy="10" r="4" fill="#e6e8ec"/>', cyl: '<path d="M5 7v14c0 5 18 5 18 0V7z" fill="#b9bdc4"/><ellipse cx="14" cy="7" rx="9" ry="4" fill="#dfe2e7"/>',
    paint: '<path d="M4 5h16v7H4z" fill="#e8452c"/><path d="M20 8h4v7H13v3" fill="none" stroke="#555" stroke-width="2"/><path d="M11 18h4v7h-4z" fill="#555"/>', terrain: '<path d="M2 23l8-14 5 8 3-4 8 10z" fill="#4b974b"/><path d="M10 9l3 5h-6z" fill="#e8f3e8"/>', undo: '<path d="M10 6L4 12l6 6v-4c7 0 10 2 12 7 0-8-4-11-12-11z" fill="#0074bd"/>', redo: '<path d="M18 6l6 6-6 6v-4c-7 0-10 2-12 7 0-8 4-11 12-11z" fill="#0074bd"/>',
    dup: '<path d="M4 4h14v14H4z" fill="#dfe2e7" stroke="#777"/><path d="M10 10h14v14H10z" fill="#fff" stroke="#0074bd"/>', del: '<path d="M6 6l16 16M22 6L6 22" stroke="#d63a2f" stroke-width="4"/>', script: '<path d="M6 3h12l5 5v17H6z" fill="#fff" stroke="#777"/><path d="M9 11h10M9 15h10M9 19h6" stroke="#0074bd" stroke-width="2"/>', assets: '<path d="M3 5h22v18H3z" fill="#fff" stroke="#777"/><circle cx="9" cy="11" r="3" fill="#ffb400"/><path d="M4 22l7-7 4 4 4-6 6 9z" fill="#02b757"/>',
    convert: '<path d="M3 4h11v11H3z" fill="#b9bdc4"/><path d="M15 8h9v6h-3l5 6-6 0" fill="none" stroke="#0074bd" stroke-width="2"/><ellipse cx="13" cy="20" rx="5" ry="6" fill="#fff6e0" stroke="#c79a3a"/>', export: '<path d="M4 17v7h20v-7" fill="none" stroke="#555" stroke-width="2"/><path d="M14 20l-6-7h4V3h4v10h4z" fill="#00a2ff"/>', settings: '<path d="M4 8h20M4 14h20M4 20h20" stroke="#888" stroke-width="2"/><circle cx="10" cy="8" r="3" fill="#0074bd"/><circle cx="18" cy="14" r="3" fill="#0074bd"/><circle cx="8" cy="20" r="3" fill="#0074bd"/>', save: '<path d="M4 4h17l3 3v17H4z" fill="#0074bd"/><path d="M9 4h10v7H9zM8 15h12v9H8z" fill="#fff"/>', play: '<path d="M7 4l17 10L7 24z" fill="#02b757"/>' };
  Array.prototype.forEach.call(document.querySelectorAll('[data-ic]'), function (i) { i.innerHTML = '<svg viewBox="0 0 28 28" aria-hidden="true">' + ICON[i.dataset.ic] + '</svg>'; });
  function showTab(t) {
    Array.prototype.forEach.call(document.querySelectorAll('#stabs [data-tab]'), function (b) { b.classList.toggle('on', b.dataset.tab === t); });
    Array.prototype.forEach.call(document.querySelectorAll('#ribbon .grp'), function (g) { g.hidden = g.dataset.in.split(' ').indexOf(t) < 0; });
  }
  $('stabs').addEventListener('click', function (e) { var b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); }); showTab('home');
  var shape = 'block';
  $('shapes').onclick = function (e) { var b = e.target.closest('[data-shape]'); if (!b) return; shape = b.dataset.shape; Array.prototype.forEach.call(this.querySelectorAll('[data-shape]'), function (x) { x.classList.toggle('on', x === b); }); setTool('add'); };

  /* ---------------- project state ---------------- */
  var store = UN.projects(), proj = null, parts = [], sel = null, node = null, undoS = [], redoS = [], dirtyStatic = true, curScript = null, tool = 'select', color = '#c4281c', unsaved = false;
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function snapshot() { return JSON.stringify({ parts: parts, scripts: proj.data.scripts, terrain: terrainSnap() }); }
  function pushUndo() { undoS.push(snapshot()); if (undoS.length > 80) undoS.shift(); redoS = []; markUnsaved(); }
  function restore(s) { var o = JSON.parse(s); parts = o.parts; proj.data.scripts = o.scripts; terrainLoad(o.terrain || null); sel = null; refreshAll(); }
  function markUnsaved() { unsaved = true; $('saved').textContent = 'Not saved'; }
  UN.onSaveError(function (e) { unsaved = true; $('saved').textContent = 'Not saved'; toast('Could not save: ' + ((e && e.name === 'QuotaExceededError') ? 'this device is out of space' : 'storage error')); });
  function save(quiet) {
    if (!proj) return false;
    if (tDirty) terrainCommit();
    proj.data.parts = parts; proj.updated = Date.now();
    store = UN.projects(); store.projects[proj.id] = proj;
    if (!UN.saveProjects(store)) { toast('Could not save: this device is out of space'); return false; }
    unsaved = false; $('saved').textContent = 'Saved'; if (!quiet) toast('Saved on this device');
    return true;
  }
  function regMeshes(ms) { Object.keys(ms || {}).forEach(function (k) { if (ms[k] && ms[k].p) SE.addMesh(k, ms[k].p, ms[k].i); }); }
  function openProject(p) {
    regMeshes(p.data.meshes);
    proj = p; parts = p.data.parts; undoS = []; redoS = []; sel = null; curScript = null; terrainLoad((p.data.settings || {}).terrain || null);
    node = null; openN = { s0: 1 }; $('ptitle').textContent = p.title || 'Untitled'; if (parts.length) $('conv').hidden = true;
    document.title = (p.title || 'Untitled') + ' · Eggverse Studio'; loadLooks();
    eng.setSky(window.EggNests.SKIES[(p.data.settings || {}).sky] || window.EggNests.SKIES.day);
    $('home').hidden = true; $('editor').hidden = true; unsaved = false; $('saved').textContent = 'Saved';
    var bb = UN.bounds(UN.boxesOf(p.data)); cam.target = bb.c.slice(); cam.dist = Math.min(160, bb.r * 1.6); cam.yaw = .7; cam.pitch = .55;
    refreshAll(); out('Opened "' + (p.title || 'Untitled') + '"');
  }
  function newProject(t) {
    var p = { id: uid(), title: t.id === 'baseplate' ? 'My Nest' : 'My ' + t.name, desc: t.desc, tag: t.id === 'obby' ? 'Obby' : t.id === 'hangout' ? 'Hangout' : 'Other', color: t.color, data: t.make(), created: Date.now(), updated: Date.now(), publishedId: null };
    store = UN.projects(); store.projects[p.id] = p; UN.saveProjects(store); openProject(p);
  }

  /* ---------------- home (projects) ---------------- */
  function renderHome() {
    $('templates').innerHTML = window.EggStudioTemplates.map(function (t) { return '<button class="tcard" data-t="' + t.id + '"><i style="background:' + t.color + '"></i><b>' + esc(t.name) + '</b><span>' + esc(t.desc) + '</span></button>'; }).join('');
    store = UN.projects();
    var list = Object.keys(store.projects).map(function (k) { return store.projects[k]; }).sort(function (a, b) { return b.updated - a.updated; });
    $('projects').innerHTML = list.map(function (p) { return '<div class="prow"><i style="background:' + esc(p.color || '#1fa39a') + '"></i><b>' + esc(p.title || 'Untitled') + '</b><span>' + (p.data.parts || []).length + ' parts · ' + (p.data.scripts || []).length + ' scripts · ' + new Date(p.updated).toLocaleString() + (p.publishedId ? ' · published' : '') + '</span><button class="btn" data-open="' + p.id + '">Open</button><button class="btn grey" data-del="' + p.id + '">Delete</button></div>'; }).join('') || '<p>No projects yet. Pick a template above.</p>';
    $('homeClose').hidden = !proj;
  }
  $('home').addEventListener('click', function (e) {
    var t = e.target.closest('[data-t]'), o = e.target.closest('[data-open]'), d = e.target.closest('[data-del]');
    if (t) newProject(window.EggStudioTemplates.filter(function (x) { return x.id === t.dataset.t; })[0]);
    if (o) openProject(UN.projects().projects[o.dataset.open]);
    if (d && confirm('Delete this project from this device? This cannot be undone.')) { store = UN.projects(); delete store.projects[d.dataset.del]; UN.saveProjects(store); if (proj && proj.id === d.dataset.del) proj = null; renderHome(); }
  });
  $('homeClose').onclick = function () { if (proj) $('home').hidden = true; };
  $('bHome').onclick = function () { if (proj && unsaved) save(true); renderHome(); $('home').hidden = false; };
  $('imp').onchange = function () {
    var f = this.files[0]; if (!f) return;
    this.value = ''; if (f.size > 60e6) { toast('That file is too big (60 MB max)'); return; }
    var r = new FileReader();
    r.onload = function () {
      try {
        var o = JSON.parse(r.result); if (!o || !o.data || !Array.isArray(o.data.parts)) throw new Error('not a .nest file');
        o.data.parts = o.data.parts.filter(function (p) { return p && isFinite(p.x) && isFinite(p.y) && isFinite(p.z) && p.w > 0 && p.h > 0 && p.d > 0 && /^#[0-9a-f]{6}$/i.test(p.c); }).slice(0, 50000);
        o.data.scripts = (o.data.scripts || []).filter(function (s) { return s && typeof s.source === 'string'; }).slice(0, 1000).map(function (s) { var q = { name: String(s.name || 'Script').slice(0, 40), source: s.source.slice(0, 60000) }; if (s.cls) q.cls = s.cls; if (s.node != null) q.node = s.node; return q; });
        var p = { id: uid(), title: String(o.title || 'Imported Nest').slice(0, 40), desc: String(o.desc || '').slice(0, 300), tag: o.tag || 'Other', color: /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#1fa39a', data: o.data, created: Date.now(), updated: Date.now() };
        store = UN.projects(); store.projects[p.id] = p; UN.saveProjects(store); openProject(p);
      } catch (e) { toast('Could not import: ' + e.message); }
    };
    r.readAsText(f);
  };

  // join the object tree of an added model file to the open project's tree (its Workspace and StarterPack go into ours)
  function mergeTree(md, added) {
    if (!md.tree || !md.tree.length) return;
    var T = proj.data.tree || (proj.data.tree = []), map = {};
    function service(c) { for (var i = 0; i < T.length; i++) if (T[i].p === -1 && T[i].c === c) return i; T.push({ c: c, n: c, p: -1 }); return T.length - 1; }
    if (T.length + md.tree.length > 100000) { out('The model\'s objects did not fit in the object tree (100,000 max): its scripts may not find them.', true); return; }
    md.tree.forEach(function (n, i) {
      if (n.p === -1) { map[i] = service(n.c); return; }
      var q = JSON.parse(JSON.stringify(n)); q.p = map[n.p]; map[i] = T.length; T.push(q);
    });
    added.forEach(function (p) { if (p.k != null) p.k = map[p.k]; });
    md.tree.forEach(function (n, i) {
      if (n.p === -1) return;
      var dest = T[map[i]], a = dest.a;
      if (n.k != null) dest.k = map[i];
      if (a && a.ref != null) a.ref = map[a.ref];
      if (a && a.links) Object.keys(a.links).forEach(function (k) { a.links[k] = map[a.links[k]]; });
    });
    md.scripts.forEach(function (s) { if (s.node != null) s.node = map[s.node]; });
    if (md.anims && md.anims.length) proj.data.anims = (proj.data.anims || []).concat(md.anims).slice(0, 40);
    if (md.meshes) { proj.data.meshes = Object.assign(proj.data.meshes || {}, md.meshes); regMeshes(md.meshes); }
    var st = proj.data.settings || (proj.data.settings = {}); if (md.settings.gear) st.gear = (st.gear || 0) + md.settings.gear;
  }
  /* ---------------- converter: Roblox Studio files -> Nest (read on this device) ---------------- */
  $('rbxBtn').addEventListener('click', function (e) { if (!$('rbxOk').checked) { e.preventDefault(); $('rbxMsg').textContent = 'Tick the box first: only import things you made or may use.'; } });
  function openConv() { if (proj && unsaved) save(true); $('convIn').hidden = false; $('convOut').hidden = true; $('rbxMsg').textContent = ''; $('home').hidden = true; $('conv').hidden = false; }
  $('bConv').onclick = $('homeConv').onclick = openConv;
  $('conv').querySelector('[data-close]').addEventListener('click', function () { if (!proj) { renderHome(); $('home').hidden = false; } });
  ['dragover', 'dragleave', 'drop'].forEach(function (n) {
    $('rbxBtn').addEventListener(n, function (e) {
      e.preventDefault(); this.classList.toggle('over', n === 'dragover');
      if (n !== 'drop' || $('rbxImp').disabled) return;
      if (!$('rbxOk').checked) { $('rbxMsg').textContent = 'Tick the box first: only import things you made or may use.'; return; }
      var f = e.dataTransfer.files[0]; if (f && /\.rbx[lm]x?$/i.test(f.name)) convertFile(f); else $('rbxMsg').textContent = 'Drop a .rbxl, .rbxlx, .rbxm or .rbxmx file.';
    });
  });
  function li(l) { return '<ul>' + l.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; }
  // what came in, what still needs a file, and what will not be the same
  function showReport(name, res) {
    var st = res.stats, need = AS.needs(res.data).filter(function (e) { return !AS.linked(res.data, e); }), kinds = {};
    need.forEach(function (e) { kinds[e.kind] = (kinds[e.kind] || 0) + 1; });
    var WORD = { image: 'pictures', sound: 'sounds', mesh: 'meshes', animation: 'animations' };
    $('convOut').innerHTML = '<h3>' + esc(name) + ' is now a Nest</h3><div class="cstats">' + [['parts', 'parts'], ['scripts', 'scripts'], ['objects', 'objects'], ['gui', 'GUI objects'], ['pictures', 'decals'], ['sounds', 'sounds'], ['tools', 'tools']].filter(function (k) { return st[k[0]]; }).map(function (k) { return '<span><b>' + st[k[0]].toLocaleString('en-US') + '</b>' + k[1] + '</span>'; }).join('') + '</div>' +
      (need.length ? '<h3>Needs its files</h3><p>' + Object.keys(kinds).map(function (k) { return kinds[k] + ' ' + WORD[k]; }).join(', ') + ' are only ids inside the place. Bring them from Roblox with your key, or upload them.</p>' : '') +
      (res.issues.length ? '<h3>Not the same as in Roblox</h3>' + li(res.issues) : '') + '<h3>Details</h3>' + li(res.report) +
      '<div class="rowb">' + (need.length ? '<button class="btn green" data-go="assets">Add the assets</button>' : '') + '<button class="btn' + (need.length ? ' grey' : ' green') + '" data-go="edit">Open in Studio</button><button class="btn grey" data-go="nest">Download .nest</button></div>';
    $('convIn').hidden = true; $('convOut').hidden = false; $('conv').hidden = false;
  }
  $('convOut').onclick = function (e) { var b = e.target.closest('[data-go]'); if (!b) return; if (b.dataset.go === 'nest') { exportNest(); return; } $('conv').hidden = true; if (b.dataset.go === 'assets') openAssets(); };
  function convertPlace(buffer, name) {
    // XML requires DOMParser. Move the expensive binary decoder off the UI thread.
    if (!window.Worker || new TextDecoder().decode(buffer.slice(0, 8)) !== '<roblox!') {
      return window.EggRbx.convert(buffer, name);
    }
    return new Promise(function (resolve, reject) {
      var decoder = new Worker('/js/rbx-worker.js');
      decoder.onmessage = function (event) {
        decoder.terminate();
        if (event.data.error) reject(new Error(event.data.error));
        else resolve(event.data);
      };
      decoder.onerror = function (event) {
        decoder.terminate();
        reject(new Error(event.message || 'Decoder could not start. Reload and retry.'));
      };
      decoder.postMessage({ buffer: buffer, name: name }, [buffer]);
    });
  }
  $('rbxImp').onchange = function () {
    var f = this.files[0]; this.value = ''; if (f) convertFile(f);
  };
  function convertFile(f) {
    if (f.size > 60e6) { $('rbxMsg').textContent = 'That file is too big (60 MB max).'; return; }
    $('rbxMsg').textContent = 'Converting…';
    $('rbxImp').disabled = true;
    var target = proj;
    var r = new FileReader();
    r.onload = async function () {
      try {
        var res = await convertPlace(r.result, f.name);
        if (target !== proj) throw new Error('The project changed during import. Please retry.');
        $('rbxMsg').textContent = '';
        var isModel = /\.rbxmx?$/i.test(f.name), base = f.name.replace(/\.[^.]+$/, '').slice(0, 40);
        if (isModel && proj) {
          pushUndo();
          var room = 50000 - parts.length, add = res.data.parts.slice(0, Math.max(0, room)), t = cam.target;
          add.forEach(function (p) { p.x += Math.round(t[0]); p.z += Math.round(t[2]); delete p.spawn; parts.push(p); });
          // a model added to an open project: its objects join the tree (Workspace and StarterPack)
          mergeTree(res.data, add);
          res.data.scripts.forEach(function (s) { if (proj.data.scripts.length < 1000) proj.data.scripts.push(s); });
          dirtyStatic = true; renderExplorer(); renderScripts(); markUnsaved(); $('home').hidden = true; $('conv').hidden = true; loadLooks();
          out('Added model "' + base + '": ' + add.length + ' parts' + (add.length < res.data.parts.length ? ' (the Nest is full at 50,000)' : '') + '.');
        } else {
          var p = { id: uid(), title: base || 'Imported Nest', desc: 'Imported from ' + f.name, tag: 'Other', color: '#1fa39a', data: res.data, created: Date.now(), updated: Date.now() };
          store = UN.projects(); store.projects[p.id] = p; UN.saveProjects(store); openProject(p); showReport(p.title, res);
        }
        (res.issues || []).forEach(function (l) { out(l, true); });
        res.report.forEach(function (l, i) { out(l, i > 0 && /left out|did not fit|not imported/i.test(l)); });
      } catch (e) { $('rbxMsg').textContent = 'Could not import: ' + e.message; }
      finally { $('rbxImp').disabled = false; }
    };
    r.onerror = function () { $('rbxImp').disabled = false; $('rbxMsg').textContent = 'Could not read the file.'; };
    r.readAsArrayBuffer(f);
  };

  /* ---------------- 3D view ---------------- */
  var cv = $('view'), eng = SE.create(cv, {}), cam = { target: [0, 0, 0], dist: 70, yaw: .7, pitch: .55 }, keys = {}, hover = null;
  function resize() { var r = cv.getBoundingClientRect(), d = Math.min(1.5, window.devicePixelRatio || 1); eng.resize(Math.max(1, Math.round(r.width * d)), Math.max(1, Math.round(r.height * d))); }
  addEventListener('resize', resize);
  function camEye() { var cp = Math.cos(cam.pitch); return [cam.target[0] + Math.sin(cam.yaw) * cp * cam.dist, cam.target[1] + Math.sin(cam.pitch) * cam.dist, cam.target[2] + Math.cos(cam.yaw) * cp * cam.dist]; }
  function boxes() { return parts.map(function (p, i) { var b = { x: p.x, y: p.y, z: p.z, w: p.w, h: p.h, d: p.d, c: hex(p.c), i: i }; if (p.lava) b.lava = 1; if (p.smooth || p.water) b.smooth = 1; if (p.invisible) b.hidden = 1; if (p.shape && p.shape !== 'block') b.shape = p.shape; if (p.mesh) b.mesh = p.mesh; if (p.r) b.r = p.r; if (p.s) b.s = p.s; if (p.k != null) b.k = p.k; if (p.mt) b.mt = p.mt; if (p.alpha != null && p.alpha < .97 && !p.invisible) { b.alpha = Math.max(.12, p.alpha); b.glassy = 1; } return b; }).concat(tBoxes); }
  // the linked files, shown in the view
  function loadLooks() {
    var p = proj; dirtyStatic = true; if (!p || !CFG.server || !Object.keys(p.data.assets || {}).length) return;
    AS.loadMine(true).catch(function () {}).then(function () { return AS.loadMeshes(p.data); }).then(function () { if (proj === p) dirtyStatic = true; });
  }
  /* ---------------- terrain (voxels of 4 studs, see js/terrain.js) ---------------- */
  var TR = window.EggTerrain, tv = null, tset = null, tBoxes = [], tDirty = false, tMat = 1, tSize = 3, tMode = 'add';
  function terrainLoad(t) { tset = t ? { r: t.r, o: t.o.slice(), n: t.n.slice() } : null; tv = null; if (t) try { tv = TR.decode(t); } catch (e) { tset = null; } tDirty = false; meshTerrain(); }
  function terrainSnap() { if (!tset || !tv) return null; return { r: tset.r, o: tset.o, n: tset.n, d: TR.encode(tv) }; }
  function terrainCommit() { if (!proj) return; var st = proj.data.settings || (proj.data.settings = {}); if (tset && tv) st.terrain = terrainSnap(); else delete st.terrain; tDirty = false; }
  function meshTerrain() { tBoxes = []; if (tset && tv) { tBoxes = TR.toBoxes(tset, tv).map(function (q) { var m = TR.MATS[q.mat] || TR.MATS[2]; var b = { x: q.x, y: q.y, z: q.z, w: q.w, h: q.h, d: q.d, c: hex(m[1]), smooth: 1, terrain: 1 }; if (m[2] === 'w') { b.glassy = 1; } if (m[2] === 'l') b.lava = 1; return b; }); } dirtyStatic = true; }
  function terrainEnsure() {
    if (tset) return;
    tset = { r: 4, o: [-512, -64, -512], n: [256, 48, 256] }; tv = new Uint8Array(tset.n[0] * tset.n[1] * tset.n[2]);
  }
  // fills (or clears, or repaints) a ball of voxels around a point
  function brush(p, mode) {
    terrainEnsure();
    var r = tset.r, n = tset.n, o = tset.o, rad = tSize, cx = Math.floor((p[0] - o[0]) / r), cy = Math.floor((p[1] - o[1]) / r), cz = Math.floor((p[2] - o[2]) / r), ch = 0;
    for (var y = cy - rad; y <= cy + rad; y++) for (var z = cz - rad; z <= cz + rad; z++) for (var x = cx - rad; x <= cx + rad; x++) {
      if (x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2]) continue;
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) + (z - cz) * (z - cz) > rad * rad + .5) continue;
      var i = (y * n[2] + z) * n[0] + x;
      if (mode === 'add' && !tv[i]) { tv[i] = tMat; ch++; } else if (mode === 'remove' && tv[i]) { tv[i] = 0; ch++; } else if (mode === 'paint' && tv[i] && tv[i] !== tMat) { tv[i] = tMat; ch++; }
    }
    if (ch) { tDirty = true; markUnsaved(); meshTerrain(); }
    return ch;
  }
  function terrainAt(h) { // where a click lands: on the surface for Add, inside the ground for Remove and Paint
    var r = tset ? tset.r : 4, k = tMode === 'add' ? .5 : -.5;
    return [h.p[0] + h.n[0] * r * k, h.p[1] + h.n[1] * r * k, h.p[2] + h.n[2] * r * k];
  }
  function generate(kind, size, mat) {
    var r = 4, nx = Math.max(8, Math.min(512, Math.round(size / r))), ny = kind === 'flat' ? 8 : 40;
    tset = { r: r, o: [-nx * r / 2, -ny * r + (kind === 'flat' ? 0 : 64), -nx * r / 2], n: [nx, ny, nx] }; tv = new Uint8Array(nx * ny * nx);
    function hgt(x, z) { if (kind === 'flat') return ny; var a = Math.sin(x * .07) * Math.cos(z * .06) * 5 + Math.sin(x * .021 + 1.3) * Math.sin(z * .025 + .4) * 9 + Math.sin((x + z) * .11) * 1.5; return Math.max(2, Math.min(ny, Math.round(ny - 16 + a))); }
    var water = kind === 'hills' ? ny - 19 : -1;
    for (var z = 0; z < nx; z++) for (var x = 0; x < nx; x++) {
      var h = hgt(x, z);
      for (var y = 0; y < ny; y++) {
        var i = (y * nx + z) * nx + x;
        if (y < h) tv[i] = y === h - 1 ? (h - 1 <= water ? 3 : mat) : y > h - 4 ? 2 : 4;
        else if (y <= water) tv[i] = 5;
      }
    }
    tDirty = true; markUnsaved(); meshTerrain();
  }
  function renderTerrainPanel() {
    var mats = TR.MATS.map(function (m, i) { return m ? '<option value="' + i + '"' + (i === tMat ? ' selected' : '') + '>' + m[0] + '</option>' : ''; }).join('');
    $('props').innerHTML = '<p class="empty" style="text-align:left">Click and drag on the ground. Terrain is made of 4-stud blocks.</p>' +
      '<div class="tmodes">' + ['add', 'remove', 'paint'].map(function (m) { return '<button data-tm="' + m + '" class="' + (m === tMode ? 'on' : '') + '">' + { add: '＋ Add', remove: '− Remove', paint: ' Paint' }[m] + '</button>'; }).join('') + '</div>' +
      '<label>Material<select id="tMat">' + mats + '</select></label>' +
      '<label>Brush size <input id="tSize" type="range" min="1" max="8" value="' + tSize + '"></label>' +
      '<div class="ph" style="margin-top:8px">Generate</div><label>Kind<select id="tKind"><option value="hills">Hills, lake and beach</option><option value="flat">Flat ground</option></select></label>' +
      '<label>Size (studs)<input id="tGen" type="number" min="64" max="2048" step="64" value="512"></label>' +
      '<div class="row"><button class="btn" id="tGo">Generate</button><button class="btn" id="tClear">Clear terrain</button></div>' +
      '<p class="empty" style="text-align:left">' + (tset ? 'Terrain: ' + tset.n.join(' × ') + ' blocks.' : 'No terrain yet.') + ' To bring terrain from Roblox Studio, see <a href="/docs.html#terrain" target="_blank">Docs → Terrain</a>.</p>';
    $('tMat').onchange = function () { tMat = +this.value; };
    $('tSize').oninput = function () { tSize = +this.value; };
    Array.prototype.forEach.call($('props').querySelectorAll('[data-tm]'), function (b) { b.onclick = function () { tMode = b.dataset.tm; renderTerrainPanel(); }; });
    $('tGo').onclick = function () { if (tset && !confirm('Replace the terrain you have?')) return; pushUndo(); generate($('tKind').value, +$('tGen').value || 512, tMat); renderTerrainPanel(); };
    $('tClear').onclick = function () { if (!tset || !confirm('Remove all terrain?')) return; pushUndo(); tset = null; tv = null; tDirty = true; markUnsaved(); meshTerrain(); renderTerrainPanel(); };
  }
  var cache = [];
  function rayAt(px, py) { var r = cv.getBoundingClientRect(); return eng.ray((px - r.left) / r.width * 2 - 1, -((py - r.top) / r.height * 2 - 1)); }
  function pick(px, py) { var r = rayAt(px, py); return SE.rayBoxes(r.o, r.d, cache, 2000); }
  var last = performance.now(), T = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    var dt = Math.min(.05, (t - last) / 1000); last = t; T += dt;
    if (document.activeElement === cv || document.activeElement === document.body) {
      var sp = cam.dist * .9 * dt, fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
      if (keys.KeyW) { cam.target[0] += fx * sp; cam.target[2] += fz * sp; } if (keys.KeyS) { cam.target[0] -= fx * sp; cam.target[2] -= fz * sp; }
      if (keys.KeyA) { cam.target[0] += fz * sp; cam.target[2] -= fx * sp; } if (keys.KeyD) { cam.target[0] -= fz * sp; cam.target[2] += fx * sp; }
      if (keys.KeyE) cam.target[1] += sp; if (keys.KeyQ) cam.target[1] -= sp;
    }
    if (!proj) return;
    if (dirtyStatic) { cache = boxes(); AS.dress(proj.data, cache, function () { dirtyStatic = true; }); eng.setStatic(cache); eng.pictures = AS.pictures(proj.data, cache); dirtyStatic = false; }
    var list = [];
    cache.forEach(function (b) { if (b.glassy && !b.terrain) { var pm = SE.partMatrix(b); list.push({ mesh: pm.mesh, m: pm.m, c: b.c, alpha: b.alpha }); } });
    parts.forEach(function (p, i) { if (p.invisible) list.push({ mesh: 'cube', m: M.chain(M.T(p.x + p.w / 2, p.y + p.h / 2, p.z + p.d / 2), M.S(p.w, p.h, p.d)), c: hex(p.c), alpha: .3 }); });
    var s = sel != null ? parts[sel] : null;
    if (s) list.push({ mesh: 'cube', m: M.chain(M.T(s.x + s.w / 2, s.y + s.h / 2, s.z + s.d / 2), M.S(s.w + .25, s.h + .25, s.d + .25)), c: [.2, .6, 1], alpha: .28 + .1 * Math.sin(T * 6), glow: .8 });
    if (hover && tool === 'add') { var g = ghostAt(hover); if (g) list.push({ mesh: 'cube', m: M.chain(M.T(g.x + g.w / 2, g.y + g.h / 2, g.z + g.d / 2), M.S(g.w, g.h, g.d)), c: hex(color), alpha: .45 }); }
    eng.render({ eye: camEye(), target: cam.target, fov: 1, far: 1500 }, list, T);
  }

  /* ---------------- input ---------------- */
  var drag = null;
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  cv.addEventListener('pointerdown', function (e) {
    cv.focus(); try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, b: e.button, moved: false, part: null };
    if (e.button === 0 && tool === 'terrain') { var th = pick(e.clientX, e.clientY); if (th) { pushUndo(); brush(terrainAt(th), tMode); drag.terrain = performance.now(); } }
    if (e.button === 0 && tool === 'move') { var h = pick(e.clientX, e.clientY); if (h && h.box.i === sel) { pushUndo(); drag.part = { y: parts[sel].y + parts[sel].h, off: null }; } }
  });
  cv.addEventListener('pointermove', function (e) {
    if (!drag) { if (tool === 'add') hover = pick(e.clientX, e.clientY); return; }
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    if (Math.hypot(drag.x - drag.sx, drag.y - drag.sy) > 4) drag.moved = true;
    if (drag.terrain) { if (performance.now() - drag.terrain > 70) { var th = pick(e.clientX, e.clientY); if (th) brush(terrainAt(th), tMode); drag.terrain = performance.now(); } return; }
    if (drag.part && sel != null) { // drag on a horizontal plane at the part's top
      var r = rayAt(e.clientX, e.clientY), p = parts[sel]; if (Math.abs(r.d[1]) < 1e-4) return;
      var t = (drag.part.y - r.o[1]) / r.d[1]; if (t < 0) return;
      var hx = r.o[0] + r.d[0] * t, hz = r.o[2] + r.d[2] * t;
      if (!drag.part.off) drag.part.off = [p.x - hx, p.z - hz];
      var nx = Math.round(hx + drag.part.off[0]), nz = Math.round(hz + drag.part.off[1]);
      if (nx !== p.x || nz !== p.z) { p.x = nx; p.z = nz; dirtyStatic = true; renderProps(); }
      return;
    }
    if (drag.b === 2 || drag.b === 1 || (drag.b === 0 && tool !== 'move' && drag.moved && e.pointerType !== 'mouse')) { cam.yaw -= dx * .006; cam.pitch = Math.max(-.2, Math.min(1.5, cam.pitch + dy * .005)); }
  });
  cv.addEventListener('pointerup', function (e) {
    var d = drag; drag = null; if (!d || d.moved || d.b !== 0) return;
    var h = pick(e.clientX, e.clientY);
    if (tool === 'add') { if (h) addPart(h); return; }
    if (d.terrain || tool === 'terrain') return;
    if (tool === 'paint') { if (h && h.box.i != null) { pushUndo(); parts[h.box.i].c = color; dirtyStatic = true; select(h.box.i); } return; }
    select(h && h.box.i != null ? h.box.i : null);
  });
  cv.addEventListener('wheel', function (e) { e.preventDefault(); cam.dist = Math.max(4, Math.min(600, cam.dist * (1 + Math.max(-.3, Math.min(.3, e.deltaY * .001))))); }, { passive: false });
  addEventListener('keydown', function (e) {
    var inField = /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '');
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); save(); return; }
    if (inField) return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); undo(); return; }
    if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyY' || (e.shiftKey && e.code === 'KeyZ'))) { e.preventDefault(); redo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD') { e.preventDefault(); dup(); return; }
    if (e.code === 'Delete' || e.code === 'Backspace') { del(); return; }
    if (/^Digit[1-5]$/.test(e.code)) { setTool(['select', 'move', 'add', 'paint', 'terrain'][+e.code.slice(5) - 1]); return; }
    if (e.code === 'KeyF' && sel != null) { var p = parts[sel]; cam.target = [p.x + p.w / 2, p.y + p.h / 2, p.z + p.d / 2]; cam.dist = Math.max(12, Math.max(p.w, p.h, p.d) * 2.5); return; }
    if (sel != null && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].indexOf(e.code) >= 0) {
      e.preventDefault(); pushUndo(); var q = parts[sel], st = e.shiftKey ? 1 : (e.altKey ? .2 : 1), fw = Math.abs(Math.sin(cam.yaw)) > Math.abs(Math.cos(cam.yaw));
      var dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.code];
      if (dir) { var ax = dir[0], az = dir[1]; if (fw) { var tmp = ax; ax = az * (Math.sin(cam.yaw) > 0 ? 1 : -1); az = -tmp * (Math.sin(cam.yaw) > 0 ? 1 : -1); } else if (Math.cos(cam.yaw) < 0) { ax = -ax; az = -az; } q.x = round(q.x + ax * st); q.z = round(q.z + az * st); }
      if (e.code === 'PageUp') q.y = round(q.y + st); if (e.code === 'PageDown') q.y = round(q.y - st);
      dirtyStatic = true; renderProps(); return;
    }
    keys[e.code] = true;
  });
  addEventListener('keyup', function (e) { keys[e.code] = false; });
  addEventListener('blur', function () { keys = {}; });
  function round(v) { return Math.round(v * 100) / 100; }

  /* ---------------- editing ---------------- */
  function ghostAt(h) {
    var w = 4, hh = shape === 'block' ? 1 : shape === 'ball' ? 4 : 2, d = shape === 'ball' || shape === 'cwedge' ? 4 : 2, c = h.p.map(function (v, i) { return v + h.n[i] * ([w, hh, d][i] * .5 + .01); });
    return { x: Math.round(c[0] - w / 2), y: Math.round(c[1] - hh / 2), z: Math.round(c[2] - d / 2), w: w, h: hh, d: d };
  }
  function addPart(h) {
    if (parts.length >= 50000) { toast('50,000 parts is the most a Nest can have'); return; }
    var g = ghostAt(h), q = { name: 'Part', x: g.x, y: g.y, z: g.z, w: g.w, h: g.h, d: g.d, c: color }; if (shape !== 'block') q.shape = shape; pushUndo();
    parts.push(q); dirtyStatic = true; select(parts.length - 1);
  }
  function dup() { if (sel == null) return; pushUndo(); var c = JSON.parse(JSON.stringify(parts[sel])); c.x += 1; c.y += c.h; delete c.spawn; delete c.k; parts.push(c); dirtyStatic = true; select(parts.length - 1); }
  function del() { if (sel == null) return; pushUndo(); parts.splice(sel, 1); sel = null; dirtyStatic = true; refreshAll(); }
  function undo() { if (!undoS.length) return; redoS.push(snapshot()); restore(undoS.pop()); markUnsaved(); }
  function redo() { if (!redoS.length) return; undoS.push(snapshot()); restore(redoS.pop()); markUnsaved(); }
  function select(i, fromTree) { sel = i == null ? null : i; if (!fromTree) node = null; if (sel != null && !fromTree) reveal(sel); renderExplorer(); renderProps(); }
  function setTool(t) { tool = t; hover = null; Array.prototype.forEach.call($('tools').children, function (b) { b.classList.toggle('on', b.dataset.tool === t); }); cv.style.cursor = t === 'add' ? 'copy' : t === 'move' ? 'move' : t === 'paint' || t === 'terrain' ? 'crosshair' : 'default'; if (t === 'terrain') renderTerrainPanel(); else renderProps(); }
  $('tools').onclick = function (e) { var b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); };
  $('bDup').onclick = dup; $('bDel').onclick = del; $('bUndo').onclick = undo; $('bRedo').onclick = redo; $('bSave').onclick = function () { save(); };

  /* ---------------- panels ---------------- */
  function refreshAll() { dirtyStatic = true; renderExplorer(); renderProps(); renderScripts(); }
  // the tree: services and objects of an imported game, plus the parts and scripts made here
  var openN = { s0: 1 }, T3 = null, rows = [], ROW = 20, LET = { Workspace: ['W', '#0074bd'], Model: ['M', '#8a5a2b'], Folder: ['F', '#d9a400'], Script: ['S', '#3c7a3c'], LocalScript: ['L', '#0a84d6'], ModuleScript: ['M', '#7b4fb5'], Decal: ['D', '#d3631c'], Texture: ['T', '#d3631c'], Sound: ['♪', '#b0367a'], Tool: ['T', '#8a5a2b'] };
  function buildTree() {
    var tr = (proj.data.tree || []), kids = {}, nodes = {}, byK = {}, ws = null, sss = null;
    function add(id, n) { nodes[id] = n; n.id = id; (kids[n.p] = kids[n.p] || []).push(id); }
    parts.forEach(function (p, i) { if (p.k != null) byK[p.k] = i; });
    tr.forEach(function (n, i) {
      if (n.k != null && byK[n.k] == null) return; // its part was deleted here
      if (n.p >= 0 && !nodes['t' + n.p]) return;
      var q = { p: n.p < 0 ? 'root' : 't' + n.p, n: n.n, c: n.c, t: i }; if (n.k != null) { q.part = byK[n.k]; q.n = parts[q.part].name; } add('t' + i, q);
      if (n.p < 0 && n.c === 'Workspace') ws = 't' + i; if (n.p < 0 && n.c === 'ServerScriptService') sss = 't' + i;
    });
    if (!ws) { ws = 's0'; add(ws, { p: 'root', n: 'Workspace', c: 'Workspace' }); kids.root.unshift(kids.root.pop()); }
    var loose = proj.data.scripts.map(function (s, i) { return i; }).filter(function (i) { var x = proj.data.scripts[i]; if (x.node != null && nodes['t' + x.node]) { nodes['t' + x.node].s = i; return false; } return true; });
    if (!sss && loose.length) { sss = 's1'; add(sss, { p: 'root', n: 'ServerScriptService', c: 'ServerScriptService' }); if (openN.s1 == null) openN.s1 = 1; }
    parts.forEach(function (p, i) { if (p.k == null || !tr[p.k]) add('p' + i, { p: ws, n: p.name || 'Part', c: 'Part', part: i }); });
    loose.forEach(function (i) { add('x' + i, { p: sss, n: proj.data.scripts[i].name, c: 'Script', s: i }); });
    if (openN[ws] == null) openN[ws] = 1;
    T3 = { nodes: nodes, kids: kids };
  }
  function renderExplorer() {
    if (!proj) return; buildTree();
    var q = $('xq').value.trim().toLowerCase(); rows = [];
    if (q) Object.keys(T3.nodes).forEach(function (id) { if (String(T3.nodes[id].n).toLowerCase().indexOf(q) >= 0) rows.push([id, 0]); });
    else { var st = (T3.kids.root || []).slice().reverse().map(function (id) { return [id, 0]; }); while (st.length) { var x = st.pop(); rows.push(x); if (openN[x[0]] && T3.kids[x[0]]) for (var k = T3.kids[x[0]], i = k.length - 1; i >= 0; i--) st.push([k[i], x[1] + 1]); } }
    drawRows();
  }
  function drawRows() { // only the rows in view: a big place has tens of thousands
    var el = $('explorer'), a = Math.max(0, Math.floor(el.scrollTop / ROW) - 4), z = Math.min(rows.length, a + Math.ceil(el.clientHeight / ROW) + 8), h = '<div style="height:' + rows.length * ROW + 'px"></div>';
    for (var i = a; i < z; i++) {
      var id = rows[i][0], n = T3.nodes[id], L = LET[n.c], p = n.part != null ? parts[n.part] : null, on = p ? n.part === sel : node === id, kid = T3.kids[id] && !$('xq').value.trim();
      h += '<div class="xi' + (on ? ' on' : '') + '" role="treeitem" aria-selected="' + on + '" data-id="' + id + '" style="top:' + i * ROW + 'px;padding-left:' + (4 + rows[i][1] * 14) + 'px"><span class="tw">' + (kid ? (openN[id] ? '▼' : '▶') : '') + '</span><i style="background:' + (p ? esc(p.c) : L ? L[1] : '#9aa3b2') + '">' + (p ? '' : L ? L[0] : '') + '</i>' + esc(n.n) + (p && p.spawn ? '<em>spawn</em>' : p && p.win ? '<em>finish</em>' : p && p.checkpoint ? '<em>checkpoint ' + p.checkpoint + '</em>' : '') + '</div>';
    }
    if (!rows.length) h += '<p class="empty">Nothing here.</p>';
    el.innerHTML = h;
  }
  $('explorer').addEventListener('scroll', drawRows); addEventListener('resize', function () { if (proj) drawRows(); });
  function reveal(i) {
    buildTree(); var id = Object.keys(T3.nodes).filter(function (k) { return T3.nodes[k].part === i; })[0]; if (!id) return;
    for (var p = T3.nodes[id].p; T3.nodes[p]; p = T3.nodes[p].p) openN[p] = 1;
    renderExplorer(); var at = rows.findIndex(function (r) { return r[0] === id; }), el = $('explorer'); if (at >= 0 && (at * ROW < el.scrollTop || at * ROW > el.scrollTop + el.clientHeight - ROW)) el.scrollTop = Math.max(0, at * ROW - el.clientHeight / 2);
  }
  $('xq').oninput = renderExplorer;
  $('explorer').onclick = function (e) {
    var x = e.target.closest('[data-id]'); if (!x) return; var id = x.dataset.id, n = T3.nodes[id];
    if (e.target.closest('.tw') && T3.kids[id]) { openN[id] = openN[id] ? 0 : 1; renderExplorer(); return; }
    if (tool === 'terrain') setTool('select');
    node = id; select(n.part != null ? n.part : null, true);
  };
  $('explorer').ondblclick = function (e) {
    var x = e.target.closest('[data-id]'); if (!x || e.target.closest('.tw')) return; var n = T3.nodes[x.dataset.id];
    if (n.s != null) openScript(n.s); else if (n.part != null) { var p = parts[n.part]; cam.target = [p.x + p.w / 2, p.y + p.h / 2, p.z + p.d / 2]; } else if (T3.kids[n.id]) { openN[n.id] = openN[n.id] ? 0 : 1; renderExplorer(); }
  };
  $('explorer').onkeydown = function (e) {
    var id = sel != null ? (rows.filter(function (r) { return T3.nodes[r[0]].part === sel; })[0] || [])[0] : node, i = rows.findIndex(function (r) { return r[0] === id; });
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') i = Math.max(0, Math.min(rows.length - 1, i + (e.code === 'ArrowDown' ? 1 : -1)));
    else if ((e.code === 'ArrowRight' || e.code === 'ArrowLeft') && id) { openN[id] = e.code === 'ArrowRight' ? 1 : 0; e.preventDefault(); e.stopPropagation(); renderExplorer(); return; }
    else if (e.code === 'Enter' && id && T3.nodes[id].s != null) { e.preventDefault(); openScript(T3.nodes[id].s); return; } else return;
    e.preventDefault(); e.stopPropagation(); if (!rows[i]) return; node = rows[i][0]; if (i * ROW < this.scrollTop) this.scrollTop = i * ROW; else if ((i + 1) * ROW > this.scrollTop + this.clientHeight) this.scrollTop = (i + 1) * ROW - this.clientHeight; var n = T3.nodes[node]; select(n.part != null ? n.part : null, true);
  };
  // an object that is not a part: what it is and the file it uses
  function nodeProps() {
    var n = T3 && T3.nodes[node], a = n && n.t != null && (proj.data.tree[n.t].a || {}); if (!n) return false;
    var ids = a ? [a.pic, a.tex, a.sid, a.meshId, a.aid, a.gui && a.gui.Image].filter(Boolean) : [];
    $('props').innerHTML = '<label>Name<input value="' + esc(n.n) + '" readonly></label><label>Class<input value="' + esc(n.c) + '" readonly></label>' + (a && a.face != null ? '<label>Face<input value="' + AS.FACE[a.face] + '" readonly></label>' : '') +
      ids.map(function (u) { var k = AS.canon(u), v = (proj.data.assets || {})[k]; return '<label>Asset<input value="' + esc(k) + '" readonly></label><p class="note">' + (v ? 'Uses your file #' + v + '.' : 'No file yet.') + '</p>'; }).join('') + (ids.length ? '<button class="btn" id="pAs">Open Game Assets</button>' : '') + (n.s != null ? '<button class="btn" id="pSc">Open script</button>' : '');
    if ($('pAs')) $('pAs').onclick = openAssets; if ($('pSc')) $('pSc').onclick = function () { openScript(n.s); }; return true;
  }
  function num(n, v) { return '<label>' + n + '<input type="number" step="any" data-k="' + n.toLowerCase() + '" value="' + v + '"></label>'; }
  function renderProps() {
    if (tool === 'terrain') { renderTerrainPanel(); return; }
    if (sel == null && node && proj && nodeProps()) return;
    if (sel == null || !parts[sel]) { $('props').innerHTML = '<p class="empty">Select a part to edit it.<br><br>Tip: press <b>F</b> to look at the selected part.</p>'; return; }
    var p = parts[sel];
    $('props').innerHTML = '<label>Name<input data-k="name" maxlength="40" value="' + esc(p.name || 'Part') + '"></label>' +
      '<div class="tri"><b>Position</b>' + num('X', p.x) + num('Y', p.y) + num('Z', p.z) + '</div><div class="tri"><b>Size</b>' + num('W', p.w) + num('H', p.h) + num('D', p.d) + '</div>' +
      '<label>Color<input type="color" data-k="c" value="' + esc(p.c) + '"></label>' +
      '<label>Shape<select data-k="shape">' + [['block', 'Block'], ['wedge', 'Wedge'], ['cwedge', 'Corner wedge'], ['ball', 'Ball'], ['cyl', 'Cylinder']].concat(p.mesh ? [['mesh', 'Mesh']] : []).map(function (o) { return '<option value="' + o[0] + '"' + ((p.shape || 'block') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      '<label>Material<select data-k="mt">' + [[0, 'Plastic'], [4, 'Wood'], [5, 'Wood planks'], [6, 'Brick'], [7, 'Stone'], [8, 'Grass or fabric'], [9, 'Metal plate'], [10, 'Neon']].map(function (o) { return '<option value="' + o[0] + '"' + ((p.mt || 0) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      FLAGS.map(function (f) { return '<label class="ck"><input type="checkbox" data-f="' + f[0] + '"' + (p[f[0]] ? ' checked' : '') + '> ' + f[1] + '</label>'; }).join('') +
      '<label>Checkpoint number (0 = none)<input type="number" min="0" max="999" data-k="checkpoint" value="' + (p.checkpoint || 0) + '"></label>' +
      '<p class="note">Scripts find this part with <code>world.find("' + esc(p.name || 'Part') + '")</code></p>';
  }
  $('props').addEventListener('change', function (e) {
    var el = e.target, p = parts[sel]; if (!p) return; pushUndo();
    if (el.dataset.f) { if (el.checked) p[el.dataset.f] = 1; else delete p[el.dataset.f]; }
    else {
      var k = el.dataset.k, v = el.value;
      if (k === 'name') { var r = F.check(v); if (r.action === 'blocked') { toast('That name is not allowed'); renderProps(); return; } p.name = v.slice(0, 40) || 'Part'; }
      else if (k === 'c') { p.c = v; color = v; renderPal(); }
      else if (k === 'shape') { if (v === 'block') delete p.shape; else p.shape = v; }
      else if (k === 'mt') { if (+v) { p.mt = +v; p.smooth = 1; } else delete p.mt; }
      else if (k === 'checkpoint') { var c = Math.max(0, Math.floor(+v || 0)); if (c) p.checkpoint = c; else delete p.checkpoint; }
      else { var map = { x: 'x', y: 'y', z: 'z', w: 'w', h: 'h', d: 'd' }, f = +v; if (!isFinite(f)) return; if ('whd'.indexOf(k) >= 0) { f = Math.max(.1, Math.min(1024, f)); delete p.r; delete p.s; } else f = Math.max(-4000, Math.min(4000, f)); p[map[k]] = round(f); }
    }
    dirtyStatic = true; renderExplorer();
  });
  function renderPal() { $('pal').innerHTML = PALETTE.map(function (c) { return '<button data-c="' + c + '" style="background:' + c + '"' + (c === color ? ' class="on"' : '') + ' aria-label="' + c + '"></button>'; }).join(''); }
  $('pal').onclick = function (e) { var b = e.target.closest('[data-c]'); if (!b) return; color = b.dataset.c; renderPal(); if (sel != null && tool !== 'paint') { pushUndo(); parts[sel].c = color; dirtyStatic = true; renderProps(); renderExplorer(); } };

  /* ---------------- scripts ---------------- */
  function renderScripts() { renderExplorer(); }
  $('bNewScript').onclick = function () { if (!proj) return; var s = proj.data.scripts; if (s.length >= 200) { toast('200 scripts is the most'); return; } if (curScript != null) commitScript(); pushUndo(); s.push({ name: 'Script' + (s.length + 1), source: '-- New script\nprint("Hello from " .. script.name)\n' }); renderScripts(); openScript(s.length - 1); };
  function openScript(i) { commitScript(); curScript = i; var s = proj.data.scripts[i]; $('edName').textContent = s.name; $('code').value = s.source; $('editor').hidden = false; lines(); renderScripts(); $('code').focus(); }
  function commitScript() { if (curScript == null || !proj || !proj.data.scripts[curScript]) return; var s = proj.data.scripts[curScript]; if (s.source !== $('code').value) { s.source = $('code').value.slice(0, 60000); markUnsaved(); } }
  function lines() { var n = $('code').value.split('\n').length, t = ''; for (var i = 1; i <= n; i++) t += i + '\n'; $('edLines').textContent = t; $('edLines').scrollTop = $('code').scrollTop; }
  $('code').addEventListener('input', function () { lines(); commitScript(); });
  $('code').addEventListener('scroll', function () { $('edLines').scrollTop = this.scrollTop; });
  $('code').addEventListener('keydown', function (e) {
    if (e.key === 'Tab') { e.preventDefault(); var t = this, a = t.selectionStart; t.value = t.value.slice(0, a) + '  ' + t.value.slice(t.selectionEnd); t.selectionStart = t.selectionEnd = a + 2; lines(); commitScript(); }
    else if (e.key === 'Enter') { var t2 = this, b = t2.selectionStart, ls = t2.value.lastIndexOf('\n', b - 1) + 1, ind = /^\s*/.exec(t2.value.slice(ls, b))[0]; if (/(then|do|function\s*\(.*\)|else|repeat|\{)\s*$/.test(t2.value.slice(ls, b))) ind += '  '; e.preventDefault(); t2.value = t2.value.slice(0, b) + '\n' + ind + t2.value.slice(t2.selectionEnd); t2.selectionStart = t2.selectionEnd = b + 1 + ind.length; lines(); commitScript(); }
  });
  $('edClose').onclick = function () { commitScript(); curScript = null; $('editor').hidden = true; renderScripts(); };
  $('edRename').onclick = function () { var s = proj.data.scripts[curScript]; var n = prompt('Script name', s.name); if (n && F.check(n).action !== 'blocked') { s.name = n.slice(0, 40); $('edName').textContent = s.name; renderScripts(); markUnsaved(); } };
  $('edDel').onclick = function () { if (!confirm('Delete this script?')) return; pushUndo(); proj.data.scripts.splice(curScript, 1); curScript = null; $('editor').hidden = true; renderScripts(); };

  /* ---------------- settings, play, publish ---------------- */
  $('bSettings').onclick = function () {
    if (!proj) return; var f = $('setForm'), s = proj.data.settings || (proj.data.settings = {});
    f.title.value = proj.title || ''; f.desc.value = proj.desc || ''; f.tag.value = proj.tag || 'Other'; f.color.value = proj.color || '#1fa39a'; f.sky.value = s.sky || 'day'; f.maxPlayers.value = s.maxPlayers || 12;
    ['build', 'paint', 'delete', 'sword', 'blaster'].forEach(function (t) { f['t_' + t].checked = (s.tools || []).indexOf(t) >= 0; });
    $('roomSet').hidden = !(proj.data.tree || []).length; f.sync.checked = s.sync !== false; f.shop.value = (s.shop || []).map(function (x) { return x.kind + ' ' + x.id + ' ' + x.price + ' ' + x.name; }).join('\n');
    f.places.value = Object.keys(s.places || {}).map(function (k) { return k + ' /play.html?nest=u-' + s.places[k]; }).join('\n');
    $('settings').hidden = false;
  };
  /* ---------------- game assets: the files behind the content ids (see js/assets.js) ---------------- */
  var KIND = { image: 'Decals, textures and pictures', sound: 'Sounds', mesh: 'Meshes', animation: 'Animations' }, busy = false, stopAd = false, mineBy = {};
  function keyState() { if (!CFG.server || !Store.loggedIn()) return; Store.api('/ad/rbxkey').then(function (j) { if (!j.owner) return; $('adKeep').hidden = !!j.env; $('adSave').checked = j.saved; $('adKey').placeholder = j.saved ? 'Using the key kept on the server' : 'Roblox API key'; $('adState').textContent = j.saved ? 'Your files stay at Roblox. Cache on the server: ' + (j.cache / 1e6).toFixed(1) + ' of ' + Math.round(j.max / 1e6) + ' MB.' : ''; }).catch(function () {}); }
  $('adSave').onchange = function () { if (!this.checked) Store.api('/ad/rbxkey', { key: '' }).then(function () { toast('The key was removed from the server'); keyState(); }, function (e) { toast(e.message); }); };
  function openAssets() { if (!proj) return; keyState(); $('assets').hidden = false; $('adMsg').textContent = ''; drawAssets(); AS.loadMine(true).then(function (l) { mineBy = {}; l.forEach(function (a) { mineBy[a.id] = a; }); drawAssets(); }).catch(function () {}); }
  $('bAssets').onclick = openAssets;
  function drawAssets() {
    var l = AS.needs(proj.data), d = proj.data, by = {}; l.forEach(function (e, i) { e.i = i; (by[e.kind] = by[e.kind] || []).push(e); });
    $('rbxBox').hidden = !l.length; if (l.some(function (e) { return !AS.linked(d, e); }) && !$('rbxBox').dataset.seen) { $('rbxBox').open = true; $('rbxBox').dataset.seen = 1; }
    $('adList').innerHTML = l.length ? (CFG.server && Store.loggedIn() ? '' : '<p>Log in on the Eggverse home page to add files. Animations work without an account.</p>') + Object.keys(KIND).filter(function (k) { return by[k]; }).map(function (k) {
      var done = by[k].filter(function (e) { return AS.linked(d, e); }).length;
      return '<h3>' + KIND[k] + ' <small>' + done + ' of ' + by[k].length + ' ready</small></h3>' + by[k].slice(0, 400).map(function (e) {
        var ok = AS.linked(d, e), a = mineBy[(d.assets || {})[e.uri]], st = !ok ? 'No file yet' : a && a.status === 'pending' ? 'Waiting for review' : a && a.status !== 'approved' ? 'Not allowed' : 'Ready';
        return '<div class="arow"><div><b>' + esc(e.uses.join(', ')) + '</b><small>' + esc(e.uri) + (e.n > 1 ? ' · used ' + e.n + ' times' : '') + '</small></div><span class="st' + (st === 'Ready' ? ' ok' : '') + '">' + st + '</span><label class="btn grey">' + (ok ? 'Replace' : 'Upload') + '<input type="file" hidden data-u="' + esc(e.uri) + '" data-kind="' + e.kind + '" accept="' + AS.EXT[e.kind] + '"></label></div>';
      }).join('') + (by[k].length > 400 ? '<p class="note">And ' + (by[k].length - 400) + ' more.</p>' : '');
    }).join('') + '<p class="note">You can see your files at once. Other players see pictures and sounds after a moderator approves them.</p>' : '<p>This project does not use any asset ids. Convert a Roblox place, or use ids in your scripts.</p>';
  }
  function link(p, uri, asset) { (p.data.assets || (p.data.assets = {}))[uri] = asset.id; mineBy[asset.id] = asset; }
  function addAnim(p, uri, buf) { // the file's first KeyframeSequence answers for this id
    var an = window.EggRbx.convert(buf, 'animation').data.anims[0]; if (!an) throw new Error('No KeyframeSequence in that file');
    an.name = uri; p.data.anims = (p.data.anims || []).filter(function (x) { return x.name !== uri; }); if (p.data.anims.length >= 200) throw new Error('A Nest can have 200 animations'); p.data.anims.push(an);
  }
  function b64(buf) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(r.result.split(',')[1]); }; r.onerror = no; r.readAsDataURL(new Blob([buf])); }); }
  function store1(p) { if (proj === p) { save(true); loadLooks(); } else UN.saveProjects(UN.projects()); }
  $('adList').onchange = async function (e) {
    var el = e.target, f = el.files && el.files[0], p = proj, uri = el.dataset.u, kind = el.dataset.kind; if (!f) return;
    try {
      toast('Uploading…'); var buf = await f.arrayBuffer();
      if (kind === 'animation') addAnim(p, uri, buf);
      else { if (kind === 'mesh') AS.parseMesh(buf); link(p, uri, (await Store.api('/ad/upload', { kind: kind, name: F.check(f.name.replace(/\.[^.]+$/, '')).action === 'ok' ? f.name.replace(/\.[^.]+$/, '').slice(0, 50) : 'Asset', data: await b64(buf) })).asset); }
      store1(p); toast('File added');
    } catch (x) { toast('Could not add the file', x.message); }
    if (proj === p) drawAssets();
  };
  // every missing asset
  $('adGo').onclick = async function () {
    if (busy) { stopAd = true; return; }
    var key = $('adKey').value.trim(), p = proj, msg = $('adMsg');
    if (!$('adOk').checked) { msg.textContent = 'Tick the box first: only bring assets you may use.'; return; }
    if (!key && Store.get().role !== 'owner') { msg.textContent = 'Paste your Roblox API key first.'; return; }
    if (/_\|WARNING|ROBLOSECURITY/i.test(key)) { $('adKey').value = ''; msg.textContent = 'That is a login cookie, not an API key. Never share it with anyone.'; return; }
    if (!CFG.server || !Store.loggedIn()) { msg.textContent = 'Log in on the Eggverse home page first.'; return; }
    if (key && $('adSave').checked && !$('adKeep').hidden) { try { await Store.api('/ad/rbxkey', { key: key }); $('adKey').value = ''; key = ''; keyState(); } catch (x) { msg.textContent = x.message; return; } }
    var todo = AS.needs(p.data).filter(function (e) { return !AS.linked(p.data, e); }), done = 0, bad = []; busy = true; stopAd = false; $('adGo').textContent = 'Stop';
    // 12 files in each request and 3 requests at a time. What Roblox asks to wait for goes back to the end of the line
    var next = todo.slice(), left = 0, wait = 0, from = Date.now(), fatal = '';
    function say(t) { msg.textContent = t || (done + bad.length) + ' of ' + todo.length + '…'; }
    async function worker() {
      while (next.length && !stopAd && !fatal) {
        var l = next.splice(0, 12); if (wait > Date.now()) { say('Roblox asked to wait a moment…'); await new Promise(function (ok) { setTimeout(ok, wait - Date.now()); }); }
        var a; try { a = (await Store.api('/ad/roblox-many', { items: l.map(function (e) { return { id: e.uri.replace(/\D/g, ''), kind: e.kind }; }), key: key || undefined, mine: true })).items; }
        catch (x) { if (++left > 5 || x.status === 401) { fatal = x.message; next = l.concat(next); return; } next = next.concat(l); wait = Date.now() + (x.status === 429 ? 10000 : 2000); continue; }
        l.forEach(function (e, i) {
          var j = a[i] || { error: 'No answer' };
          if (j.code === 429 && (e.tries = (e.tries || 0) + 1) < 6) { next.push(e); wait = Date.now() + 4000 * e.tries; return; }
          try { if (j.error) throw new Error(j.error); if (j.file) addAnim(p, e.uri, Uint8Array.from(atob(j.file), function (c) { return c.charCodeAt(0); }).buffer); else link(p, e.uri, j.asset); done++; }
          catch (x) { bad.push(e.uses[0] + ' (' + e.uri + '): ' + x.message); out(bad[bad.length - 1], true); }
        });
        say();
      }
    }
    await Promise.all([worker(), worker(), worker()]); if (fatal) bad.push(fatal);
    busy = false; $('adGo').textContent = 'Bring missing assets'; store1(p);
    msg.textContent = done + ' of ' + todo.length + ' assets added in ' + Math.max(1, Math.round((Date.now() - from) / 1000)) + ' s.' + (bad.length ? ' ' + bad.length + ' failed. ' + bad[0] + (bad.length > 1 ? ' The rest are in Output.' : '') : '');
    if (proj === p) drawAssets();
  };
  $('setForm').onsubmit = function (e) {
    e.preventDefault(); var f = this, s = proj.data.settings;
    if (F.check(f.title.value).action !== 'ok') { toast('That title is not allowed'); return; }
    if (F.check(f.desc.value, { max: 300 }).action === 'blocked') { toast('The description breaks the Community Rules'); return; }
    var rx = (proj.data.tree || []).length ? { shop: [], places: {} } : null, wrong = '';
    if (rx) {
      f.shop.value.split('\n').forEach(function (l) { if (!l.trim()) return; var m = /^\s*(pass|product)\s+(\d{1,20})\s+(\d{1,6})\s+(.{1,40})$/i.exec(l.trim()); if (m && +m[3] <= 100000) rx.shop.push({ kind: m[1].toLowerCase(), id: m[2], price: +m[3], name: m[4].trim() }); else wrong = l; });
      f.places.value.split('\n').forEach(function (l) { if (!l.trim()) return; var m = /^\s*(\d{1,20})\s+.*?([a-f0-9]{10})\s*$/.exec(l); if (m) rx.places[m[1]] = m[2]; else wrong = l; });
      if (wrong) { toast('This line is not right', wrong.slice(0, 60)); return; }
    }
    proj.title = f.title.value.trim().slice(0, 40); proj.desc = f.desc.value.trim().slice(0, 300); proj.tag = f.tag.value; proj.color = f.color.value;
    s.sky = f.sky.value; s.maxPlayers = Math.max(1, Math.min(24, +f.maxPlayers.value || 12)); s.tools = ['build', 'paint', 'delete', 'sword', 'blaster'].filter(function (t) { return f['t_' + t].checked; });
    if (rx) { if (f.sync.checked) delete s.sync; else s.sync = false; s.shop = rx.shop; s.places = rx.places; }
    eng.setSky(window.EggNests.SKIES[s.sky]); $('settings').hidden = true; save(true); document.title = proj.title + ' · Eggverse Studio'; $('ptitle').textContent = proj.title;
  };
  document.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) e.target.closest('.modal').hidden = true; });
  $('bExport').onclick = exportNest;
  function exportNest() {
    if (!proj) return;
    commitScript(); if (tDirty) terrainCommit(); proj.data.parts = parts;
    var blob = new Blob([JSON.stringify({ format: 'eggverse-nest', version: 1, title: proj.title, desc: proj.desc, tag: proj.tag, color: proj.color, data: proj.data })], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (proj.title || 'nest').replace(/[^\w-]+/g, '_') + '.nest'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  };
  var CONTENT_ID = /^\s*(?:rbxassetid:\/\/\d+|rbxasset:\/\/[\w./-]+|https?:\/\/(?:www\.)?roblox\.com\/(?:asset\/?\?id=\d+|Thumbs\/[\w.]+\.ashx\?[\w=&%.-]*))\s*$/i; // engine content ids in imported scripts
  function check() { // problems that stop a Nest from working
    var w = [];
    if (!parts.some(function (p) { return p.spawn; })) w.push('No spawn point: players will start at (0, 2, 0). Tick "Spawn point" on a part.');
    proj.data.scripts.forEach(function (s) { var lits = s.source.match(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g) || []; lits.forEach(function (l) { if (CONTENT_ID.test(l.slice(1, -1))) return; if (F.check(l.slice(1, -1)).action === 'blocked') w.push('Script "' + s.name + '" has text that breaks the rules: ' + l.slice(0, 40)); }); });
    return w;
  }
  $('bPlay').onclick = function () {
    commitScript(); if (!save(true)) return; check().forEach(function (m) { out(m, true); });
    var url = '/play.html?nest=local:' + proj.id, win = window.open('about:blank', '_blank'); // opened now (a click), filled once the save is written
    UN.flush().then(function () { if (win) win.location.href = url; else location.href = url; });
  };
  $('bPublish').onclick = function () {
    commitScript(); if (!save(true)) return;
    if (!CFG.server) { toast('Publishing needs the online server. You can still export a .nest file.'); return; }
    if (!Store.loggedIn()) { toast('Log in on the Eggverse home page to publish'); return; }
    var w = check().filter(function (m) { return /rules/.test(m); }); if (w.length) { w.forEach(function (m) { out(m, true); }); toast('Fix the problems in Output first'); return; }
    if (!confirm('Publish "' + proj.title + '" so everyone can play it? You can update it later by publishing again.')) return;
    Store.api('/nests/publish', { id: proj.publishedId || undefined, title: proj.title, desc: proj.desc, tag: proj.tag, color: proj.color, data: { parts: parts, scripts: proj.data.scripts, settings: proj.data.settings, tree: proj.data.tree, anims: proj.data.anims, sounds: proj.data.sounds, assets: proj.data.assets, meshes: proj.data.meshes } })
      .then(function (j) { proj.publishedId = j.nest.id; save(true); out('Published! Link: ' + location.origin + '/play.html?nest=u-' + j.nest.id); toast('Published!', 'Find it in Games → Community'); if (j.badges && j.badges.length) toast('New badge: Builder!', 'You got the Builder\'s Hard Hat'); })
      .catch(function (e) { out('Publish failed: ' + e.message, true); toast('Publish failed: ' + e.message); });
  };

  /* ---------------- output & toast ---------------- */
  function out(t, err) { var d = document.createElement('div'); if (err) d.className = 'err'; d.textContent = '[' + new Date().toLocaleTimeString() + '] ' + t; $('outLog').appendChild(d); $('outLog').scrollTop = 1e9; while ($('outLog').children.length > 200) $('outLog').firstChild.remove(); }
  $('outClear').onclick = function () { $('outLog').innerHTML = ''; };
  var tt = null;
  function toast(t, sub) { var el = $('toast'); el.innerHTML = esc(t) + (sub ? '<small>' + esc(sub) + '</small>' : ''); el.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { el.classList.remove('on'); }, 2600); }
  addEventListener('beforeunload', function (e) { commitScript(); if (unsaved) { save(true); } });

  /* ---------------- boot ---------------- */
  renderPal(); renderHome(); resize(); requestAnimationFrame(frame);
  Store.refresh();
  var open = new URLSearchParams(location.search).get('project');
  if (open && store.projects[open]) openProject(store.projects[open]);
  out('Eggverse Studio ready · Shell Engine ' + SE.version + ' · ' + (eng.mode === 'webgl' ? 'WebGL' : 'Canvas mode'));
});
