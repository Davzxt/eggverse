'use strict';
// Moving parts (site/js/physics.js): falls, stacks, welds, hinges, ropes, springs, body movers and walking models.
const assert = require('node:assert/strict'), C = require('../../site/vendor/rapier.js'), P = require('../../site/js/physics.js');
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], f = (x, y, z) => [x, y, z, ...I], floor = { id: 1, x: -50, y: -2, z: -50, w: 100, h: 2, d: 100 }, hub = (y) => ({ id: 5, x: -1, y: y - 1, z: -1, w: 2, h: 2, d: 2 });
const box = (id, x, y, z, w = 4, h = 2, d = 2, o) => Object.assign({ id, x: x - w / 2, y: y - h / 2, z: z - d / 2, w, h, d, loose: 1 }, o);
function sim(parts, ops, secs, each) { const p = P.create(C); p.init(parts); p.ops([{ op: 'phys', k: 'start', g: 196.2 }, ...ops]); const at = {}, done = []; let hits = 0; for (let i = 0; i < secs * 20; i++) { const o = p.step(.05, []); if (o) { o.m.forEach((m) => { at[m[0]] = m; }); hits += o.h.length; done.push(...o.r); } if (each) each(at, p); } return { at, hits, done, n: p.count(), p }; }
const near = (a, b, e, what) => assert(Math.abs(a - b) <= e, what + ': ' + a + ' is not ' + b), J = (o) => Object.assign({ op: 'phys', k: 'joint', id: 9, a: 5, b: 6, f0: f(0, 0, 0), f1: f(0, 0, 0) }, o);
(async () => {
await C.init();
let r = sim([floor, box(2, 0, 20, 0)], [], 3); near(r.at[2][2], 1, .05, 'a part falls to the floor'); assert(r.hits > 0);
r = sim([floor, ...[0, 1, 2, 3].map((i) => box(10 + i, 0, 1 + i * 2.02, 0, 4, 2, 4))], [], 4); near(r.at[13][2], 7, .1, 'a stack stands');
r = sim([floor, box(2, 0, 10, 0), box(3, 0, 12, 0)], [J({ c: 'Weld', rigid: true, a: 2, b: 3, f0: f(0, 2, 0) })], 3); assert.equal(r.n, 1); near(r.at[3][2] - r.at[2][2], 2, .01, 'a weld holds');
let far = 0; r = sim([floor, hub(10), box(6, 0, 7, 0, 1, 6, 1)], [J({ c: 'HingeConstraint', f1: f(0, 3, 0), motor: 'Motor', vel: 3, torque: 1e6 })], 3, (at) => { if (at[6]) { near(Math.hypot(at[6][2] - 10, at[6][3]), 3, .25, 'a hinge keeps its arm'); far = Math.max(far, at[6][2]); } }); assert(far > 12.5, 'the motor turns it over the top');
r = sim([floor, hub(20), box(6, 5, 20, 0, 2, 2, 2)], [J({ c: 'RopeConstraint', len: 8 })], 5); assert(Math.hypot(r.at[6][1], r.at[6][2] - 20) < 8.4, 'a rope does not stretch');
r = sim([floor, hub(20), box(6, 0, 12, 0, 2, 2, 2)], [J({ c: 'SpringConstraint', len: 6, stiff: 400, damp: 20 })], 8); near(r.at[6][2], 20 - 6 - 5.6 * 196.2 / 400, .1, 'a spring rests where the forces balance');
r = sim([floor, hub(10), box(6, 3, 10, 0, 2, 2, 2)], [J({ c: 'PrismaticConstraint', lim: true, lo: 0, hi: 9, motor: 'Motor', vel: 4, torque: 1e6 })], 5); near(r.at[6][1], 9, .4, 'a slider stops at its limit'); near(r.at[6][2], 10, .3, 'a slider stays on its line');
r = sim([floor, box(2, 0, 1, 0)], [{ op: 'phys', k: 'move', id: 7, c: 'BodyVelocity', a: 2, v: [0, 5, 0], max: [1e5, 1e5, 1e5] }], 2); near(r.at[2][2], 11, .2, 'BodyVelocity');
r = sim([floor, box(2, 0, 3, 0, 2, 2, 1), box(3, 0, 1, 0, 2, 2, 1)], [J({ c: 'Motor6D', rigid: true, a: 2, b: 3, f0: f(0, -1, 0), f1: f(0, 1, 0) }), { op: 'phys', k: 'npc', id: 50, a: 2 }, { op: 'phys', k: 'walk', id: 50, x: 12, z: 9, s: 16 }], 3); assert.deepEqual(r.done, [[50, true]]); near(r.at[2][2], 3, .1, 'a character stays up');
// a wall with a gap: the way goes through the gap, over a step, and jumps when it must
const wall = (id, x, w) => ({ id, x, y: 0, z: 9, w, h: 12, d: 2 }), W = P.create(null); W.init([floor, wall(2, -50, 70), wall(3, 26, 24), { id: 4, x: -10, y: 0, z: 25, w: 20, h: 1.5, d: 20 }]);
let way = W.path([0, 3, 0], [0, 5, 35], {}); assert(way.ok); assert(way.pts.some((q) => q[0] > 19 && q[0] < 27 && Math.abs(q[2] - 10) < 5), 'through the gap: ' + JSON.stringify(way.pts)); assert(way.pts.every((q) => !(q[2] > 8 && q[2] < 12 && (q[0] < 20 || q[0] > 26))));
W.ops([{ op: 'new', part: { id: 5, x: 18, y: 0, z: 9, w: 10, h: 12, d: 2 } }]); way = W.path([0, 3, 0], [0, 5, 35], {}); assert.equal(way.ok, false, 'no way when it is closed');
// a stud house stays up, falls apart when its joints break, and smooth parts never stick
const house = () => { const l = [Object.assign({}, floor, { sf: '030000' })]; for (let y = 0; y < 6; y++) for (const [x, z, w, d] of [[-8, 0, 2, 16], [8, 0, 2, 16]]) l.push(box(100 + l.length, x, 1 + y * 2, z, w, 2, d, { sf: '030040' })); l.push(box(200, 0, 13, 0, 18, 2, 16, { sf: '030040' })); l.push(box(201, 12, 13, 0, 6, 2, 4, { sf: '000200' })); return l; };
r = sim(house(), [], 3); assert(!r.at[200] && !r.at[201], 'a house of studs stands, with a balcony welded to its side'); assert.equal(r.n, 0);
r = sim(house().map((p) => Object.assign({}, p, { sf: null })), [], 3); assert(r.at[201][2] < 5, 'smooth parts fall');
{ const p = P.create(C); p.init(house()); p.ops([{ op: 'phys', k: 'start' }]); for (let i = 0; i < 5; i++) p.step(.05, []); p.ops([{ op: 'phys', k: 'blast', v: [0, 12, 0], r: 14 }]); let far = 0; for (let i = 0; i < 40; i++) { const o = p.step(.05, []); if (o) o.m.forEach((m) => { far = Math.max(far, Math.hypot(m[1], m[3])); }); } assert(p.count() > 3 && far > 14, 'an explosion takes it apart'); }
// a classic cart: four wheels held by their hinge surfaces. They stay on, and turn when it is pushed
{ const cart = [Object.assign({}, floor, { id: 99 }), box(1, 0, 3, 0, 4, 1, 8, { sf: '030040' })], p = P.create(C); [[2.5, 3], [-2.5, 3], [2.5, -3], [-2.5, -3]].forEach(([x, z], i) => cart.push(box(2 + i, x, 3, z, 1, 3, 3, { shape: 'cyl', sf: '600600' })));
  p.init(cart); p.ops([{ op: 'phys', k: 'start' }]); const at = {}; const run = (n) => { for (let i = 0; i < n; i++) { const o = p.step(.05, []); if (o) o.m.forEach((m) => { at[m[0]] = m; }); } }; run(20); assert(at[1][2] > 1.2, 'the body stays up on its wheels: ' + at[1][2]);
  p.ops([{ op: 'phys', k: 'vel', id: 1, w: 'v', v: [0, 0, 12] }]); run(15); for (let i = 2; i < 6; i++) assert(Math.hypot(at[i][1] - at[1][1], at[i][2] - at[1][2], at[i][3] - at[1][3]) < 4.3, 'wheel ' + i + ' stays on'); assert(at[1][3] > 2, 'it rolls: ' + at[1][3]); assert(Math.abs(at[2][8 + 3]) > 1, 'the wheels turn: ' + at[2]); }
const cost = (n, secs) => { const t = Date.now(); const q = sim([{ id: 1, x: -200, y: -2, z: -200, w: 400, h: 2, d: 400 }, ...Array.from({ length: n }, (_, i) => box(100 + i, (i % 25) * 3.8 - 46, 2 + Math.floor(i / 625) * 4, Math.floor(i % 625 / 25) * 3.8 - 46, 2, 2, 2))], [], secs); assert.equal(q.n, n); const low = Object.values(q.at).filter((m) => m[2] > .7); assert(low.length > n * .97, 'they rest on the floor'); return (Date.now() - t) / (secs * 20); };
const a = cost(300, 3), b = cost(2000, 2);
console.log('Physics passed (of every 50 ms: 300 separate loose parts ' + a.toFixed(1) + ', 2000 parts ' + b.toFixed(1) + ')');
})().catch((e) => { console.error(e); process.exit(1); });
