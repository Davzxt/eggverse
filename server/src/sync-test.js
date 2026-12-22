'use strict';
// Shared games (site/js/lua-sync.js): a host and two players, each with their own Lua machine, joined by a pretend server.
const assert = require('node:assert/strict');
global.window = global.self = global;
const fengari = (() => { try { return require('../../site/vendor/fengari-web.js'); } catch (e) { return global.fengari; } })() || global.fengari;
require('../../site/js/lua-roblox.js');
const Core = require('../../site/js/lua-core.js'), Physics = require('../../site/js/physics.js'), RAPIER = require('../../site/vendor/rapier.js');
const part = (id, k, x, y, z, o) => Object.assign({ id, k, name: 'P' + k, x, y, z, w: 4, h: 2, d: 4, c: '#ffffff' }, o);
// both Lua machines must do the same: WebAssembly (what players use) and the JavaScript one kept for old browsers
const Wasm = require('../../site/vendor/wasmoon.js').LuaWasm, WASM = require('node:path').join(__dirname, '../../site/vendor/wasmoon.wasm');
async function play(fast) {
const TREE = [
  { c: 'Workspace', n: 'Workspace', p: -1 }, { c: 'Part', n: 'Floor', p: 0, k: 1 }, { c: 'Part', n: 'Button', p: 0, k: 2 }, { c: 'ClickDetector', n: 'ClickDetector', p: 2 }, { c: 'Part', n: 'Crate', p: 0, k: 4 },
  { c: 'ReplicatedStorage', n: 'ReplicatedStorage', p: -1 }, { c: 'RemoteEvent', n: 'Say', p: 5 }, { c: 'RemoteFunction', n: 'Ask', p: 5 }, { c: 'Model', n: 'Tower', p: 5 }, { c: 'Part', n: 'Top', p: 8, g: { x: 0, y: 10, z: 0, w: 2, h: 2, d: 2, c: '#00ff00' } }, { c: 'StringValue', n: 'Status', p: 5, a: { v: 'idle' } },
  { c: 'StarterPack', n: 'StarterPack', p: -1 }, { c: 'Tool', n: 'Hammer', p: 11 }, { c: 'Script', n: 'Hit', p: 12 }, { c: 'ServerScriptService', n: 'ServerScriptService', p: -1 }, { c: 'Script', n: 'Main', p: 14 },
  { c: 'StarterPlayer', n: 'StarterPlayer', p: -1 }, { c: 'StarterPlayerScripts', n: 'StarterPlayerScripts', p: 16 }, { c: 'LocalScript', n: 'Client', p: 17 }, { c: 'Part', n: 'Pad', p: 0, k: 19 }, { c: 'Script', n: 'PadScript', p: 19 }];
const MAIN = `
local RS, Players = game:GetService("ReplicatedStorage"), game:GetService("Players")
assert(game:GetService("RunService"):IsServer() and not game:GetService("RunService"):IsClient() and Players.LocalPlayer == nil)
print("server start")
Players.PlayerAdded:Connect(function(p)
  local s = Instance.new("Folder") s.Name = "leaderstats"
  local c = Instance.new("IntValue") c.Name = "Coins" c.Parent = s s.Parent = p
  local ok, v = pcall(function() return game:GetService("DataStoreService"):GetDataStore("coins"):GetAsync(p.Name) end)
  c.Value = ok and v and v.n or 5
end)
RS.Say.OnServerEvent:Connect(function(p, t) p.leaderstats.Coins.Value = p.leaderstats.Coins.Value + t.add RS.Say:FireAllClients(p.Name, t.at, workspace.Floor) RS.Say:FireClient(p, "only you") end)
RS.Ask.OnServerInvoke = function(p, a, b) return p.Name, a + b, nil, true end
workspace.Button.ClickDetector.MouseClick:Connect(function(p) RS.Status.Value = p.Name .. " clicked" p.Character.Humanoid:TakeDamage(30) end)
wait(0.2)
local t = RS.Tower:Clone() t.Parent = workspace
workspace.Floor.Color = Color3.fromRGB(255, 0, 0) workspace.Floor:SetAttribute("Round", 3)
local gui = Instance.new("BillboardGui") gui.Size = UDim2.new(4, 0, 1, 0) local l = Instance.new("TextLabel") l.Text = "hello" l.Parent = gui gui.Parent = t.Top
local gone = Instance.new("Part") gone.Name = "Gone" gone.Anchored = true gone.Parent = workspace wait(0.3) gone:Destroy()
workspace.Crate.Name = "Box" workspace.Box.Parent = t
_G.big = 1`;
const CLIENT = `
local RS, me = game:GetService("ReplicatedStorage"), game:GetService("Players").LocalPlayer
assert(game:GetService("RunService"):IsClient() and not game:GetService("RunService"):IsServer())
RS.Say.OnClientEvent:Connect(function(a, b, c) print("event", a, b and b.X, c and c.Name) end)
print("client start") workspace.Pad.Transparency = 0.5
wait(1) RS.Say:FireServer({ add = 10, at = Vector3.new(7, 0, 0) })
local n, s, x, y = RS.Ask:InvokeServer(2, 3) print("answer", n, s, x, y)`;
const SOURCES = { 13: ['Script', 'script.Parent.Activated:Connect(function() print("hammer", script.Parent.Parent.Name) end)'], 15: ['Script', MAIN], 18: ['LocalScript', CLIENT], 20: ['Script', 'script.Parent.Touched:Connect(function(h) local p = game.Players:GetPlayerFromCharacter(h.Parent) if p and not script.Parent:GetAttribute(p.Name) then script.Parent:SetAttribute(p.Name, true) print("pad", p.Name) end end)'] };
const saved = {}; let time = 0;
function machine(id, name) {
  const M = { id, name, logs: [], errors: [], ops: [], parts: {}, sent: 0 }, phys = Physics.create(RAPIER);
  const give = (ops) => {
    phys.ops(ops);
    for (const o of ops) {
      if (o.op === 'phys') continue; M.ops.push(o);
      if (o.op === 'log') M.logs.push(o.text); else if (o.op === 'error') M.errors.push(o.text);
      else if (o.op === 'net') { M.sent += o.d.length; M.room.relay(M, o); } else if (o.op === 'ds') M.room.ds(M, o);
      else if (o.op === 'new') M.parts[o.part.id] = o.part; else if (o.op === 'del') delete M.parts[o.id]; else if (o.op === 'place' && M.parts[o.id]) Object.assign(M.parts[o.id], o); else if (o.op === 'set' && M.parts[o.id]) M.parts[o.id][o.k] = o.v;
      else if (o.op === 'player' && o.cmd === 'damage') M.hp -= o.a;
    }
  };
  M.vm = fast ? Core.createWasm(fast.pop(), give, { seconds: 2 }) : Core.create(fengari, give);
  M.hp = 100; const parts = [part(1, 1, -20, -2, -20, { w: 40, d: 40 }), part(2, 2, 8, 0, 8), part(3, 4, 0, 6, 10, { loose: 1 }), part(4, 19, -10, 0, 0)]; parts.forEach((p) => { M.parts[p.id] = Object.assign({}, p); });
  phys.init(parts); M.phys = phys;
  M.vm.dispatch({ t: 'init', sync: true, wait: true, shop: [{ kind: 'pass', id: '55', name: 'VIP', price: 5 }], players: [{ id: 'me', name: 'guest', isMe: true }], teams: [], tree: TREE, parts, scripts: Object.keys(SOURCES).map((n) => ({ name: TREE[n].n, node: +n, cls: SOURCES[n][0], source: SOURCES[n][1] })) });
  return M;
}
class Room {
  constructor() { this.l = []; this.q = []; this.epoch = 0; }
  join(M) { M.room = this; for (const o of this.l) { o.vm.dispatch({ t: 'padd', p: { id: M.id, name: M.name } }); M.vm.dispatch({ t: 'padd', p: { id: o.id, name: o.name } }); } this.l.push(M); if (!this.host) { this.host = M; this.epoch++; } M.vm.dispatch({ t: 'net', role: this.host === M ? 'host' : 'client', id: M.id, name: M.name, epoch: this.epoch }); }
  leave(M) { this.l = this.l.filter((x) => x !== M); this.l.forEach((o) => o.vm.dispatch({ t: 'prem', id: M.id })); if (this.host === M) { this.host = this.l[0]; this.epoch++; this.l.forEach((o) => o.vm.dispatch({ t: 'net', role: o === this.host ? 'host' : 'client', id: o.id, name: o.name, epoch: this.epoch })); } }
  relay(M, o) { if (M === this.host) this.l.filter((x) => x !== M && (o.to == null || o.to === x.id)).forEach((x) => this.q.push([x, { t: 'rp', d: o.d }])); else this.q.push([this.host, { t: 'rp', from: M.id, d: o.d }]); }
  ds(M, o) { const k = o.k.s + '/' + o.k.k; if (o.k.op === 'set') saved[k] = o.k.v; this.q.push([M, { t: 'ds', rid: o.rid, ok: true, v: o.k.op === 'get' ? saved[k] : null }]); }
  run(secs) { for (let i = 0; i < secs * 20; i++) { time += 0.05; const q = this.q; this.q = []; q.forEach(([x, m]) => { if (this.l.includes(x)) x.vm.dispatch(m); }); this.l.forEach((M) => { const players = this.l.map((o) => ({ id: o === M ? 'me' : o.id, x: o.at ? o.at[0] : 0, y: 0, z: o.at ? o.at[1] : 0, health: o.hp })); M.vm.dispatch({ t: 'tick', dt: 0.05, time, players }); const r = M.phys.step(0.05, players); if (r) { r.t = 'phys'; M.vm.dispatch(r); } }); } }
}
const exec = (M, src) => { const n = M.logs.length; M.vm.dispatch({ t: 'run', name: 'check', source: src }); M.vm.dispatch({ t: 'tick', dt: 0, time, players: [] }); return M.logs.slice(n).join('|'); };
const room = new Room(), A = machine('p1', 'Ana'), B = machine('p2', 'Bia'), C = machine('p3', 'Caio');
saved['coins/Bia'] = '{"v":{"n":40}}';
room.join(A); room.join(B); room.run(3);
const state = `print(workspace:FindFirstChild("Tower") ~= nil, workspace.Floor:GetAttribute("Round"), workspace:FindFirstChild("Gone") == nil, workspace.Tower:FindFirstChild("Box") ~= nil, workspace.Tower.Top.BillboardGui.TextLabel.Text)`;
assert.equal(exec(A, state), 'true  3  true  true  hello'); assert.equal(exec(B, state), 'true  3  true  true  hello');
assert.equal(A.logs.filter((l) => l === 'server start').length, 1); assert(!B.logs.includes('server start'), 'server scripts run only on the host');
assert(B.logs.includes('event  Bia  7  Floor') && A.logs.includes('event  Bia  7  Floor') && B.logs.includes('event  Ana  7  Floor'), 'events reach everyone, with objects');
assert.equal(B.logs.filter((l) => l.startsWith('event  only you')).length, 1); assert(B.logs.includes('answer  Bia  5  nil  true'), 'RemoteFunction');
assert.equal(exec(B, 'print(game.Players.Ana.leaderstats.Coins.Value, game.Players.Bia.leaderstats.Coins.Value)'), '15  50'); // 5 + 10, and 40 saved + 10
assert(Math.abs(A.parts[3].y - 0) < 0.1 && Math.abs(B.parts[3].y - 0) < 0.1, 'the loose crate fell on both screens');
assert.equal(exec(A, 'print(workspace.Pad.Transparency)').slice(0, 3), '0.5', 'the host\'s own LocalScript changes its own view'); assert.equal(B.parts[1].c, '#ff0000');
// clicks, damage, tools and touches of a player who is not the host
B.at = [8, 8]; room.run(0.2); B.vm.dispatch({ t: 'click', pid: 2, event: 'MouseClick', distance: 3 }); room.run(0.5);
assert.equal(exec(B, 'print(game.ReplicatedStorage.Status.Value)'), 'Bia clicked'); assert.equal(B.hp, 70); assert.equal(A.hp, 100);
const gear = B.ops.filter((o) => o.op === 'gear').pop().tools; assert.equal(gear.length, 1, 'one hammer from the host');
B.vm.dispatch({ t: 'equip', id: gear[0].id }); room.run(0.2); B.vm.dispatch({ t: 'act', id: gear[0].id, down: true }); room.run(0.3); assert(A.logs.includes('hammer  Bia')); assert(!B.logs.includes('hammer  Bia'));
A.vm.dispatch({ t: 'touch', part: 4, player: 'p2' }); room.run(0.2); assert(A.logs.includes('pad  Bia'));
// passes and teleports are asked on the device of the player they are for
exec(A, 'game:GetService("TeleportService"):Teleport(1818, game.Players.Bia, { level = 3 })'); room.run(0.3); const go = B.ops.find((o) => o.op === 'go'); assert.deepEqual([go.place, go.data], ['1818', '{"level":3}']); assert(!A.ops.some((o) => o.op === 'go'));
exec(A, 'game:GetService("MarketplaceService"):PromptGamePassPurchase(game.Players.Bia, 55)'); room.run(0.3); assert.deepEqual(B.ops.filter((o) => o.op === 'buy').map((o) => [o.kind, o.id]), [['pass', '55']]);
const owns = 'print(game:GetService("MarketplaceService"):UserOwnsGamePassAsync(game.Players.Bia.UserId, 55))'; assert.equal(exec(A, owns), 'false'); A.vm.dispatch({ t: 'pass', id: 'p2', passes: ['55'], fresh: '55' }); assert.equal(exec(A, owns), 'true');
exec(A, 'game:GetService("RunService"):BindToRenderStep("x", 1, function() print("step") game:GetService("RunService"):UnbindFromRenderStep("x") end)'); room.run(0.2); assert(A.logs.includes('step'));
// a classic tool script that takes the arms off their shoulders and welds them forward: everyone sees the pose
exec(A, 'local c = game.Players.Bia.Character local t = c.Torso local sh = { t:FindFirstChild("Left Shoulder"), t:FindFirstChild("Right Shoulder") } sh[1].Part1 = nil sh[2].Part1 = nil local w = Instance.new("Weld") w.Part0 = t w.Part1 = c["Right Arm"] w.C1 = CFrame.new(0, 0, 0) * CFrame.Angles(math.rad(-90), 0, 0) w.Parent = t'); room.run(0.4);
const arm = B.ops.filter((o) => o.op === 'arm' && o.j === 'rarm' && o.q && !o.motor).pop(); assert(arm && arm.pl === 'me' && Math.abs(Math.abs(arm.q[0]) - 0.7071) < 0.01, 'the arm is raised: ' + JSON.stringify(arm)); assert.equal(exec(B, 'print(game.Players.LocalPlayer.Character.Torso["Left Shoulder"].Part1)'), 'nil');
// someone who comes later sees the same world
room.join(C); room.run(2.5); assert.equal(exec(C, state), 'true  3  true  true  hello'); assert.equal(exec(C, 'print(game.ReplicatedStorage.Status.Value, game.Players.Bia.leaderstats.Coins.Value, #game.Players:GetPlayers())'), 'Bia clicked  50  3');
assert(!C.logs.includes('server start')); assert(Math.abs(C.parts[3].y) < 0.1);
// a player can't change the world for the others, nor pretend to be the host
exec(C, 'workspace.Floor.Color = Color3.new(0,1,0) local p = Instance.new("Part") p.Name = "Hack" p.Parent = workspace'); room.run(0.5);
C.vm.dispatch({ t: 'rp', from: 'p2', d: '[{"o":"s","i":"n1","k":"Name","v":"x"}]' }); A.vm.dispatch({ t: 'rp', from: 'p3', d: '[{"o":"s","i":"n1","k":"Name","v":"x"},{"o":"x","l":["n1"]}]' });
B.vm.dispatch({ t: 'rp', d: '[{"o":"+","l":[{"i":"h9.1","c":"Script","n":"Evil","p":"sWorkspace","k":["Source"],"v":["print(1)"],"s":999}]}]' });
assert.equal(A.parts[1].c, '#ff0000'); assert.equal(exec(A, 'print(workspace:FindFirstChild("Hack"), workspace.Floor.Name)'), 'nil  Floor'); assert.equal(exec(B, 'print(workspace.Evil.Source)'), '');
// the host leaves: Bia's device takes over, the server side starts again from the file, once
room.leave(A); room.run(3);
assert.equal(B.logs.filter((l) => l === 'server start').length, 1); assert(!C.logs.includes('server start'));
assert.equal(exec(B, state), 'true  3  true  true  hello'); assert.equal(exec(C, state), 'true  3  true  true  hello');
assert.equal(exec(C, 'local n = 0 for _, x in ipairs(workspace:GetChildren()) do if x.Name == "Tower" then n = n + 1 end end print(n, game.ReplicatedStorage.Status.Value, #game.Players.Bia:GetChildren())'), '1  idle  5');
assert.equal(exec(C, 'print(game.Players.Bia.leaderstats.Coins.Value)'), '40');
for (const M of [A, B, C]) assert.deepEqual(M.errors.filter((e) => !/Infinite yield/.test(e)), []);
const n = A.errors.length; A.vm.dispatch({ t: 'run', name: 'loop', source: 'while true do end' }); assert(/ran too long/.test(A.errors[n])); assert.equal(exec(A, 'print(1 + 1)'), '2');
assert.equal(exec(A, 'print(os.execute, io, load, dofile, debug.getinfo, collectgarbage, string.dump)'), 'nil  nil  nil  nil  nil  nil  nil'); assert.equal(exec(A, 'print("\\0a\\"]]ção\\n" .. #"ção", 7 / 2, 2^53)').startsWith('\0a"]]ção\n5  3.5'), true);
console.log((fast ? 'WebAssembly. ' : 'JavaScript. ') + 'Shared games: replication, remotes, data, tools, late joiners, limits and a new host passed (' + Math.round(A.sent / 1024) + ' KB from the first host)');
}
(async () => { await RAPIER.init(); await play([await Wasm.initialize(WASM), await Wasm.initialize(WASM), await Wasm.initialize(WASM)]); await play(null); process.exit(0); })().catch((e) => { console.error(e); process.exit(1); });
