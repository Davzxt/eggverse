'use strict';
// Terrain as Roblox saves it, the new kind and the old blocky one, written here cell by cell and read by the converter.
const assert = require('node:assert/strict'); global.window = global.self = global; global.DOMParser = require('@xmldom/xmldom').DOMParser;
const T = global.EggTerrain = require('../../site/js/terrain.js'); require('../../site/js/csg.js'); const { convert } = require('../../site/js/rbx-import.js'), Physics = require('../../site/js/physics.js'), RAPIER = require('../../site/vendor/rapier.js');
const item = (c, n, p = '', ch = '') => `<Item class="${c}" referent="${n}"><Properties><string name="Name">${n}</string>${p}</Properties>${ch}</Item>`;
const loose = (n, x, y, z) => item('Part', n, `<CoordinateFrame name="CFrame"><X>${x}</X><Y>${y}</Y><Z>${z}</Z><R00>1</R00><R11>1</R11><R22>1</R22></CoordinateFrame><Vector3 name="size"><X>4</X><Y>4</Y><Z>4</Z></Vector3><bool name="Anchored">false</bool>`);
const place = (prop, bytes, extra) => convert(Buffer.from('<roblox version="4">' + item('Workspace', 'Workspace', '', item('Terrain', 'Terrain', `<BinaryString name="${prop}">${Buffer.from(bytes).toString('base64')}</BinaryString>`) + extra) + '</roblox>'), 'a.rbxlx');
const cell = (t, X, Y, Z) => { const v = T.decode(t), [x, y, z] = [X, Y, Z].map((p, i) => Math.floor((p - t.o[i]) / t.r)); return x < 0 || y < 0 || z < 0 || x >= t.n[0] || y >= t.n[1] || z >= t.n[2] ? 0 : v[(y * t.n[2] + z) * t.n[0] + x]; };
// new: chunk (-1, 0, 2): a grass floor two cells high, water beside a tower of rock at its corner x = 5, z = 9
function smooth(at) {
  const c = new Uint8Array(32768), out = [1, 5]; for (let y = 0; y < 2; y++) c.fill(2, y * 1024, (y + 1) * 1024); for (let y = 0; y < 6; y++) c[y * 1024 + 9 * 32 + 5] = 8; c[2 * 1024 + 9 * 32 + 6] = 1;
  for (const sh of [24, 16, 8, 0]) for (const v of at) out.push((v >> sh) & 255);
  for (let i = 0; i < 32768;) { let j = i + 1; while (j < 32768 && c[j] === c[i] && j - i < 256) j++; out.push(c[i] | (c[i] ? 64 : 0) | (j - i > 1 ? 128 : 0)); if (c[i]) out.push(200); if (j - i > 1) out.push(j - i - 1); i = j; }
  return out;
}
let d = place('SmoothGrid', smooth([-1, 0, 2]), loose('Box', -128 + 60, 30, 256 + 60)).data, t = d.settings.terrain; assert(t, 'the new terrain is read');
const at = (x, y, z) => (T.MATS[cell(t, x, y, z)] || ['Air'])[0];
assert.deepEqual([at(-128 + 2, 2, 258), at(-128 + 22, 22, 256 + 38), at(-128 + 26, 10, 256 + 38), at(-128 + 22, 26, 256 + 38), at(-128 + 38, 22, 256 + 22)], ['Grass', 'Rock', 'Water', 'Air', 'Air']);
// old: chunks x, y, z of 32 x 16 x 32 cells; cells y, z, x. A sand floor one cell high under the middle, brick cell at (3, 1, 7) of chunk (8, 0, 9)
const runs = (a) => { const o = []; for (let i = 0; i < a.length;) { let j = i + 1; while (j < a.length && a[j] === a[i]) j++; const n = j - i; o.push(a[i], ...(n < 255 ? [n] : [255, n >> 8, n & 255])); i = j; } return o; }, old = [];
for (let k = 0; k < 1024; k++) { const s = new Uint8Array(16384).fill(40), m = new Uint8Array(16384).fill(17); if (k === 8 * 64 + 9) { s.fill(0, 0, 1024); m.fill(2, 0, 1024); s[1024 + 7 * 32 + 3] = 0; m[1024 + 7 * 32 + 3] = 3; } old.push(...runs(s), ...runs(m)); }
const weld = item('ManualWeld', 'W', '<Ref name="Part0">Terrain</Ref><Ref name="Part1">Hung</Ref>'); d = place('ClusterGridV2', old, loose('Box', 40, 30, 32 * 4 + 40) + loose('Hung', 80, 60, 180) + weld).data; t = d.settings.terrain; assert(t, 'the old terrain is read');
assert.deepEqual([at(2, 2, 130), at(14, 6, 128 + 30), at(30, 6, 128 + 14), at(-2, 2, 130), at(2, 2, 126)], ['Sand', 'Brick', 'Air', 'Air', 'Air']);
assert.equal(d.tree.find((n) => n.c === 'ManualWeld').a.px.Terrain, true, 'a weld to the ground is kept');
assert(place('SmoothGrid', smooth([0, 0, 0]).slice(0, 60), '').report.some((l) => /terrain could not be read/.test(l)));
// the inside of a hill does not cost boxes
const n = [20, 20, 20], v = new Uint8Array(8000).map((_, i) => 1 + (i * 7919) % 3), b = T.toBoxes({ r: 4, o: [0, 0, 0], n }, v); assert.equal(b.reduce((s, q) => s + q.w * q.h * q.d, 0), 8000 * 64); const plain = b.length;
RAPIER.init().then(() => { // a loose part lands on the ground instead of falling through it
  const p = Physics.create(RAPIER), g = T.ground(t); p.ground(g); p.init(d.parts.map((q, i) => Object.assign({ id: i + 1 }, q))); p.ops([{ op: 'phys', k: 'start' }]);
  let y = 0; for (let i = 0; i < 60; i++) { const r = p.step(.05, []); if (r) r.m.forEach((m) => { if (m[0] === 1) y = m[2]; }); } assert(Math.abs(y - 6) < .1, 'rests on the terrain: ' + y);
  console.log('Terrain passed (a hill of ' + v.length + ' mixed cells: ' + plain + ' boxes)'); process.exit(0);
});
