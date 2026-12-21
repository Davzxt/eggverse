'use strict';
// Synthetic place with real interleaved properties and Zstandard frames.
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { convert } = require('../../site/js/rbx-import.js');
const join = (...args) => Buffer.concat(args.map((x) => (Buffer.isBuffer(x) ? x : Buffer.from(x))));
function word(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
}
function str(s) {
  return join(word(Buffer.byteLength(s)), s);
}
function inter(a) {
  return Buffer.from([24, 16, 8, 0].flatMap((n) => a.map((v) => (v >>> n) & 255)));
}
function refs(a) {
  return inter(
    a.map((v, i) => {
      const d = v - (a[i - 1] || 0);
      return (d << 1) ^ (d >> 31);
    }),
  );
}
function float(n) {
  const b = Buffer.alloc(4);
  b.writeFloatLE(n);
  const v = b.readUInt32LE();
  return inter([(v << 1) | (v >>> 31)]);
}
function chunk(name, body, compressed) {
  const raw = compressed ? zlib.zstdCompressSync(body) : body;
  return join(name, word(compressed ? raw.length : 0), word(body.length), word(0), raw);
}
function place(compress) {
  const classes = ['Workspace', 'Model', 'Part', 'Lighting', 'Script', 'Humanoid', 'Motor6D'];
  const pieces = [
    join(
      '<roblox!',
      [137, 255, 13, 10, 26, 10, 0, 0],
      word(classes.length),
      word(classes.length),
      Buffer.alloc(8),
    ),
  ];
  function add(name, ...fields) {
    pieces.push(chunk(name, join(...fields), compress));
  }
  function prop(i, key, type, ...fields) {
    add('PROP', word(i), str(key), [type], ...fields);
  }
  classes.forEach((name, i) => add('INST', word(i), str(name), [0], word(1), refs([i])));
  add('SSTR', word(0), word(1), Buffer.alloc(16), str('Bell'));
  prop(1, 'Name', 1, str('Tower'));
  prop(1, 'PrimaryPart', 19, refs([2]));
  prop(2, 'Name', 28, inter([0]));
  prop(2, 'size', 14, float(2), float(4), float(6));
  prop(2, 'CFrame', 16, [2], float(8), float(2), float(-3));
  prop(2, 'Tags', 1, str('Music\0Town'));
  const score = Buffer.alloc(8);
  score.writeDoubleLE(2.5);
  prop(
    2,
    'AttributesSerialize',
    1,
    str(join(word(3), str('Score'), [6], score, str('On'), [3, 0], str('Note'), [2], str('C'))),
  );
  prop(3, 'TimeOfDay', 1, str('22:30:00'));
  prop(5, 'MaxHealth', 4, float(140));
  prop(6, 'Part0', 19, refs([2]));
  prop(
    4,
    'Source',
    1,
    str(`
local total=0
for i,v in {3,4} do total=total+v end
for i,v in ipairs({5,6}) do total=total+v end
assert(total==18)
local tower=workspace.Tower
local bell=tower.PrimaryPart
assert(bell.Name=="Bell" and tower.Motor6D.Part0==bell)
assert(bell:GetAttribute("Score")==2.5 and bell:GetAttribute("On")==false)
assert(bell:GetAttribute("Note")=="C")
local cs=game:GetService("CollectionService")
assert(cs:GetTagged("Music")[1]==bell and bell:HasTag("Town"))
cs:GetInstanceRemovedSignal("Town"):Connect(function(o) print(o.Name) end)
bell:RemoveTag("Town")
assert(game.Lighting.ClockTime==22.5)
local h=tower.Humanoid
h.HealthChanged:Connect(function(v) assert(v==130) print("damaged") end)
h:TakeDamage(10)
print("ready")
`),
  );
  add('PRNT', [0], word(7), refs([0, 1, 2, 3, 4, 5, 6]), refs([-1, 0, 1, -1, 0, 1, 1]));
  pieces.push(chunk('END\0', Buffer.from('</roblox>'), false));
  return join(...pieces);
}
const data = convert(place(false), 'town.rbxl').data;
assert.equal(data.settings.sky, 'night');
assert.equal(data.parts[0].z, -6);
assert.equal(data.parts[0].name, 'Bell');
if (zlib.zstdCompressSync) assert.deepEqual(convert(place(true), 'town.rbxl').data, data);
assert.throws(() => convert(place(false).subarray(0, 50), 'bad.rbxl'));
global.self = global.window = global;
const f = require('../../site/vendor/fengari-web.js');
require('../../site/js/lua-roblox.js');
require('../../site/js/lua.js');
for (const script of data.scripts) script.source = EggLua.luau(script.source);
const events = [];
const engine = require('../../site/js/lua-core.js').create(f, (ops) => events.push(...ops), {
  budget: 2000000,
});
engine.dispatch({ ...data, t: 'init', parts: data.parts.map((p, i) => ({ ...p, id: i + 1 })), players: [] });
for (let i = 0; i < 3; i++) engine.dispatch({ t: 'tick', dt: 0.05, players: [] });
assert.deepEqual(
  events.filter((e) => e.op === 'error'),
  [],
);
for (const label of ['ready', 'Bell', 'damaged'])
  assert(
    events.some((e) => e.text === label),
    label,
  );
console.log(
  'RBXL conversion and runtime passed',
  zlib.zstdCompressSync ? 'including Zstandard' : '(Zstandard writer unavailable)',
);
