/* Asset Delivery in the player and in Studio: finds the pictures, sounds, meshes and animations a game asks for and
 * the files that answer for them. An id from Roblox (rbxassetid://123) works after its creator brings the file, in
 * Studio > Assets: from Roblox's asset delivery API with their own key (server/src/assetdelivery.js), or by uploading it.
 * The player itself never talks to Roblox.
 * A Nest keeps the links in data.assets: { "rbxassetid://123": 45 }, 45 being an Eggverse asset (eggasset://45). */
(function (G) {
  'use strict';
  var EXT = { image: '.png,.jpg,.jpeg,.gif,.webp', sound: '.mp3,.ogg,.wav', mesh: '.glb,.gltf,.obj', animation: '.rbxm,.rbxmx' };
  // one spelling for the many ways to write the same id
  function canon(uri) {
    var s = String(uri == null ? '' : uri).trim(), m;
    if ((m = /ast_[a-f0-9]{10}/.exec(s))) return m[0];
    if ((m = /^eggasset:\/\/(\d{1,12})$/.exec(s))) return s;
    if ((m = /^(?:rbxassetid:\/\/|https?:\/\/(?:www\.|assetdelivery\.)?roblox\.com\/.*?[?&]id=)\s*(\d{1,20})/i.exec(s)) || (m = /^(\d{3,20})$/.exec(s))) return 'rbxassetid://' + m[1];
    return s.slice(0, 256);
  }
  function linkable(k) { return /^rbxassetid:\/\/\d*[1-9]\d*$/.test(k); }
  function base() { var S = G.EggStore, C = G.EGG_CONFIG || {}; return !C.server ? null : S.viaRelay() ? '/gs' : C.server.replace(/\/$/, ''); }
  // previews: your own files that a moderator has not looked at yet (only you see them)
  var previews = {}, mine = null;
  function loadMine(again) {
    if (!G.EggStore || !G.EggStore.loggedIn() || !base()) return Promise.resolve([]);
    if (mine && !again) return mine;
    return (mine = G.EggStore.api('/ad/mine?all=1').then(function (j) {
      previews = {}; j.assets.forEach(function (a) { if (!a.url && a.preview) previews[a.id] = a.preview; }); return j.assets;
    }).catch(function (e) { mine = null; if (again) throw e; return []; }));
  }
  // the address of an asset, or '' when nothing is linked
  function url(ref, map) {
    var k = canon(ref), b = base(); if (!k || b == null) return '';
    if (/^ast_/.test(k)) return b + '/api/asset/raw?id=' + k;
    if (map && map[k]) k = /^ast_/.test(map[k]) ? map[k] : 'eggasset://' + map[k];
    if (/^ast_/.test(k)) return b + '/api/asset/raw?id=' + k;
    var m = /^eggasset:\/\/(\d+)$/.exec(k); if (!m) return '';
    return b + (previews[m[1]] ? previews[m[1]].replace(/^\/gs/, '') : '/asset/?id=' + m[1]);
  }

  /* ---------------- meshes: .obj and .glb/.gltf (embedded data only) -> unit box + texture coordinates ---------------- */
  var MAXV = 20000, MAXT = 40000;
  function finish(P, T, I) {
    if (!P.length || !I.length) throw new Error('This mesh is empty');
    if (P.length / 3 > MAXV || I.length / 3 > MAXT) throw new Error('This mesh is too big: up to 20,000 vertices and 40,000 triangles');
    var lo = [1 / 0, 1 / 0, 1 / 0], hi = [-1 / 0, -1 / 0, -1 / 0], n = P.length / 3;
    P.forEach(function (v, i) { if (!isFinite(v)) throw new Error('This mesh is broken'); var k = i % 3; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); });
    if (I.some(function (i) { return !(i >= 0 && i < n); })) throw new Error('This mesh is broken');
    var size = [0, 1, 2].map(function (k) { return Math.max(1e-3, hi[k] - lo[k]); });
    return { p: P.map(function (v, i) { var k = i % 3; return (v - lo[k]) / size[k] - .5; }), i: I, t: T.length === n * 2 ? T : null, size: size, mid: [0, 1, 2].map(function (k) { return (hi[k] + lo[k]) / 2; }) };
  }
  function obj(text) {
    var v = [], vt = [], P = [], T = [], I = [], seen = {}, uv = false;
    text.split(/\r?\n/).forEach(function (line) {
      var a = line.trim().split(/\s+/);
      if (a[0] === 'v') v.push([+a[1], +a[2], +a[3]]); else if (a[0] === 'vt') vt.push([+a[1], 1 - (+a[2] || 0)]);
      else if (a[0] === 'f') {
        var ix = a.slice(1).map(function (c) {
          if (seen[c] !== undefined) return seen[c];
          var q = c.split('/'), pi = +q[0] < 0 ? v.length + +q[0] : +q[0] - 1, ti = q[1] ? (+q[1] < 0 ? vt.length + +q[1] : +q[1] - 1) : -1;
          if (!v[pi]) throw new Error('This mesh is broken');
          P.push(v[pi][0], v[pi][1], v[pi][2]); if (vt[ti]) { uv = true; T.push(vt[ti][0], vt[ti][1]); } else T.push(0, 0);
          return (seen[c] = P.length / 3 - 1);
        });
        for (var k = 1; k + 1 < ix.length; k++) I.push(ix[0], ix[k], ix[k + 1]);
      }
    });
    return finish(P, uv ? T : [], I);
  }
  var IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  function nodeM(n) {
    if (n.matrix) return n.matrix;
    var q = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0], x = q[0], y = q[1], z = q[2], w = q[3];
    return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0, 2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
      2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1];
  }
  function gltf(buf) {
    var dv = new DataView(buf), js, bin = null, dec = new TextDecoder();
    if (dv.getUint32(0, true) === 0x46546c67) {
      for (var o = 12; o + 8 <= buf.byteLength;) { var len = dv.getUint32(o, true), ty = dv.getUint32(o + 4, true); if (ty === 0x4e4f534a) js = JSON.parse(dec.decode(new Uint8Array(buf, o + 8, len))); else if (ty === 0x4e4942 && !bin) bin = buf.slice(o + 8, o + 8 + len); o += 8 + len; }
    } else js = JSON.parse(dec.decode(buf));
    if (!js) throw new Error('This mesh is broken');
    if ((js.extensionsRequired || []).length) throw new Error('This mesh is compressed (' + js.extensionsRequired[0] + '). Export it without compression');
    var bufs = (js.buffers || []).map(function (b) {
      if (!b.uri) return bin; var m = /^data:[^,]*;base64,(.*)$/.exec(b.uri); if (!m) throw new Error('This .gltf needs other files. Export it as .glb');
      var s = atob(m[1]), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer;
    });
    var GETS = { 5121: ['getUint8', 1, 255], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1], 5120: ['getInt8', 1, 127], 5122: ['getInt16', 2, 32767] };
    function read(id, n) {
      var a = js.accessors[id], bv = js.bufferViews[a.bufferView], g = GETS[a.componentType]; if (!bv || !g || a.sparse) throw new Error('This mesh uses a format Eggverse can\'t read');
      if (a.count > MAXT * 3) throw new Error('This mesh is too big: up to 20,000 vertices and 40,000 triangles');
      var d = new DataView(bufs[bv.buffer]), at = (bv.byteOffset || 0) + (a.byteOffset || 0), st = bv.byteStride || g[1] * n, out = [];
      for (var i = 0; i < a.count; i++) for (var k = 0; k < n; k++) out.push(d[g[0]](at + i * st + k * g[1], true) / (a.normalized ? g[2] : 1));
      return out;
    }
    var P = [], T = [], I = [], uv = false;
    function walk(id, M, depth) {
      var n = js.nodes[id], L = nodeM(n), W = []; if (depth > 60) return;
      for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) W[c * 4 + r] = M[r] * L[c * 4] + M[4 + r] * L[c * 4 + 1] + M[8 + r] * L[c * 4 + 2] + M[12 + r] * L[c * 4 + 3];
      if (n.mesh != null) js.meshes[n.mesh].primitives.forEach(function (pr) {
        if (pr.mode != null && pr.mode !== 4 || pr.attributes.POSITION == null) return;
        var p = read(pr.attributes.POSITION, 3), at = P.length / 3, cnt = p.length / 3, t = pr.attributes.TEXCOORD_0 != null ? read(pr.attributes.TEXCOORD_0, 2) : null;
        for (var i = 0; i < cnt; i++) { var x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2]; P.push(W[0] * x + W[4] * y + W[8] * z + W[12], W[1] * x + W[5] * y + W[9] * z + W[13], W[2] * x + W[6] * y + W[10] * z + W[14]); if (t) { uv = true; T.push(t[i * 2], t[i * 2 + 1]); } else T.push(0, 0); }
        if (pr.indices != null) read(pr.indices, 1).forEach(function (v) { I.push(at + v); }); else for (i = 0; i < cnt; i++) I.push(at + i);
      });
      (n.children || []).forEach(function (c) { walk(c, W, depth + 1); });
    }
    var sc = (js.scenes || [])[js.scene || 0]; (sc ? sc.nodes || [] : (js.nodes || []).map(function (_, i) { return i; })).forEach(function (i) { walk(i, IDENT, 0); });
    return finish(P, uv ? T : [], I);
  }
  function parseMesh(buf) {
    var u = new Uint8Array(buf), i = 0; while (u[i] <= 32) i++;
    return (buf.byteLength > 12 && new DataView(buf).getUint32(0, true) === 0x46546c67) || u[i] === 123 ? gltf(buf) : obj(new TextDecoder().decode(buf));
  }

  /* ---------------- what a game asks for ---------------- */
  function kindOfWord(w) { return /sound|audio|music/i.test(w) ? 'sound' : /anim/i.test(w) ? 'animation' : /mesh/i.test(w) ? 'mesh' : 'image'; }
  // every content id in the Nest, with its kind and the objects that use it
  function needs(data) {
    var by = {}, out = [];
    function add(uri, kind, who, sure) {
      var k = canon(uri); if (!linkable(k)) return; var e = by[k];
      if (!e) { e = by[k] = { uri: k, kind: kind, uses: [], n: 0, sure: sure }; out.push(e); } else if (sure && !e.sure) { e.kind = kind; e.sure = true; }
      e.n++; if (e.uses.length < 4 && e.uses.indexOf(who) < 0) e.uses.push(who);
    }
    (data.tree || []).forEach(function (n) {
      var a = n.a; if (!a) return;
      if (a.sid) add(a.sid, 'sound', n.n, true); if (a.aid) add(a.aid, 'animation', n.n, true);
      if (a.meshId && !a.mk && !(n.g && n.g.mesh)) add(a.meshId, 'mesh', n.n, true);
      if (a.pic) add(a.pic, 'image', n.n, true); if (a.tex) add(a.tex, 'image', n.n, true);
      if (a.px) ['Texture', 'ShirtTemplate', 'PantsTemplate', 'Graphic', 'SkyboxBk', 'SkyboxDn', 'SkyboxFt', 'SkyboxLf', 'SkyboxRt', 'SkyboxUp'].forEach(function (k) { if (typeof a.px[k] === 'string') add(a.px[k], 'image', n.n, true); });
      if (a.gui && a.gui.Image) add(a.gui.Image, 'image', n.n, true);
    });
    (data.scripts || []).forEach(function (s) {
      var re = /(rbxassetid:\/\/\d+|https?:\/\/(?:www\.)?roblox\.com\/asset\/?\?id=\d+)/gi, m, src = s.source;
      while ((m = re.exec(src))) { var ls = src.lastIndexOf('\n', m.index) + 1; add(m[1], /\banimNames\b/.test(src) && /\bid\s*=\s*["']?$/.test(src.slice(ls, m.index)) ? 'animation' : kindOfWord(src.slice(ls, m.index)), 'Script ' + s.name, false); }
    });
    return out;
  }
  // the animations saved in the file (or added in Studio) answer by the id or by the object's name
  function linked(data, e) {
    var map = data.assets || {}; if (map[e.uri]) return true;
    if (e.kind === 'sound' && data.sounds) return Object.keys(data.sounds).some(function (k) { return canon(k) === e.uri; });
    if (e.kind === 'animation' || (data.anims || []).some(function (a) { return a.name === e.uri; })) return (data.anims || []).some(function (a) { return a.name === e.uri || e.uses.indexOf(a.name) >= 0; });
    return false;
  }

  /* ---------------- pictures and meshes on the world's parts ---------------- */
  var FACE = ['Right', 'Top', 'Back', 'Left', 'Bottom', 'Front'];
  function picture(b, a, map) { // a: { pic, face, c, al, tile }
    var u = url(a.pic, map); if (!u || !b) return null;
    return { b: b, face: a.face == null ? 5 : a.face, url: u, c: a.c ? G.ShellEngine.hex(a.c) : null, alpha: a.al == null ? 1 : 1 - a.al, tile: a.tile || null };
  }
  function pictures(data, boxes) {
    var byK = {}, out = [], map = data.assets || {}, tree = data.tree || [];
    boxes.forEach(function (b) { if (b.k != null) byK[b.k] = b; });
    tree.forEach(function (n, i) {
      var a = n.a; if (!a) return;
      if (n.c === 'Decal' || n.c === 'Texture') { var q = picture(byK[(tree[n.p] || {}).k], a, map); if (q) { q.key = 'n' + i; out.push(q); } }
      else if ((n.c === 'MeshPart' || n.c === 'SpecialMesh') && a.tex) { var b = byK[n.c === 'MeshPart' ? n.k : (tree[n.p] || {}).k], u = b && url(a.tex, map); if (u) out.push({ b: b, mesh: 1, url: u, c: a.c ? G.ShellEngine.hex(a.c) : null, key: 'm' + i }); }
    });
    return out;
  }
  /* what a mesh object does to its part: only the look. The part keeps its own size for everything it touches.
     md: { t: kind, id, sc: scale, of: offset, tex, c, mk/ms: a mesh kept in the Nest and its size, fit: fills the part } */
  var got = {}, viewN = 0, meshN = 0;
  function view(md, size, map) {
    var t = md.t, sc = md.sc || [1, 1, 1], of = md.of || [0, 0, 0], s = [0, 1, 2].map(function (i) { return Math.max(.02, Math.abs(size[i] * sc[i])); }), v = { shape: 'block', s: s, o: of, n: ++viewN }, m;
    if (t === 'Head') { var h = Math.min(s[0], s[2]); v.shape = 'mesh'; v.mesh = 'mesh_head'; v.s = [h, s[1], h]; }
    else if (t === 'Sphere') v.shape = 'ellip'; else if (t === 'Cylinder') v.shape = 'cyl'; else if (t === 'Vertical') v.shape = 'vcyl'; else if (t === 'Wedge') v.shape = 'wedge'; else if (t === 'CornerWedge') v.shape = 'cwedge';
    else if (t === 'FileMesh') {
      m = md.mk ? { key: md.mk, size: md.ms, mid: [0, 0, 0] } : got[url(md.id, map)]; if (!m) return null;
      v.shape = 'mesh'; v.mesh = m.key; if (!md.fit) { v.s = m.size.map(function (x, i) { return Math.max(.02, Math.abs(x * sc[i])); }); v.o = of.map(function (x, i) { return x + m.mid[i] * sc[i]; }); }
    }
    return v;
  }
  // the mesh of a node of the object tree (also what js/lua-roblox.js sends for one made or changed by a script)
  function meshOf(n) {
    var a = n.a || {}; if (n.c === 'MeshPart') return a.meshId && !(n.g && n.g.mesh) ? { t: 'FileMesh', id: a.meshId, tex: a.tex, fit: 1 } : null;
    if (n.c === 'BlockMesh' || n.c === 'CylinderMesh') return { t: n.c === 'BlockMesh' ? 'Brick' : 'Vertical', sc: a.sc, of: a.of };
    if (n.c !== 'SpecialMesh' || (!a.mt && !a.meshId)) return null; return { t: a.mt || 'FileMesh', id: a.meshId, sc: a.sc, of: a.of, tex: a.tex, c: a.c, mk: a.mk, ms: a.ms };
  }
  function look(b, md, map, done) { // gives a part its look, now or when the mesh arrives
    b.md = md || null; b.v = md ? view(md, b.s || [b.w, b.h, b.d], map) : null;
    if (md && !b.v && md.id) loadMesh(md.id, map).then(function (m) { if (m && b.md === md) { b.v = view(md, b.s || [b.w, b.h, b.d], map); if (done) done(b); } });
  }
  function dress(data, boxes, done) {
    var byK = {}, tree = data.tree || []; boxes.forEach(function (b) { if (b.k != null) byK[b.k] = b; }); var seen = {};
    tree.forEach(function (n) { if (n.c !== 'MeshPart' && !/^(Special|Block|Cylinder)Mesh$/.test(n.c)) return; var o = n.c === 'MeshPart' ? n : tree[n.p], b = o && byK[o.k]; if (!b || seen[o.k] || b.mesh) return; var md = meshOf(n); if (md) { seen[o.k] = 1; look(b, md, data.assets || {}, done); } });
  }
  var loaded = {};
  function loadMesh(ref, map) {
    var u = url(ref, map); if (!u) return Promise.resolve(null);
    return loaded[u] || (loaded[u] = fetch(u, { credentials: 'omit', referrerPolicy: 'no-referrer' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(function (buf) {
      var m = parseMesh(buf), key = 'ad' + (++meshN); /* its own name, even when many arrive together */ G.ShellEngine.addMesh(key, m.p, m.i, m.t); return (got[u] = { key: key, size: m.size, mid: m.mid });
    }).catch(function () { delete loaded[u]; return null; }));
  }
  // brings the linked meshes, several at a time; a mesh that takes too long appears later
  function loadMeshes(data) {
    var seen = {}, map = data.assets || {}, jobs = [];
    (data.tree || []).forEach(function (n) { var id = n.a && n.a.meshId, u = id && url(id, map); if (u && !seen[u]) { seen[u] = 1; jobs.push(loadMesh(id, map)); } });
    return Promise.race([Promise.all(jobs), new Promise(function (ok) { setTimeout(ok, 12000); })]);
  }
  // before a Nest starts: previews of your own files, then the meshes
  function prepare(data) {
    var used = Object.keys(data.assets || {}).length || JSON.stringify(data.tree || []).indexOf('eggasset://') >= 0;
    if (!used || base() == null) return Promise.resolve(data);
    return loadMine().then(function () { return loadMeshes(data); }).then(function () { return data; });
  }
  G.EggAssets = { canon: canon, linkable: linkable, url: url, loadMine: loadMine, needs: needs, linked: linked, pictures: pictures, picture: picture, prepare: prepare, parseMesh: parseMesh, loadMeshes: loadMeshes, dress: dress, look: look, view: view,  EXT: EXT, FACE: FACE };
  if (typeof module === 'object' && module.exports) module.exports = G.EggAssets;
})(typeof window !== 'undefined' ? window : globalThis);
