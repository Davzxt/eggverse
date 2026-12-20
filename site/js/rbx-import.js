/* Eggverse importer for place and model files (.rbxl/.rbxm binary, .rbxlx/.rbxmx XML) that you made yourself.
 * It reads the file on your device (nothing is uploaded) and turns it into an Eggverse Studio project:
 *  - parts and models in Workspace become Eggverse parts, with their shape (block, wedge, corner wedge, ball,
 *    cylinder) and rotation; meshes, unions and trusses become boxes of the same size,
 *  - SpawnLocations keep their place and facing, Teams and Tools become Eggverse teams and tools,
 *  - scripts are kept as comments so you can rewrite them with the Eggverse Lua API,
 *  - sounds, textures, decals, meshes' artwork and terrain are not imported (they are separate assets).
 * EggRbx.convert(arrayBuffer, name) -> { data: { parts, scripts, settings }, report: [lines] }
 */
(function (G) {
  'use strict';
  var MAX_PARTS = 6000, MAX_SCRIPTS = 30, SCRIPT_MAX = 40000, SCRIPTS_TOTAL = 150000, COORD = 4000, SIZE = 1024;

  /* ---------- binary format ---------- */
  function lz4(src, outLen) {
    var out = new Uint8Array(outLen), i = 0, o = 0, n = src.length;
    while (i < n) {
      var tok = src[i++], lit = tok >> 4, b;
      if (lit === 15) do { b = src[i++]; lit += b; } while (b === 255 && i < n);
      if (o + lit > outLen) throw new Error('broken compressed chunk');
      out.set(src.subarray(i, i + lit), o); i += lit; o += lit;
      if (i >= n) break;
      var off = src[i] | (src[i + 1] << 8); i += 2;
      var ml = tok & 15;
      if (ml === 15) do { b = src[i++]; ml += b; } while (b === 255 && i < n);
      ml += 4;
      var p = o - off; if (p < 0 || o + ml > outLen) throw new Error('broken compressed chunk');
      for (var k = 0; k < ml; k++) out[o++] = out[p++];
    }
    return out;
  }
  function Reader(u8) { this.b = u8; this.o = 0; this.v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); }
  Reader.prototype = {
    u8: function () { return this.b[this.o++]; },
    u32: function () { var x = this.v.getUint32(this.o, true); this.o += 4; return x; },
    f32: function () { var x = this.v.getFloat32(this.o, true); this.o += 4; return x; },
    bytes: function (n) { if (this.o + n > this.b.length) throw new Error('file ends too early'); var x = this.b.subarray(this.o, this.o + n); this.o += n; return x; },
    str: function () { var n = this.u32(); return utf8(this.bytes(n)); },
    left: function () { return this.b.length - this.o; }
  };
  var dec = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
  function utf8(b) { if (dec) return dec.decode(b); var s = ''; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return s; }
  function inter(r, n) { var b = r.bytes(n * 4), out = new Uint32Array(n); for (var i = 0; i < n; i++) out[i] = ((b[i] << 24) | (b[i + n] << 16) | (b[i + 2 * n] << 8) | b[i + 3 * n]) >>> 0; return out; }
  function zz(v) { return (v >>> 1) ^ -(v & 1); }
  var fbuf = new DataView(new ArrayBuffer(4));
  function rf(v) { fbuf.setUint32(0, ((v >>> 1) | ((v & 1) << 31)) >>> 0); return fbuf.getFloat32(0); }
  function floats(r, n) { var a = inter(r, n), out = new Array(n); for (var i = 0; i < n; i++) out[i] = rf(a[i]); return out; }
  function refs(r, n) { var a = inter(r, n), out = new Array(n), acc = 0; for (var i = 0; i < n; i++) { acc += zz(a[i]); out[i] = acc; } return out; }
  var NORMALS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
  function rotFromId(id) {
    var xi = Math.floor((id - 1) / 6), yi = (id - 1) % 6, X = NORMALS[xi], Y = NORMALS[yi];
    if (!X || !Y) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
    var Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
    return [X[0], Y[0], Z[0], X[1], Y[1], Z[1], X[2], Y[2], Z[2]]; // row-major R00..R22
  }
  var WANT = { Name: 1, CFrame: 1, size: 1, Size: 1, Color3uint8: 1, BrickColor: 1, Color: 1, Transparency: 1, CanCollide: 1, shape: 1, Shape: 1, Source: 1, Disabled: 1, Enabled: 1,
    TopSurface: 1, Material: 1, Neutral: 1, TeamColor: 1, AutoAssignable: 1 };
  function parseBinary(u8) {
    var r = new Reader(u8);
    r.o = 32;
    var classes = {}, inst = {};
    while (r.left() >= 16) {
      var name = utf8(r.bytes(4)).replace(/\0/g, ''), clen = r.u32(), ulen = r.u32(); r.u32();
      var raw = r.bytes(clen || ulen), body;
      if (!clen) body = raw;
      else if (raw[0] === 0x28 && raw[1] === 0xb5 && raw[2] === 0x2f && raw[3] === 0xfd) throw new Error('this file uses a newer compression. Open it in Studio and use "Save to File As" .rbxlx, then import that');
      else body = lz4(raw, ulen);
      var c = new Reader(body);
      if (name === 'INST') {
        var cid = c.u32(), cname = c.str(); c.u8(); var n = c.u32(), ids = refs(c, n);
        classes[cid] = { name: cname, ids: ids };
        ids.forEach(function (id) { inst[id] = { cls: cname, props: {}, parent: -1 }; });
      } else if (name === 'PROP') {
        var pc = classes[c.u32()], pname = c.str(), type = c.u8();
        if (!pc || !WANT[pname]) continue;
        var cnt = pc.ids.length, vals = null;
        try { vals = readValues(c, type, cnt); } catch (e) { vals = null; }
        if (vals) for (var i = 0; i < cnt; i++) inst[pc.ids[i]].props[pname] = vals[i];
      } else if (name === 'PRNT') {
        c.u8(); var pn = c.u32(), ch = refs(c, pn), pa = refs(c, pn);
        for (var j = 0; j < pn; j++) if (inst[ch[j]]) inst[ch[j]].parent = pa[j];
      } else if (name === 'END') break;
    }
    return inst;
  }
  function readValues(c, type, n) {
    var out = new Array(n), i;
    switch (type) {
      case 0x01: for (i = 0; i < n; i++) out[i] = c.str(); return out;
      case 0x02: for (i = 0; i < n; i++) out[i] = c.u8() !== 0; return out;
      case 0x03: { var a = inter(c, n); for (i = 0; i < n; i++) out[i] = zz(a[i]); return out; }
      case 0x04: return floats(c, n);
      case 0x0B: case 0x12: { var u = inter(c, n); for (i = 0; i < n; i++) out[i] = u[i]; return out; }
      case 0x0C: { var R = floats(c, n), Gr = floats(c, n), B = floats(c, n); for (i = 0; i < n; i++) out[i] = { r: R[i], g: Gr[i], b: B[i] }; return out; }
      case 0x0E: { var X = floats(c, n), Y = floats(c, n), Z = floats(c, n); for (i = 0; i < n; i++) out[i] = [X[i], Y[i], Z[i]]; return out; }
      case 0x10: {
        var rots = new Array(n);
        for (i = 0; i < n; i++) { var id = c.u8(); if (id === 0) { var m = []; for (var k = 0; k < 9; k++) m.push(c.f32()); rots[i] = m; } else rots[i] = rotFromId(id); }
        var PX = floats(c, n), PY = floats(c, n), PZ = floats(c, n);
        for (i = 0; i < n; i++) out[i] = { p: [PX[i], PY[i], PZ[i]], r: rots[i] };
        return out;
      }
      case 0x1A: { var r8 = c.bytes(n), g8 = c.bytes(n), b8 = c.bytes(n); for (i = 0; i < n; i++) out[i] = { r8: r8[i], g8: g8[i], b8: b8[i] }; return out; }
      default: return null;
    }
  }

  /* ---------- XML format ---------- */
  function parseXml(text) {
    if (typeof DOMParser === 'undefined') throw new Error('XML files need a browser');
    var doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('the XML in this file is broken');
    var inst = {}, items = doc.getElementsByTagName('Item'), auto = 1e9;
    for (var i = 0; i < items.length; i++) items[i]._id = items[i].getAttribute('referent') || ('auto' + (auto++));
    for (i = 0; i < items.length; i++) {
      var it = items[i], par = it.parentNode, o = { cls: it.getAttribute('class'), props: {}, parent: par && par.nodeName === 'Item' ? par._id : -1 };
      var pr = null; for (var k = 0; k < it.childNodes.length; k++) if (it.childNodes[k].nodeName === 'Properties') { pr = it.childNodes[k]; break; }
      if (pr) for (k = 0; k < pr.childNodes.length; k++) {
        var e = pr.childNodes[k]; if (e.nodeType !== 1) continue;
        var nm = e.getAttribute('name'); if (!WANT[nm]) continue;
        var v = xmlValue(e); if (v !== undefined) o.props[nm] = v;
      }
      inst[it._id] = o;
    }
    return inst;
  }
  function kid(e, n) { for (var i = 0; i < e.childNodes.length; i++) if (e.childNodes[i].nodeName === n) return parseFloat(e.childNodes[i].textContent); return 0; }
  function xmlValue(e) {
    var t = e.nodeName;
    if (t === 'string' || t === 'ProtectedString') return e.textContent;
    if (t === 'bool') return e.textContent.trim() === 'true';
    if (t === 'float' || t === 'double' || t === 'int' || t === 'token') return parseFloat(e.textContent);
    if (t === 'BrickColor') return parseInt(e.textContent, 10);
    if (t === 'Vector3') return [kid(e, 'X'), kid(e, 'Y'), kid(e, 'Z')];
    if (t === 'CoordinateFrame') return { p: [kid(e, 'X'), kid(e, 'Y'), kid(e, 'Z')], r: ['R00', 'R01', 'R02', 'R10', 'R11', 'R12', 'R20', 'R21', 'R22'].map(function (n) { return kid(e, n); }) };
    if (t === 'Color3uint8') { var u = parseInt(e.textContent, 10) >>> 0; return { r8: (u >> 16) & 255, g8: (u >> 8) & 255, b8: u & 255 }; }
    if (t === 'Color3') return { r: kid(e, 'R'), g: kid(e, 'G'), b: kid(e, 'B') };
    return undefined;
  }

  /* ---------- conversion ---------- */
  var BRICK = { 1: 'f2f3f3', 2: 'a1a5a2', 5: 'd7c59a', 18: 'cc8e69', 21: 'c4281c', 23: '0d69ac', 24: 'f5cd30', 26: '1b2a35', 28: '287f47', 37: '4b974b', 38: 'a05f35', 45: 'b4d2e4', 101: 'da867a', 102: '6e99ca', 104: '6b327c', 105: 'e29b40', 106: 'da8541', 107: '008f9c', 119: 'a4bd47', 125: 'eab892', 135: '74869d', 141: '27462d', 151: '789082', 153: '957977', 192: '694028', 194: 'a3a2a5', 199: '635f62', 208: 'e5e4df', 217: '7c5c46', 226: 'fdea8d',
    1001: 'f8f8f8', 1002: 'cdcdcd', 1003: '111111', 1004: 'ff0000', 1005: 'ffb000', 1006: 'b480ff', 1007: 'a34b4b', 1008: 'c1be42', 1009: 'ffff00', 1010: '0000ff', 1011: '002060', 1012: '2154b9', 1013: '04afec', 1014: 'aa5500', 1015: 'aa00aa', 1016: 'ff66cc', 1017: 'ffaf00', 1018: '12eed4', 1019: '00ffff', 1020: '00ff00', 1021: '3a7d15', 1022: '7f8e64', 1023: '8c5b9f', 1024: 'afddff', 1025: 'ffc9c9', 1026: 'b1a7ff', 1027: '9ff3e9', 1028: 'ccffcc', 1029: 'ffffcc', 1030: 'ffcc99', 1031: '6225d1', 1032: 'ff00bf' };
  function h2(n) { n = Math.max(0, Math.min(255, Math.round(n))); return (n < 16 ? '0' : '') + n.toString(16); }
  function brickHex(n) { return '#' + (BRICK[n] || 'a3a2a5'); }
  function toolKind(name) {
    var n = String(name || '').toLowerCase();
    if (/sword|knife|blade|katana|dagger|axe|bat|hammer|scythe|spear|saber|sabre/.test(n)) return 'sword';
    if (/gun|blaster|pistol|rifle|laser|shotgun|bow|launcher|cannon|revolver|smg|sniper|zapper|slingshot/.test(n)) return 'blaster';
    return null;
  }
  function colorOf(p) {
    if (p.Color3uint8) return '#' + h2(p.Color3uint8.r8) + h2(p.Color3uint8.g8) + h2(p.Color3uint8.b8);
    if (p.Color && p.Color.r !== undefined) return '#' + h2(p.Color.r * 255) + h2(p.Color.g * 255) + h2(p.Color.b * 255);
    if (p.BrickColor && BRICK[p.BrickColor]) return '#' + BRICK[p.BrickColor];
    return '#a3a2a5';
  }
  var SKIP_PARTS = { NegateOperation: 1, Terrain: 1 };
  var ASSETS = { Sound: 'sounds', Decal: 'decals', Texture: 'textures', SurfaceAppearance: 'surface looks', ParticleEmitter: 'particle effects', Animation: 'animations', Sky: 'skies', ImageLabel: 'images', ImageButton: 'images', SpecialMesh: 'special meshes' };
  var SCRIPTS = { Script: 1, LocalScript: 1, ModuleScript: 1 };
  function convert(buf, fileName) {
    var inst = parseAny(buf);
    var ids = Object.keys(inst), children = {};
    ids.forEach(function (id) { var pa = String(inst[id].parent); (children[pa] = children[pa] || []).push(id); });
    var ws = ids.filter(function (id) { return inst[id].cls === 'Workspace'; })[0];
    function path(id) { var n = [], k = id, g = 0; while (k !== undefined && k !== '-1' && inst[k] && g++ < 30) { n.unshift(inst[k].props.Name || inst[k].cls); k = String(inst[k].parent); } return n.join('.'); }
    var parts = [], scripts = [], counts = { tilted: 0, approx: 0, out: 0, clamped: 0, dropped: 0, scriptsSkipped: 0, terrain: 0, tools: 0 }, assets = {};
    var teams = [], tools = {}, toolNames = [];
    ids.forEach(function (tid) {
      var t = inst[tid];
      if (t.cls === 'Team' && teams.length < 8) teams.push({ name: String(t.props.Name || 'Team').slice(0, 24), color: brickHex(t.props.TeamColor), auto: t.props.AutoAssignable !== false });
      if (t.cls === 'Tool' || t.cls === 'HopperBin') { counts.tools++; var k = toolKind(t.props.Name); if (k) tools[k] = 1; if (toolNames.length < 12) toolNames.push(String(t.props.Name || 'Tool')); }
    });
    function inTool(id) { var k = String(inst[id].parent), g = 0; while (inst[k] && g++ < 40) { if (inst[k].cls === 'Tool' || inst[k].cls === 'Accessory' || inst[k].cls === 'Accoutrement') return true; k = String(inst[k].parent); } return false; }
    // parts: everything under Workspace that has a position and a size
    var model = !ws, stack = ws ? [ws] : (children['-1'] || []).slice(); // a model file (.rbxm) has no Workspace: take everything in it
    while (stack.length) {
      var id = stack.pop(), o = inst[id];
      (children[String(id)] || []).forEach(function (c) { stack.push(c); });
      if (!o || id === ws) continue;
      if (o.cls === 'Terrain') { counts.terrain = 1; continue; }
      if (o.cls === 'Camera' || SKIP_PARTS[o.cls] || o.cls === 'Tool' || o.cls === 'Accessory') continue;
      var pr = o.props, cf = pr.CFrame, sz = pr.size || pr.Size;
      if (!cf || !sz || !Array.isArray(sz)) continue;
      if (inTool(id)) continue; // the parts of a tool are what you hold, not part of the map
      var R = cf.r, P = cf.p, hx = Math.abs(sz[0]) / 2, hy = Math.abs(sz[1]) / 2, hz = Math.abs(sz[2]) / 2;
      var ex = Math.abs(R[0]) * hx + Math.abs(R[1]) * hy + Math.abs(R[2]) * hz,
        ey = Math.abs(R[3]) * hx + Math.abs(R[4]) * hy + Math.abs(R[5]) * hz,
        ez = Math.abs(R[6]) * hx + Math.abs(R[7]) * hy + Math.abs(R[8]) * hz;
      var isId = Math.abs(R[0] - 1) < 1e-4 && Math.abs(R[4] - 1) < 1e-4 && Math.abs(R[8] - 1) < 1e-4;
      if (!isId) counts.tilted++;
      if (o.cls === 'MeshPart' || o.cls === 'UnionOperation' || o.cls === 'TrussPart') counts.approx++;
      var w = Math.max(.05, ex * 2), h = Math.max(.05, ey * 2), d = Math.max(.05, ez * 2);
      if (w > SIZE || h > SIZE || d > SIZE) { counts.clamped++; w = Math.min(w, SIZE); h = Math.min(h, SIZE); d = Math.min(d, SIZE); }
      var x = P[0] - w / 2, y = P[1] - h / 2, z = P[2] - d / 2;
      if (!isFinite(x + y + z) || Math.abs(x) > COORD || Math.abs(y) > COORD || Math.abs(z) > COORD) { counts.out++; continue; }
      var r3 = function (v) { return Math.round(v * 1000) / 1000; };
      var q = { name: String(pr.Name || o.cls).slice(0, 40), x: r3(x), y: r3(y), z: r3(z), w: r3(w), h: r3(h), d: r3(d), c: colorOf(pr) };
      var tr = +pr.Transparency || 0;
      if (tr >= .98) q.invisible = 1; else if (tr > .05) q.alpha = Math.round((1 - tr) * 100) / 100;
      if (pr.CanCollide === false) q.noCollide = 1;
      if (o.cls === 'SpawnLocation' && pr.Enabled !== false) {
        q.spawn = 1;
        if (pr.Neutral === false && pr.TeamColor !== undefined) q.team = brickHex(pr.TeamColor);
        var lx = -R[2], lz = -R[8]; if (Math.hypot(lx, lz) > .1) q.yaw = r3(Math.atan2(lx, lz)); // face where the spawn faces
      }
      if (o.cls === 'WedgePart') q.shape = 'wedge';
      else if (o.cls === 'CornerWedgePart') q.shape = 'cwedge';
      var shp = pr.shape !== undefined ? pr.shape : pr.Shape;
      if (o.cls === 'Part' || o.cls === 'SpawnLocation') { if (shp === 0) q.shape = 'ball'; else if (shp === 2) q.shape = 'cyl'; else if (shp === 3) q.shape = 'wedge'; else if (shp === 4) q.shape = 'cwedge'; }
      if (!isId || q.shape) {
        if (!isId) q.r = R.map(function (v) { return Math.round(v * 1e4) / 1e4; });
        q.s = [r3(Math.max(.05, Math.min(SIZE, Math.abs(sz[0])))), r3(Math.max(.05, Math.min(SIZE, Math.abs(sz[1])))), r3(Math.max(.05, Math.min(SIZE, Math.abs(sz[2]))))];
      }
      if (pr.TopSurface !== 3) q.smooth = 1; // only studded tops get studs
      if (pr.Material === 1568 && !q.alpha && !q.invisible) q.alpha = .6; // glass
      if (pr.Material === 288) q.neon = 1;
      if (pr.Material === 1584 && !q.invisible) q.alpha = Math.min(q.alpha || 1, .4); // force field
      q._v = w * h * d;
      parts.push(q);
    }
    if (parts.length > MAX_PARTS) { parts.sort(function (a, b) { return b._v - a._v; }); counts.dropped = parts.length - MAX_PARTS; parts.length = MAX_PARTS; }
    parts.forEach(function (p) { delete p._v; });
    if (model && parts.length) { // models keep their place in the original world: move them to the middle, standing on y = 0
      var mnx = Infinity, mxx = -Infinity, mny = Infinity, mnz = Infinity, mxz = -Infinity;
      parts.forEach(function (p) { mnx = Math.min(mnx, p.x); mxx = Math.max(mxx, p.x + p.w); mny = Math.min(mny, p.y); mnz = Math.min(mnz, p.z); mxz = Math.max(mxz, p.z + p.d); });
      var dx = (mnx + mxx) / 2, dz = (mnz + mxz) / 2;
      parts.forEach(function (p) { p.x = Math.round((p.x - dx) * 1000) / 1000; p.y = Math.round((p.y - mny) * 1000) / 1000; p.z = Math.round((p.z - dz) * 1000) / 1000; });
    }
    // scripts anywhere in the place, kept as comments to rewrite
    var total = 0;
    ids.forEach(function (sid) {
      var so = inst[sid];
      if (ASSETS[so.cls]) assets[ASSETS[so.cls]] = (assets[ASSETS[so.cls]] || 0) + 1;
      if (!SCRIPTS[so.cls]) return;
      var src = String(so.props.Source || '');
      if (!src.trim()) return;
      if (scripts.length >= MAX_SCRIPTS - 1) { counts.scriptsSkipped++; return; }
      var lvl = '=='; while (src.indexOf(']' + lvl + ']') >= 0) lvl += '=';
      var body = '-- Imported ' + so.cls + ' "' + (so.props.Name || '') + '" (was at ' + path(sid) + ')\n-- Roblox Luau does not run in Eggverse. Rewrite it with the Eggverse Lua API (see /docs.html).\n--[' + lvl + '[\n';
      var room = Math.min(SCRIPT_MAX, SCRIPTS_TOTAL - total) - body.length - 40;
      if (room < 200) { counts.scriptsSkipped++; return; }
      if (src.length > room) src = src.slice(0, room) + '\n(cut: too long)';
      body += src + '\n]' + lvl + ']\n';
      total += body.length;
      scripts.push({ name: String((so.props.Name || so.cls)).replace(/[^\w .-]/g, '').slice(0, 34) || 'Script', source: body });
    });
    var report = [];
    report.push('Imported ' + parts.length + ' parts and ' + scripts.length + ' scripts from ' + fileName + '.');
    if (model) report.push('This is a model file: it was moved to the middle (or next to where your camera looks, when added to an open project).');
    if (!model && !parts.some(function (p) { return p.spawn; })) report.push('No SpawnLocation was found: Eggos start in the middle. Tick "Spawn" on a part to choose.');
    if (counts.tilted) report.push(counts.tilted + ' parts kept their rotation.');
    if (counts.approx) report.push(counts.approx + ' meshes, unions or trusses became boxes of the same size (their 3D models are separate assets).');
    var spN = parts.filter(function (p) { return p.spawn; }).length; if (spN) report.push(spN + ' spawn point' + (spN > 1 ? 's' : '') + ' kept, facing the same way.');
    if (teams.length) report.push(teams.length + ' teams: ' + teams.map(function (t) { return t.name; }).join(', ') + '.');
    if (counts.tools) report.push(counts.tools + ' tools found (' + toolNames.join(', ') + ').' + (Object.keys(tools).length ? ' Players get the Eggverse ' + Object.keys(tools).map(function (k) { return k === 'sword' ? 'Sword' : 'Blaster'; }).join(' and ') + ' instead.' : ' They need scripts: Eggverse has a Sword and a Blaster you can turn on in Settings.'));
    if (counts.clamped) report.push(counts.clamped + ' parts were bigger than 1024 studs and were cut down.');
    if (counts.out) report.push(counts.out + ' parts were too far away (more than 4000 studs) and were left out.');
    if (counts.dropped) report.push(counts.dropped + ' smaller parts were left out: a Nest can have 6000 parts.');
    if (counts.terrain) report.push('Terrain is not imported. Build the ground with parts.');
    if (counts.scriptsSkipped) report.push(counts.scriptsSkipped + ' scripts did not fit (30 scripts, 150,000 characters max).');
    if (scripts.length) report.push('Scripts were kept as comments: rewrite them with the Eggverse API, then remove the --[==[ ]==] marks.');
    var al = Object.keys(assets).map(function (k) { return assets[k] + ' ' + k; });
    if (al.length) report.push('Not imported (separate assets): ' + al.join(', ') + '.');
    var st = { sky: 'day', maxPlayers: 12, tools: Object.keys(tools) }; if (teams.length) st.teams = teams;
    return { data: { parts: parts, scripts: scripts, settings: st }, report: report };
  }
  function parseAny(buf) {
    var u8 = new Uint8Array(buf), head = utf8(u8.subarray(0, 8));
    if (head === '<roblox!') return parseBinary(u8);
    if (/^\s*(<\?xml[^>]*>\s*)?<roblox/.test(utf8(u8.subarray(0, 200)))) return parseXml(utf8(u8));
    throw new Error('this is not a .rbxl, .rbxlx, .rbxm or .rbxmx file');
  }
  // the scripts in a file you made, as plain code (for the Executor and the asset library)
  function extractScripts(buf) {
    var inst = parseAny(buf);
    return Object.keys(inst).filter(function (id) { return SCRIPTS[inst[id].cls] && String(inst[id].props.Source || '').trim(); }).map(function (id) {
      return { name: String(inst[id].props.Name || inst[id].cls).replace(/[^\w .-]/g, '').slice(0, 40) || 'Script', cls: inst[id].cls, source: String(inst[id].props.Source).slice(0, 60000) };
    });
  }
  G.EggRbx = { convert: convert, extractScripts: extractScripts, _lz4: lz4 };
  if (typeof module === 'object' && module.exports) module.exports = G.EggRbx;
})(typeof window !== 'undefined' ? window : this);
