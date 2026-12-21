/* Yolk Park: the small Eggverse game the client opens when no Nest or file is picked. Made from scratch for Eggverse. */
import type { PlaytestBundle } from '../bundle/validateBundle';

type Props = Record<string, unknown>;
const V3 = (x: number, y: number, z: number) => ({ $type: 'Vector3', value: [x, y, z] });
const C3 = (hex: number) => ({ $type: 'Color3', value: [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255] });
const CF = (x: number, y: number, z: number, yaw = 0) => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { $type: 'CFrame', value: { position: [x, y, z], rotation: [c, 0, s, 0, 1, 0, -s, 0, c] } };
};
const MAT = (name: string) => ({ $type: 'Enum', value: { enum: 'Material', name } });
const UD2 = (xs: number, xo: number, ys: number, yo: number) => ({ $type: 'UDim2', value: [xs, xo, ys, yo] });

export function demoBundle(): PlaytestBundle {
  const instances: PlaytestBundle['instances'] = [];
  const scripts: PlaytestBundle['scripts'] = [];
  const add = (id: string, className: string, name: string, parentId: string | null, properties?: Props, extra?: Props) => {
    instances.push({ id, className, name, parentId, ...(properties ? { properties } : {}), ...(extra ?? {}) } as PlaytestBundle['instances'][number]);
    return id;
  };
  const part = (id: string, name: string, pos: [number, number, number], size: [number, number, number], color: number, material = 'Plastic', more: Props = {}, cls = 'Part') =>
    add('game/workspace/' + id, cls, name, 'game/workspace', { Anchored: true, CFrame: CF(...pos), Size: V3(...size), Color: C3(color), Material: MAT(material), ...more });

  add('game', 'DataModel', 'Yolk Park', null);
  add('game/lighting', 'Lighting', 'Lighting', 'game', { Brightness: 2, ClockTime: 14, Ambient: C3(0x6b7280), OutdoorAmbient: C3(0x8a95a8) });
  add('game/workspace', 'Workspace', 'Workspace', 'game', { Gravity: 196.2 });
  add('game/players', 'Players', 'Players', 'game');
  add('game/replicatedstorage', 'ReplicatedStorage', 'ReplicatedStorage', 'game');
  add('game/replicatedstorage/crumbs', 'RemoteEvent', 'CrumbsChanged', 'game/replicatedstorage');
  add('game/serverscriptservice', 'ServerScriptService', 'ServerScriptService', 'game');
  add('game/startergui', 'StarterGui', 'StarterGui', 'game');

  part('baseplate', 'Baseplate', [0, -0.5, 0], [160, 1, 160], 0x4caf50, 'Grass');
  part('spawn', 'SpawnLocation', [0, 0.5, 0], [8, 1, 8], 0x1fa39a, 'Plastic', {}, 'SpawnLocation');
  // a staircase of saturated bricks up to a lookout
  const colors = [0xd6402f, 0xf28c28, 0xf5c518, 0x3fb52f, 0x2f7fd6, 0x7d4fd6];
  colors.forEach((c, i) => part('step' + i, 'Step', [14, 1 + i * 1.5, -6 + i * 3], [6, 1, 3], c));
  part('lookout', 'Lookout', [14, 9.5, 14], [12, 1, 12], 0xf2f0e6, 'WoodPlanks');
  part('pillar1', 'Pillar', [9, 4.5, 9], [1, 9, 1], 0x8d5a34, 'Wood');
  part('pillar2', 'Pillar', [19, 4.5, 9], [1, 9, 1], 0x8d5a34, 'Wood');
  part('pillar3', 'Pillar', [9, 4.5, 19], [1, 9, 1], 0x8d5a34, 'Wood');
  part('pillar4', 'Pillar', [19, 4.5, 19], [1, 9, 1], 0x8d5a34, 'Wood');
  // the big egg (a ball stretched up) that turns slowly
  part('egg', 'BigEgg', [-18, 6, -12], [7, 10, 7], 0xf2f0e6, 'SmoothPlastic', { Shape: { $type: 'Enum', value: { enum: 'PartType', name: 'Ball' } } });
  part('eggbase', 'EggStand', [-18, 0.5, -12], [9, 1, 9], 0x2c3e74, 'Slate');
  // walls of a small coop
  part('coopwall1', 'CoopWall', [-20, 3, 18], [14, 6, 1], 0xc0392b, 'Brick');
  part('coopwall2', 'CoopWall', [-27, 3, 24], [1, 6, 12], 0xc0392b, 'Brick');
  part('coopwall3', 'CoopWall', [-13, 3, 24], [1, 6, 12], 0xc0392b, 'Brick');
  part('cooproof', 'CoopRoof', [-20, 6.5, 24], [16, 1, 14], 0x5d4037, 'WoodPlanks');
  // a glowing pad that gives Crumbs
  const pad = part('crumbpad', 'CrumbPad', [0, 0.25, -16], [5, 0.5, 5], 0xf5c518, 'Neon');
  add(pad + '/prompt', 'ProximityPrompt', 'CollectPrompt', pad, { ActionText: 'Collect', ObjectText: 'Crumb Pad', RequiresLineOfSight: false, MaxActivationDistance: 10 });

  add('game/serverscriptservice/park', 'Script', 'ParkServer', 'game/serverscriptservice');
  scripts.push({ instanceId: 'game/serverscriptservice/park', runContext: 'server', source: `-- Yolk Park: the Crumb Pad gives Crumbs and the big egg turns
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local changed = ReplicatedStorage:WaitForChild("CrumbsChanged")
local pad = workspace:WaitForChild("CrumbPad")
local prompt = pad:WaitForChild("CollectPrompt")
local egg = workspace:WaitForChild("BigEgg")
local crumbs = {}

prompt.Triggered:Connect(function(player)
	crumbs[player] = (crumbs[player] or 0) + 5
	changed:FireClient(player, crumbs[player])
end)

local base = egg.CFrame
local t = 0
RunService.Heartbeat:Connect(function(dt)
	t = t + dt
	egg.CFrame = base * CFrame.Angles(0, t * 0.6, 0)
end)

print("Welcome to Yolk Park!")
` });

  const hud = add('game/startergui/hud', 'ScreenGui', 'ParkHud', 'game/startergui', { ResetOnSpawn: false });
  add(hud + '/crumbs', 'TextLabel', 'CrumbsLabel', hud, { Text: 'Crumbs: 0', Position: UD2(0, 16, 0, 16), Size: UD2(0, 200, 0, 40), BackgroundColor3: C3(0x1fa39a), TextColor3: C3(0xffffff), TextScaled: true, BorderSizePixel: 0 });
  add(hud + '/client', 'LocalScript', 'HudClient', hud);
  scripts.push({ instanceId: hud + '/client', runContext: 'client', source: `local ReplicatedStorage = game:GetService("ReplicatedStorage")
local label = script.Parent:WaitForChild("CrumbsLabel")
ReplicatedStorage:WaitForChild("CrumbsChanged").OnClientEvent:Connect(function(n)
	label.Text = "Crumbs: " .. tostring(n)
end)
` });

  return { schemaVersion: 1, meta: { gameName: 'Yolk Park', exportedAt: '2026-12-21T00:00:00Z', exporterVersion: 'eggverse-demo-1', sourceRbxl: 'yolk-park' }, instances, scripts, assets: [], warnings: [] } as unknown as PlaytestBundle;
}
