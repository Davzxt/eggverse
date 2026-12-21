/* Classic Nests in the new client.
 *
 * The five Eggverse Nests (site/js/nests.js) and Nests made with the first Eggverse Studio are worlds of boxes with a
 * few flags (spawn, kill/lava, win, checkpoint, movers, eggs, storm rounds). This turns one into a game bundle: every
 * box becomes a Part, and one Luau script ("ClassicRules") plays the rules the old engine had built in. Crumbs that
 * the rules give out reach the site through print("EGGVERSE_REWARD:<reason>"), which boot.ts passes to the server. */
import type { PlaytestBundle } from '../bundle/validateBundle';

export interface ShellBox {
  x: number; y: number; z: number; w: number; h: number; d: number; c: number[];
  name?: string; spawn?: number; kill?: number; lava?: number; win?: number; checkpoint?: number; water?: number; smooth?: number;
  ghost?: number; hidden?: number; invis?: number; alpha?: number; shape?: string; r?: number[]; s?: number[]; yaw?: number;
  mover?: { ax?: number; amp?: number; speed?: number }; flag?: number; windowPane?: number; terrain?: number;
}
export interface ShellNest {
  id: string; name: string; camYaw?: number; blurb?: string; tag?: string; reward?: number; eggReward?: number; timer?: number; rounds?: boolean;
  scripts?: unknown[]; tree?: unknown[] | null;
  build(): { boxes: ShellBox[]; spawn: number[]; eggs?: { p: number[]; c: number[] }[]; signs?: { p: number[]; text: string }[] };
}

const V3 = (x: number, y: number, z: number) => ({ $type: 'Vector3', value: [x, y, z] });
const C3 = (c: number[]) => ({ $type: 'Color3', value: [c[0] ?? 0.6, c[1] ?? 0.6, c[2] ?? 0.6] });
const MAT = (name: string) => ({ $type: 'Enum', value: { enum: 'Material', name } });
const SHAPE = (name: string) => ({ $type: 'Enum', value: { enum: 'PartType', name } });
const UD2 = (a: number, b: number, c: number, d: number) => ({ $type: 'UDim2', value: [a, b, c, d] });
function cf(x: number, y: number, z: number, r?: number[], yaw?: number) {
  let rot = r && r.length === 9 ? r : [1, 0, 0, 0, 1, 0, 0, 0, 1];
  if (!r && yaw) { const c = Math.cos(yaw), s = Math.sin(yaw); rot = [c, 0, s, 0, 1, 0, -s, 0, c]; }
  return { $type: 'CFrame', value: { position: [x, y, z], rotation: rot } };
}

const RULES = (n: ShellNest) => `-- ClassicRules: the rules of a classic Eggverse Nest
local Players = game:GetService("Players")
local CollectionService = game:GetService("CollectionService")
local RunService = game:GetService("RunService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local say = ReplicatedStorage:WaitForChild("EggverseMessage")
local NEST = ${JSON.stringify(n.id)}

local function playerFrom(hit)
	local model = hit.Parent
	if model == nil then return nil, nil end
	local humanoid = model:FindFirstChildOfClass("Humanoid")
	if humanoid == nil then return nil, nil end
	return Players:GetPlayerFromCharacter(model), humanoid
end

-- lava and other deadly parts
for _, part in CollectionService:GetTagged("Kill") do
	part.Touched:Connect(function(hit)
		local _, humanoid = playerFrom(hit)
		if humanoid and humanoid.Health > 0 then humanoid.Health = 0 end
	end)
end

-- checkpoints: you come back to the last one you touched
local checkpoint = {}
for _, part in CollectionService:GetTagged("Checkpoint") do
	part.Touched:Connect(function(hit)
		local player = playerFrom(hit)
		local stage = part:GetAttribute("Stage") or 0
		if player and (checkpoint[player] == nil or checkpoint[player].stage < stage) then
			checkpoint[player] = { stage = stage, cframe = part.CFrame + Vector3.new(0, part.Size.Y / 2 + 3, 0) }
			say:FireClient(player, "Checkpoint " .. stage, 2)
		end
	end)
end
Players.PlayerAdded:Connect(function(player)
	player.CharacterAdded:Connect(function(character)
		local saved = checkpoint[player]
		if saved then
			task.wait(0.1)
			character:PivotTo(saved.cframe)
		end
	end)
end)

-- the goal
local won = {}
for _, part in CollectionService:GetTagged("Win") do
	part.Touched:Connect(function(hit)
		local player = playerFrom(hit)
		if player and not won[player] then
			won[player] = true
			say:FireClient(player, "You beat ${n.name.replace(/"/g, '')}!", 5)
			print("EGGVERSE_REWARD:win:" .. NEST)
		end
	end)
end

-- moving bricks
local movers = {}
for _, part in CollectionService:GetTagged("Mover") do
	table.insert(movers, { part = part, base = part.CFrame, amp = part:GetAttribute("Amp") or 4, speed = part:GetAttribute("Speed") or 1 })
end
if #movers > 0 then
	local t = 0
	RunService.Heartbeat:Connect(function(dt)
		t = t + dt
		for _, m in movers do
			m.part.CFrame = m.base + Vector3.new(math.sin(t * m.speed) * m.amp, 0, 0)
		end
	end)
end
${n.timer ? `
-- egg hunt: find the eggs before the time runs out
local eggs = CollectionService:GetTagged("Egg")
local found, total, timeLeft, over = 0, #eggs, ${n.timer}, false
local spin = {}
for _, egg in eggs do
	table.insert(spin, { part = egg, base = egg.CFrame })
	egg.Touched:Connect(function(hit)
		local player = playerFrom(hit)
		if player and not over and egg.Parent ~= nil then
			egg.Parent = nil
			found = found + 1
			say:FireClient(player, "Egg found! " .. found .. "/" .. total, 1.5)
			print("EGGVERSE_REWARD:egg:" .. NEST)
		end
	end)
end
local t = 0
RunService.Heartbeat:Connect(function(dt)
	t = t + dt
	for _, s in spin do s.part.CFrame = s.base * CFrame.Angles(0, t * 1.5, 0) end
	if over then return end
	timeLeft = math.max(0, timeLeft - dt)
	for _, player in Players:GetPlayers() do player:SetAttribute("Status", string.format("Eggs: %d/%d   Time: %d:%02d", found, total, math.floor(timeLeft / 60), math.floor(timeLeft % 60))) end
	if timeLeft <= 0 or found == total then
		over = true
		for _, player in Players:GetPlayers() do say:FireClient(player, found == total and "All eggs found!" or ("Time's up! You found " .. found .. " of " .. total), 6) end
	end
end)
` : ''}${n.rounds ? `
-- storm rounds: things fall from the sky; stay alive to win the round
local island = workspace:WaitForChild("Map")
local colors = { Color3.fromRGB(196, 40, 28), Color3.fromRGB(13, 105, 172), Color3.fromRGB(245, 205, 48), Color3.fromRGB(75, 151, 75) }
task.spawn(function()
	task.wait(12)
	while true do
		local alive = {}
		for _, player in Players:GetPlayers() do alive[player] = true end
		local died = {}
		for _, player in Players:GetPlayers() do
			local character = player.Character
			local humanoid = character and character:FindFirstChildOfClass("Humanoid")
			if humanoid then died[player] = humanoid.Died:Connect(function() alive[player] = false end) end
			say:FireClient(player, "Brick Rain! Bricks are falling from the sky!", 3)
		end
		local stop = os.clock() + 25
		while os.clock() < stop do
			local brick = Instance.new("Part")
			brick.Name = "Hazard"
			brick.Size = Vector3.new(2 + math.random() * 3, 1, 2 + math.random() * 3)
			brick.Color = colors[math.random(1, #colors)]
			brick.CFrame = CFrame.new((math.random() - 0.5) * 70, 80, (math.random() - 0.5) * 70)
			brick.Anchored = false
			brick.Parent = workspace
			brick.Touched:Connect(function(hit)
				local _, humanoid = playerFrom(hit)
				if humanoid and brick.AssemblyLinearVelocity.Magnitude > 20 then humanoid.Health = humanoid.Health - 35 end
			end)
			task.delay(8, function() if brick.Parent then brick:Destroy() end end)
			task.wait(0.4)
		end
		for player, ok in alive do
			if died[player] then died[player]:Disconnect() end
			if ok then
				say:FireClient(player, "You survived!", 4)
				print("EGGVERSE_REWARD:survive:" .. NEST)
			else
				say:FireClient(player, "Round over. Survive the next one!", 4)
			end
		end
		task.wait(15)
	end
end)
` : ''}`;

const HUD = `-- ClassicHud: messages and the status line of a classic Nest
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local gui = script.Parent
local msg = gui:WaitForChild("Message")
local status = gui:WaitForChild("Status")
local player = Players.LocalPlayer
local serial = 0
ReplicatedStorage:WaitForChild("EggverseMessage").OnClientEvent:Connect(function(text, seconds)
	serial = serial + 1
	local mine = serial
	msg.Text = text
	msg.Visible = true
	task.delay(seconds or 3, function() if serial == mine then msg.Visible = false end end)
end)
player:GetAttributeChangedSignal("Status"):Connect(function()
	local s = player:GetAttribute("Status")
	status.Text = s or ""
	status.Visible = s ~= nil and s ~= ""
end)
`;

export function shellToBundle(n: ShellNest): { bundle: PlaytestBundle; warnings: string[] } {
  const world = n.build();
  // The classic player could start with the camera turned around (camYaw); here the camera starts behind the Eggo
  // looking down -Z, so such a map is mirrored along Z instead.
  const flip = n.camYaw !== undefined && Math.abs(Math.abs(n.camYaw) - Math.PI) < 0.01 ? -1 : 1;
  const instances: PlaytestBundle['instances'] = [];
  const add = (id: string, className: string, name: string, parentId: string | null, properties?: Record<string, unknown>, extra?: Record<string, unknown>) =>
    instances.push({ id, className, name, parentId, ...(properties ? { properties } : {}), ...(extra ?? {}) } as PlaytestBundle['instances'][number]);
  add('game', 'DataModel', n.name, null);
  add('game/lighting', 'Lighting', 'Lighting', 'game', { Brightness: 2, ClockTime: 14 });
  add('game/workspace', 'Workspace', 'Workspace', 'game');
  add('game/players', 'Players', 'Players', 'game');
  add('game/replicatedstorage', 'ReplicatedStorage', 'ReplicatedStorage', 'game');
  add('game/replicatedstorage/msg', 'RemoteEvent', 'EggverseMessage', 'game/replicatedstorage');
  add('game/serverscriptservice', 'ServerScriptService', 'ServerScriptService', 'game');
  add('game/startergui', 'StarterGui', 'StarterGui', 'game');
  add('game/workspace/map', 'Model', 'Map', 'game/workspace');

  let spawns = 0;
  world.boxes.forEach((b, i) => {
    if (b.invis && !b.spawn && !b.kill && !b.win && !b.checkpoint) return;
    const size = b.s ?? [b.w, b.h, b.d];
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, cz = (b.z + b.d / 2) * flip;
    const tags: string[] = [];
    const attrs: Record<string, unknown> = {};
    if (b.kill || b.lava) tags.push('Kill');
    if (b.win) tags.push('Win');
    if (b.checkpoint) { tags.push('Checkpoint'); attrs.Stage = b.checkpoint; }
    if (b.mover) { tags.push('Mover'); attrs.Amp = b.mover.amp ?? 4; attrs.Speed = b.mover.speed ?? 1; }
    const transparency = b.hidden || b.invis ? 1 : b.alpha != null && b.alpha < 0.97 ? 1 - b.alpha : b.water ? 0.4 : 0;
    const material = b.lava ? 'Neon' : b.water ? 'Glass' : b.windowPane ? 'Glass' : b.smooth || b.terrain ? 'SmoothPlastic' : 'Plastic';
    const props: Record<string, unknown> = {
      Anchored: true, CFrame: cf(cx, cy, cz, b.r, b.yaw), Size: V3(size[0]!, size[1]!, size[2]!), Color: C3(b.c), Material: MAT(material),
      Transparency: transparency, CanCollide: !(b.ghost || b.water || b.flag),
    };
    if (b.shape === 'ball') props.Shape = SHAPE('Ball');
    else if (b.shape === 'cyl') props.Shape = SHAPE('Cylinder');
    // the Nest's own spawn point is used (below); big spawn floors stay plain parts
    const isSpawn = false;
    if (b.spawn) spawns++;
    add('game/workspace/map/p' + i, isSpawn ? 'SpawnLocation' : b.shape === 'wedge' ? 'WedgePart' : 'Part',
      b.name || (isSpawn ? 'SpawnLocation' : b.kill ? 'Lava' : b.win ? 'Goal' : b.checkpoint ? 'Checkpoint' : 'Part'), 'game/workspace/map', props,
      { ...(tags.length ? { tags } : {}), ...(Object.keys(attrs).length ? { attributes: attrs } : {}) });
  });
  {
    void spawns;
    const s = world.spawn || [0, 1, 0];
    add('game/workspace/map/spawn', 'SpawnLocation', 'SpawnLocation', 'game/workspace/map', { Anchored: true, CFrame: cf(s[0]!, (s[1] ?? 1) - 0.5, s[2]! * flip), Size: V3(6, 1, 6), Color: C3([0.12, 0.64, 0.6]), Transparency: 1, CanCollide: false });
  }
  (world.eggs || []).forEach((e, i) => {
    add('game/workspace/egg' + i, 'Part', 'Egg', 'game/workspace', { Anchored: true, CanCollide: false, CFrame: cf(e.p[0]!, e.p[1]!, e.p[2]! * flip), Size: V3(1.2, 1.6, 1.2), Color: C3(e.c), Material: MAT('SmoothPlastic'), Shape: SHAPE('Ball') }, { tags: ['Egg'] });
  });
  (world.signs || []).forEach((s, i) => {
    const id = 'game/workspace/sign' + i;
    add(id, 'Part', 'Sign', 'game/workspace', { Anchored: true, CanCollide: false, Transparency: 1, CFrame: cf(s.p[0]!, s.p[1]!, s.p[2]! * flip), Size: V3(1, 1, 1) });
    add(id + '/gui', 'BillboardGui', 'SignGui', id, { Size: UD2(0, 160, 0, 50), AlwaysOnTop: false });
    add(id + '/gui/text', 'TextLabel', 'Text', id + '/gui', { Text: s.text, Size: UD2(1, 0, 1, 0), BackgroundTransparency: 1, TextColor3: C3([1, 1, 1]), TextScaled: true });
  });

  const scripts: PlaytestBundle['scripts'] = [];
  add('game/serverscriptservice/rules', 'Script', 'ClassicRules', 'game/serverscriptservice');
  scripts.push({ instanceId: 'game/serverscriptservice/rules', runContext: 'server', source: RULES(n) } as PlaytestBundle['scripts'][number]);
  const hud = 'game/startergui/hud';
  add(hud, 'ScreenGui', 'ClassicHud', 'game/startergui', { ResetOnSpawn: false });
  add(hud + '/msg', 'TextLabel', 'Message', hud, { Text: '', Visible: false, Position: UD2(0.5, -220, 0, 60), Size: UD2(0, 440, 0, 44), BackgroundColor3: C3([0.12, 0.64, 0.6]), TextColor3: C3([1, 1, 1]), TextScaled: true, BorderSizePixel: 0 });
  add(hud + '/status', 'TextLabel', 'Status', hud, { Text: '', Visible: false, Position: UD2(0, 16, 0, 16), Size: UD2(0, 300, 0, 34), BackgroundColor3: C3([0.1, 0.13, 0.17]), BackgroundTransparency: 0.25, TextColor3: C3([1, 1, 1]), TextScaled: true, BorderSizePixel: 0 });
  add(hud + '/client', 'LocalScript', 'ClassicHud', hud);
  scripts.push({ instanceId: hud + '/client', runContext: 'client', source: HUD } as PlaytestBundle['scripts'][number]);

  const warnings: string[] = [];
  if ((n.scripts && n.scripts.length) || (n.tree && n.tree.length)) warnings.push('This Nest was made with the first Eggverse Studio. Its own scripts do not run in the new Player yet: open the place file again in the new Player or Studio, or use the Classic Player.');
  return {
    bundle: { schemaVersion: 1, meta: { gameName: n.name, exportedAt: new Date().toISOString(), exporterVersion: 'eggverse-classic-1', sourceRbxl: n.id }, instances, scripts, assets: [], warnings: [] } as unknown as PlaytestBundle,
    warnings,
  };
}
