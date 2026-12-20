/* Roblox-style names for Eggverse Lua, so scripts you wrote for Roblox run with few or no changes.
 * This is Lua code appended to the Eggverse prelude (same sandbox, same limits). It only maps names
 * onto the Eggverse API: game, workspace, Instance.new, Vector3, Color3, BrickColor, CFrame, task,
 * Players, Humanoid, leaderstats, Debris, RunService, Message/Hint, Sound (with Eggverse asset ids),
 * ReplicatedStorage and the other containers, RemoteEvent/Function, BindableEvent/Function, TweenService,
 * UserInputService, ContextActionService, HttpService (JSON only), DataStoreService (saved per player),
 * Teams, Lighting (time of day), MarketplaceService (everything free), BadgeService, CollectionService,
 * workspace:Raycast. Things Eggverse doesn't have yet (GUIs, physics constraints) give a clear error. */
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
local teamObj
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
      elseif k == "__addKid" then return function(c) o.__kids[c.Name] = c end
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
      elseif k == "Team" then local nm = pl.team return nm and teamObj(nm) or nil
      elseif k == "TeamColor" then local c = pl.teamColor return c and { Name = "Team", Color = hexC(c), __hex = c } or nil
      elseif k == "Neutral" then return pl.team == nil
      elseif k == "IsA" then return function(_, n) return n == "Player" end end end,
    __newindex = function(_, k, v) if k == "Team" and type(v) == "table" and v.Name then teams.set(pl, v.Name) end end })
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
  elseif k == "Raycast" then return function(_, o, d, params)
      o, d = toV(o), toV(d) local best, bp, bn = nil, nil, nil local L = d.Magnitude if L == 0 then return nil end
      local skip = {} if params and params.FilterDescendantsInstances then for _, x in ipairs(params.FilterDescendantsInstances) do local pp = rawget(x, "__p") if pp then skip[pp.name] = true end end end
      for _, p in ipairs(world.parts()) do
        if p.collide and not skip[p.name] then
          local c, s = p.position, p.size local t0, t1, ax, sg = 0, 1, 0, 0
          local O, D, lo, hi = { o.X, o.Y, o.Z }, { d.X, d.Y, d.Z }, { c.x - s.x / 2, c.y - s.y / 2, c.z - s.z / 2 }, { c.x + s.x / 2, c.y + s.y / 2, c.z + s.z / 2 }
          local miss = false
          for i = 1, 3 do
            if math.abs(D[i]) < 1e-9 then if O[i] < lo[i] or O[i] > hi[i] then miss = true break end
            else local a, b, sn = (lo[i] - O[i]) / D[i], (hi[i] - O[i]) / D[i], -1 if a > b then a, b, sn = b, a, 1 end if a > t0 then t0, ax, sg = a, i, sn end if b < t1 then t1 = b end if t0 > t1 then miss = true break end end
          end
          if not miss and ax > 0 and (not best or t0 < best) then best, bp = t0, p local n = { 0, 0, 0 } n[ax] = sg bn = V(n[1], n[2], n[3]) end
        end
      end
      if not best then return nil end
      return { Instance = wrapPart(bp), Position = o + d * best, Normal = bn, Distance = L * best, Material = "Plastic" } end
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
-- containers: ReplicatedStorage and friends hold folders, values and remotes
local function container(name)
  local kids = {}
  return setmetatable({ __kids = kids }, { __index = function(_, k)
    if k == "Name" or k == "ClassName" then return name
    elseif k == "FindFirstChild" then return function(_, n) return kids[n] end
    elseif k == "WaitForChild" then return function(_, n, t) local w = 0 while kids[n] == nil and w < (tonumber(t) or 5) do wait(0.1) w = w + 0.1 end return kids[n] end
    elseif k == "GetChildren" or k == "GetDescendants" then return function() local r = {} for _, v in pairs(kids) do r[#r + 1] = v end return r end
    elseif k == "__addKid" then return function(o) kids[o.Name] = o end
    elseif k == "IsA" then return function(_, n) return n == name or n == "Instance" end end
    return kids[k] end })
end
-- a general instance with Name, Parent and children; "extra" adds methods and events
local function mkInst(cls, o, extra)
  o.ClassName = cls o.Name = o.Name or cls o.__kids = {}
  local t
  t = setmetatable({}, { __index = function(_, k)
      if extra and extra[k] ~= nil then return extra[k] end
      if k == "Parent" then return o.__parent
      elseif k == "Destroy" or k == "Remove" then return function() local p = o.__parent if type(p) == "table" then local kk = rawget(p, "__kids") if kk then kk[o.Name] = nil end end o.__parent = nil end
      elseif k == "FindFirstChild" or k == "WaitForChild" then return function(_, n) return o.__kids[n] end
      elseif k == "GetChildren" then return function() local r = {} for _, v in pairs(o.__kids) do r[#r + 1] = v end return r end
      elseif k == "__addKid" then return function(c) o.__kids[c.Name] = c end
      elseif k == "IsA" then return function(_, n) return n == cls or n == "Instance" end end
      return o[k] end,
    __newindex = function(_, k, v)
      if k == "Parent" then o.__parent = v if type(v) == "table" then local kk = rawget(v, "__kids") if kk then kk[o.Name] = t elseif v.__addKid then v.__addKid(t) end end
      else o[k] = v end end })
  return t
end
local function meW() return wrapPlayer(G.players.me) end
-- RemoteEvent / RemoteFunction / BindableEvent / BindableFunction. Every player runs the Nest's scripts,
-- so "server" and "client" are the same place: FireServer reaches OnServerEvent with your own player.
local function remote(cls)
  local o, x, a, b = {}, {}, newSignal(), newSignal()
  if cls == "RemoteEvent" then
    x.OnServerEvent = rsig(a) x.OnClientEvent = rsig(b)
    x.FireServer = function(_, ...) a:fire(meW(), ...) end
    x.FireClient = function(_, pl, ...) if pl == meW() then b:fire(...) end end
    x.FireAllClients = function(_, ...) b:fire(...) end
  elseif cls == "BindableEvent" then
    x.Event = rsig(a) x.Fire = function(_, ...) a:fire(...) end
  elseif cls == "RemoteFunction" then
    x.InvokeServer = function(_, ...) local f = o.OnServerInvoke if not f then error("OnServerInvoke is not set", 2) end return f(meW(), ...) end
    x.InvokeClient = function(_, pl, ...) local f = o.OnClientInvoke if not f then error("OnClientInvoke is not set", 2) end return f(...) end
  else
    x.Invoke = function(_, ...) local f = o.OnInvoke if not f then error("OnInvoke is not set", 2) end return f(...) end
  end
  return mkInst(cls, o, x)
end
-- TweenService
R.TweenInfo = { new = function(t, style, dir, rep, rev, delay) return { Time = tonumber(t) or 1, EasingStyle = style, EasingDirection = dir, RepeatCount = tonumber(rep) or 0, Reverses = rev and true or false, DelayTime = tonumber(delay) or 0 } end }
local function lerpVal(a, b, k)
  if type(a) == "number" and type(b) == "number" then return a + (b - a) * k end
  if isV(a) and isV(b) then return V(a.X + (b.X - a.X) * k, a.Y + (b.Y - a.Y) * k, a.Z + (b.Z - a.Z) * k) end
  if getmetatable(a) == C3 and getmetatable(b) == C3 then return C(a.R + (b.R - a.R) * k, a.G + (b.G - a.G) * k, a.B + (b.B - a.B) * k) end
  if type(a) == "table" and type(b) == "table" and a.Position and b.Position then return CF(lerpVal(toV(a.Position), toV(b.Position), k)) end
  return k >= 1 and b or a
end
local function ease(style, k)
  style = tostring(style or "Quad")
  if style == "Linear" then return k elseif style == "Bounce" then local n = 1 - k if n < 1 / 2.75 then return 1 - 7.5625 * n * n end n = n - 2.25 / 2.75 return 1 - (7.5625 * n * n + 0.9375) end
  return k * k * (3 - 2 * k)
end
local TweenS = { Create = function(_, obj, info, goals)
  info = info or R.TweenInfo.new() goals = goals or {}
  local done, playing, cancel = newSignal(), false, false
  local tw = { Completed = rsig(done), PlaybackState = "Begin" }
  local function run(from, to)
    local t0 = time()
    while not cancel do
      local k = math.min(1, (time() - t0) / math.max(info.Time, 0.001)), e
      e = ease(info.EasingStyle, k)
      for p, g in pairs(to) do obj[p] = lerpVal(from[p], g, e) end
      if k >= 1 then break end
      wait(0.03)
    end
  end
  tw.Play = function()
    if playing then return end playing, cancel = true, false tw.PlaybackState = "Playing"
    spawn(function()
      if info.DelayTime > 0 then wait(info.DelayTime) end
      local loops = 0
      repeat
        local start = {} for k in pairs(goals) do start[k] = obj[k] end
        run(start, goals)
        if info.Reverses and not cancel then run(goals, start) end
        loops = loops + 1
      until cancel or (info.RepeatCount >= 0 and loops > info.RepeatCount)
      playing = false tw.PlaybackState = cancel and "Cancelled" or "Completed"
      if not cancel then done:fire("Completed") end
    end)
  end
  tw.Cancel = function() cancel = true end tw.Pause = tw.Cancel tw.Destroy = tw.Cancel
  return setmetatable(tw, { __index = function(t, k) if k == "Play" or k == "Cancel" or k == "Pause" then return rawget(t, k) end end })
end }
-- input: Enum.KeyCode.E is "E", Space is "Space"
local function inp(k) return { KeyCode = k, UserInputType = "Keyboard", Name = k } end
local UIS = { InputBegan = rsig(input.keyDown, function(k) return inp(k), false end), InputEnded = rsig(input.keyUp, function(k) return inp(k), false end),
  IsKeyDown = function(_, k) return input.isDown(k) end, KeyboardEnabled = true, MouseEnabled = true, TouchEnabled = false, GamepadEnabled = false,
  GetMouseLocation = function() return V(0, 0, 0) end }
local actions = {}
local CAS = { BindAction = function(_, name, fn, _, ...)
    local keys = { ... } local function has(k) for _, x in ipairs(keys) do if x == k then return true end end return false end
    local c1 = input.keyDown:connect(function(k) if has(k) then fn(name, "Begin", inp(k)) end end)
    local c2 = input.keyUp:connect(function(k) if has(k) then fn(name, "End", inp(k)) end end)
    actions[name] = { c1, c2 } end,
  UnbindAction = function(_, name) local a = actions[name] if a then a[1].disconnect() a[2].disconnect() actions[name] = nil end end }
-- JSON for HttpService and DataStores
local function jenc(v, d)
  d = d or 0 if d > 20 then error("table too deep", 2) end
  local t = type(v)
  if t == "nil" then return "null" elseif t == "boolean" then return tostring(v) elseif t == "number" then if v ~= v or v == math.huge or v == -math.huge then return "null" end return string.format("%.14g", v)
  elseif t == "string" then return '"' .. v:gsub('[%c"\\]', function(c) local m = { ['"'] = '\\"', ['\\'] = '\\\\', ['\n'] = '\\n', ['\r'] = '\\r', ['\t'] = '\\t' } return m[c] or string.format("\\u%04x", c:byte()) end) .. '"'
  elseif t == "table" then
    if #v > 0 or next(v) == nil then local r = {} for i = 1, #v do r[i] = jenc(v[i], d + 1) end return "[" .. table.concat(r, ",") .. "]" end
    local r = {} for k, x in pairs(v) do r[#r + 1] = jenc(tostring(k)) .. ":" .. jenc(x, d + 1) end return "{" .. table.concat(r, ",") .. "}"
  end
  error("can't turn a " .. t .. " into JSON", 2)
end
local function jdec(s)
  local i = 1
  local function ws() i = s:find("[^ \t\r\n]", i) or #s + 1 end
  local val
  local function str()
    local r, j = {}, i + 1
    while true do
      local c = s:sub(j, j)
      if c == "" then error("bad JSON text", 0) elseif c == '"' then i = j + 1 return table.concat(r)
      elseif c == "\\" then local e = s:sub(j + 1, j + 1) local m = { b = "\b", f = "\f", n = "\n", r = "\r", t = "\t" }
        if e == "u" then r[#r + 1] = utf8.char(tonumber(s:sub(j + 2, j + 5), 16) or 63) j = j + 6 else r[#r + 1] = m[e] or e j = j + 2 end
      else r[#r + 1] = c j = j + 1 end
    end
  end
  val = function()
    ws() local c = s:sub(i, i)
    if c == "{" then local o = {} i = i + 1 ws() if s:sub(i, i) == "}" then i = i + 1 return o end
      while true do ws() local k = str() ws() i = i + 1 o[k] = val() ws() local d = s:sub(i, i) i = i + 1 if d == "}" then return o elseif d ~= "," then error("bad JSON text", 0) end end
    elseif c == "[" then local a = {} i = i + 1 ws() if s:sub(i, i) == "]" then i = i + 1 return a end
      while true do a[#a + 1] = val() ws() local d = s:sub(i, i) i = i + 1 if d == "]" then return a elseif d ~= "," then error("bad JSON text", 0) end end
    elseif c == '"' then return str()
    elseif s:sub(i, i + 3) == "true" then i = i + 4 return true elseif s:sub(i, i + 4) == "false" then i = i + 5 return false elseif s:sub(i, i + 3) == "null" then i = i + 4 return nil
    else local n = s:match("^-?%d+%.?%d*[eE]?[-+]?%d*", i) if not n or n == "" then error("bad JSON text", 0) end i = i + #n return tonumber(n) end
  end
  local ok, r = pcall(val) if not ok then error(r, 3) end return r
end
local Http = { JSONEncode = function(_, v) return jenc(v) end, JSONDecode = function(_, s) return jdec(tostring(s)) end,
  GenerateGUID = function(_, braces) local g = string.format("%08x-%04x-4%03x-%04x-%06x%06x", math.random(0, 0x7fffffff), math.random(0, 0xffff), math.random(0, 0xfff), math.random(0x8000, 0xbfff), math.random(0, 0xffffff), math.random(0, 0xffffff)) if braces == false then return g end return "{" .. g .. "}" end,
  UrlEncode = function(_, s) return (tostring(s):gsub("[^%w%-_%.~]", function(c) return string.format("%%%02X", c:byte()) end)) end,
  GetAsync = function() error("Eggverse scripts can't reach the internet", 2) end, PostAsync = function() error("Eggverse scripts can't reach the internet", 2) end,
  RequestAsync = function() error("Eggverse scripts can't reach the internet", 2) end }
-- DataStoreService: saved on each player's device for their own player (Eggverse has no shared save yet)
local function store(name)
  name = tostring(name or "store")
  local function key(k) return (name .. "/" .. tostring(k)):sub(1, 64) end
  local o = {}
  function o.GetAsync(_, k) local v = data.get(G.players.me, key(k)) if type(v) == "string" and v:sub(1, 5) == "json:" then return jdec(v:sub(6)) end return v end
  function o.SetAsync(_, k, v) if type(v) == "table" then v = "json:" .. jenc(v) end data.set(G.players.me, key(k), v) end
  function o.UpdateAsync(self, k, fn) local nv = fn(self:GetAsync(k)) if nv ~= nil then self:SetAsync(k, nv) end return nv end
  function o.IncrementAsync(self, k, n) local v = (tonumber(self:GetAsync(k)) or 0) + (tonumber(n) or 1) self:SetAsync(k, v) return v end
  function o.RemoveAsync(self, k) local v = self:GetAsync(k) data.set(G.players.me, key(k), nil) return v end
  return o
end
local DSS = { GetDataStore = function(_, n, scope) return store(tostring(n) .. (scope and ("." .. tostring(scope)) or "")) end, GetGlobalDataStore = function() return store("global") end,
  GetOrderedDataStore = function(_, n) return store("ordered." .. tostring(n)) end }
-- Teams
local teamCache = {}
teamObj = function(nm)
  local c = teamCache[nm] if c then return c end
  local col = "#a3a2a5" for _, t in ipairs(teams.list()) do if t.name == nm then col = t.color end end
  c = setmetatable({ Name = nm, TeamColor = { Name = nm, Color = hexC(col), __hex = col }, ClassName = "Team" }, { __index = function(_, k)
    if k == "GetPlayers" then return function() local r = {} for _, pl in ipairs(G.players.list()) do if pl.team == nm then r[#r + 1] = wrapPlayer(pl) end end return r end
    elseif k == "IsA" then return function(_, n) return n == "Team" end end end })
  teamCache[nm] = c return c
end
local TeamsS = setmetatable({}, { __index = function(_, k)
  if k == "GetTeams" or k == "GetChildren" then return function() local r = {} for _, t in ipairs(teams.list()) do r[#r + 1] = teamObj(t.name) end return r end
  elseif k == "FindFirstChild" or k == "WaitForChild" then return function(_, n) for _, t in ipairs(teams.list()) do if t.name == n then return teamObj(n) end end return nil end
  elseif k == "Name" or k == "ClassName" then return "Teams" end
  for _, t in ipairs(teams.list()) do if t.name == k then return teamObj(k) end end return nil end })
-- Lighting: the time of day picks the sky
local light = { ClockTime = 14, Brightness = 2, TimeOfDay = "14:00:00" }
local Lighting = setmetatable({}, { __index = function(_, k) if k == "GetMinutesAfterMidnight" then return function() return light.ClockTime * 60 end elseif k == "SetMinutesAfterMidnight" then return function(_, m) light.ClockTime = (tonumber(m) or 0) / 60 % 24 sky((light.ClockTime < 6 or light.ClockTime > 18.5) and "night" or "day") end end return light[k] end,
  __newindex = function(_, k, v) light[k] = v
    if k == "ClockTime" or k == "TimeOfDay" then local h = k == "ClockTime" and tonumber(v) or tonumber(tostring(v):match("^(%d+)")) or 14 light.ClockTime = h % 24
      sky((light.ClockTime < 6 or light.ClockTime > 18.5) and "night" or (light.ClockTime < 8 or light.ClockTime > 17) and "warm" or "day") end end })
-- everything in Eggverse is free: passes count as owned, purchases just say so
local Market = { UserOwnsGamePassAsync = function() return true end, PlayerOwnsAsset = function() return true end, PlayerOwnsBundle = function() return true end,
  PromptPurchase = function() ui.toast("Everything in Eggverse is free", "No purchase needed") end, PromptGamePassPurchase = function() ui.toast("Everything in Eggverse is free", "You already have it") end,
  PromptProductPurchase = function() ui.toast("Everything in Eggverse is free", "No purchase needed") end, GetProductInfo = function(_, id) return { Name = tostring(id), PriceInRobux = 0, IsForSale = false } end,
  PromptGamePassPurchaseFinished = rsig(newSignal()), PromptProductPurchaseFinished = rsig(newSignal()) }
local Badges = { AwardBadge = function(_, uid, id) ui.toast("Badge earned!", tostring(id)) return true end, UserHasBadgeAsync = function() return false end, GetBadgeInfoAsync = function(_, id) return { Name = tostring(id), IsEnabled = true } end }
local tags = {}
local Collection = { AddTag = function(_, o, t) tags[t] = tags[t] or {} tags[t][o] = true end, RemoveTag = function(_, o, t) if tags[t] then tags[t][o] = nil end end,
  HasTag = function(_, o, t) return tags[t] ~= nil and tags[t][o] == true end, GetTagged = function(_, t) local r = {} for o in pairs(tags[t] or {}) do r[#r + 1] = o end return r end,
  GetTags = function(_, o) local r = {} for t, l in pairs(tags) do if l[o] then r[#r + 1] = t end end return r end,
  GetInstanceAddedSignal = function() return rsig(newSignal()) end, GetInstanceRemovedSignal = function() return rsig(newSignal()) end }
local SoundS = { PlayLocalSound = function(_, s) if s and s.Play then s:Play() end end, RespectFilteringEnabled = true }
local StarterGui = container("StarterGui") rawset(StarterGui, "SetCore", function() end) rawset(StarterGui, "SetCoreGuiEnabled", function() end) rawset(StarterGui, "GetCore", function() return nil end)
local Chat = { Chat = function(_, part, msg) end, FilterStringForBroadcast = function(_, s) return s end }
local TextS = { FilterStringAsync = function(_, s) return { GetNonChatStringForBroadcastAsync = function() return s end, GetChatForUserAsync = function() return s end } end }
local services = { Players = PlayersS, Workspace = ws, RunService = RunS, Debris = Debris,
  ReplicatedStorage = container("ReplicatedStorage"), ReplicatedFirst = container("ReplicatedFirst"), ServerStorage = container("ServerStorage"), ServerScriptService = container("ServerScriptService"),
  StarterPack = container("StarterPack"), StarterPlayer = container("StarterPlayer"), StarterGui = StarterGui, Lighting = Lighting, SoundService = SoundS,
  TweenService = TweenS, UserInputService = UIS, ContextActionService = CAS, HttpService = Http, DataStoreService = DSS, Teams = TeamsS,
  MarketplaceService = Market, BadgeService = Badges, CollectionService = Collection, Chat = Chat, TextService = TextS, TextChatService = container("TextChatService") }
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
  elseif cls == "Folder" or cls == "Model" or cls == "IntValue" or cls == "NumberValue" or cls == "StringValue" or cls == "BoolValue" or cls == "ObjectValue" or cls == "Vector3Value" or cls == "Color3Value" or cls == "CFrameValue" or cls == "Configuration" then o = valueObj(cls)
  elseif cls == "RemoteEvent" or cls == "RemoteFunction" or cls == "BindableEvent" or cls == "BindableFunction" or cls == "UnreliableRemoteEvent" then o = remote(cls == "UnreliableRemoteEvent" and "RemoteEvent" or cls)
  else unsupported("Instance.new(\"" .. tostring(cls) .. "\")") end
  if parent ~= nil then o.Parent = parent end
  return o
end }
R.RaycastParams = { new = function() return { FilterDescendantsInstances = {}, FilterType = "Exclude" } end }
R.Ray = { new = function(o, d) return { Origin = toV(o), Direction = toV(d) } end }
R.UDim2 = { new = function(a, b, c, d) return { X = { Scale = a, Offset = b }, Y = { Scale = c, Offset = d } } end, fromScale = function(a, b) return { X = { Scale = a, Offset = 0 }, Y = { Scale = b, Offset = 0 } } end, fromOffset = function(a, b) return { X = { Scale = 0, Offset = a }, Y = { Scale = 0, Offset = b } } end }
R.NumberRange = { new = function(a, b) return { Min = a, Max = b or a } end }
R.wait = function(s) return wait(s or 0.03) end R.spawn = function(f) spawn(f) end R.delay = function(s, f) delay(s, f) end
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
