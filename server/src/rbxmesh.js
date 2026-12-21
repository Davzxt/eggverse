'use strict';
/* Reads the mesh files (version 1 to 5) that Roblox's asset delivery returns for a creator's own MeshPart or SpecialMesh,
 * and writes them as .obj. Only the most detailed level is kept. Skinning, faces and colors are left out. */
const MAXV = 20000, MAXT = 40000;
function toObj(b) {
  const m = /^version (\d+)\.(\d+)\r?\n/.exec(b.subarray(0, 16).toString('latin1'));
  if (!m) return null;
  const ver = +m[1], V = [], F = [];
  let o = m[0].length;
  if (ver === 1) {
    const text = b.subarray(o).toString('latin1'), n = parseInt(text, 10), re = /\[([^\]]*)\]/g, k = m[2] === '00' ? 0.5 : 1, all = [];
    if (!(n > 0) || n > MAXT) throw new Error('This mesh has too many triangles');
    let q; while ((q = re.exec(text)) && all.length < n * 9) all.push(q[1].split(',').map(Number));
    if (all.length !== n * 9) throw new Error('This mesh is damaged');
    for (let i = 0; i < n * 3; i++) { const p = all[i * 3], u = all[i * 3 + 2]; V.push([p[0] * k, p[1] * k, p[2] * k, u[0], u[1]]); }
    if (V.length > MAXV) { const seen = new Map(), at = []; const W = []; for (const v of V) { const key = v.join(); if (!seen.has(key)) { seen.set(key, W.length); W.push(v); } at.push(seen.get(key)); } V.length = 0; for (const v of W) V.push(v); for (let i = 0; i < n; i++) F.push([at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]); }
    else for (let i = 0; i < n; i++) F.push([i * 3, i * 3 + 1, i * 3 + 2]);
  } else if (ver >= 2 && ver <= 5) {
    const start = o, head = b.readUInt16LE(o); let vs = 40, nv, nf, lods = 0, bones = 0;
    if (ver === 2) { vs = b[o + 2]; nv = b.readUInt32LE(o + 4); nf = b.readUInt32LE(o + 8); }
    else if (ver === 3) { vs = b[o + 2]; lods = b.readUInt16LE(o + 6); nv = b.readUInt32LE(o + 8); nf = b.readUInt32LE(o + 12); }
    else { nv = b.readUInt32LE(o + 4); nf = b.readUInt32LE(o + 8); lods = b.readUInt16LE(o + 12); bones = b.readUInt16LE(o + 14); }
    o = start + head;
    if (vs < 32 || o + nv * vs + (bones ? nv * 8 : 0) + nf * 12 + lods * 4 > b.length) throw new Error('This mesh is damaged');
    const at = o; o += nv * vs + (bones ? nv * 8 : 0);
    const faces = o; o += nf * 12;
    let from = 0, to = nf;
    if (lods >= 2) { const a = b.readUInt32LE(o), z = b.readUInt32LE(o + 4); if (z > a && z <= nf) { from = a; to = z; } }
    if (to - from > MAXT) throw new Error('This mesh has too many triangles');
    const used = new Map();
    for (let i = from; i < to; i++) {
      const f = [0, 4, 8].map((k) => b.readUInt32LE(faces + i * 12 + k));
      if (f.some((v) => v >= nv)) throw new Error('This mesh is damaged');
      F.push(f.map((v) => { if (!used.has(v)) { used.set(v, V.length); const p = at + v * vs; V.push([b.readFloatLE(p), b.readFloatLE(p + 4), b.readFloatLE(p + 8), b.readFloatLE(p + 24), b.readFloatLE(p + 28)]); } return used.get(v); }));
    }
  } else throw new Error('This mesh uses a newer format (version ' + ver + ') that Eggverse can\'t read. Export it from Roblox Studio as .obj');
  if (!V.length || !F.length) throw new Error('This mesh is empty');
  if (V.length > MAXV) throw new Error('This mesh has too many vertices');
  if (V.some((v) => !v.every(Number.isFinite))) throw new Error('This mesh is damaged');
  const r = (v) => String(Math.round(v * 1e5) / 1e5);
  return Buffer.from(V.map((v) => 'v ' + r(v[0]) + ' ' + r(v[1]) + ' ' + r(v[2])).join('\n') + '\n' + V.map((v) => 'vt ' + r(v[3]) + ' ' + r(ver === 1 ? v[4] : 1 - v[4])).join('\n') + '\n' + F.map((f) => 'f ' + f.map((i) => (i + 1) + '/' + (i + 1)).join(' ')).join('\n') + '\n');
}
module.exports = { toObj };
