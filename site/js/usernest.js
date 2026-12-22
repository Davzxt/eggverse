/* Nests made in Eggverse Studio: turns saved Nest data into something the game can play,
 * and loads it from this device (drafts) or from the game server (published). */
(function (G) {
  'use strict';
  var KEY = 'eggverse_studio_v1';
  function hex(h) { return G.ShellEngine.hex(h); }
  /* Studio projects live in IndexedDB (big games do not fit in the ~5 MB of localStorage). The data is kept in
   * memory once ready() has loaded it; saving writes it back in the background. Old localStorage projects move over. */
  var mem = null, readyP = null, dbP = null, onSaveError = null;
  function lsRead() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(function (ok, no) {
      if (!G.indexedDB) return no(new Error('no IndexedDB'));
      var r = G.indexedDB.open('eggverse', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); };
    });
    return dbP;
  }
  function idbGet(k) { return db().then(function (d) { return new Promise(function (ok, no) { var q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); }; }); }); }
  function idbPut(k, v) { return db().then(function (d) { return new Promise(function (ok, no) { var t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = function () { ok(); }; t.onerror = t.onabort = function () { no(t.error || new Error('save failed')); }; }); }); }
  function ready() {
    if (readyP) return readyP;
    readyP = idbGet(KEY).then(function (v) {
      var ls = lsRead();
      mem = v || ls || { projects: {} };
      if (!v && ls) return idbPut(KEY, mem).then(function () { try { localStorage.removeItem(KEY); } catch (e) {} });
      if (v && ls) try { localStorage.removeItem(KEY); } catch (e) {}
    }).catch(function () { mem = mem || lsRead() || { projects: {} }; useLS = true; });
    return readyP;
  }
  var useLS = false, saving = Promise.resolve(), pending = false;
  function projects() { return mem || lsRead() || { projects: {} }; }
  function saveProjects(o) {
    mem = o;
    if (useLS) { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch (e) { return false; } }
    pending = true;
    saving = saving.then(function () { if (!pending) return; pending = false; return idbPut(KEY, mem); }).catch(function (e) { if (onSaveError) onSaveError(e); });
    return true;
  }
  function flush() { return saving; }
  // terrain voxels as merged boxes, colored by material (water is walk-through and see-through)
  function terrainBoxes(t) {
    var T = G.EggTerrain; if (!t || !T) return [];
    var list; try { list = T.toBoxes(t); } catch (e) { return []; }
    return list.map(function (q) {
      var m = T.MATS[q.mat] || T.MATS[2], b = { x: q.x, y: q.y, z: q.z, w: q.w, h: q.h, d: q.d, c: hex(m[1]), hexc: m[1], name: 'Terrain', terrain: 1, mat: m[0] };
      if (m[2] === 'w') { b.water = 1; b.ghost = 1; b.alpha = .55; b.glassy = 1; b.smooth = 1; }
      else if (m[2] === 'l') { b.lava = 1; b.kill = 1; }
      else b.smooth = 1;
      return b;
    });
  }
  function boxesOf(data) {
    var ms = data.meshes || {}; Object.keys(ms).forEach(function (k) { if (ms[k] && ms[k].p && ms[k].i) G.ShellEngine.addMesh(k, ms[k].p, ms[k].i); });
    return (data.parts || []).map(function (p, i) {
      var b = { x: p.x, y: p.y, z: p.z, w: p.w, h: p.h, d: p.d, c: hex(p.c), hexc: p.c, pid: i + 1, name: p.name || 'Part' };
      ['spawn', 'kill', 'win', 'lava', 'water', 'smooth'].forEach(function (k) { if (p[k]) b[k] = 1; });
      if (p.checkpoint) b.checkpoint = p.checkpoint;
      if (p.noCollide) b.ghost = 1;
      if (p.invisible) { b.hidden = 1; b.invis = 1; }
      if (p.lava) b.kill = 1;
      if (p.shape && p.shape !== 'block') b.shape = p.shape;
      if (p.mesh) b.mesh = p.mesh;
      if (p.seat) b.seat = p.seat;
      if (p.r) b.r = p.r;
      if (p.s) b.s = p.s;
      if (G.ShellEngine.shaped(b)) b.obb = 1; // collides with its real shape, not the box around it
      if (p.alpha != null && p.alpha < .97 && !p.invisible) { b.alpha = Math.max(.12, p.alpha); b.glassy = 1; }
      if (p.yaw != null) b.yaw = p.yaw;
      if (p.loose) b.loose = 1; if (p.sf) b.sf = p.sf;
      if (p.team) b.team = p.team;
      if (p.climb) b.climb = 1;
      if (p.k != null) b.k = p.k;
      if (p.mt) b.mt = p.mt;
      return b;
    }).concat(terrainBoxes((data.settings || {}).terrain));
  }
  function bounds(boxes) {
    var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    boxes.forEach(function (b) { if (b.w > 300 || b.d > 300) return; lo = [Math.min(lo[0], b.x), Math.min(lo[1], b.y), Math.min(lo[2], b.z)]; hi = [Math.max(hi[0], b.x + b.w), Math.max(hi[1], b.y + b.h), Math.max(hi[2], b.z + b.d)]; });
    if (lo[0] > hi[0]) { lo = [-20, 0, -20]; hi = [20, 10, 20]; }
    return { lo: lo, hi: hi, c: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], r: Math.max(20, Math.hypot(hi[0] - lo[0], hi[2] - lo[2]) / 2) };
  }
  function toNest(id, meta, data) {
    var S = G.EggNests.SKIES, set = data.settings || {};
    var boxes0 = boxesOf(data), bb = bounds(boxes0);
    return {
      id: id, user: true, name: meta.title || 'Untitled Nest', blurb: meta.desc || 'A Nest made with Eggverse Studio.', color: meta.color || '#1fa39a', tag: meta.tag || 'Other', owner: meta.owner || null,
      tools: (set.tools || []).filter(function (t) { return ['build', 'paint', 'delete', 'sword', 'blaster'].indexOf(t) >= 0; }), sky: S[set.sky] || S.day, scripts: data.scripts || [],
      shot: { eye: [bb.c[0] + bb.r * 1.1, bb.hi[1] + bb.r * .6, bb.c[2] + bb.r * 1.3], target: bb.c },
      teams: (set.teams || []).slice(0, 8),
      tree: data.tree || null, anims: data.anims || [], sounds: data.sounds || {}, assets: data.assets || {}, gear: set.gear || 0,
      // a game from Roblox runs its server Scripts once for the whole room (js/lua-sync.js); other Nests run them for each player
      sync: !!(data.tree && data.tree.length) && set.sync !== false, shop: set.shop || [], places: set.places || {}, terrain: set.terrain || null,
      build: function () {
        var boxes = boxesOf(data), spawns = boxes.filter(function (b) { return b.spawn; });
        function at(b) { return { p: [b.x + b.w / 2, b.y + b.h + .05, b.z + b.d / 2], yaw: b.yaw != null ? b.yaw : null }; }
        // a spawn for a team (or a neutral one): team spawns first, then neutral ones, then any
        function pickSpawn(team) {
          var list = team ? spawns.filter(function (b) { return b.team === team; }) : [];
          if (!list.length) list = spawns.filter(function (b) { return !b.team; });
          if (!list.length) list = spawns;
          if (!list.length) return { p: [0, 2, 0], yaw: null };
          return at(list[Math.floor(Math.random() * list.length)]);
        }
        var first = pickSpawn(null);
        return { boxes: boxes, spawn: first.p, spawnYaw: first.yaw, pickSpawn: pickSpawn };
      }
    };
  }
  function load(id) {
    if (/^local:/.test(id)) return ready().then(function () {
      var p = projects().projects[id.slice(6)];
      if (!p) throw new Error('This Studio project is not on this device');
      // linked meshes change the parts, so the game gets a copy: the project stays as it was saved
      return G.EggAssets.prepare(JSON.parse(JSON.stringify(p.data))).then(function (d) { return toNest(id, { title: p.title, desc: p.desc, color: p.color, tag: p.tag, owner: 'you' }, d); });
    });
    var m = /^u-([a-f0-9]{10})$/.exec(id);
    if (!m) return Promise.reject(new Error('Unknown Nest'));
    return G.EggStore.api('/nest?id=' + m[1]).then(function (j) {
      var n = j.nest;
      // stored in the format of the player Eggverse used in 0.10: it has no classic world to load
      if (n.engine === 'client') throw new Error('This Nest was made for an older player. Its owner can import the place file in Studio and publish it again.');
      return G.EggAssets.prepare(n.data).then(function (d) { return toNest(id, { title: n.title, desc: n.desc, color: n.color, tag: n.tag, owner: n.owner }, d); }); });
  }
  G.EggUserNests = { load: load, toNest: toNest, boxesOf: boxesOf, bounds: bounds, terrainBoxes: terrainBoxes, projects: projects, saveProjects: saveProjects, ready: ready, flush: flush, onSaveError: function (f) { onSaveError = f; }, KEY: KEY };
})(window);
