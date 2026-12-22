'use strict';
// what a converted game may hold without being stopped, and what still is
const assert = require('node:assert/strict'), F = require('../../site/js/filter.js'); global.window = global;
for (const t of ["Fixed Bob's wood grain", "Bob's dialog", 'Bobs shop']) assert.equal(F.check(t).action, 'ok', t);
for (const t of ['boobs', 'b00bs', 'nice boooobs', 'call me 11987654321', 'jshel.co']) assert.equal(F.check(t).action, 'blocked', t);
for (const t of ['1485792697', 'rbxassetid://5', 'http://www.roblox.com/Game/Tools/ThumbnailAsset.ashx?aid=1&fmt=png']) assert(F.codeText(t), t);
for (const t of ['call 11987654321', 'https://hooks.example.com/services/T0', 'key=b46258414b9ecfc4', 'http://roblox.com.evil.com/asset?id=1']) assert(!F.codeText(t) && F.check(t).action === 'blocked', t);
const A = require('../../site/js/assets.js'), k = {}; A.needs({ tree: [], scripts: [{ name: 'Animate', source: 'local animNames = { idle = { { id = "http://www.roblox.com/asset/?id=180435571", weight = 9 } } }\nx.Texture = "rbxassetid://777"' }] }).forEach((e) => { k[e.uri] = e.kind; });
assert.deepEqual(k, { 'rbxassetid://180435571': 'animation', 'rbxassetid://777': 'image' }); 
// many meshes asked for at once: every one keeps its own shape
(async () => {
  const made = {}; global.ShellEngine = { addMesh: (k, p) => { assert(!made[k], 'two meshes got the name ' + k); made[k] = p; } }; global.EGG_CONFIG = { server: 'http://x' }; global.EggStore = { viaRelay: () => false };
  global.fetch = async (u) => { const n = +/id=(\d+)/.exec(u)[1]; await new Promise((ok) => setTimeout(ok, 20 - n)); return { ok: true, arrayBuffer: async () => new TextEncoder().encode(`v 0 0 0\nv ${n} 0 0\nv 0 1 0\nf 1 2 3\n`).buffer }; };
  const ids = Array.from({ length: 12 }, (_, i) => i + 1), map = {}; ids.forEach((i) => { map['rbxassetid://' + (900 + i)] = i; });
  await A.loadMeshes({ assets: map, tree: ids.map((i) => ({ c: 'MeshPart', a: { meshId: 'rbxassetid://' + (900 + i) } })) });
  const v = ids.map((i) => A.view({ t: 'FileMesh', id: 'rbxassetid://' + (900 + i) }, [1, 1, 1], map)); assert.equal(new Set(v.map((x) => x.mesh)).size, 12); assert.deepEqual(v.map((x) => x.s[0]), ids);
  console.log('False alarms and meshes together passed'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
