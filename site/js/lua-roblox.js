/* Roblox-style names for Eggverse Lua, so scripts you wrote for Roblox run with few or no changes.
 * This is Lua code appended to the Eggverse prelude (same sandbox, same limits). It only maps names
 * onto the Eggverse API: game, workspace, Instance.new, Vector3, Color3, BrickColor, CFrame, task,
 * Players, Humanoid, leaderstats, Debris, RunService, Message/Hint, Sound (with Eggverse asset ids).
 * Things Eggverse doesn't have (GUIs, tweens, raycasts, physics constraints) give a clear error. */
(function (root) {
  root.EggLuaRoblox = String.raw`
do
local R = rbxEnv
local function unsupported(what) error(what .. " is not supported in Eggverse yet", 3) end
local function hex(h) h = tostring(h or "#a3a2a5") return tonumber(h:sub(2, 3), 16) or 163, tonumber(h:sub(4, 5), 16) or 162, tonumber(h:sub(6, 7), 16) or 165 end
-- Vector3 (X, Y, Z) on top of Eggverse vec
local V3 = {}
local function V(x, y, z) return setmetatable({ X = tonumber(x) or 0, Y = tonumber(y) or 0, Z = tonumber(z) or 0 }, V3) end
V3.__index = function(t, k)
  if k == "Magnitude" then return math.sqrt(t.X * t.X + t.Y * t.Y + t.Z * t.Z)
  elseif k == "Unit" then local m = math.sqrt(t.X * t.X + t.Y * t.Y + t.Z * t.Z) if m == 0 then return V(0, 0, 0) end return V(t.X / m, t.Y / m, t.Z / m)
  elseif k == "x" then return t.X elseif k == "y" then return t.Y elseif k == "z" then return t.Z end
  return V3[k]
end
local function isV(v) return getmetatable(v) == V3 end
local function toV(v) if isV(v) then return v end if type(v) == "table" and v.x then return V(v.x, v.y, v.z) end return V(0, 0, 0) end
local function toVec(v) if isV(v) then return vec(v.X, v.Y, v.Z) end if type(v) == "table" and v.Position then return toVec(v.Position) end if type(v) == "table" and v.x then return vec(v.x, v.y, v.z) end return vec(0, 0, 0) end
V3.__add = function(a, b) a, b = toV(a), toV(b) return V(a.X + b.X, a.Y + b.Y, a.Z + b.Z) end
V3.__sub = function(a, b) a, b = toV(a), toV(b) return V(a.X - b.X, a.Y - b.Y, a.Z - b.Z) end
V3.__mul = function(a, b) if type(a) == "number" then return V(b.X * a, b.Y * a, b.Z * a) end if type(b) == "number" then return V(a.X * b, a.Y * b, a.Z * b) end return V(a.X * b.X, a.Y * b.Y, a.Z * b.Z) end
V3.__div = function(a, b) if type(b) == "number" then return V(a.X / b, a.Y / b, a.Z / b) end return V(a.X / b.X, a.Y / b.Y, a.Z / b.Z) end
V3.__unm = function(a) return V(-a.X, -a.Y, -a.Z) end
V3.__eq = function(a, b) return a.X == b.X and a.Y == b.Y and a.Z == b.Z end
V3.__tostring = function(a) return string.format("%g, %g, %g", a.X, a.Y, a.Z) end
function V3.Dot(a, b) return a.X * b.X + a.Y * b.Y + a.Z * b.Z end
function V3.Lerp(a, b, t) return a + (b - a) * t end
R.Vector3 = { new = V, zero = V(0, 0, 0), one = V(1, 1, 1) }
local function CF(x, y, z) local p = isV(x) and x or V(x, y, z) return { Position = p, p = p, X = p.X, Y = p.Y, Z = p.Z } end
R.CFrame = { new = CF }
-- colors
local C3 = {}
C3.__index = C3
local function C(r, g, b) return setmetatable({ R = tonumber(r) or 0, G = tonumber(g) or 0, B = tonumber(b) or 0 }, C3) end
local function cHex(c) return color(c.R * 255, c.G * 255, c.B * 255) end
local function hexC(h) local r, g, b = hex(h) return C(r / 255, g / 255, b / 255) end
R.Color3 = { new = C, fromRGB = function(r, g, b) return C((tonumber(r) or 0) / 255, (tonumber(g) or 0) / 255, (tonumber(b) or 0) / 255) end }
local BN = { ["White"] = "#f2f3f3", ["Bright red"] = "#c4281c", ["Bright blue"] = "#0d69ac", ["Bright yellow"] = "#f5cd30", ["Bright green"] = "#4b974b", ["Black"] = "#1b2a35", ["Really black"] = "#111111", ["Really red"] = "#ff0000", ["Really blue"] = "#0000ff", ["Lime green"] = "#00ff00", ["New Yeller"] = "#ffff00", ["Medium stone grey"] = "#a3a2a5", ["Dark stone grey"] = "#635f62", ["Institutional white"] = "#f8f8f8", ["Bright orange"] = "#da8541", ["Deep orange"] = "#ffaf00", ["Hot pink"] = "#ff00bf", ["Toothpaste"] = "#00ffff", ["Cyan"] = "#04afec", ["Royal purple"] = "#6225d1", ["Reddish brown"] = "#694028", ["Brown"] = "#7c5c46", ["Sand green"] = "#789082", ["Dark green"] = "#287f47", ["Earth green"] = "#27462d", ["Pastel blue"] = "#80bbdb", ["Magenta"] = "#aa00aa", ["Navy blue"] = "#002060", ["Bright violet"] = "#6b327c", ["Gold"] = "#efb838" }
local function BC(n) local h = BN[n] or "#a3a2a5" return { Name = n, Color = hexC(h), __hex = h } end
R.BrickColor = { new = BC, Red = function() return BC("Bright red") end, Blue = function() return BC("Bright blue") end, Green = function() return BC("Bright green") end, Yellow = function() return BC("Bright yellow") end, White = function() return BC("White") end, Black = function() return BC("Black") end,
  random = function() local k = {} for n in pairs(BN) do k[#k + 1] = n end table.sort(k) return BC(k[math.random(#k)]) end }
R.Enum = setmetatable({}, { __index = function(_, a) return setmetatable({}, { __index = function(_, b) return b end }) end })
-- signals with Roblox method names
local function rsig(s, wrap) return { Connect = function(_, fn) local c = s:connect(function(...) if wrap then fn(wrap(...)) else fn(...) end end) return { Disconnect = function() c.disconnect() end } end, Wait = function() return s:wait() end } end
-- characters and players
local chars, pwrap = {}, {}
local wrapPlayer
local function charOf(pl)
  local c = chars[pl] if c then return c end
  local speed, jump = 16, 50
  local H = setmetatable({}, { __index = function(_, k)
      if k == "Health" then return pl.health elseif k == "MaxHealth" then return 100 elseif k == "WalkSpeed" then return speed elseif k == "JumpPower" then return jump
      elseif k == "ClassName" or k == "Name" then return "Humanoid" elseif k == "Parent" then return c
      elseif k == "TakeDamage" then return function(_, n) pl:damage(n) end
      elseif k == "Died" then return rsig(pl.died)
      elseif k == "IsA" then return function(_, n) return n == "Humanoid" or n == "Instance" end end end,
    __newindex = function(_, k, v)
      if k == "Health" then v = tonumber(v) or 0 if v <= 0 then pl:kill() elseif v < pl.health then pl:damage(pl.health - v) else pl:heal(v - pl.health) end
      elseif k == "WalkSpeed" then speed = tonumber(v) or 16 pl:setSpeed(speed)
      elseif k == "JumpPower" then jump = tonumber(v) or 50 pl:setJump(jump * 0.72) end end })
  local root = setmetatable({}, { __index = function(_, k)
      if k == "Position" then return toV(pl.position) elseif k == "CFrame" then return CF(toV(pl.position)) elseif k == "Name" then return "HumanoidRootPart" elseif k == "ClassName" then return "Part" elseif k == "Parent" then return c
      elseif k == "IsA" then return function(_, n) return n == "BasePart" or n == "Part" end end end,
    __newindex = function(_, k, v) if k == "Position" or k == "CFrame" then pl:teleport(toVec(v)) end end })
  c = setmetatable({ __player = pl }, { __index = function(_, k)
      if k == "Name" then return pl.name elseif k == "ClassName" then return "Model" elseif k == "Humanoid" then return H elseif k == "HumanoidRootPart" or k == "Head" or k == "Torso" or k == "UpperTorso" then return root elseif k == "Parent" then return R.workspace
      elseif k == "FindFirstChild" or k == "WaitForChild" then return function(_, n) if n == "Humanoid" then return H elseif n == "HumanoidRootPart" or n == "Head" or n == "Torso" or n == "UpperTorso" then return root end return nil end
      elseif k == "FindFirstChildOfClass" or k == "FindFirstChildWhichIsA" then return function(_, n) if n == "Humanoid" then return H end return nil end
      elseif k == "MoveTo" or k == "PivotTo" or k == "SetPrimaryPartCFrame" then return function(_, v) pl:teleport(toVec(v)) end
      elseif k == "GetPivot" then return function() return CF(toV(pl.position)) end
      elseif k == "IsA" then return function(_, n) return n == "Model" end end end })
  chars[pl] = c return c
end
-- values and folders (leaderstats become player stats)
local function valueObj(cls)
  local o = { ClassName = cls, Name = cls, Value = (cls == "StringValue" and "") or (cls == "BoolValue" and false) or 0, __kids = {} }
  local function push() local f = rawget(o, "__parent") if f and f.Name == "leaderstats" and f.__parent and f.__parent.__isPlayer then f.__parent.__pl:setStat(o.Name, tonumber(o.Value) or 0) end end
  return setmetatable({}, { __index = function(t, k)
      if k == "Parent" then return o.__parent elseif k == "Changed" then o.__changed = o.__changed or {} return { Connect = function(_, fn) table.insert(o.__changed, fn) end } elseif k == "Destroy" then return function() o.__parent = nil end
      elseif k == "FindFirstChild" or k == "WaitForChild" then return function(_, n) return o.__kids[n] end elseif k == "GetChildren" then return function() local r = {} for _, v in pairs(o.__kids) do r[#r + 1] = v end return r end
      elseif k == "IsA" then return function(_, n) return n == cls end end return o[k] end,
    __newindex = function(t, k, v)
      if k == "Parent" then o.__parent = v if type(v) == "table" and rawget(v, "__kids") then v.__kids[o.Name] = t elseif type(v) == "table" and v.__addKid then v.__addKid(t) end push()
      else o[k] = v if k == "Value" then push() for _, fn in ipairs(o.__changed or {}) do fn(v) end end end end })
end
wrapPlayer = function(pl)
  if not pl then return nil end
  local w = pwrap[pl] if w then return w end
  local kids = {}
  w = setmetatable({ __isPlayer = true, __pl = pl }, { __index = function(_, k)
      if k == "Name" or k == "DisplayName" then return pl.name elseif k == "UserId" then return 0 elseif k == "ClassName" then return "Player" elseif k == "Character" then return charOf(pl) elseif k == "Parent" then return R.game.Players
      elseif k == "CharacterAdded" then return { Connect = function(_, fn) spawn(fn, charOf(pl)) return { Disconnect = function() end } end, Wait = function() return charOf(pl) end }
      elseif k == "Kick" then return function() warn("Use admin.kick(player, reason) in the Executor to kick someone") end
      elseif k == "FindFirstChild" or k == "WaitForChild" then return function(_, n) return kids[n] end
      elseif k == "GetChildren" then return function() local r = {} for _, v in pairs(kids) do r[#r + 1] = v end return r end
      elseif k == "__addKid" then return function(o) kids[o.Name] = o end
      elseif k == "IsA" then return function(_, n) return n == "Player" end end end })
  pwrap[pl] = w return w
end
local function list(t) local r = {} for i, v in ipairs(t) do r[i] = v end return r end
-- parts
local wrapPart
local partMT = {}
local function pk(t) return rawget(t, "__p") end
partMT.__index = function(t, k)
  local p = pk(t)
  if k == "Name" then return p.name elseif k == "Position" then return toV(p.position) elseif k == "Size" then return toV(p.size) elseif k == "CFrame" then return CF(toV(p.position))
  elseif k == "Color" then return hexC(p.color) elseif k == "BrickColor" then return { Name = "Custom", Color = hexC(p.color), __hex = p.color }
  elseif k == "Transparency" then return p.visible and 0 or 1 elseif k == "CanCollide" then return p.collide elseif k == "Anchored" then return true elseif k == "Parent" then return R.workspace
  elseif k == "ClassName" then return rawget(t, "__cls") or "Part"
  elseif k == "Touched" then return rsig(p.touched, function(pl) return charOf(pl).HumanoidRootPart end)
  elseif k == "Destroy" or k == "Remove" then return function() p:destroy() end
  elseif k == "Clone" then return function() return wrapPart(p:clone()) end
  elseif k == "IsA" then return function(_, n) return n == "BasePart" or n == "Part" or n == "Instance" or n == rawget(t, "__cls") end
  elseif k == "FindFirstChild" or k == "WaitForChild" or k == "FindFirstChildOfClass" then return function() return nil end
  elseif k == "GetChildren" or k == "GetDescendants" then return function() return {} end end
  return nil
end
partMT.__newindex = function(t, k, v)
  local p = pk(t)
  if k == "Name" then p.name = v elseif k == "Position" or k == "CFrame" then p.position = toVec(v) elseif k == "Size" then p.size = toVec(v)
  elseif k == "Color" then p.color = cHex(v) elseif k == "BrickColor" then p.color = v.__hex or "#a3a2a5"
  elseif k == "Transparency" then p.visible = (tonumber(v) or 0) < 0.95 elseif k == "CanCollide" then p.collide = v and true or false
  elseif k == "Parent" then if v == nil then p:destroy() elseif v == R.workspace and rawget(t, "__hidden") then rawset(t, "__hidden", nil) p.visible = true end end
end
wrapPart = function(p, cls) if not p then return nil end return setmetatable({ __p = p, __cls = cls }, partMT) end
-- workspace and services
local ws = {}
ws = setmetatable({}, { __index = function(_, k)
  if k == "Name" then return "Workspace" elseif k == "ClassName" then return "Workspace" elseif k == "Gravity" then return 196.2
  elseif k == "FindFirstChild" or k == "WaitForChild" or k == "FindFirstChildWhichIsA" then return function(_, n) local p = world.find(n) if p then return wrapPart(p) end for _, pl in ipairs(G.players.list()) do if pl.name == n then return charOf(pl) end end return nil end
  elseif k == "GetChildren" or k == "GetDescendants" then return function() local r = {} for _, p in ipairs(world.parts()) do r[#r + 1] = wrapPart(p) end return r end
  end
  local p = world.find(k) if p then return wrapPart(p) end
  return nil end, __newindex = function() end })
R.workspace = ws R.Workspace = ws
local PlayersS = setmetatable({}, { __index = function(_, k)
  if k == "LocalPlayer" then return wrapPlayer(G.players.me) elseif k == "Name" or k == "ClassName" then return "Players"
  elseif k == "GetPlayers" or k == "GetChildren" then return function() local r = {} for _, pl in ipairs(G.players.list()) do r[#r + 1] = wrapPlayer(pl) end return r end
  elseif k == "PlayerAdded" then return rsig(G.players.added, wrapPlayer) elseif k == "PlayerRemoving" then return rsig(G.players.removed, wrapPlayer)
  elseif k == "FindFirstChild" or k == "WaitForChild" then return function(_, n) return wrapPlayer(G.players.find(n)) end
  elseif k == "GetPlayerFromCharacter" then return function(_, c) return c and rawget(c, "__player") and wrapPlayer(rawget(c, "__player")) or nil end end
  return wrapPlayer(G.players.find(k)) end })
local RunS = { Heartbeat = rsig(game.heartbeat), Stepped = rsig(game.heartbeat), RenderStepped = rsig(game.heartbeat), IsServer = function() return true end, IsClient = function() return false end }
local Debris = { AddItem = function(_, o, t) delay(tonumber(t) or 10, function() if o and o.Destroy then o:Destroy() end end) end }
local services = { Players = PlayersS, Workspace = ws, RunService = RunS, Debris = Debris, ReplicatedStorage = {}, ServerStorage = {}, ServerScriptService = {}, Lighting = { ClockTime = 14 }, StarterGui = {}, SoundService = {} }
R.game = setmetatable({ heartbeat = game.heartbeat }, { __index = function(_, k)
  if k == "GetService" or k == "FindService" then return function(_, n) local s = services[n] if not s then unsupported("game:GetService(\"" .. tostring(n) .. "\")") end return s end
  elseif k == "Workspace" then return ws elseif k == "Name" then return "Eggverse" end
  return services[k] end })
-- Instance.new
local function message(kind)
  local o = { Text = "" }
  return setmetatable({}, { __index = function(_, k) if k == "Destroy" or k == "Remove" then return function() if kind == "Hint" then ui.status("") end end end return o[k] end,
    __newindex = function(_, k, v) o[k] = v if k == "Text" and v ~= "" then if kind == "Hint" then ui.status(tostring(v)) else ui.announce(tostring(v), 5) end end end })
end
local function soundObj()
  local o = { SoundId = "", Volume = 0.5, Looped = false, Name = "Sound" }
  return setmetatable({}, { __index = function(_, k)
      if k == "Play" then return function() local id = tostring(o.SoundId):match("ast_%x+") if id then sound.play(id, o.Volume) else warn("SoundId must be an Eggverse asset id (ast_...). Upload your sound in the Assets tab.") end end
      elseif k == "Stop" or k == "Destroy" or k == "Pause" then return function() end end return o[k] end,
    __newindex = function(_, k, v) o[k] = v end })
end
R.Instance = { new = function(cls, parent)
  local o
  if cls == "Part" or cls == "WedgePart" or cls == "SpawnLocation" or cls == "TrussPart" or cls == "MeshPart" then
    o = wrapPart(world.create({ name = cls, size = vec(4, 1, 2), position = vec(0, 10, 0), visible = false }), cls) rawset(o, "__hidden", true)
  elseif cls == "Message" or cls == "Hint" then o = message(cls)
  elseif cls == "Sound" then o = soundObj()
  elseif cls == "Folder" or cls == "Model" or cls == "IntValue" or cls == "NumberValue" or cls == "StringValue" or cls == "BoolValue" then o = valueObj(cls)
  else unsupported("Instance.new(\"" .. tostring(cls) .. "\")") end
  if parent ~= nil then o.Parent = parent end
  return o
end }
R.task = { wait = function(s) return wait(s or 0.03) end, spawn = function(f, ...) spawn(f, ...) end, defer = function(f, ...) spawn(f, ...) end, delay = function(s, f, ...) delay(s, f, ...) end }
R.tick = time
R.os = { time = function() return math.floor(time()) end, clock = time }
R.math = setmetatable({ clamp = function(x, a, b) return math.max(a, math.min(b, x)) end, round = function(x) return math.floor(x + 0.5) end, sign = function(x) return x > 0 and 1 or x < 0 and -1 or 0 end, huge = math.huge, pi = math.pi }, { __index = math })
R.table = setmetatable({ find = function(t, v) for i, x in ipairs(t) do if x == v then return i end end return nil end, clear = function(t) for k in pairs(t) do t[k] = nil end end }, { __index = table })
R.typeof = function(v) if isV(v) then return "Vector3" elseif getmetatable(v) == C3 then return "Color3" end return type(v) end
string.split = function(s, sep) local r = {} sep = sep or "," for piece in (s .. sep):gmatch("(.-)" .. sep:gsub("%p", "%%%0")) do r[#r + 1] = piece end return r end
end
`;
  if (typeof module === 'object' && module.exports) module.exports = root.EggLuaRoblox;
})(typeof self !== 'undefined' ? self : this);
