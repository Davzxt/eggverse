/* Roblox-style objects for Eggverse Lua, so games you made in Roblox Studio run with few or no changes.
 * This is Lua code added to the Eggverse prelude (same sandbox, same limits). It keeps a real object tree:
 * game, services, Workspace with its parts and models, folders, values, scripts (script.Parent works),
 * Players with characters and backpacks, Tools (held in the hand, Activated, Equipped...), sounds (your own
 * audio), animations saved in the file, CFrame with rotation, Instance.new and Clone, RemoteEvents and the
 * other services (TweenService, UserInputService, DataStoreService, Teams, Lighting, RunService...).
 * Every player's device runs the game's scripts for its own player, so Script and LocalScript both work. */
(function (root) {
  root.EggLuaRoblox = String.raw`
;(function()
local R = rbxEnv
R.__eggIter = function(first, ...)
  if type(first) == "table" and select("#", ...) == 0 then return pairs(first) end
  return first, ...
end
local X = { old = function(m, k) if type(k) == "string" and k:find("^%l") then return m[k:sub(1, 1):upper() .. k:sub(2)] end end } -- (old: classic scripts write names in lowercase) helpers shared inside this file (not visible to scripts)
for _, k in ipairs({ "changed", "pre", "geoChanged", "attrChanged", "tagChanged", "placed", "side", "sound", "joined" }) do X[k] = function() end end -- set in js/lua-sync.js
local function hex(h) h = tostring(h or "#a3a2a5") return tonumber(h:sub(2, 3), 16) or 163, tonumber(h:sub(4, 5), 16) or 162, tonumber(h:sub(6, 7), 16) or 165 end
local warned = {}
local function warnOnce(key, text) if warned[key] then return end warned[key] = true warn(text) end
---------------------------------------------------------------- Vector3
local V3 = {}
local function V(x, y, z) return setmetatable({ X = tonumber(x) or 0, Y = tonumber(y) or 0, Z = tonumber(z) or 0 }, V3) end
V3.__index = function(t, k)
  if k == "Magnitude" or k == "magnitude" then return math.sqrt(t.X * t.X + t.Y * t.Y + t.Z * t.Z)
  elseif k == "Unit" or k == "unit" then local m = math.sqrt(t.X * t.X + t.Y * t.Y + t.Z * t.Z) if m == 0 then return V(0, 0, 0) end return V(t.X / m, t.Y / m, t.Z / m)
  elseif k == "x" then return t.X elseif k == "y" then return t.Y elseif k == "z" then return t.Z end
  return V3[k] or X.old(V3, k)
end
local function isV(v) return getmetatable(v) == V3 end
local function toV(v) if isV(v) then return v end if type(v) == "table" and v.x then return V(v.x, v.y, v.z) end if type(v) == "table" and rawget(v, "p") then return rawget(v, "p") end return V(0, 0, 0) end
V3.__add = function(a, b) a, b = toV(a), toV(b) return V(a.X + b.X, a.Y + b.Y, a.Z + b.Z) end
V3.__sub = function(a, b) a, b = toV(a), toV(b) return V(a.X - b.X, a.Y - b.Y, a.Z - b.Z) end
V3.__mul = function(a, b) if type(a) == "number" then return V(b.X * a, b.Y * a, b.Z * a) end if type(b) == "number" then return V(a.X * b, a.Y * b, a.Z * b) end return V(a.X * b.X, a.Y * b.Y, a.Z * b.Z) end
V3.__div = function(a, b) if type(b) == "number" then return V(a.X / b, a.Y / b, a.Z / b) end return V(a.X / b.X, a.Y / b.Y, a.Z / b.Z) end
V3.__unm = function(a) return V(-a.X, -a.Y, -a.Z) end
V3.__eq = function(a, b) return a.X == b.X and a.Y == b.Y and a.Z == b.Z end
V3.__tostring = function(a) return string.format("%g, %g, %g", a.X, a.Y, a.Z) end
function V3.Dot(a, b) return a.X * b.X + a.Y * b.Y + a.Z * b.Z end
function V3.Cross(a, b) return V(a.Y * b.Z - a.Z * b.Y, a.Z * b.X - a.X * b.Z, a.X * b.Y - a.Y * b.X) end
function V3.Lerp(a, b, t) return a + (b - a) * t end
function V3.Abs(a) return V(math.abs(a.X), math.abs(a.Y), math.abs(a.Z)) end
function V3.Min(a, b) return V(math.min(a.X, b.X), math.min(a.Y, b.Y), math.min(a.Z, b.Z)) end
function V3.Max(a, b) return V(math.max(a.X, b.X), math.max(a.Y, b.Y), math.max(a.Z, b.Z)) end
function V3.FuzzyEq(a, b, e) e = e or 1e-5 return math.abs(a.X - b.X) <= e and math.abs(a.Y - b.Y) <= e and math.abs(a.Z - b.Z) <= e end
local function toVec(v) v = toV(v) return vec(v.X, v.Y, v.Z) end
R.Vector3 = { new = V, zero = V(0, 0, 0), one = V(1, 1, 1), xAxis = V(1, 0, 0), yAxis = V(0, 1, 0), zAxis = V(0, 0, 1),
  FromNormalId = function(n) local m = { Top = V(0, 1, 0), Bottom = V(0, -1, 0), Front = V(0, 0, -1), Back = V(0, 0, 1), Right = V(1, 0, 0), Left = V(-1, 0, 0) } return m[tostring(n)] or V(0, 0, 0) end }
R.Vector3int16 = R.Vector3
local V2 = {} V2.__index = function(t, k) if k == "Magnitude" or k == "magnitude" then return math.sqrt(t.X * t.X + t.Y * t.Y) elseif k == "Unit" or k == "unit" then local m = math.sqrt(t.X * t.X + t.Y * t.Y) if m == 0 then return t end return setmetatable({ X = t.X / m, Y = t.Y / m }, V2) end return V2[k] end
local function V2n(x, y) return setmetatable({ X = tonumber(x) or 0, Y = tonumber(y) or 0 }, V2) end
V2.__add = function(a, b) return V2n(a.X + b.X, a.Y + b.Y) end V2.__sub = function(a, b) return V2n(a.X - b.X, a.Y - b.Y) end
V2.__mul = function(a, b) if type(a) == "number" then return V2n(b.X * a, b.Y * a) end if type(b) == "number" then return V2n(a.X * b, a.Y * b) end return V2n(a.X * b.X, a.Y * b.Y) end
V2.__eq = function(a, b) return a.X == b.X and a.Y == b.Y end
R.Vector2 = { new = V2n, zero = V2n(0, 0), one = V2n(1, 1) }
---------------------------------------------------------------- CFrame (position and rotation, rotation stored row by row)
local CFm = {}
local function isCF(v) return getmetatable(v) == CFm end
local ID3 = { 1, 0, 0, 0, 1, 0, 0, 0, 1 }
local function CFr(p, r) return setmetatable({ p = p, r = r or ID3 }, CFm) end
local function mul3(a, b) local o = {} for i = 0, 2 do for j = 1, 3 do o[i * 3 + j] = a[i * 3 + 1] * b[j] + a[i * 3 + 2] * b[3 + j] + a[i * 3 + 3] * b[6 + j] end end return o end
local function tr3(a) return { a[1], a[4], a[7], a[2], a[5], a[8], a[3], a[6], a[9] } end
local function rotV(r, v) return V(r[1] * v.X + r[2] * v.Y + r[3] * v.Z, r[4] * v.X + r[5] * v.Y + r[6] * v.Z, r[7] * v.X + r[8] * v.Y + r[9] * v.Z) end
local function rx(t) local c, s = math.cos(t), math.sin(t) return { 1, 0, 0, 0, c, -s, 0, s, c } end
local function ry(t) local c, s = math.cos(t), math.sin(t) return { c, 0, s, 0, 1, 0, -s, 0, c } end
local function rz(t) local c, s = math.cos(t), math.sin(t) return { c, -s, 0, s, c, 0, 0, 0, 1 } end
local function quatToR(x, y, z, w)
  local n = math.sqrt(x * x + y * y + z * z + w * w) if n == 0 then return ID3 end x, y, z, w = x / n, y / n, z / n, w / n
  return { 1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y) }
end
local function rToQuat(m)
  local t = m[1] + m[5] + m[9] local x, y, z, w
  if t > 0 then local s = math.sqrt(t + 1) * 2 w = s / 4 x = (m[8] - m[6]) / s y = (m[3] - m[7]) / s z = (m[4] - m[2]) / s
  elseif m[1] > m[5] and m[1] > m[9] then local s = math.sqrt(1 + m[1] - m[5] - m[9]) * 2 w = (m[8] - m[6]) / s x = s / 4 y = (m[2] + m[4]) / s z = (m[3] + m[7]) / s
  elseif m[5] > m[9] then local s = math.sqrt(1 + m[5] - m[1] - m[9]) * 2 w = (m[3] - m[7]) / s x = (m[2] + m[4]) / s y = s / 4 z = (m[6] + m[8]) / s
  else local s = math.sqrt(1 + m[9] - m[1] - m[5]) * 2 w = (m[4] - m[2]) / s x = (m[3] + m[7]) / s y = (m[6] + m[8]) / s z = s / 4 end
  return x, y, z, w
end
local function lookR(eye, at, up)
  local f = (at - eye) if f.Magnitude < 1e-9 then return ID3 end f = f.Unit up = up or V(0, 1, 0)
  local rgt = f:Cross(up) if rgt.Magnitude < 1e-6 then rgt = f:Cross(V(0, 0, 1)) end rgt = rgt.Unit
  local u = rgt:Cross(f)
  return { rgt.X, u.X, -f.X, rgt.Y, u.Y, -f.Y, rgt.Z, u.Z, -f.Z }
end
CFm.__index = function(t, k)
  local r, p = rawget(t, "r"), rawget(t, "p")
  if k == "Position" then return p elseif k == "X" then return p.X elseif k == "Y" then return p.Y elseif k == "Z" then return p.Z
  elseif k == "LookVector" or k == "lookVector" then return V(-r[3], -r[6], -r[9])
  elseif k == "RightVector" or k == "rightVector" then return V(r[1], r[4], r[7])
  elseif k == "UpVector" or k == "upVector" then return V(r[2], r[5], r[8])
  elseif k == "XVector" then return V(r[1], r[4], r[7]) elseif k == "YVector" then return V(r[2], r[5], r[8]) elseif k == "ZVector" then return V(r[3], r[6], r[9])
  elseif k == "Rotation" then return CFr(V(0, 0, 0), r) end
  return CFm[k] or X.old(CFm, k)
end
CFm.__mul = function(a, b)
  if isCF(b) then return CFr(a.p + rotV(a.r, b.p), mul3(a.r, b.r)) end
  if isV(b) then return a.p + rotV(a.r, b) end
  error("a CFrame can be multiplied by a CFrame or a Vector3", 2)
end
CFm.__add = function(a, b) return CFr(a.p + toV(b), a.r) end
CFm.__sub = function(a, b) return CFr(a.p - toV(b), a.r) end
CFm.__eq = function(a, b) if not (isCF(a) and isCF(b)) then return false end for i = 1, 9 do if a.r[i] ~= b.r[i] then return false end end return a.p == b.p end
CFm.__tostring = function(a) local r = a.r return string.format("%g, %g, %g, %g, %g, %g, %g, %g, %g, %g, %g, %g", a.p.X, a.p.Y, a.p.Z, r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9]) end
function CFm.Inverse(a) local rt = tr3(a.r) return CFr(-rotV(rt, a.p), rt) end
CFm.inverse = CFm.Inverse
function CFm.ToWorldSpace(a, b) return a * b end
function CFm.ToObjectSpace(a, b) return a:Inverse() * b end
function CFm.PointToWorldSpace(a, v) return a * toV(v) end
function CFm.PointToObjectSpace(a, v) return rotV(tr3(a.r), toV(v) - a.p) end
function CFm.VectorToWorldSpace(a, v) return rotV(a.r, toV(v)) end
function CFm.VectorToObjectSpace(a, v) return rotV(tr3(a.r), toV(v)) end
function CFm.GetComponents(a) local r = a.r return a.p.X, a.p.Y, a.p.Z, r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9] end
CFm.components = CFm.GetComponents
function CFm.ToEulerAnglesXYZ(a) local r = a.r local y = math.asin(math.max(-1, math.min(1, r[3]))) return math.atan(-r[6], r[9]), y, math.atan(-r[2], r[1]) end
function CFm.ToOrientation(a) local r = a.r local x = math.asin(math.max(-1, math.min(1, -r[6]))) return x, math.atan(r[3], r[9]), math.atan(r[4], r[5]) end
CFm.ToEulerAnglesYXZ = CFm.ToOrientation
function CFm.ToAxisAngle(a) local x, y, z, w = rToQuat(a.r) local ang = 2 * math.acos(math.max(-1, math.min(1, w))) local s = math.sqrt(1 - w * w) if s < 1e-6 then return V(1, 0, 0), 0 end return V(x / s, y / s, z / s), ang end
function CFm.Lerp(a, b, t)
  local ax, ay, az, aw = rToQuat(a.r) local bx, by, bz, bw = rToQuat(b.r)
  if ax * bx + ay * by + az * bz + aw * bw < 0 then bx, by, bz, bw = -bx, -by, -bz, -bw end
  return CFr(a.p + (b.p - a.p) * t, quatToR(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, aw + (bw - aw) * t))
end
function CFm.Orthonormalize(a) return a end
local function CFnew(a, b, c, ...)
  if a == nil then return CFr(V(0, 0, 0)) end
  if isV(a) then if isV(b) then return CFr(a, lookR(a, b)) end return CFr(a) end
  local x = { ... }
  if #x == 9 then return CFr(V(a, b, c), { x[1], x[2], x[3], x[4], x[5], x[6], x[7], x[8], x[9] }) end
  if #x == 4 then return CFr(V(a, b, c), quatToR(x[1], x[2], x[3], x[4])) end
  return CFr(V(a, b, c))
end
local function angles(x, y, z) return CFr(V(0, 0, 0), mul3(mul3(rx(tonumber(x) or 0), ry(tonumber(y) or 0)), rz(tonumber(z) or 0))) end
local function orient(x, y, z) return CFr(V(0, 0, 0), mul3(mul3(ry(tonumber(y) or 0), rx(tonumber(x) or 0)), rz(tonumber(z) or 0))) end
R.CFrame = { new = CFnew, Angles = angles, fromEulerAnglesXYZ = angles, fromEulerAnglesYXZ = orient, fromOrientation = orient, identity = CFr(V(0, 0, 0)),
  lookAt = function(at, to, up) return CFr(toV(at), lookR(toV(at), toV(to), up and toV(up))) end,
  fromAxisAngle = function(ax, ang) ax = toV(ax).Unit local s = math.sin(ang / 2) return CFr(V(0, 0, 0), quatToR(ax.X * s, ax.Y * s, ax.Z * s, math.cos(ang / 2))) end,
  fromMatrix = function(p, vx, vy, vz) vx, vy = toV(vx), toV(vy) vz = vz and toV(vz) or vx:Cross(vy) return CFr(toV(p), { vx.X, vy.X, vz.X, vx.Y, vy.Y, vz.Y, vx.Z, vy.Z, vz.Z }) end,
  lookAlong = function(at, dir, up) at = toV(at) return CFr(at, lookR(at, at + toV(dir), up and toV(up))) end }
---------------------------------------------------------------- colors
local C3 = {}
C3.__index = function(t, k) if k == "r" then return t.R elseif k == "g" then return t.G elseif k == "b" then return t.B end return C3[k] or X.old(C3, k) end
local function C(r, g, b) return setmetatable({ R = tonumber(r) or 0, G = tonumber(g) or 0, B = tonumber(b) or 0 }, C3) end
C3.__eq = function(a, b) return a.R == b.R and a.G == b.G and a.B == b.B end
C3.__tostring = function(a) return string.format("%g, %g, %g", a.R, a.G, a.B) end
function C3.Lerp(a, b, t) return C(a.R + (b.R - a.R) * t, a.G + (b.G - a.G) * t, a.B + (b.B - a.B) * t) end
function C3.ToHex(a) return string.format("%02x%02x%02x", math.floor(a.R * 255 + .5), math.floor(a.G * 255 + .5), math.floor(a.B * 255 + .5)) end
function C3.ToHSV(a) local mx, mn = math.max(a.R, a.G, a.B), math.min(a.R, a.G, a.B) local d = mx - mn local h = 0 if d > 0 then if mx == a.R then h = ((a.G - a.B) / d) % 6 elseif mx == a.G then h = (a.B - a.R) / d + 2 else h = (a.R - a.G) / d + 4 end h = h / 6 end return h, mx == 0 and 0 or d / mx, mx end
local function cHex(c) if type(c) == "string" then return c end if type(c) == "table" and c.__hex then return c.__hex end if getmetatable(c) ~= C3 then return "#a3a2a5" end return color(c.R * 255, c.G * 255, c.B * 255) end
local function hexC(h) local r, g, b = hex(h) return C(r / 255, g / 255, b / 255) end
local function hsv(h, s, v) h = (h % 1) * 6 local i = math.floor(h) local f = h - i local p, q, t = v * (1 - s), v * (1 - s * f), v * (1 - s * (1 - f)) local m = { { v, t, p }, { q, v, p }, { p, v, t }, { p, q, v }, { t, p, v }, { v, p, q } } local c = m[(i % 6) + 1] return C(c[1], c[2], c[3]) end
R.Color3 = { new = C, fromRGB = function(r, g, b) return C((tonumber(r) or 0) / 255, (tonumber(g) or 0) / 255, (tonumber(b) or 0) / 255) end, fromHSV = hsv,
  fromHex = function(h) h = tostring(h):gsub("#", "") return hexC("#" .. h) end, toHSV = function(c) return c:ToHSV() end }
local BN = { ["White"] = "#f2f3f3", ["Bright red"] = "#c4281c", ["Bright blue"] = "#0d69ac", ["Bright yellow"] = "#f5cd30", ["Bright green"] = "#4b974b", ["Black"] = "#1b2a35", ["Really black"] = "#111111", ["Really red"] = "#ff0000", ["Really blue"] = "#0000ff", ["Lime green"] = "#00ff00", ["New Yeller"] = "#ffff00", ["Medium stone grey"] = "#a3a2a5", ["Dark stone grey"] = "#635f62", ["Institutional white"] = "#f8f8f8", ["Bright orange"] = "#da8541", ["Deep orange"] = "#ffaf00", ["Hot pink"] = "#ff00bf", ["Toothpaste"] = "#00ffff", ["Cyan"] = "#04afec", ["Royal purple"] = "#6225d1", ["Reddish brown"] = "#694028", ["Brown"] = "#7c5c46", ["Sand green"] = "#789082", ["Dark green"] = "#287f47", ["Earth green"] = "#27462d", ["Pastel blue"] = "#80bbdb", ["Magenta"] = "#aa00aa", ["Navy blue"] = "#002060", ["Bright violet"] = "#6b327c", ["Gold"] = "#efb838", ["Light stone grey"] = "#e5e4df", ["Nougat"] = "#cc8e69", ["Pastel Blue"] = "#80bbdb", ["Teal"] = "#12eed4", ["Pink"] = "#ff66cc", ["Lily white"] = "#edeaea", ["Smoky grey"] = "#5b5d69", ["Electric blue"] = "#09899f", ["Bright bluish green"] = "#008f9c", ["Br. yellowish green"] = "#a4bd47", ["Bright yellowish orange"] = "#e29b40" }
local BCm = {} BCm.__index = function(t, k) if k == "Color" then return hexC(rawget(t, "__hex")) elseif k == "r" or k == "g" or k == "b" then local c = hexC(rawget(t, "__hex")) return c[k:upper()] elseif k == "Number" then return 194 end return nil end
BCm.__eq = function(a, b) return rawget(a, "__hex") == rawget(b, "__hex") end BCm.__tostring = function(a) return a.Name end
local function BC(n, g, b)
  if getmetatable(n) == C3 then return setmetatable({ Name = "Custom", __hex = cHex(n) }, BCm) end
  if type(n) == "number" and g then return setmetatable({ Name = "Custom", __hex = color(n * 255, g * 255, b * 255) }, BCm) end
  return setmetatable({ Name = tostring(n), __hex = BN[n] or "#a3a2a5" }, BCm)
end
local function bcHex(h) for n, x in pairs(BN) do if x == h then return setmetatable({ Name = n, __hex = h }, BCm) end end return setmetatable({ Name = "Custom", __hex = h }, BCm) end
R.BrickColor = { new = BC, random = function() local l = {} for n in pairs(BN) do l[#l + 1] = n end table.sort(l) return BC(l[math.random(#l)]) end, Red = function() return BC("Bright red") end, Blue = function() return BC("Bright blue") end, Green = function() return BC("Bright green") end, Yellow = function() return BC("Bright yellow") end,
  White = function() return BC("White") end, Black = function() return BC("Black") end, Gray = function() return BC("Medium stone grey") end, DarkGray = function() return BC("Dark stone grey") end,
  random = function() local k = {} for n in pairs(BN) do k[#k + 1] = n end table.sort(k) return BC(k[math.random(#k)]) end, palette = function() return BC("Medium stone grey") end }
---------------------------------------------------------------- small value types
R.UDim = { new = function(a, b) return { Scale = a or 0, Offset = b or 0 } end }
R.UDim2 = { new = function(a, b, c, d) return { X = { Scale = a or 0, Offset = b or 0 }, Y = { Scale = c or 0, Offset = d or 0 }, Width = { Scale = a or 0, Offset = b or 0 }, Height = { Scale = c or 0, Offset = d or 0 } } end,
  fromScale = function(a, b) return { X = { Scale = a, Offset = 0 }, Y = { Scale = b, Offset = 0 } } end, fromOffset = function(a, b) return { X = { Scale = 0, Offset = a }, Y = { Scale = 0, Offset = b } } end }
R.NumberRange = { new = function(a, b) return { Min = a, Max = b or a } end }
R.NumberSequence = { new = function(a, b) if type(a) == "table" and a[1] then return { Keypoints = a } end return { Keypoints = { { Time = 0, Value = a }, { Time = 1, Value = b or a } } } end } R.NumberSequenceKeypoint = { new = function(t, v) return { Time = t, Value = v } end }
R.ColorSequence = { new = function(a, b) if type(a) == "table" and a[1] then return { Keypoints = a } end return { Keypoints = { { Time = 0, Value = a }, { Time = 1, Value = b or a } } } end } R.ColorSequenceKeypoint = { new = function(t, v) return { Time = t, Value = v } end }
R.Rect = { new = function(a, b, c, d) return { Min = V2n(a, b), Max = V2n(c, d) } end }
R.Region3 = { new = function(a, b) a, b = toV(a), toV(b) return { CFrame = CFr((a + b) / 2), Size = b - a, __lo = a, __hi = b } end }
R.PhysicalProperties = { new = function() return {} end }
local fontW = { Thin = 100, ExtraLight = 200, Light = 300, Regular = 400, Medium = 500, SemiBold = 600, Bold = 700, ExtraBold = 800, Heavy = 900 }
R.Font = { new = function(f, w, st) return { Family = tostring(f), Weight = fontW[w] or tonumber(w) or 400, Italic = st == "Italic" } end, fromEnum = function(f) return { Family = tostring(f), Weight = 400 } end, fromName = function(f, w, st) return R.Font.new(f, w, st) end, fromId = function(f, w, st) return R.Font.new("SourceSans", w, st) end }
R.TweenInfo = { new = function(t, style, dir, rep, rev, delay) return { Time = tonumber(t) or 1, EasingStyle = style, EasingDirection = dir, RepeatCount = tonumber(rep) or 0, Reverses = rev and true or false, DelayTime = tonumber(delay) or 0 } end }
R.Ray = { new = function(o, d) o, d = toV(o), toV(d) return { Origin = o, Direction = d, Unit = { Origin = o, Direction = d.Unit } } end }
R.RaycastParams = { new = function() return { FilterDescendantsInstances = {}, FilterType = "Exclude", IgnoreWater = false } end }
R.OverlapParams = R.RaycastParams
-- values kept as they were in the Roblox file: {"cf", ...}, {"v", x, y, z}, {"c", hex}, {"ns", time, value...}, {"cs", time, r, g, b...}, {"nr", min, max}, {"v2", x, y}
X.px = function(v)
  if type(v) ~= "table" then return v end local t = v[1]
  if t == "cf" then return CFr(V(v[2], v[3], v[4]), { v[5], v[6], v[7], v[8], v[9], v[10], v[11], v[12], v[13] }) elseif t == "v" then return V(v[2], v[3], v[4]) elseif t == "v2" then return V2n(v[2], v[3])
  elseif t == "c" then return hexC(v[2]) elseif t == "u" then return R.UDim2.new(v[2], v[3], v[4], v[5]) elseif t == "nr" then return R.NumberRange.new(v[2], v[3])
  elseif t == "ns" then local k = {} for i = 2, #v, 2 do k[#k + 1] = { Time = v[i], Value = v[i + 1] } end return { Keypoints = k }
  elseif t == "cs" then local k = {} for i = 2, #v, 4 do k[#k + 1] = { Time = v[i], Value = C(v[i + 1], v[i + 2], v[i + 3]) } end return { Keypoints = k } end
end
local Rnd = {} Rnd.__index = Rnd
function Rnd.NextNumber(_, a, b) if a then return a + math.random() * (b - a) end return math.random() end
function Rnd.NextInteger(_, a, b) return math.random(a, b) end
function Rnd.NextUnitVector() local t, z = math.random() * 2 * math.pi, math.random() * 2 - 1 local s = math.sqrt(1 - z * z) return V(s * math.cos(t), s * math.sin(t), z) end
function Rnd.Shuffle(_, t) for i = #t, 2, -1 do local j = math.random(i) t[i], t[j] = t[j], t[i] end end
R.Random = { new = function() return setmetatable({}, Rnd) end }
R.DateTime = { now = function() local t = time() return { UnixTimestamp = math.floor(t), UnixTimestampMillis = math.floor(t * 1000), FormatLocalTime = function() return "" end } end }
-- Enum.KeyCode.E is "E"; Enum.X:GetEnumItems() works
local enumCache = {}
R.Enum = setmetatable({}, { __index = function(_, a)
  local e = enumCache[a] if e then return e end
  e = setmetatable({ GetEnumItems = function() return {} end }, { __index = function(_, b) return b end }) enumCache[a] = e return e end })
---------------------------------------------------------------- signals with Roblox method names
local function rsig(s, wrap)
  local w = {}
  w.Connect = function(_, fn) local c = s:connect(function(...) if wrap then fn(wrap(...)) else fn(...) end end) local con = { Connected = true } con.Disconnect = function() c.disconnect() con.Connected = false end con.disconnect = con.Disconnect return con end
  w.connect = w.Connect w.ConnectParallel = w.Connect
  w.Once = function(self, fn) local con con = w.Connect(self, function(...) con.Disconnect() fn(...) end) return con end
  w.Wait = function() if wrap then return wrap(s:wait()) end return s:wait() end w.wait = w.Wait
  return w
end
R.BrickColor.Random = R.BrickColor.random
---------------------------------------------------------------- instances
local InstMT = {}
local function D(t) return rawget(t, "__d") end
local function isInst(v) return type(v) == "table" and getmetatable(v) == InstMT end
local BASE = { Part = "FormFactorPart", FormFactorPart = "BasePart", SpawnLocation = "Part", Seat = "Part", WedgePart = "FormFactorPart", CornerWedgePart = "BasePart", TrussPart = "BasePart",
  MeshPart = "TriangleMeshPart", TriangleMeshPart = "BasePart", UnionOperation = "PartOperation", PartOperation = "TriangleMeshPart", VehicleSeat = "BasePart", SkateboardPlatform = "Part", BasePart = "PVInstance",
  Model = "PVInstance", Workspace = "WorldRoot", WorldRoot = "Model", Tool = "BackpackItem", HopperBin = "BackpackItem",
  IntValue = "ValueBase", NumberValue = "ValueBase", StringValue = "ValueBase", BoolValue = "ValueBase", ObjectValue = "ValueBase", Vector3Value = "ValueBase", Color3Value = "ValueBase", BrickColorValue = "ValueBase", CFrameValue = "ValueBase", RayValue = "ValueBase",
  LocalScript = "Script", Script = "BaseScript", BaseScript = "LuaSourceContainer", ModuleScript = "LuaSourceContainer",
  RemoteEvent = "BaseRemoteEvent", UnreliableRemoteEvent = "BaseRemoteEvent", Hint = "Message", Animator = "Instance", Folder = "Instance", Configuration = "Instance",
  PointLight = "Light", SpotLight = "Light", SurfaceLight = "Light", Fire = "Instance", Smoke = "Instance", Sparkles = "Instance", ParticleEmitter = "Instance", Decal = "FaceInstance", Texture = "Decal" }
local function isA(c, n) if n == "Instance" then return true end local g = 0 while c and g < 12 do if c == n then return true end c = BASE[c] g = g + 1 end return false end
local GET, SET, METH = {}, {}, {}
local uidN, byUid, byPid = 100000, {}, {}
local ws, gameI, PlayersI, me -- set below
local function sig(t, name) local d = D(t) d.sig = d.sig or {} local s = d.sig[name] if not s then s = newSignal() d.sig[name] = s end return s end
local function fire(t, name, ...) local d = D(t) if d.sig and d.sig[name] then d.sig[name]:fire(...) end end
local function newInst(cls, name, props)
  uidN = uidN + 1
  local d = { cls = cls, name = name or cls, kids = {}, props = props or {}, uid = uidN }
  local t = setmetatable({ __d = d }, InstMT) byUid[d.uid] = t
  return t
end
local function changed(t, k, v)
  local d = D(t)
  X.changed(t, k)
  if X.onChange then X.onChange(t, k) end
  if d.pc and d.pc[k] then d.pc[k]:fire() end
  if d.sig and d.sig.Changed then if isA(d.cls, "ValueBase") then if k == "Value" then d.sig.Changed:fire(v) end else d.sig.Changed:fire(k) end end
end
local function kidsOf(t) if isInst(t) then return D(t).kids end return {} end
local function descendants(t, out) out = out or {} for _, c in ipairs(kidsOf(t)) do out[#out + 1] = c descendants(c, out) end return out end
local function inWorld(t) local g = 0 local p = t while p and g < 300 do if p == ws then return true end if not isInst(p) then return false end p = D(p).parent g = g + 1 end return false end
local function ancestorOfClass(t, cls) local p = D(t).parent local g = 0 while isInst(p) and g < 300 do if isA(D(p).cls, cls) then return p end p = D(p).parent g = g + 1 end return nil end
local hooks = { reparent = {} } -- functions (t, oldParent, newParent)
local function setParent(t, p)
  local d = D(t)
  if d.parent == p then return end
  if d.locked then error("The Parent property of " .. d.name .. " is locked, current parent: NULL, new parent " .. (isInst(p) and D(p).name or "?"), 3) end
  if p ~= nil and not isInst(p) then error("Parent must be an Instance", 3) end
  if p == t then error("Attempt to set " .. d.name .. " as its own parent", 3) end
  local old = d.parent
  if isInst(old) then D(old).ix = nil end if isInst(p) then D(p).ix = nil end
  if isInst(old) then local ok = D(old).kids for i, c in ipairs(ok) do if c == t then table.remove(ok, i) break end end fire(old, "ChildRemoved", t) end
  d.parent = p
  if isInst(p) then local pk = D(p).kids pk[#pk + 1] = t fire(p, "ChildAdded", t) local a, g = p, 0 while isInst(a) and g < 300 do fire(a, "DescendantAdded", t) a = D(a).parent g = g + 1 end end
  fire(t, "AncestryChanged", t, p)
  if d.pc and d.pc.Parent then d.pc.Parent:fire() end
  for _, h in ipairs(hooks.reparent) do h(t, old, p) end
end
local M = {}
-- the first child with a name. Big lists keep an index, made again when the list or a name in it changes
local function kidNamed(t, n)
  local d = rawget(t, "__d") if not d then return nil end local kids = d.kids local c = #kids
  if c < 12 then for i = 1, c do local k = kids[i] if rawget(k, "__d").name == n then return k end end return nil end
  local ix = d.ix
  if not ix or d.ixn ~= c then ix = {} for i = c, 1, -1 do ix[rawget(kids[i], "__d").name] = kids[i] end d.ix, d.ixn = ix, c end
  return ix[n]
end
function M.FindFirstChild(t, n, rec)
  local r = kidNamed(t, n) if r then return r end
  if rec then for _, c in ipairs(kidsOf(t)) do local r = M.FindFirstChild(c, n, true) if r then return r end end end
  if t == ws then for _, pl in ipairs(G.players.list()) do if pl.name == n and X.__charOf then return X.__charOf(pl) end end end
  return nil
end
function M.WaitForChild(t, n, timeout)
  local r = M.FindFirstChild(t, n) if r then return r end
  local waited, told = 0, false
  while not r do
    if timeout and waited >= tonumber(timeout) then return nil end
    if not told and waited >= 5 then told = true warn("Infinite yield possible on '" .. M.GetFullName(t) .. ":WaitForChild(\"" .. tostring(n) .. "\")'") end
    wait(0.1) waited = waited + 0.1 r = M.FindFirstChild(t, n)
  end
  return r
end
function M.GetChildren(t) local r = {} for i, c in ipairs(kidsOf(t)) do r[i] = c end return r end
function M.GetDescendants(t) return descendants(t) end
function M.FindFirstChildOfClass(t, cls) for _, c in ipairs(kidsOf(t)) do if D(c).cls == cls then return c end end return nil end
function M.FindFirstChildWhichIsA(t, cls, rec) for _, c in ipairs(kidsOf(t)) do if isA(D(c).cls, cls) then return c end end if rec then for _, c in ipairs(kidsOf(t)) do local r = M.FindFirstChildWhichIsA(c, cls, true) if r then return r end end end return nil end
function M.FindFirstDescendant(t, n) return M.FindFirstChild(t, n, true) end
function M.FindFirstAncestor(t, n) local p = D(t).parent while isInst(p) do if D(p).name == n then return p end p = D(p).parent end return nil end
function M.FindFirstAncestorOfClass(t, cls) local p = D(t).parent while isInst(p) do if D(p).cls == cls then return p end p = D(p).parent end return nil end
function M.FindFirstAncestorWhichIsA(t, cls) return ancestorOfClass(t, cls) end
function M.IsA(t, n) return isA(D(t).cls, n) end
function M.IsDescendantOf(t, a) local p = D(t).parent local g = 0 while isInst(p) and g < 300 do if p == a then return true end p = D(p).parent g = g + 1 end return false end
function M.IsAncestorOf(t, x) return isInst(x) and M.IsDescendantOf(x, t) end
function M.GetFullName(t) local n, p, g = { D(t).name }, D(t).parent, 0 while isInst(p) and p ~= gameI and g < 50 do table.insert(n, 1, D(p).name) p = D(p).parent g = g + 1 end return table.concat(n, ".") end
function M.Destroy(t)
  local d = D(t) if d.destroyed then return end
  fire(t, "Destroying")
  for _, c in ipairs(M.GetChildren(t)) do M.Destroy(c) end
  if d.noDestroy then return end
  if d.tags then for _, name in ipairs(M.GetTags(t)) do M.RemoveTag(t, name) end end
  setParent(t, nil) d.locked = true d.destroyed = true
end
function M.Remove(t) setParent(t, nil) end
function M.ClearAllChildren(t) for _, c in ipairs(M.GetChildren(t)) do M.Destroy(c) end end
function M.GetAttribute(t, k) local a = D(t).attr return a and a[k] end
function M.SetAttribute(t, k, v) local d = D(t) d.attr = d.attr or {} d.attr[k] = v X.attrChanged(t, k) if d.ac and d.ac[k] then d.ac[k]:fire() end fire(t, "AttributeChanged", k) end
function M.GetAttributes(t) local r = {} for k, v in pairs(D(t).attr or {}) do r[k] = v end return r end
function M.GetAttributeChangedSignal(t, k) local d = D(t) d.ac = d.ac or {} d.ac[k] = d.ac[k] or newSignal() return rsig(d.ac[k]) end
function M.GetPropertyChangedSignal(t, k) local d = D(t) d.pc = d.pc or {} d.pc[k] = d.pc[k] or newSignal() return rsig(d.pc[k]) end
function M.GetActor() return nil end

local cloneOne
function M.Clone(t)
  -- Build a detached tree without firing live events for every intermediate parent.
  local copies = {}
  local function copy(x, parent)
    local d = D(x) if d.noClone or d.pl or d.props.Archivable == false then return nil end
    local c = cloneOne(x)
    copies[x] = c
    if parent then D(c).parent = parent table.insert(D(parent).kids, c) end
    for _, k in ipairs(d.kids) do copy(k, c) end
    return c
  end
  local root = copy(t)
  for _, c in pairs(copies) do
    local props = D(c).props
    for k, v in pairs(props) do if copies[v] then props[k] = copies[v] end end
  end
  return root
end
-- legacy lowercase names
M.findFirstChild = M.FindFirstChild M.FindFirstChildOfClass = M.FindFirstChildOfClass M.clone = M.Clone M.destroy = M.Destroy M.remove = M.Remove
M.waitForChild = M.WaitForChild M.getChildren = M.GetChildren M.children = M.GetChildren M.isA = M.IsA M.IsDescendantOf = M.IsDescendantOf M.isDescendantOf = M.IsDescendantOf
local chains = {}
local function classGet(t, d, k)
  local l = chains[d.cls]
  if not l then l = {} local c, g = d.cls, 0 while c and g < 12 do if GET[c] then l[#l + 1] = GET[c] end c = BASE[c] g = g + 1 end if X.ready then chains[d.cls] = l end end
  for i = 1, #l do local v, ok = l[i](t, d, k) if ok then return v, true end end return nil, false
end
local EVENTS = { Changed = 1, ChildAdded = 1, ChildRemoved = 1, DescendantAdded = 1, DescendantRemoving = 1, AncestryChanged = 1, Destroying = 1, AttributeChanged = 1 }
InstMT.__index = function(t, k)
  local d = rawget(t, "__d")
  if k == "Name" or k == "name" then return d.name elseif k == "ClassName" or k == "className" then return d.cls elseif k == "Parent" then return d.parent end
  local m = M[k] if m then return m end
  local v, ok = classGet(t, d, k) if ok then return v end
  if EVENTS[k] then return rsig(sig(t, k)) end
  local pv = d.props[k] if pv ~= nil then return pv end
  local c = M.FindFirstChild(t, k) if c then return c end
  if type(k) == "string" and k:find("^%l") then local K = k:sub(1, 1):upper() .. k:sub(2) if M[K] then return M[K] end v, ok = classGet(t, d, K) if ok then return v end if EVENTS[K] then return rsig(sig(t, K)) end if d.props[K] ~= nil then return d.props[K] end end
  if k == "Archivable" then return true end
  return nil
end
InstMT.__newindex = function(t, k, v)
  local d = D(t)
  if k == "Parent" then setParent(t, v) return end
  if k == "Name" then d.name = tostring(v) if isInst(d.parent) then D(d.parent).ix = nil end changed(t, "Name") return end
  X.pre(d, k)
  local c, g = d.cls, 0
  while c and g < 12 do local f = SET[c] if f and f(t, d, k, v) then changed(t, k, v) return end c = BASE[c] g = g + 1 end
  if type(k) == "string" and k:find("^%l") then local K = k:sub(1, 1):upper() .. k:sub(2) c, g = d.cls, 0 while c and g < 12 do local f = SET[c] if f and f(t, d, K, v) then changed(t, K, v) return end c = BASE[c] g = g + 1 end end
  d.props[k] = v changed(t, k, v)
end
InstMT.__tostring = function(t) return D(t).name end
local function I(cls, name, parent, props) local t = newInst(cls, name, props) if parent then setParent(t, parent) end return t end
---------------------------------------------------------------- parts: their look and place are kept here; parts in the world also have an Eggverse part
BASE.FlagStand = "BasePart" BASE.Flag = "Tool"
X.SURF = { RightSurface = 1, TopSurface = 2, BackSurface = 3, LeftSurface = 4, BottomSurface = 5, FrontSurface = 6 } X.SURFN = { Glue = 1, Weld = 2, Studs = 3, Inlet = 4, Universal = 5, Hinge = 6, Motor = 7, SteppingMotor = 8 }
local PART_CLS = { FlagStand = 1, Part = 1, WedgePart = 1, CornerWedgePart = 1, TrussPart = 1, MeshPart = 1, UnionOperation = 1, SpawnLocation = 1, Seat = 1, VehicleSeat = 1, SkateboardPlatform = 1 }
local function geoFrom(g)
  local r = g.r or ID3 local s = g.s or { g.w, g.h, g.d }
  return { p = V(g.x + g.w / 2, g.y + g.h / 2, g.z + g.d / 2), r = { r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9] }, s = V(s[1], s[2], s[3]), c = g.c or "#a3a2a5",
    alpha = g.invisible and 0 or (g.alpha or 1), collide = not g.noCollide, shape = g.shape, mesh = g.mesh, climb = g.climb and true or false, anchored = not g.loose, smooth = g.smooth, sf = g.sf }
end
local function newGeo(cls) return { p = V(0, 4, 0), r = ID3, s = (cls == "Part" or cls == "SpawnLocation") and V(4, 1, 2) or V(4, 1, 2), c = "#a3a2a5", alpha = 1, collide = true, anchored = not X.sync, shape = (cls == "WedgePart" and "wedge") or (cls == "CornerWedgePart" and "cwedge") or nil, climb = cls == "TrussPart", sf = X.sync and cls ~= "MeshPart" and "030040" or nil } end
local function placeWorld(t)
  local d = D(t) local g = d.geo if d.part or not g then return end
  local p = world.create({ name = d.name, position = vec(g.p.X, g.p.Y, g.p.Z), size = vec(g.s.X, g.s.Y, g.s.Z), realSize = vec(g.s.X, g.s.Y, g.s.Z), rot = g.r ~= ID3 and g.r or nil, color = g.c,
    collide = g.collide, visible = g.alpha > 0.02, deadly = false, shape = g.shape, mesh = g.mesh, alpha = g.alpha < 0.98 and g.alpha or nil, climb = g.climb, smooth = g.smooth, sf = g.sf })
  d.part = p byPid[p.id] = t
  if d.touchWanted then d.touchWanted = nil X.__watchTouch(t) end
  X.placed(t)
end
local function unplace(t) local d = D(t) if not d.part then return end byPid[d.part.id] = nil pcall(function() d.part:destroy() end) d.part = nil end
local function pushGeo(t, what)
  X.geoChanged(t, what)
  local d = D(t) local g, p = d.geo, d.part if not p then if what ~= "place" then X.toolDirty(t) end return end
  if what == "place" then p:place(g.p.X, g.p.Y, g.p.Z, g.r, g.s.X, g.s.Y, g.s.Z)
  elseif what == "c" then p.color = g.c elseif what == "alpha" then p.visible = g.alpha > 0.02 p.alpha = g.alpha
  elseif what == "collide" then p.collide = g.collide elseif what == "name" then p.name = d.name elseif what == "climb" then p.climb = g.climb end
end
local function partCF(d) local g = d.geo if d.pl then return X.__limbCF(d) end if not d.part and isInst(d.parent) and D(d.parent).cls == "Tool" then local c = D(d.parent).parent if isInst(c) and D(c).pl then local p = D(c).pl.position return CFr(V(p.x + 1.5, p.y + 3, p.z), g.r) end end return CFr(g.p, g.r) end
local function setCF(t, d, cf)
  if d.pl then X.__setLimbCF(d, cf) return end
  local g = d.geo local old = CFr(g.p, g.r) g.p = cf.p g.r = cf.r pushGeo(t, "place")
  -- welded parts move along: the other parts of a Model whose PrimaryPart this is, and of a Tool handle
  if d.weldKids then for _, o in ipairs(d.weldKids) do local od = D(o) if od.geo then local rel = old:Inverse() * CFr(od.geo.p, od.geo.r) local n = cf * rel od.geo.p, od.geo.r = n.p, n.r pushGeo(o, "place") end end end
end
GET.BasePart = function(t, d, k)
  local g = d.geo
  if k == "Transparency" then return g and (1 - g.alpha) or 0, true elseif k == "CFrame" then return partCF(d), true end
  if k == "Position" then return partCF(d).p, true elseif k == "CFrame" then return partCF(d), true
  elseif k == "Size" then return g and g.s or V(1, 2, 1), true
  elseif k == "Orientation" or k == "Rotation" then local x, y, z = partCF(d):ToOrientation() return V(math.deg(x), math.deg(y), math.deg(z)), true
  elseif k == "Color" then return hexC(g and g.c or "#a3a2a5"), true elseif k == "BrickColor" then return bcHex(g and g.c or "#a3a2a5"), true
  elseif k == "Transparency" then return g and (1 - g.alpha) or 0, true elseif k == "CanCollide" then return g and g.collide or false, true
  elseif k == "Anchored" then if g then return g.anchored, true end return true, true elseif k == "CanTouch" or k == "CanQuery" then return true, true
  elseif k == "Locked" or k == "Massless" then return false, true elseif k == "Material" then return d.props.Material or "Plastic", true elseif k == "Reflectance" then return 0, true
  elseif k == "Velocity" or k == "AssemblyLinearVelocity" or k == "RotVelocity" or k == "AssemblyAngularVelocity" then return (k == "RotVelocity" or k == "AssemblyAngularVelocity") and d.rvel or (k == "Velocity" or k == "AssemblyLinearVelocity") and (d.vel or d.pl and V(0, 0, 0)) or V(0, 0, 0), true
  elseif k == "Mass" or k == "AssemblyMass" then local s = g and g.s or V(1, 1, 1) return s.X * s.Y * s.Z * 0.7, true
  elseif k == "Shape" then return (g and g.shape == "ball" and "Ball") or (g and g.shape == "cyl" and "Cylinder") or "Block", true
  elseif k == "Touched" then if d.pl then return rsig(sig(t, "Touched")), true end if not d.watching then d.watching = true if d.part then X.__watchTouch(t) else d.touchWanted = true end end return rsig(sig(t, "Touched")), true
  elseif k == "TouchEnded" then return rsig(sig(t, "TouchEnded")), true
  elseif k == "GetMass" then return function() local s = g and g.s or V(1, 1, 1) return s.X * s.Y * s.Z * 0.7 end, true
  elseif k == "GetPivot" or k == "GetRenderCFrame" then return function() return partCF(d) end, true
  elseif k == "PivotTo" then return function(_, cf) setCF(t, d, cf) end, true
  elseif k == "GetTouchingParts" then return function() -- the boxes around the parts overlap
    local o = {} if not d.part then return o end local function box(q) local h, a = q.s / 2, q.r return V(math.abs(a[1]) * h.X + math.abs(a[2]) * h.Y + math.abs(a[3]) * h.Z, math.abs(a[4]) * h.X + math.abs(a[5]) * h.Y + math.abs(a[6]) * h.Z, math.abs(a[7]) * h.X + math.abs(a[8]) * h.Y + math.abs(a[9]) * h.Z) end
    local e = box(g) for _, x in pairs(byPid) do local q = x ~= t and D(x).geo if q and q.collide then local f, w = box(q), q.p - g.p if math.abs(w.X) < e.X + f.X - 0.01 and math.abs(w.Y) < e.Y + f.Y - 0.01 and math.abs(w.Z) < e.Z + f.Z - 0.01 then o[#o + 1] = x end end end return o end, true
  elseif k == "GetConnectedParts" or k == "GetJoints" then return function(_, all)
    local o, seen, i = { t }, { [t] = true }, 1 local js = {} while o[i] do for j in pairs(D(o[i]).users or {}) do local p = D(j).props if not D(j).destroyed and isInst(D(j).parent) then if i == 1 then js[#js + 1] = j end for _, x in ipairs({ p.Part0, p.Part1 }) do if isInst(x) and not seen[x] then seen[x] = true o[#o + 1] = x end end end end if not all then break end i = i + 1 end return k == "GetJoints" and js or o end, true
  elseif k == "ApplyImpulse" or k == "ApplyAngularImpulse" then return function(_, v) X.vel(t, v, k == "ApplyImpulse" and "j" or "t") end, true
  elseif k == "BreakJoints" then return function() X.breakJoints(t) end, true
  elseif k == "MakeJoints" then return function() X.makeJoints(t) end, true
  elseif k == "SetNetworkOwner" or k == "SetNetworkOwnershipAuto" or k == "Resize" then return function() end, true
  elseif k == "GetNetworkOwner" then return function() return nil end, true elseif k == "CanSetNetworkOwnership" then return function() return false end, true
  end
  return nil, false
end
SET.BasePart = function(t, d, k, v)
  local g = d.geo
  if k == "Position" then if d.pl then X.__setLimbCF(d, CFr(toV(v), ID3)) return true end setCF(t, d, CFr(toV(v), g.r)) return true
  elseif k == "CFrame" then if not isCF(v) then error("CFrame must be a CFrame", 3) end setCF(t, d, v) return true
  end
  if not g then return true end
  if k == "Size" then local s = toV(v) g.s = V(math.max(0.05, math.min(2048, s.X)), math.max(0.05, math.min(2048, s.Y)), math.max(0.05, math.min(2048, s.Z))) pushGeo(t, "place") return true
  elseif k == "Orientation" or k == "Rotation" then v = toV(v) g.r = orient(math.rad(v.X), math.rad(v.Y), math.rad(v.Z)).r pushGeo(t, "place") return true
  elseif k == "Color" then g.c = cHex(v) pushGeo(t, "c") return true elseif k == "BrickColor" then g.c = (type(v) == "table" and rawget(v, "__hex")) or BC(tostring(v)).__hex pushGeo(t, "c") return true
  elseif k == "Transparency" then g.alpha = 1 - math.max(0, math.min(1, tonumber(v) or 0)) pushGeo(t, "alpha") return true
  elseif k == "CanCollide" then g.collide = v and true or false pushGeo(t, "collide") return true
  elseif k == "Anchored" then g.anchored = v and true or false return true
  elseif X.SURF[k] and X.sync then -- a surface: kept as one digit for each face
    local n = X.SURFN[tostring(v):match("%w+$")] or tonumber(v) or 0 if n > 8 then n = 0 end local i, sf = X.SURF[k], g.sf or "000000" sf = sf:sub(1, i - 1) .. math.floor(n) .. sf:sub(i + 1) if sf ~= g.sf then g.sf = sf if d.part then X.surface(t, sf) end end d.props[k] = v return true
  elseif k == "Shape" then local sh = tostring(v) g.shape = (sh == "Ball" or sh == "0") and "ball" or (sh == "Cylinder" or sh == "2") and "cyl" or sh == "Wedge" and "wedge" or sh == "CornerWedge" and "cwedge" or nil d.props.Shape = v if d.part then unplace(t) placeWorld(t) end return true
  elseif k == "Velocity" or k == "AssemblyLinearVelocity" then d.vel = toV(v) X.vel(t, v, "v") return true
  elseif k == "RotVelocity" or k == "AssemblyAngularVelocity" then d.rvel = toV(v) X.vel(t, v, "w") return true
  elseif k == "Locked" or k == "Massless" or k == "CanTouch" or k == "CanQuery" then return true
  end
  return false
end
GET.TrussPart = function(t, d, k) return nil, false end
GET.SpawnLocation = function(t, d, k) if k == "Enabled" then return d.props.Enabled ~= false, true end return nil, false end
-- models
local function modelParts(t) local r = {} for _, x in ipairs(descendants(t)) do if isA(D(x).cls, "BasePart") then r[#r + 1] = x end end return r end
local function modelPrimary(t, d) local pp = d.props.PrimaryPart if isInst(pp) then return pp end return modelParts(t)[1] end
local function bbox(t) local lo, hi for _, p in ipairs(modelParts(t)) do local g = D(p).geo if g then local a, b = g.p - g.s / 2, g.p + g.s / 2 lo = lo and lo:Min(a) or a hi = hi and hi:Max(b) or b end end return lo or V(0, 0, 0), hi or V(0, 0, 0) end
local M_GetPivot
local function pivotModel(t, d, cf)
  local cur = M_GetPivot(t, d) local delta = cf * cur:Inverse()
  for _, p in ipairs(modelParts(t)) do local pd = D(p) if pd.geo then local n = delta * CFr(pd.geo.p, pd.geo.r) pd.geo.p, pd.geo.r = n.p, n.r pushGeo(p, "place") end end
end
M_GetPivot = function(t, d) local pp = modelPrimary(t, d) if pp then return partCF(D(pp)) end local lo, hi = bbox(t) return CFr((lo + hi) / 2) end
GET.Model = function(t, d, k)
  if d.pl and X.__charGet then local v, ok = X.__charGet(t, d, k) if ok then return v, true end end
  if k == "PrimaryPart" then return modelPrimary(t, d), true
  elseif k == "WorldPivot" then return M_GetPivot(t, d), true
  elseif k == "GetPivot" or k == "GetPrimaryPartCFrame" or k == "GetModelCFrame" then return function() return M_GetPivot(t, d) end, true
  elseif k == "PivotTo" or k == "SetPrimaryPartCFrame" then return function(_, cf) if d.pl then X.__setLimbCF({ pl = d.pl, off = 3 }, cf) return end pivotModel(t, d, cf) end, true
  elseif k == "MoveTo" then return function(_, pos) if d.pl then X.__setLimbCF({ pl = d.pl, off = 3 }, CFr(toV(pos) + V(0, 3, 0))) return end local cur = M_GetPivot(t, d) local lo = bbox(t) pivotModel(t, d, CFr(cur.p + (toV(pos) - V(cur.p.X, lo.Y, cur.p.Z)), cur.r)) end, true
  elseif k == "TranslateBy" then return function(_, dv) local cur = M_GetPivot(t, d) pivotModel(t, d, cur + toV(dv)) end, true
  elseif k == "GetBoundingBox" then return function() local lo, hi = bbox(t) return CFr((lo + hi) / 2), hi - lo end, true
  elseif k == "GetExtentsSize" or k == "GetModelSize" then return function() local lo, hi = bbox(t) return hi - lo end, true
  elseif k == "BreakJoints" then return function() X.breakJoints(t) end, true elseif k == "MakeJoints" then return function() X.makeJoints(t) end, true
  elseif k == "ScaleTo" then return function() end, true elseif k == "GetScale" then return function() return 1 end, true
  end
  return nil, false
end
SET.Model = function(t, d, k, v) if k == "PrimaryPart" then d.props.PrimaryPart = v return true end return false end
---------------------------------------------------------------- values (leaderstats become player stats)
local VDEF = { IntValue = 0, NumberValue = 0, StringValue = "", BoolValue = false, Vector3Value = V(0, 0, 0), Color3Value = C(1, 1, 1), CFrameValue = CFr(V(0, 0, 0)) }
local function pushStat(t)
  local d = D(t) if d.statQueued then return end
  local f = d.parent if not isInst(f) or D(f).name ~= "leaderstats" then return end
  d.statQueued = true
  spawnTask(function() -- after the script that made it has set its name and value
    d.statQueued = false
    local f2 = d.parent if not isInst(f2) or D(f2).name ~= "leaderstats" then return end
    local pli = D(f2).parent if not isInst(pli) or not D(pli).plr then return end
    local v = d.props.Value if type(v) == "boolean" then v = v and 1 or 0 end
    pcall(function() D(pli).plr:setStat(d.name, tonumber(v) or 0) end)
  end)
end
GET.ValueBase = function(t, d, k) if k == "Value" then local v = d.props.Value if v == nil then v = VDEF[d.cls] end return v, true end return nil, false end
SET.ValueBase = function(t, d, k, v)
  if k ~= "Value" then return false end
  if d.cls == "IntValue" then v = math.floor((tonumber(v) or 0) + 0.5) elseif d.cls == "NumberValue" then v = tonumber(v) or 0 elseif d.cls == "StringValue" then v = tostring(v) elseif d.cls == "BoolValue" then v = v and true or false end
  d.props.Value = v pushStat(t) return true
end
---------------------------------------------------------------- scripts: which ones start, like in Roblox
local srcOf, scriptsRunning = {}, {}
local scriptEnvMT
local function scriptEnv(t) return setmetatable({ script = t }, scriptEnvMT) end
local function where(t)
  local p, g = D(t).parent, 0
  while isInst(p) and g < 300 do
    local c, n = D(p).cls, D(p).name
    if p == ws then return "world" end
    if c == "ServerScriptService" then return "server" end
    if c == "Backpack" or c == "PlayerGui" or c == "PlayerScripts" or (D(p).pl ~= nil and c == "Model") then return "player" end
    if c == "ReplicatedFirst" then return "first" end
    if c == "ReplicatedStorage" or c == "ServerStorage" or c == "StarterPack" or c == "StarterGui" or c == "StarterPlayer" or c == "Lighting" or c == "StarterPlayerScripts" or c == "StarterCharacterScripts" then return "store" end
    p = D(p).parent g = g + 1
  end
  return "none"
end
local function canRun(t)
  local d = D(t) if d.started or d.props.Disabled or d.props.Enabled == false or not srcOf[t] then return false end
  local w = where(t)
  if X.sync then
    if not X.begun then return false end
    if not me and (d.cls == "LocalScript" or d.rc == "client") then return false end
    if (d.cls == "LocalScript" or d.rc == "client") and w == "player" and X.owner(t) ~= me then return false end
    if d.cls == "Script" and d.rc ~= "client" and X.role == "client" then return false end
  end
  if d.cls == "Script" then if d.rc == "client" then return w == "world" or w == "player" or w == "first" end return w == "world" or w == "server" or w == "player" end
  if d.cls == "LocalScript" then return w == "player" or w == "first" end
  return false
end
local function startScript(t)
  local d = D(t) d.started = true
  local fn, err = compile(srcOf[t], "=" .. d.name, scriptEnv(t))
  if not fn then out({ op = "error", text = err, script = d.name }) return end
  insert(tasks, { co = co_create(fn), at = 0, args = pack(), script = d.name, side = X.sync and ((d.cls == "LocalScript" or d.rc == "client") and "c" or "s") or nil })
end
local function startReady(root, list)
  -- Only source containers have entries in srcOf. Reuse the reparent traversal.
  for _, x in ipairs(list or descendants(root, { root })) do
    if srcOf[x] and canRun(x) then startScript(x) end
  end
end
GET.LuaSourceContainer = function(t, d, k) if k == "Source" then return srcOf[t] or "", true elseif k == "Disabled" then return d.props.Disabled == true, true elseif k == "Enabled" then return not d.props.Disabled, true elseif k == "RunContext" then return d.rc or "Legacy", true end return nil, false end
SET.LuaSourceContainer = function(t, d, k, v)
  if k == "Disabled" or k == "Enabled" then local off = (k == "Disabled") == (v and true or false) d.props.Disabled = off if not off and canRun(t) then startScript(t) end return true end
  if k == "Source" then error("scripts can't change their source", 3) end
  return false
end
local modCaches = { s = {}, c = {} }
local function requireModule(t)
  local modCache = modCaches[X.side() or "s"]
  if modCache[t] ~= nil then if modCache[t] == false then error("require loop on " .. D(t).name, 3) end return modCache[t] end
  local src = srcOf[t] if not src then error("ModuleScript " .. D(t).name .. " has no code", 3) end
  modCache[t] = false
  local fn, err = compile(src, "=" .. D(t).name, scriptEnv(t)) if not fn then modCache[t] = nil error(err, 3) end
  local r = fn() if r == nil then modCache[t] = nil error("Module code did not return exactly one value", 3) end
  modCache[t] = r return r
end
R.require = function(x) if isInst(x) then return requireModule(x) end return G.require(x) end
---------------------------------------------------------------- sounds (your own audio, linked in Studio, plays with the asset id)
local soundMap, soundN = {}, 0
-- a content id -> the creator's own file: "ast_..." or "eggasset://N" (nil when nothing is linked to it)
local assetMap = {}
local function assetRef(s)
  s = tostring(s or "")
  local a = s:match("ast_%x%x%x%x%x%x%x%x%x%x") or s:match("^eggasset://%d+$") if a then return a end
  local n = s:match("^%s*rbxassetid://%s*(%d+)") or s:match("roblox%.com/.*[?&]id=(%d+)") or s:match("^%d+$")
  local v = n and assetMap["rbxassetid://" .. n]
  if v then v = tostring(v) return v:match("^ast_") and v or "eggasset://" .. v:gsub("%.0$", "") end
  return nil
end
local function audioFor(d)
  local sid = tostring(d.props.SoundId or "")
  local a = assetRef(sid) if a then return a end
  return soundMap[sid] or soundMap[d.name] or sid:match("^eggverse://audio/%a+$")
end
GET.Sound = function(t, d, k)
  if k == "Play" or k == "Resume" then return function()
      X.sound(t, "Play")
      local a = audioFor(d)
      d.playing = true fire(t, "Played", d.props.SoundId)
      if a then if not d.key then soundN = soundN + 1 d.key = soundN end out({ op = "sound", name = a, volume = tonumber(d.props.Volume) or 0.5, loop = d.props.Looped and true or false, key = d.key })
      else warnOnce("snd:" .. d.name, "Sound \"" .. d.name .. "\" has no audio yet. In Studio, open Assets and link your own audio file to it.") end
      if not d.props.Looped then delay(3, function() if d.playing then d.playing = false fire(t, "Ended", d.props.SoundId) end end) end
    end, true
  elseif k == "Stop" or k == "Pause" then return function() X.sound(t, "Stop") d.playing = false if d.key then out({ op = "soundstop", key = d.key }) end if k == "Stop" then fire(t, "Stopped", d.props.SoundId) end end, true
  elseif k == "IsPlaying" or k == "Playing" then return d.playing == true, true elseif k == "IsLoaded" then return true, true elseif k == "TimeLength" then return 3, true elseif k == "TimePosition" then return 0, true
  elseif k == "Ended" or k == "Played" or k == "Stopped" or k == "Loaded" or k == "Paused" or k == "Resumed" or k == "DidLoop" then return rsig(sig(t, k)), true
  elseif k == "Volume" then return d.props.Volume or 0.5, true elseif k == "SoundId" then return d.props.SoundId or "", true elseif k == "Looped" then return d.props.Looped == true, true
  end
  return nil, false
end
SET.Sound = function(t, d, k, v) if k == "Playing" then if v then t:Play() else t:Stop() end return true end return false end
---------------------------------------------------------------- pictures on parts (Decal, Texture): the page draws the linked file on the part's face
X.assetRef = assetRef
X.FACES = { "Right", "Top", "Back", "Left", "Bottom", "Front" }
local PICDEF = { Texture = "", Transparency = 0, StudsPerTileU = 2, StudsPerTileV = 2, OffsetStudsU = 0, OffsetStudsV = 0, ZIndex = 1 }
X.syncPic = function(t)
  local d = D(t) if d.picQueued then return end d.picQueued = true
  delay(0, function()
    d.picQueued = nil local p = d.props local par = isInst(d.parent) and D(d.parent).part
    local face, a = tostring(p.Face or "Front"):match("%a+$"), par and inWorld(t) and assetRef(p.Texture) local f = 5
    for i, n in ipairs(X.FACES) do if n == face then f = i - 1 end end
    d.pic = d.pic or ("u" .. d.uid)
    out({ op = "decal", key = d.pic, pid = a and par.id or nil, a = a or nil, face = f, al = tonumber(p.Transparency) or 0, c = p.Color3 and cHex(p.Color3) or nil,
      tile = d.cls == "Texture" and { tonumber(p.StudsPerTileU) or 2, tonumber(p.StudsPerTileV) or 2, tonumber(p.OffsetStudsU) or 0, tonumber(p.OffsetStudsV) or 0 } or nil })
  end)
end
GET.Decal = function(t, d, k) if d.props[k] == nil then if k == "Face" then return "Front", true elseif k == "Color3" then return C(1, 1, 1), true elseif PICDEF[k] ~= nil then return PICDEF[k], true end end return nil, false end
SET.Decal = function(t, d, k, v) if PICDEF[k] ~= nil or k == "Face" or k == "Color3" then d.props[k] = v X.syncPic(t) return true end return false end
---------------------------------------------------------------- animations saved in the file (KeyframeSequence), played on the Eggo
local animData = {}
local function animFor(a)
  if not isInst(a) then return nil end
  local d = D(a)
  local x = animData[d.name] if x then return x end
  local id = tostring(d.props.AnimationId or "") if animData[id] then return animData[id] end
  if isInst(d.parent) and animData[D(d.parent).name] then return animData[D(d.parent).name] end
  return nil
end
local function loadAnim(pl, a)
  local data = animFor(a) local nm = isInst(a) and D(a).name or "Animation"
  if not data then warnOnce("anim:" .. nm, "Animation \"" .. nm .. "\" is not saved in this game's file, so it can't play. Save its KeyframeSequence inside the place (AnimSaves) and import again.") end
  local tr = { Name = nm, Animation = a, Looped = data and data.loop or false, Length = data and data.len or 0, IsPlaying = false, Speed = 1, WeightCurrent = 1, WeightTarget = 1, TimePosition = 0, Priority = "Action" }
  local stopped, ended, looped, playId = newSignal(), newSignal(), newSignal(), 0
  tr.Stopped = rsig(stopped) tr.Ended = rsig(ended) tr.DidLoop = rsig(looped) tr.KeyframeReached = rsig(newSignal())
  tr.GetMarkerReachedSignal = function() return rsig(newSignal()) end tr.GetTimeOfKeyframe = function() return 0 end
  tr.Play = function(self, fade, weight, speed)
    if speed then tr.Speed = tonumber(speed) or 1 end
    tr.IsPlaying = true playId = playId + 1 local myId = playId
    if data and pl.isLocal then out({ op = "anim", name = data.name, speed = tr.Speed, loop = tr.Looped }) elseif data and pl.rig then X.rigAnim(pl.rig, data.name, { speed = tr.Speed, loop = tr.Looped }) elseif data and pl.id and X.role == "host" then X.animate(pl, data.name, { speed = tr.Speed, loop = tr.Looped }) end
    if data and not tr.Looped then delay(data.len / math.max(0.05, tr.Speed), function() if playId == myId and tr.IsPlaying then tr.IsPlaying = false stopped:fire() ended:fire() end end) end
  end
  tr.Stop = function() if not tr.IsPlaying then return end tr.IsPlaying = false playId = playId + 1 if data and pl.isLocal then out({ op = "anim", name = data.name, stop = true }) elseif data and pl.rig then X.rigAnim(pl.rig, data.name, { stop = true }) elseif data and pl.id and X.role == "host" then X.animate(pl, data.name, { stop = true }) end stopped:fire() end
  tr.AdjustSpeed = function(_, s) tr.Speed = tonumber(s) or 1 end tr.AdjustWeight = function() end
  tr.Destroy = tr.Stop
  return tr
end
---------------------------------------------------------------- characters and players
local chars, plrs = {}, {}
local LIMBS = { HumanoidRootPart = 3, Torso = 3, Head = 5, ["Left Arm"] = 3, ["Right Arm"] = 3, ["Left Leg"] = 1, ["Right Leg"] = 1, UpperTorso = 3.4, LowerTorso = 2.6 }
local R15P = { UpperTorso = { 0, 3.4 }, LowerTorso = { 0, 2.4 }, RightUpperArm = { 1.5, 3.6 }, RightLowerArm = { 1.5, 2.9 }, RightHand = { 1.5, 2.2 },
  LeftUpperArm = { -1.5, 3.6 }, LeftLowerArm = { -1.5, 2.9 }, LeftHand = { -1.5, 2.2 }, RightUpperLeg = { 0.5, 1.6 }, RightLowerLeg = { 0.5, 0.9 }, RightFoot = { 0.5, 0.2 },
  LeftUpperLeg = { -0.5, 1.6 }, LeftLowerLeg = { -0.5, 0.9 }, LeftFoot = { -0.5, 0.2 } }
local LIMBX = { ["Left Arm"] = -1.5, ["Right Arm"] = 1.5, ["Left Leg"] = -0.5, ["Right Leg"] = 0.5 }
X.__limbCF = function(d) local p = d.pl.position return CFr(V(p.x + (d.offx or 0), p.y + (d.off or 3), p.z)) end
X.__setLimbCF = function(d, cf) d.pl:teleport(vec(cf.p.X, cf.p.Y - (d.off or 3), cf.p.Z)) end
local charOf
local function humanoidGet(t, d, k)
  local pl = d.pl
  if k == "Health" then return pl.health, true elseif k == "MaxHealth" then return d.maxHealth or 100, true
  elseif k == "WalkSpeed" then return d.speed or 16, true elseif k == "JumpPower" then return d.jump or 50, true elseif k == "JumpHeight" then return d.height or 7.2, true
  elseif k == "RootPart" then return M.FindFirstChild(charOf(pl), "HumanoidRootPart"), true
  elseif k == "DisplayName" then return pl.name, true elseif k == "RigType" then return "R6", true
  elseif k == "Sit" then return X.__seatOf(pl) ~= nil, true elseif k == "SeatPart" then return X.__seatOf(pl), true
  elseif k == "Jump" or k == "PlatformStand" then return false, true elseif k == "FloorMaterial" then return "Plastic", true elseif k == "MoveDirection" then return d.direction or V(0, 0, 0), true
  elseif k == "TakeDamage" then return function(_, n) n = tonumber(n) or 0 if n > 0 and not M.FindFirstChildOfClass(charOf(pl), "ForceField") then pl:damage(n) end end, true
  elseif k == "Died" then return rsig(pl.died), true
  elseif k == "HealthChanged" or k == "Running" or k == "Jumping" or k == "StateChanged" or k == "MoveToFinished" or k == "Touched" or k == "Seated" or k == "FreeFalling" or k == "Climbing" or k == "GettingUp" or k == "FallingDown" or k == "PlatformStanding" or k == "Ragdoll" or k == "Strafing" or k == "Swimming" or k == "StateEnabledChanged" or k == "AnimationPlayed" then return rsig(sig(t, k)), true
  elseif k == "LoadAnimation" then return function(_, a) return loadAnim(pl, a) end, true
  elseif k == "GetPlayingAnimationTracks" then return function() return {} end, true
  elseif k == "EquipTool" then return function(_, tool) if isInst(tool) then setParent(tool, charOf(pl)) end end, true
  elseif k == "UnequipTools" then return function() local c = charOf(pl) for _, x in ipairs(M.GetChildren(c)) do if D(x).cls == "Tool" then local bp = X.__backpack(pl) setParent(x, bp) end end end, true
  elseif k == "MoveTo" then return function(_, pos)
    local goal = toV(pos)
    if pl == me then out({ op = "player", id = pl.id, cmd = "moveTo", x = goal.X, z = goal.Z }) end
  end, true
  elseif k == "GetState" then return function() return pl.dead and "Dead" or d.state or "Running" end, true
  elseif k == "ChangeState" or k == "SetStateEnabled" or k == "AddAccessory" or k == "RemoveAccessories" or k == "BuildRigFromAttachments" or k == "ApplyDescription" then return function() end, true
  elseif k == "GetAccessories" then return function() return {} end, true
  end
  return nil, false
end
local function humanoidSet(t, d, k, v)
  local pl = d.pl
  if k == "Health" then v = tonumber(v) or 0 if v <= 0 then pl:kill() elseif v < pl.health then pl:damage(pl.health - v) elseif v > pl.health then pl:heal(v - pl.health) end fire(t, "HealthChanged", v) return true
  elseif k == "MaxHealth" then d.maxHealth = tonumber(v) or 100 return true
  elseif k == "WalkSpeed" then d.speed = tonumber(v) or 16 pl:setSpeed(d.speed) return true
  elseif k == "JumpPower" then d.jump = tonumber(v) or 50 pl:setJump(d.jump) return true
  elseif k == "JumpHeight" then d.height = math.max(0, tonumber(v) or 7.2) pl:setJump(math.sqrt(2 * (ws.Gravity or 196.2) * d.height)) return true
  elseif (k == "Sit" and v == false or k == "Jump" and v == true) and X.__seatOf(pl) and pl == me then out({ op = "sit", pid = 0 }) return true
  elseif k == "Jump" and v == true and pl == me then out({op="player",id=pl.id,cmd="jumpNow"}) return true
  elseif k == "Sit" or k == "Jump" or k == "PlatformStand" or k == "AutoRotate" or k == "DisplayDistanceType" or k == "NameDisplayDistance" or k == "HealthDisplayDistance" or k == "BreakJointsOnDeath" or k == "RequiresNeck" then d.props[k] = v return true
  end
  return false
end
GET.Humanoid = function(t, d, k)
  if d.pl then return humanoidGet(t, d, k) end
  if k == "MoveTo" then return function(_, p) X.walk(t, p) end, true
  elseif k == "Move" then return function(_, v) v = toV(v) local r = t.RootPart if r then X.walk(t, r.Position + v * 50) end end, true
  elseif k == "RootPart" then local m = d.parent return isInst(m) and (M.FindFirstChild(m, "HumanoidRootPart") or M.FindFirstChild(m, "Torso")) or nil, true
  elseif k == "WalkSpeed" then return d.props.WalkSpeed or 16, true elseif k == "JumpPower" then return d.props.JumpPower or 50, true
  elseif k == "GetState" then return function() return t.Health > 0 and "Running" or "Dead" end, true
  elseif k == "MoveToFinished" or k == "Running" or k == "Jumping" or k == "StateChanged" or k == "Touched" or k == "Seated" or k == "FreeFalling" or k == "Climbing" or k == "GettingUp" or k == "FallingDown" or k == "PlatformStanding" or k == "Ragdoll" or k == "Strafing" or k == "Swimming" or k == "StateEnabledChanged" or k == "AnimationPlayed" then return rsig(sig(t, k)), true
  elseif k == "ChangeState" or k == "SetStateEnabled" or k == "AddAccessory" or k == "ApplyDescription" then return function(_, s) if tostring(s):match("Jumping$") then X.hop(t) end end, true end
  if k == "Health" then return d.props.Health or 100, true
  elseif k == "MaxHealth" then return d.props.MaxHealth or 100, true
  elseif k == "TakeDamage" then return function(_, amount) if isInst(d.parent) and M.FindFirstChildOfClass(d.parent, "ForceField") then return end t.Health = t.Health - math.max(0, tonumber(amount) or 0) end, true
  elseif k == "Died" or k == "HealthChanged" then return rsig(sig(t,k)), true
  elseif k == "LoadAnimation" then return function(_, a) return loadAnim({ rig = t }, a) end, true end
  return nil, false
end
SET.Humanoid = function(t, d, k, v)
  if d.pl then return humanoidSet(t,d,k,v) end
  if k == "Health" then
    local old = t.Health
    d.props.Health = math.max(0, math.min(t.MaxHealth, tonumber(v) or 0))
    if old ~= t.Health then fire(t,"HealthChanged",t.Health) end
    if old > 0 and t.Health == 0 then fire(t,"Died") if X.sync and isInst(d.parent) and X.role ~= "client" then X.breakJoints(d.parent) end end
    return true
  elseif k == "Jump" then if v then X.hop(t) end return true
  elseif k == "WalkSpeed" then d.props.WalkSpeed = tonumber(v) or 16 if d.goal then X.walk(t, d.goal) end return true
  end
  return false
end
GET.Animator = function(t, d, k) if k == "LoadAnimation" then return function(_, a) local h = D(t).parent return loadAnim(isInst(h) and (D(h).pl or { rig = h }) or {}, a) end, true elseif k == "GetPlayingAnimationTracks" then return function() return {} end, true end return nil, false end
-- the joints a classic character has: scripts look for them, and move the arms through them
X.joints = function(c, pl)
    local d = D(c)
    local function limb(n) for _, k in ipairs(d.kids) do if D(k).name == n then return k end end end
    local up = { 0, 0, 1, 0, 1, 0, -1, 0, 0 } local dn = { 0, 0, -1, 0, 1, 0, 1, 0, 0 } local nk = { -1, 0, 0, 0, 0, 1, 0, 1, 0 }
    for _, j in ipairs({ { "Neck", "Torso", "Head", CFr(V(0, 1, 0), nk), CFr(V(0, -0.5, 0), nk) }, { "RootJoint", "HumanoidRootPart", "Torso", CFr(V(0, 0, 0), nk), CFr(V(0, 0, 0), nk) }, { "Right Shoulder", "Torso", "Right Arm", CFr(V(1, 0.5, 0), up), CFr(V(-0.5, 0.5, 0), up) }, { "Left Shoulder", "Torso", "Left Arm", CFr(V(-1, 0.5, 0), dn), CFr(V(0.5, 0.5, 0), dn) },
      { "Right Hip", "Torso", "Right Leg", CFr(V(1, -1, 0), up), CFr(V(0.5, 1, 0), up) }, { "Left Hip", "Torso", "Left Leg", CFr(V(-1, -1, 0), dn), CFr(V(-0.5, 1, 0), dn) } }) do
      local m = newInst("Motor6D", j[1], { Part0 = limb(j[2]), Part1 = limb(j[3]), C0 = j[4], C1 = j[5], MaxVelocity = 0.1, DesiredAngle = 0, CurrentAngle = 0 }) D(m).pl = pl setParent(m, limb(j[2]))
    end
  end
charOf = function(pl)
  local c = chars[pl] if c then return c end
  c = newInst("Model", pl.name) local d = D(c) d.pl = pl d.noClone = true
  chars[pl] = c
  local h = newInst("Humanoid", "Humanoid") D(h).pl = pl setParent(h, c)
  setParent(newInst("Animator", "Animator"), h)
  for nm, off in pairs(LIMBS) do if nm ~= "UpperTorso" and nm ~= "LowerTorso" then local l = newInst(nm == "HumanoidRootPart" and "Part" or "Part", nm) local ld = D(l) ld.pl = pl ld.off = off ld.offx = LIMBX[nm] ld.geo = { p = V(0, 0, 0), r = ID3, s = nm == "Torso" and V(2, 2, 1) or nm == "HumanoidRootPart" and V(2, 2, 1) or V(1, 2, 1), c = "#a3a2a5", alpha = nm == "HumanoidRootPart" and 0 or 1, collide = true, anchored = false } setParent(l, c) end end
  -- the R15 body part names too (many tools and scripts use UpperTorso, RightHand...): they follow the Eggo
  for nm, o in pairs(R15P) do local l = newInst("Part", nm) local ld = D(l) ld.pl = pl ld.off = o[2] ld.offx = o[1] ld.geo = { p = V(0, 0, 0), r = ID3, s = V(1, 0.7, 1), c = "#a3a2a5", alpha = 0, collide = false, anchored = false } setParent(l, c) end
  if X.sync then X.joints(c, pl) end
  setParent(c, ws)
  return c
end
X.__charOf = charOf
local function plrInst(pl)
  local w = plrs[pl] if w then return w end
  w = newInst("Player", pl.name) local d = D(w) d.plr = pl d.noClone = true plrs[pl] = w
  setParent(newInst("Backpack", "Backpack"), w) setParent(newInst("PlayerGui", "PlayerGui"), w) setParent(newInst("PlayerScripts", "PlayerScripts"), w)
  setParent(newInst("StarterGear", "StarterGear"), w)
  for _, k in ipairs(d.kids) do D(k).eng = true end
  setParent(w, PlayersI)
  return w
end
X.__backpack = function(pl) return M.FindFirstChild(plrInst(pl), "Backpack") end
local function uidOf(name) local h = 7.0 for i = 1, #name do h = (h * 31.0 + name:byte(i)) % 2147483647.0 end return math.floor(h) end
GET.BodyPosition = function(t, d, k)
  if k == "Position" or k == "position" then
    return d.props.Position or (d.parent and d.parent.Position) or V(0,0,0), true
  end
  return nil, false
end
SET.BodyPosition = function(t, d, k, v)
  if k ~= "Position" and k ~= "position" then return false end
  d.props.Position = toV(v)
  local parent = d.parent
  if parent and D(parent).geo and not parent.Anchored then parent.Position = d.props.Position end
  return true
end
-- the first way games saved data: player:SaveNumber("coins", 5)
X.pdata = { WaitForDataReady = function() return function() return true end end }
for n, zero in pairs({ Number = 0, String = "", Boolean = false, Instance = "" }) do
  local function st(t) return X.DSS:GetDataStore("PlayerData"), tostring(t.UserId) .. "/" .. n .. "/" end
  X.pdata["Load" .. n] = function(t) return function(_, k) if n == "Instance" then return nil end local s, a = st(t) local v = s:GetAsync(a .. tostring(k):sub(1, 40)) if v == nil then return zero end return v end end
  X.pdata["Save" .. n] = function(t) return function(_, k, v) if n == "Instance" then warnOnce("saveinst", "SaveInstance can't save objects in Eggverse. Numbers, text and booleans work.") return end local s, a = st(t) s:SetAsync(a .. tostring(k):sub(1, 40), v) end end
end
GET.Player = function(t, d, k)
  local pl = d.plr
  if k == "Move" then return function(_, direction, relative)
    local v = toV(direction)
    if pl == me then out({ op = "player", id = pl.id, cmd = "move", x = v.X, z = v.Z, relative = relative == true }) end
  end, true end
  if k == "UserId" or k == "userId" then return uidOf(pl.name), true elseif k == "DisplayName" then return pl.name, true elseif k == "AccountAge" then return 365, true elseif k == "MembershipType" then return "None", true
  elseif k == "Character" or k == "character" then return charOf(pl), true
  elseif k == "Team" then local nm = pl.team if not nm then return nil, true end return X.__teamInst(nm), true
  elseif k == "TeamColor" then local c = pl.teamColor return c and bcHex(c) or BC("White"), true
  elseif k == "Neutral" then return pl.team == nil, true
  elseif k == "CharacterAdded" or k == "CharacterRemoving" or k == "CharacterAppearanceLoaded" then return rsig(sig(t, k)), true
  elseif k == "Chatted" then return rsig(sig(t, "Chatted")), true
  elseif k == "Kick" then return function(_, why) if pl.isLocal then ui.announce(why and ("Kicked: " .. tostring(why)) or "You were removed from this game", 6) pl:kill() else X.tell(pl, "kick", why and tostring(why) or nil) end end, true
  elseif k == "LoadCharacter" then return function() if X.sync then if pl.isLocal then out({ op = "player", id = pl.id, cmd = "respawn" }) else X.tell(pl, "respawn") end else pl:heal(100) end end, true
  elseif k == "GetMouse" then return function() return X.__mouse end, true
  elseif k == "IsBestFriendsWith" then return function() return false end, true elseif X.pdata[k] then return X.pdata[k](t), true elseif k == "DataReady" then return true, true elseif k == "IsFriendsWith" then return function() return false end, true elseif k == "GetRankInGroup" then return function() return 0 end, true elseif k == "IsInGroup" then return function() return false end, true elseif k == "GetRoleInGroup" then return function() return "Guest" end, true
  elseif k == "HasAppearanceLoaded" then return function() return true end, true elseif k == "GetFriendsOnline" then return function() return {} end, true
  elseif k == "HealthDisplayDistance" or k == "NameDisplayDistance" or k == "CameraMaxZoomDistance" or k == "CameraMinZoomDistance" then return d.props[k] or 100, true
  elseif k == "GetJoinData" then return function() return { TeleportData = pl.isLocal and X.tdata or nil } end, true
  end
  return nil, false
end
SET.Player = function(t, d, k, v)
  if k == "Team" then if isInst(v) then pcall(function() teams.set(d.plr, D(v).name) end) end return true end
  if k == "TeamColor" then local h = type(v) == "table" and rawget(v, "__hex") for _, tm in ipairs(teams.list()) do if tm.color == h then pcall(function() teams.set(d.plr, tm.name) end) end end return true end
  return false
end
-- TweenService
R.TweenInfo = { new = function(t, style, dir, rep, rev, delay) return { Time = tonumber(t) or 1, EasingStyle = style, EasingDirection = dir, RepeatCount = tonumber(rep) or 0, Reverses = rev and true or false, DelayTime = tonumber(delay) or 0 } end }
local function lerpVal(a, b, k)
  if type(a) == "number" and type(b) == "number" then return a + (b - a) * k end
  if isV(a) and isV(b) then return V(a.X + (b.X - a.X) * k, a.Y + (b.Y - a.Y) * k, a.Z + (b.Z - a.Z) * k) end
  if getmetatable(a) == C3 and getmetatable(b) == C3 then return C(a.R + (b.R - a.R) * k, a.G + (b.G - a.G) * k, a.B + (b.B - a.B) * k) end
  if isCF(a) and isCF(b) then return a:Lerp(b, k) end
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
local pointerChanged, focused, blurred = newSignal(), newSignal(), newSignal()
local UIS = {
  GamepadConnected = rsig(newSignal()), GamepadDisconnected = rsig(newSignal()),
  GetConnectedGamepads = function() return {} end, GetGamepadConnected = function() return false end,
  WindowFocused = rsig(focused), WindowFocusReleased = rsig(blurred), InputChanged = rsig(pointerChanged), InputBegan = rsig(input.keyDown, function(k) return inp(k), false end), InputEnded = rsig(input.keyUp, function(k) return inp(k), false end),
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
X.Http = { JSONEncode = function(_, v) return jenc(v) end, JSONDecode = function(_, s) return jdec(tostring(s)) end,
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
X.DSS = { GetDataStore = function(_, n, scope) if X.saves then return X.store(tostring(n) .. (scope and ("." .. tostring(scope)) or "")) end return store(tostring(n) .. (scope and ("." .. tostring(scope)) or "")) end, GetGlobalDataStore = function() if X.saves then return X.store("global") end return store("global") end,
  GetOrderedDataStore = function(_, n, scope) if X.saves then return X.store("ordered." .. tostring(n) .. (scope and ("." .. tostring(scope)) or "")) end return store("ordered." .. tostring(n)) end }
-- everything in Eggverse is free: passes count as owned, purchases just say so
local function meP() return me and plrInst(me) or nil end
do
  local passDone, prodDone = newSignal(), newSignal()
  local function item(kind, id) return X.shop[kind .. tostring(id)] end
  local function prompt(kind, player, id)
    if not item(kind, id) then ui.toast(kind == "pass" and "You already have it" or "This is not for sale", kind == "pass" and "Passes without a price are free here" or "Its creator has not set a price in Studio") if kind == "pass" then passDone:fire(player, id, true) end return end
    if player == meP() then X.buy(kind, id) elseif isInst(player) and D(player).plr then X.tell(D(player).plr, "buy", kind, tostring(id)) end
  end
  local function owns(_, who, id) if not item("pass", id) then return true end if isInst(who) then who = who.UserId end for _, pl in ipairs(G.players.list()) do if uidOf(pl.name) == who then local p = X.passes[X.pidOf(pl)] return p ~= nil and p[tostring(id)] == true end end return false end
  X.Market = { UserOwnsGamePassAsync = owns, GamePassService = nil, PlayerHasPass = owns, PlayerOwnsAsset = owns, PlayerOwnsBundle = function() return true end,
    PromptPurchase = function(_, p, id) prompt("pass", p, id) end, PromptGamePassPurchase = function(_, p, id) prompt("pass", p, id) end, PromptProductPurchase = function(_, p, id) prompt("product", p, id) end,
    GetProductInfo = function(_, id) local it = item("product", id) or item("pass", id) return { Name = it and it.name or tostring(id), PriceInRobux = it and it.price or 0, IsForSale = it ~= nil, ProductId = id } end,
    PromptGamePassPurchaseFinished = rsig(passDone), PromptProductPurchaseFinished = rsig(prodDone), PromptPurchaseFinished = rsig(passDone) }
  X.shopEvent = function(m)
    if m.t == "pass" then X.passes[m.id] = X.passes[m.id] or {} for _, x in ipairs(m.passes or {}) do X.passes[m.id][tostring(x)] = true end
      if m.fresh then for _, pl in ipairs(G.players.list()) do if X.pidOf(pl) == m.id then passDone:fire(plrInst(pl), tonumber(m.fresh) or m.fresh, true) end end end return end
    local pl for _, q in ipairs(G.players.list()) do if X.pidOf(q) == m.id then pl = q end end if not pl then return end
    local pid = tonumber(m.product) or m.product
    spawnTask(function() -- the game gives what was bought; until it says so, the server asks again next time
      local fn, w = rawget(X.Market, "ProcessReceipt"), 0 while not fn and w < 10 do wait(0.5) w = w + 0.5 fn = rawget(X.Market, "ProcessReceipt") end
      if not fn then warnOnce("receipt", "A purchase is waiting: this game has no MarketplaceService.ProcessReceipt.") return end
      local ok, r = pcall(fn, { PlayerId = uidOf(pl.name), PlaceIdWherePurchased = 0, PurchaseId = tostring(m.rid), ProductId = pid, CurrencySpent = m.price, CurrencyType = "Crumbs" })
      if ok and tostring(r):match("PurchaseGranted$") then out({ op = "granted", rid = m.rid }) prodDone:fire(uidOf(pl.name), pid, true) elseif not ok then warn("ProcessReceipt: " .. tostring(r)) end
    end)
  end
end
X.Badges = { AwardBadge = function(_, uid, id) ui.toast("Badge earned!", tostring(id)) return true end, UserHasBadgeAsync = function() return false end, GetBadgeInfoAsync = function(_, id) return { Name = tostring(id), IsEnabled = true } end }
X.Badges.UserHasBadge = X.Badges.UserHasBadgeAsync
local Collection = {}
do
  local index, added, removed = {}, {}, {}
  function M.GetTags(o)
    local r = {}
    for name in pairs(D(o).tags or {}) do r[#r+1] = name end
    return r
  end
  function M.HasTag(o, name) return (D(o).tags or {})[name] == true end
  function M.AddTag(o, name)
    if type(name) ~= "string" or M.HasTag(o, name) then return end
    local d = D(o)
    d.tags = d.tags or {} d.tags[name] = true X.tagChanged(o, name)
    index[name] = index[name] or {} index[name][o] = true
    if added[name] then added[name]:fire(o) end
  end
  function M.RemoveTag(o, name)
    if not M.HasTag(o, name) then return end
    D(o).tags[name] = nil index[name][o] = nil X.tagChanged(o, name)
    if removed[name] then removed[name]:fire(o) end
  end
  function Collection:AddTag(o, name) M.AddTag(o, name) end
  function Collection:RemoveTag(o, name) M.RemoveTag(o, name) end
  function Collection:HasTag(o, name) return M.HasTag(o, name) end
  function Collection:GetTags(o) return M.GetTags(o) end
  function Collection:GetTagged(name)
    local r = {}
    for o in pairs(index[name] or {}) do if M.IsDescendantOf(o, gameI) then r[#r+1] = o end end
    return r
  end
  function Collection:GetAllTags()
    local r = {}
    for name, set in pairs(index) do if next(set) then r[#r+1] = name end end
    return r
  end
  function Collection:GetInstanceAddedSignal(name)
    added[name] = added[name] or newSignal() return rsig(added[name])
  end
  function Collection:GetInstanceRemovedSignal(name)
    removed[name] = removed[name] or newSignal() return rsig(removed[name])
  end
end
X.TextS = { FilterStringAsync = function(_, s) return { GetNonChatStringForBroadcastAsync = function() return s end, GetChatForUserAsync = function() return s end, GetNonChatStringForUserAsync = function() return s end } end, GetTextSize = function() return V2n(100, 20) end }
---------------------------------------------------------------- remotes and bindables (everyone runs the game's scripts, so "server" and "client" meet here)
GET.BaseRemoteEvent = function(t, d, k)
  if X.sync then local f = X.remote(t, d, k) if f then return f, true end end
  if k == "OnServerEvent" or k == "OnClientEvent" then return rsig(sig(t, k)), true
  elseif k == "FireServer" then return function(_, ...) fire(t, "OnServerEvent", meP(), ...) end, true
  elseif k == "FireClient" then return function(_, p, ...) if p == meP() then fire(t, "OnClientEvent", ...) end end, true
  elseif k == "FireAllClients" then return function(_, ...) fire(t, "OnClientEvent", ...) end, true
  end
  return nil, false
end
GET.BindableEvent = function(t, d, k) if k == "Event" then return rsig(sig(t, "Event")), true elseif k == "Fire" then return function(_, ...) fire(t, "Event", ...) end, true end return nil, false end
GET.RemoteFunction = function(t, d, k)
  if X.sync then local f = X.remote(t, d, k) if f then return f, true end end
  if k == "InvokeServer" then return function(_, ...) local f = d.props.OnServerInvoke local w = 0 while not f and w < 5 do wait(0.1) w = w + 0.1 f = d.props.OnServerInvoke end if not f then error("OnServerInvoke is not set on " .. d.name, 2) end return f(meP(), ...) end, true
  elseif k == "InvokeClient" then return function(_, p, ...) local f = d.props.OnClientInvoke if not f then error("OnClientInvoke is not set on " .. d.name, 2) end return f(...) end, true
  end
  return nil, false
end
GET.BindableFunction = function(t, d, k) if k == "Invoke" then return function(_, ...) local f = d.props.OnInvoke if not f then error("OnInvoke is not set on " .. d.name, 2) end return f(...) end, true end return nil, false end
---------------------------------------------------------------- messages, explosions, click detectors, proximity prompts
SET.Message = function(t, d, k, v) if k == "Text" then d.props.Text = tostring(v) if v ~= "" then if d.cls == "Hint" then ui.status(tostring(v)) else ui.announce(tostring(v), 5) end end return true end return false end
GET.Explosion = function(t, d, k) if k == "Hit" then return rsig(sig(t, "Hit")), true elseif k == "BlastRadius" then return d.props.BlastRadius or 4, true elseif k == "BlastPressure" then return d.props.BlastPressure or 500000, true elseif k == "DestroyJointRadiusPercent" then return d.props.DestroyJointRadiusPercent or 1, true end return nil, false end
local function explode(t)
  local d = D(t) local pos = toV(d.props.Position or V(0, 0, 0)) local rad = tonumber(d.props.BlastRadius) or 4
  out({ op = "boom", x = pos.X, y = pos.Y, z = pos.Z, r = rad })
  for _, pl in ipairs(G.players.list()) do
    local pp = pl.position local dist = (V(pp.x, pp.y + 3, pp.z) - pos).Magnitude
    if dist <= rad and (not X.sync or pl == me) then local c = charOf(pl) fire(t, "Hit", M.FindFirstChild(c, "Torso"), dist) if (tonumber(d.props.DestroyJointRadiusPercent) or 1) > 0 then pl:kill() end end
  end
  if X.sync then X.blast(pos, rad, tonumber(d.props.BlastPressure) or 500000) for _, p in pairs(byPid) do local g = D(p).geo if (g.p - pos).Magnitude <= rad then fire(t, "Hit", p, (g.p - pos).Magnitude) if (tonumber(d.props.DestroyJointRadiusPercent) or 1) > 0 then X.breakJoints(p) end end end end
  delay(1, function() if not d.destroyed then M.Destroy(t) end end)
end
GET.ClickDetector = function(t, d, k) if k == "MouseClick" or k == "RightMouseClick" or k == "MouseHoverEnter" or k == "MouseHoverLeave" then return rsig(sig(t, k)), true elseif k == "MaxActivationDistance" then return d.props.MaxActivationDistance or 32, true end return nil, false end
local function partAncestor(t) local p = D(t).parent local g = 0 while isInst(p) and g < 5 do if D(p).geo and D(p).part then return p end if D(p).cls == "Model" then return modelPrimary(p,D(p)) end
    if D(p).cls == "Attachment" then p = D(p).parent else return nil end g = g + 1 end return nil end
local function regPrompt(t)
  local d = D(t) local part = partAncestor(t)
  if part and D(part).part and not d.destroyed and d.props.Enabled ~= false then
    out({ op = "prompt", id = d.uid, pid = D(part).part.id, text = tostring(d.props.ActionText or "Interact"):sub(1, 40), obj = tostring(d.props.ObjectText or ""):sub(1, 40), key = tostring(d.props.KeyboardKeyCode or "E"):match("[%w_]+$"), dist = tonumber(d.props.MaxActivationDistance) or 10, hold = tonumber(d.props.HoldDuration) or 0 })
  else out({ op = "promptdel", id = d.uid }) end
end
GET.ProximityPrompt = function(t, d, k)
  if k == "Triggered" or k == "TriggerEnded" or k == "PromptShown" or k == "PromptHidden" or k == "PromptButtonHoldBegan" or k == "PromptButtonHoldEnded" then return rsig(sig(t, k)), true
  elseif k == "InputHoldBegin" or k == "InputHoldEnd" then return function() end, true
  elseif k == "Enabled" then return d.props.Enabled ~= false, true elseif k == "ActionText" then return d.props.ActionText or "Interact", true elseif k == "MaxActivationDistance" then return d.props.MaxActivationDistance or 10, true elseif k == "HoldDuration" then return d.props.HoldDuration or 0, true
  end
  return nil, false
end
SET.ProximityPrompt = function(t, d, k, v) d.props[k] = v if k == "Enabled" or k == "ActionText" or k == "ObjectText" or k == "MaxActivationDistance" or k == "KeyboardKeyCode" or k == "HoldDuration" then regPrompt(t) end return true end
---------------------------------------------------------------- meshes: what they do to the look of their part
do local MESHC = { SpecialMesh = 1, BlockMesh = 1, CylinderMesh = 1 }
X.MESHC = MESHC
X.meshDesc = function(p)
  local d = D(p) local m if d.cls == "MeshPart" then if d.geo and d.geo.mesh or tostring(d.props.MeshId or "") == "" then return nil end return { t = "FileMesh", id = tostring(d.props.MeshId), tex = d.props.TextureID and tostring(d.props.TextureID) or nil, fit = 1 } end
  for _, k in ipairs(d.kids) do if MESHC[D(k).cls] then m = D(k) break end end if not m then return nil end
  local q = m.props local function v(k, z) local x = q[k] x = x ~= nil and toV(x) or nil if x then return { x.X, x.Y, x.Z } end return { z, z, z } end
  local t = m.cls == "BlockMesh" and "Brick" or m.cls == "CylinderMesh" and "Vertical" or tostring(q.MeshType or "Head"):match("%w+$")
  if t == "FileMesh" and tostring(q.MeshId or "") == "" and not m.mk then return nil end
  local c if q.VertexColor ~= nil then local x = toV(q.VertexColor) c = cHex(C(x.X, x.Y, x.Z)) end
  return { t = t, id = q.MeshId and tostring(q.MeshId) or nil, tex = q.TextureId and tostring(q.TextureId) ~= "" and tostring(q.TextureId) or nil, sc = v("Scale", 1), of = v("Offset", 0), c = c, mk = m.mk, ms = m.ms }
end
-- the tool something is in, when someone holds it: its look changed
X.toolDirty = function(t)
  local g = 0 while isInst(t) and g < 40 do local d = D(t)
    if d.cls == "Tool" or d.cls == "HopperBin" then d.model = nil if not d.toolQ then d.toolQ = true delay(0, function() d.toolQ = nil X.showTool(t) end) end return end
    t = d.parent g = g + 1 end
end
X.syncMesh = function(p)
  if not isInst(p) then return end local d = D(p) if not d.geo or d.pl then return end if not d.part then X.toolDirty(p) return end if d.meshQ then return end d.meshQ = true
  delay(0, function() d.meshQ = nil if d.part and not d.destroyed then local md = X.meshDesc(p) if md or d.meshed then d.meshed = md ~= nil out({ op = "mesh", pid = d.part.id, md = md }) end end end)
end
local MDEF = { Scale = function() return V(1, 1, 1) end, Offset = function() return V(0, 0, 0) end, VertexColor = function() return V(1, 1, 1) end, MeshType = function() return "Head" end, MeshId = function() return "" end, TextureId = function() return "" end }
for c in pairs(MESHC) do
  GET[c] = function(t, d, k) if d.props[k] == nil and MDEF[k] then return MDEF[k](), true end return nil, false end
  SET[c] = function(t, d, k, v) if MDEF[k] then d.props[k] = v if k == "MeshId" then d.mk = nil end X.syncMesh(d.parent) return true end return false end
end
SET.MeshPart = function(t, d, k, v) if k == "MeshId" or k == "TextureID" then d.props[k] = v X.syncMesh(t) return true end return false end end
---------------------------------------------------------------- tools
local mouse
local function toolModel(t)
  local d = D(t) if d.model then return d.model end
  local h = M.FindFirstChild(t, "Handle") local list = {}
  if h and D(h).geo then
    local hg = D(h).geo local inv = CFr(hg.p, hg.r):Inverse()
    local all = { h } for _, x in ipairs(descendants(t)) do if x ~= h and D(x).geo then all[#all + 1] = x end end
    for i, x in ipairs(all) do if i > 40 then break end local g = D(x).geo local rel = inv * CFr(g.p, g.r)
      list[#list + 1] = { m = { rel.p.X, rel.p.Y, rel.p.Z, rel.r[1], rel.r[2], rel.r[3], rel.r[4], rel.r[5], rel.r[6], rel.r[7], rel.r[8], rel.r[9] }, s = { g.s.X, g.s.Y, g.s.Z }, c = g.c, shape = g.shape, mesh = g.mesh, alpha = g.alpha, md = X.meshDesc(x) }
      for _, k in ipairs(D(x).kids) do local kd = D(k) if kd.cls == "Decal" or kd.cls == "Texture" then local f = 5 for j, n in ipairs(X.FACES) do if n == (tostring(kd.props.Face or "Front"):match("%a+$")) then f = j - 1 end end local e = list[#list] e.pics = e.pics or {} e.pics[#e.pics + 1] = { a = tostring(kd.props.Texture or ""), f = f, al = tonumber(kd.props.Transparency) or 0 } end end end
  end
  d.model = list return list
end
local function gripOf(d) local g = d.props.Grip if not isCF(g) then g = CFr(V(0, 0, 0)) end return { g.p.X, g.p.Y, g.p.Z, g.r[1], g.r[2], g.r[3], g.r[4], g.r[5], g.r[6], g.r[7], g.r[8], g.r[9] } end
local gearQueued = false
local function sendGear()
  if gearQueued or not me then return end gearQueued = true
  spawnTask(function()
    gearQueued = false
    local list = {}
    local bp = X.__backpack(me)
    local held = nil
    for _, x in ipairs(M.GetChildren(charOf(me))) do if D(x).cls == "Tool" or D(x).cls == "HopperBin" then held = x end end
    for _, x in ipairs(M.GetChildren(bp)) do if D(x).cls == "Tool" or D(x).cls == "HopperBin" then list[#list + 1] = x end end
    if held then list[#list + 1] = held end
    table.sort(list, function(a,b) return D(a).uid < D(b).uid end)
    local o = {}
    for i, x in ipairs(list) do if i > 200 then break end local d = D(x) o[#o + 1] = { id = d.uid, name = d.name:sub(1, 24), tip = tostring(d.props.ToolTip or ""):sub(1, 60), node = d.node or d.gnode, model = toolModel(x), grip = gripOf(d), held = x == held, icon = X.assetRef(d.props.TextureId) } end
    out({ op = "gear", tools = o })
  end)
end
-- Legacy gear may look for the wearer's humanoid before it is equipped.
GET.Backpack = function(t, d, k)
  if k == "Humanoid" and me and t == X.__backpack(me) then return M.FindFirstChild(charOf(me), k), true end
  return nil, false
end
GET.BackpackItem = function(t, d, k)
  if k == "Selected" or k == "Deselected" or k == "Activated" or k == "Deactivated" or k == "Equipped" or k == "Unequipped" then return rsig(sig(t, k)), true
  elseif k == "Enabled" then return d.props.Enabled ~= false, true elseif k == "RequiresHandle" then return d.props.RequiresHandle ~= false, true elseif k == "CanBeDropped" then return d.props.CanBeDropped ~= false, true
  elseif k == "ManualActivationOnly" then return d.props.ManualActivationOnly == true, true
  elseif k == "Activate" then return function() fire(t, "Activated") end, true elseif k == "Deactivate" then return function() fire(t, "Deactivated") end, true
  elseif k == "Grip" then local g = d.props.Grip if not isCF(g) then g = CFr(V(0, 0, 0)) end return g, true
  elseif k == "GripPos" then local g = d.props.Grip return isCF(g) and g.p or V(0, 0, 0), true
  elseif k == "GripForward" then local g = d.props.Grip return isCF(g) and g.LookVector or V(0, 0, -1), true elseif k == "GripUp" then local g = d.props.Grip return isCF(g) and g.UpVector or V(0, 1, 0), true elseif k == "GripRight" then local g = d.props.Grip return isCF(g) and g.RightVector or V(1, 0, 0), true
  end
  return nil, false
end
X.showTool = function(t)
  local d = D(t) local c = d.parent if d.destroyed or not isInst(c) or not D(c).pl then return end
  local h = M.FindFirstChild(t, "Handle") out({ op = "gearnow", pl = rawget(D(c).pl, "__id"), id = d.uid, node = d.node or d.gnode, grip = gripOf(d), model = toolModel(t), handle = h and D(h).uid or nil })
end
-- GripPos, GripRight, GripUp and GripForward are the columns of Grip. Scripts set them one by one, so in between it may not be a turn
X.GV = { GripRight = 1, GripUp = 2, GripForward = 3 }
SET.BackpackItem = function(t, d, k, v)
  if k == "Grip" then d.props.Grip = v X.toolDirty(t) return true end
  if k == "GripPos" or X.GV[k] then
    if v == nil then return true end v = toV(v) local g = d.props.Grip if not isCF(g) then g = CFr(V(0, 0, 0)) end local p, m = g.p, {} for i = 1, 9 do m[i] = g.r[i] end
    if k == "GripPos" then p = v else local s, n = k == "GripForward" and -1 or 1, X.GV[k] m[n], m[n + 3], m[n + 6] = v.X * s, v.Y * s, v.Z * s end
    t.Grip = CFr(p, m) return true
  end
  return false
end
---------------------------------------------------------------- the camera and the mouse
mouse = setmetatable({}, { __index = function(t, k)
  if k == "move" then k = "Move" end
  local m = rawget(t, "__m")
  if k == "Hit" then return CFr(m.hit or V(0, 0, 0)) elseif k == "Target" then return m.target elseif k == "Origin" then return CFr(m.origin or V(0, 10, 0)) elseif k == "UnitRay" then local o = m.origin or V(0, 10, 0) return R.Ray.new(o, ((m.hit or V(0, 0, -1)) - o).Unit) end
  if k == "X" or k == "Y" then return 0 elseif k == "ViewSizeX" then return 1280 elseif k == "ViewSizeY" then return 720 elseif k == "Icon" then return m.icon or "" elseif k == "TargetFilter" then return m.filter end
  if k == "Button1Down" or k == "Button1Up" or k == "Button2Down" or k == "Button2Up" or k == "Move" or k == "Idle" or k == "WheelForward" or k == "WheelBackward" or k == "KeyDown" or k == "KeyUp" then m.s[k] = m.s[k] or newSignal() return rsig(m.s[k]) end
  return nil end, __newindex = function(t, k, v) local m = rawget(t, "__m") if k == "Icon" then m.icon = v elseif k == "TargetFilter" then m.filter = v end end })
rawset(mouse, "__m", { s = {} })
X.__mouse = mouse
local function mouseFire(k, ...) local m = rawget(mouse, "__m") if m.s[k] then m.s[k]:fire(...) end end
input.keyDown:connect(function(k) if #k == 1 then mouseFire("KeyDown", k:lower()) end end)
input.keyUp:connect(function(k) if #k == 1 then mouseFire("KeyUp", k:lower()) end end)
GET.Camera = function(t, d, k)
  if k == "CFrame" or k == "CoordinateFrame" then local p = me and me.position or vec(0, 0, 0) local at = V(p.x, p.y + 4, p.z) return CFr(at + V(0, 8, 14), lookR(at + V(0, 8, 14), at)), true
  elseif k == "Focus" then local p = me and me.position or vec(0, 0, 0) return CFr(V(p.x, p.y, p.z)), true
  elseif k == "FieldOfView" then return d.props.FieldOfView or 70, true elseif k == "ViewportSize" then return V2n(1280, 720), true
  elseif k == "WorldToScreenPoint" or k == "WorldToViewportPoint" then return function() return V(0, 0, 0), false end, true
  elseif k == "ScreenPointToRay" or k == "ViewportPointToRay" then return function() local cf = t.CFrame return R.Ray.new(cf.p, cf.LookVector) end, true
  elseif k == "CameraSubject" then return d.props.CameraSubject or (me and M.FindFirstChild(charOf(me), "Humanoid")), true elseif k == "CameraType" then return d.props.CameraType or "Custom", true
  end
  return nil, false
end
SET.Camera = function(t, d, k, v) d.props[k] = v return true end
---------------------------------------------------------------- workspace queries
local function partsNear(test) local r = {} for _, p in ipairs(world.parts()) do local i = byPid[p.id] if i and test(p) then r[#r + 1] = i end end return r end
local function aabb(p) local c, s = p.position, p.size return c.x - s.x / 2, c.y - s.y / 2, c.z - s.z / 2, c.x + s.x / 2, c.y + s.y / 2, c.z + s.z / 2 end
local function raycast(o, dvec, params)
  o, dvec = toV(o), toV(dvec) local best, bp, bn = nil, nil, nil local L = dvec.Magnitude if L == 0 then return nil end
  local skip, only = {}, nil
  if params and params.FilterDescendantsInstances then
    local set = {} for _, x in ipairs(params.FilterDescendantsInstances) do if isInst(x) then set[x] = true for _, y in ipairs(descendants(x)) do set[y] = true end end end
    if tostring(params.FilterType) == "Include" or tostring(params.FilterType) == "Whitelist" then only = set else skip = set end
  end
  for _, p in ipairs(world.parts()) do
    local inst = byPid[p.id]
    if p.collide and (not inst or not skip[inst]) and (not only or (inst and only[inst])) then
      local lx, ly, lz, hx, hy, hz = aabb(p) local t0, t1, ax, sg = 0, 1, 0, 0
      local O, Dd, lo, hi = { o.X, o.Y, o.Z }, { dvec.X, dvec.Y, dvec.Z }, { lx, ly, lz }, { hx, hy, hz }
      local miss = false
      for i = 1, 3 do
        if math.abs(Dd[i]) < 1e-9 then if O[i] < lo[i] or O[i] > hi[i] then miss = true break end
        else local a, b, sn = (lo[i] - O[i]) / Dd[i], (hi[i] - O[i]) / Dd[i], -1 if a > b then a, b, sn = b, a, 1 end if a > t0 then t0, ax, sg = a, i, sn end if b < t1 then t1 = b end if t0 > t1 then miss = true break end end
      end
      if not miss and ax > 0 and (not best or t0 < best) then best, bp = t0, p local n = { 0, 0, 0 } n[ax] = sg bn = V(n[1], n[2], n[3]) end
    end
  end
  if not best then return nil end
  return { Instance = byPid[bp.id], Position = o + dvec * best, Normal = bn, Distance = L * best, Material = "Plastic" }
end
GET.Workspace = function(t, d, k)
  if k == "Gravity" then return d.props.Gravity or 196.2, true elseif k == "FilteringEnabled" then return true, true elseif k == "StreamingEnabled" then return false, true
  elseif k == "DistributedGameTime" then return time(), true elseif k == "GetServerTimeNow" then return function() return time() end, true
  elseif k == "CurrentCamera" then return M.FindFirstChild(t, "Camera"), true
  elseif k == "Raycast" then return function(_, o, dir, params) return raycast(o, dir, params) end, true
  elseif k == "FindPartOnRay" or k == "FindPartOnRayWithIgnoreList" or k == "FindPartOnRayWithWhitelist" then return function(_, ray, list)
      local params = list and { FilterDescendantsInstances = type(list) == "table" and (isInst(list) and { list } or list) or {}, FilterType = k == "FindPartOnRayWithWhitelist" and "Include" or "Exclude" } or nil
      local r = raycast(ray.Origin, ray.Direction, params) if r then return r.Instance, r.Position, r.Normal, r.Material end return nil, ray.Origin + ray.Direction, V(0, 1, 0), "Air" end, true
  elseif k == "GetPartBoundsInRadius" then return function(_, pos, rad) pos = toV(pos) return partsNear(function(p) local lx, ly, lz, hx, hy, hz = aabb(p) local cx, cy, cz = math.max(lx, math.min(hx, pos.X)), math.max(ly, math.min(hy, pos.Y)), math.max(lz, math.min(hz, pos.Z)) return (V(cx, cy, cz) - pos).Magnitude <= rad end) end, true
  elseif k == "GetPartBoundsInBox" or k == "FindPartsInRegion3" or k == "FindPartsInRegion3WithIgnoreList" or k == "GetPartsInPart" then return function(_, a, b)
      local lo, hi
      if isInst(a) then local g = D(a).geo lo, hi = g.p - g.s / 2, g.p + g.s / 2 elseif type(a) == "table" and a.__lo then lo, hi = a.__lo, a.__hi else local c, s = toV(a), toV(b) lo, hi = c - s / 2, c + s / 2 end
      return partsNear(function(p) local lx, ly, lz, hx, hy, hz = aabb(p) return lx <= hi.X and hx >= lo.X and ly <= hi.Y and hy >= lo.Y and lz <= hi.Z and hz >= lo.Z end) end, true
  elseif k == "ArePartsTouchingOthers" then return function() return false end, true
  elseif k == "MakeJoints" then return function() X.makeJoints(t) end, true elseif k == "BreakJoints" then return function() X.breakJoints(t) end, true
  elseif k == "SetInsertPoint" then return function() end, true
  end
  return nil, false
end
SET.Workspace = function(t, d, k, v) if k == "Gravity" then d.props.Gravity = math.max(0,math.min(1000,tonumber(v) or 196.2)) X.nativeGravity = true out({op="gravity",value=d.props.Gravity}) return true end return false end
---------------------------------------------------------------- Lighting: the time of day picks the sky
local function skyFor(h) sky((h < 6 or h > 18.5) and "night" or (h < 8 or h > 17) and "warm" or "day") end
GET.Lighting = function(t, d, k)
  if k == "ClockTime" then return d.props.ClockTime or 14, true elseif k == "TimeOfDay" then local h = d.props.ClockTime or 14 return string.format("%02d:%02d:00", math.floor(h), math.floor((h % 1) * 60)), true
  elseif k == "GetMinutesAfterMidnight" then return function() return (d.props.ClockTime or 14) * 60 end, true
  elseif k == "SetMinutesAfterMidnight" then return function(_, m) d.props.ClockTime = ((tonumber(m) or 840) / 60) % 24 skyFor(d.props.ClockTime) end, true
  elseif k == "GetSunDirection" or k == "GetMoonDirection" then return function() return V(0, 1, 0) end, true
  end
  return nil, false
end
SET.Lighting = function(t, d, k, v)
  if k == "ClockTime" then d.props.ClockTime = (tonumber(v) or 14) % 24 skyFor(d.props.ClockTime) return true
  elseif k == "TimeOfDay" then local h, mi = tostring(v):match("^(%d+):?(%d*)") d.props.ClockTime = ((tonumber(h) or 14) + (tonumber(mi) or 0) / 60) % 24 skyFor(d.props.ClockTime) return true end
  return false
end
---------------------------------------------------------------- Teams
local TeamsI
X.__teamInst = function(nm) local t = M.FindFirstChild(TeamsI, nm) if t then return t end t = newInst("Team", nm) setParent(t, TeamsI) return t end
GET.Teams = function(t, d, k) if k == "GetTeams" then return function() return M.GetChildren(t) end, true end return nil, false end
GET.Team = function(t, d, k)
  if k == "GetPlayers" then return function() local r = {} for _, pl in ipairs(G.players.list()) do if pl.team == d.name then r[#r + 1] = plrInst(pl) end end return r end, true
  elseif k == "TeamColor" then local c = "#a3a2a5" for _, x in ipairs(teams.list()) do if x.name == d.name then c = x.color end end return bcHex(c), true
  elseif k == "AutoAssignable" then return d.props.AutoAssignable ~= false, true elseif k == "PlayerAdded" or k == "PlayerRemoved" then return rsig(sig(t, k)), true
  end
  return nil, false
end
---------------------------------------------------------------- Players
GET.Players = function(t, d, k)
  if k == "players" then k = "GetPlayers" end
  if k == "LocalPlayer" then if X.side() == "s" then return nil, true end return me and plrInst(me) or nil, true
  elseif k == "GetPlayers" or k == "getPlayers" then return function() local r = {} for _, pl in ipairs(G.players.list()) do r[#r + 1] = plrInst(pl) end return r end, true
  elseif k == "PlayerSpawned" then return rsig(sig(t, k)), true
  elseif k == "PlayerAdded" then return rsig(G.players.added, plrInst), true elseif k == "PlayerRemoving" then return rsig(G.players.removed, plrInst), true
  elseif k == "GetPlayerFromCharacter" or k == "playerFromCharacter" then return function(_, c) if isInst(c) and D(c).pl then return plrInst(D(c).pl) end return nil end, true
  elseif k == "GetPlayerByUserId" then return function(_, id) for _, pl in ipairs(G.players.list()) do if uidOf(pl.name) == id then return plrInst(pl) end end return nil end, true
  elseif k == "MaxPlayers" then return 12, true elseif k == "CharacterAutoLoads" or k == "RespawnTime" then return d.props[k] or (k == "RespawnTime" and 3 or true), true
  elseif k == "GetUserIdFromNameAsync" then return function(_, n) return uidOf(tostring(n)) end, true elseif k == "GetNameFromUserIdAsync" then return function(_, id) for _, pl in ipairs(G.players.list()) do if uidOf(pl.name) == id then return pl.name end end return "Player" end, true
  elseif k == "GetUserThumbnailAsync" then return function() return "", true end, true elseif k == "GetHumanoidDescriptionFromUserId" then return function() return newInst("HumanoidDescription") end, true
  elseif k == "CreateHumanoidModelFromDescription" then return function() return newInst("Model", "Character") end, true
  end
  local pl = G.players.find(k) if pl then return plrInst(pl), true end
  return nil, false
end
---------------------------------------------------------------- StarterGui and other services
GET.StarterGui = function(t, d, k) if k == "SetCore" or k == "SetCoreGuiEnabled" then return function() end, true elseif k == "GetCore" then return function() return nil end, true elseif k == "GetCoreGuiEnabled" then return function() return true end, true end return nil, false end
local RunS RunS = { Heartbeat = rsig(heartbeat), Stepped = rsig(heartbeat, function(dt) return time(), dt end), RenderStepped = rsig(heartbeat), PreSimulation = rsig(heartbeat), PostSimulation = rsig(heartbeat), PreRender = rsig(heartbeat),
  IsServer = function() return X.side() ~= "c" end, IsClient = function() return not X.sync or X.side() == "c" end, IsStudio = function() return false end, IsRunning = function() return true end, IsRunMode = function() return true end,
  BindToRenderStep = function(_, name, prio, fn) local c = heartbeat:connect(fn) RunS.__b = RunS.__b or {} RunS.__b[name] = c end,
  UnbindFromRenderStep = function(_, name) local c = RunS.__b and RunS.__b[name] if c then c.disconnect() RunS.__b[name] = nil end end }
X.Debris = { AddItem = function(_, o, t) delay(tonumber(t) or 10, function() if o and o.Destroy then pcall(function() o:Destroy() end) end end) end, addItem = function(_, o, t) delay(tonumber(t) or 10, function() if o and o.Destroy then pcall(function() o:Destroy() end) end end) end }
local function stub(name) return setmetatable({}, { __index = function(_, k) if k == "Name" or k == "ClassName" then return name end warnOnce("svc:" .. name, name .. " is not in Eggverse yet: its calls do nothing.") return function() return nil end end }) end
do
  local function go(_, place, who, a, b)
    local list = isInst(who) and { who } or type(who) == "table" and who or { meP() }
    local data = type(a) == "table" and rawget(a, "__tdata") or (type(a) == "table" and a) or (type(b) == "table" and b) or nil data = data and jsonOut(data) or nil
    for _, p in ipairs(list) do if p == meP() then X.go(place, data) elseif isInst(p) and D(p).plr then X.tell(D(p).plr, "go", tostring(place), data) end end
  end
  X.Teleport = { Teleport = function(s, place, who, data) go(s, place, who, data) end, TeleportAsync = go, TeleportPartyAsync = go, TeleportToPlaceInstance = function(s, place, _, who) go(s, place, who) end,
    GetLocalPlayerTeleportData = function() return X.tdata end, SetTeleportGui = function() end, LocalPlayerArrivedFromTeleport = rsig(newSignal()), TeleportInitFailed = rsig(newSignal()) }
end
R.TeleportOptions = { new = function() local o = {} o.SetTeleportData = function(self, d) self.__tdata = d end o.GetTeleportData = function(self) return self.__tdata end return o end }
X.Path = { CreatePath = function(_, agent) local p = { Status = "NoPath" } local pts, ag = {}, type(agent) == "table" and agent or {}
    p.ComputeAsync = function(_, x, y) x, y = toV(x), toV(y)
      if not X.sync then pts = { { Position = x, Action = "Walk" }, { Position = y, Action = "Walk" } } p.Status = "Success" return end
      X.pathN = (X.pathN or 0) + 1 local id, s = X.pathN, newSignal() X.paths = X.paths or {} X.paths[id] = s
      out({ op = "path", rid = id, a = { x.X, x.Y, x.Z }, b = { y.X, y.Y, y.Z }, o = { r = tonumber(ag.AgentRadius) or 2, h = tonumber(ag.AgentHeight) or 5, jump = ag.AgentCanJump ~= false } })
      local ok, l = s:wait() pts = {} for i, q in ipairs(l or {}) do pts[i] = { Position = V(q[1], q[2], q[3]), Action = q[4], Label = "" } end p.Status = ok and "Success" or "NoPath" end
    p.GetWaypoints = function() local r = {} for i, q in ipairs(pts) do r[i] = q end return r end p.CheckOcclusionAsync = function() return -1 end p.Blocked = rsig(newSignal()) p.Destroy = function() end return p end }
X.Insert = { LoadAsset = function() error("Eggverse can't load things from Roblox. Put the model in your place and import the file.", 2) end }
X.Physics = { RegisterCollisionGroup = function() end, CollisionGroupSetCollidable = function() end, SetPartCollisionGroup = function() end, CreateCollisionGroup = function() end, GetCollisionGroupName = function() return "Default" end, IsCollisionGroupRegistered = function() return true end }
X.PPS = { PromptTriggered = rsig(newSignal()), PromptShown = rsig(newSignal()), PromptHidden = rsig(newSignal()) }
X.Policy = { GetPolicyInfoForPlayerAsync = function() return { AreAdsAllowed = false, ArePaidRandomItemsRestricted = true, AllowedExternalLinkReferences = {}, IsPaidItemTradingAllowed = false } end }
local tableServices = {
  ContentProvider = {
    RequestQueueSize = 0,
    Preload = function() end,
    PreloadAsync = function(_, items, callback)
      for _, item in ipairs(items) do
        if type(item) == "string" or type(item) == "number" then
          if callback then callback(tostring(item), X.assetRef(item) and "Success" or "Failure") end
        end
      end
    end
  }, RunService = RunS, Debris = X.Debris, TweenService = TweenS, UserInputService = UIS, ContextActionService = CAS, HttpService = X.Http, DataStoreService = X.DSS,
  MarketplaceService = X.Market, BadgeService = X.Badges, CollectionService = Collection, TextService = X.TextS, TeleportService = X.Teleport, PathfindingService = X.Path, InsertService = X.Insert,
  PhysicsService = X.Physics, ProximityPromptService = X.PPS, PolicyService = X.Policy, GuiService = { MenuOpened = rsig(newSignal()), MenuClosed = rsig(newSignal()), IsTenFootInterface = function() return false end, GetGuiInset = function() return V2n(0, 36), V2n(0, 0) end } }
local svcCls = { "Workspace", "Players", "Lighting", "ReplicatedStorage", "ReplicatedFirst", "ServerScriptService", "ServerStorage", "StarterPack", "StarterGui", "StarterPlayer", "SoundService", "Teams", "Chat", "TextChatService", "MaterialService" }
gameI = newInst("DataModel", "Game")
do
  local balances = {}
  tableServices.PointsService = {
    GetGamePointBalance = function(_, id) return balances[id] or 0 end,
    AwardPoints = function(_, id, amount)
      amount = math.floor(tonumber(amount) or 0)
      balances[id] = (balances[id] or 0) + amount
      return id, amount, balances[id], balances[id]
    end
  }
end
local svc = {}
for _, c in ipairs(svcCls) do local s = newInst(c, c) D(s).noDestroy = true D(s).locked = true D(s).noClone = true svc[c] = s D(s).parent = gameI table.insert(D(gameI).kids, s) end
D(gameI).noDestroy = true
ws, PlayersI, TeamsI = svc.Workspace, svc.Players, svc.Teams
for _, c in ipairs({ "StarterPlayerScripts", "StarterCharacterScripts" }) do local s = newInst(c, c) D(s).parent = svc.StarterPlayer table.insert(D(svc.StarterPlayer).kids, s) svc[c] = s end
do local cam = newInst("Camera", "Camera") D(cam).parent = ws table.insert(D(ws).kids, cam) local ter = newInst("Terrain", "Terrain") D(ter).noDestroy = true D(ter).parent = ws table.insert(D(ws).kids, ter) end
GET.Terrain = function(t, d, k)
  if k == "GetCell" then return function() return "Empty", "Solid", "NegZ" end, true elseif k == "GetWaterCell" then return function() return false end, true elseif k == "CountCells" then return function() return 0 end, true
  elseif k == "WorldToCell" or k == "WorldToCellPreferSolid" or k == "WorldToCellPreferEmpty" then return function(_, v) v = toV(v) return V(math.floor(v.X / 4), math.floor(v.Y / 4), math.floor(v.Z / 4)) end, true
  elseif k == "CellCenterToWorld" then return function(_, x, y, z) return V(x * 4 + 2, y * 4 + 2, z * 4 + 2) end, true elseif k == "CellCornerToWorld" then return function(_, x, y, z) return V(x * 4, y * 4, z * 4) end, true
  elseif type(k) == "string" and (k:match("^Fill") or k:match("^Set") or k:match("^Autowedge") or k == "Clear" or k == "ReplaceMaterial" or k == "WriteVoxels") then return function() warnOnce("terrain", "Scripts can't change the terrain in Eggverse yet. The terrain of the place itself works.") end, true end
  return nil, false
end
-- a rocket: pushes its part to the target until it gets there
GET.RocketPropulsion = function(t, d, k)
  if k == "Fire" then return function() if d.fired then return end d.fired = true spawnTask(function()
    while d.fired and isInst(d.parent) and D(d.parent).part do local p, q = d.props, d.props.Target local w = d.parent.Position local to = (isInst(q) and D(q).geo and q.Position or w) + (p.TargetOffset or V(0, 0, 0)) local l = (to - w).Magnitude
      if isInst(q) and l < (tonumber(p.TargetRadius) or 4) then d.fired = nil fire(t, "ReachedTarget") break end if l > 0.1 then d.parent.Velocity = (to - w).Unit * (tonumber(p.MaxSpeed) or 30) end R.wait(0.1) end end) end, true
  elseif k == "Abort" then return function() d.fired = nil end, true elseif k == "ReachedTarget" then return rsig(sig(t, k)), true end
  return nil, false
end
-- Classic paired Flag / FlagStand models. Scoring is local to this simulation.
do
  local held = {}
  function X.returnFlag(pl)
    local flag = held[pl]
    if not flag then return end
    flag.handle.Transparency = flag.alpha
    held[pl] = nil
  end
  function X.bindFlag(stand)
    local d = D(stand)
    local flag = d.parent and M.FindFirstChildOfClass(d.parent, "Flag")
    local handle = flag and M.FindFirstChild(flag, "Handle")
    if not handle or not D(handle).geo or not d.part then return end
    local color = D(handle).geo.c
    d.part.touched:connect(function(pl)
      if pl ~= me or not pl.teamColor then return end
      if pl.teamColor == color then
        if held[pl] and held[pl].color ~= color then
          X.returnFlag(pl)
          fire(stand, "FlagCaptured", plrInst(pl))
          ui.toast("Flag captured!")
        end
      elseif not held[pl] then
        held[pl] = {handle = handle, alpha = handle.Transparency, color = color}
        handle.Transparency = 1
        ui.toast("Flag taken", "Return to your team's stand")
      end
    end)
  end
end
GET.Chat = function(t, d, k)
  if k == "Chat" then return function(_, part, message)
    local speaker = isInst(part) and D(part).parent
    ui.toast(speaker and D(speaker).name or "Chat", tostring(message))
  end, true end
  return nil, false
end
GET.FlagStand = function(t, d, k)
  if k == "FlagCaptured" then return rsig(sig(t, k)), true end
  return nil, false
end
GET.ReplicatedFirst = function(t, d, k)
  if k == "RemoveDefaultLoadingScreen" then return function() d.removed = true end, true end
  if k == "IsDefaultLoadingGuiRemoved" then return function() return d.removed == true end, true end
  return nil, false
end
GET.DataModel = function(t, d, k)
  if k == "GetService" or k == "FindService" or k == "service" then return function(_, n)
      n = tostring(n) local s = svc[n] or tableServices[n] if s then return s end
      return stub(n) end, true
  elseif k == "Workspace" or k == "workspace" then return ws, true elseif k == "heartbeat" then return G.game.heartbeat, true
  elseif k == "PlaceId" or k == "GameId" or k == "CreatorId" or k == "PrivateServerId" or k == "PrivateServerOwnerId" then return k == "PrivateServerId" and "" or 0, true
  elseif k == "JobId" then return "eggverse", true elseif k == "PlaceVersion" then return 1, true elseif k == "CreatorType" then return "User", true
  elseif k == "IsLoaded" then return function() return true end, true elseif k == "Loaded" or k == "Close" then return rsig(newSignal()), true
  elseif k == "BindToClose" then return function(_, f) if type(f) == "function" then X.closers = X.closers or {} table.insert(X.closers, f) end end, true
  elseif k == "BindToClose" or k == "Shutdown" or k == "SetPlaceId" then return function() end, true
  elseif k == "GetObjects" or k == "HttpGet" or k == "HttpGetAsync" or k == "HttpPost" then return function() error("Eggverse can't load things from the internet or from Roblox", 2) end, true
  end
  local s = tableServices[k] if s then return s, true end
  return nil, false
end
R.game = gameI R.Game = gameI R.workspace = ws R.Workspace = ws
---------------------------------------------------------------- Instance.new and Clone
local function cpGeo(g) if not g then return nil end return { p = g.p, r = g.r, s = g.s, c = g.c, alpha = g.alpha, collide = g.collide, shape = g.shape, mesh = g.mesh, climb = g.climb, anchored = g.anchored, smooth = g.smooth, sf = g.sf } end
cloneOne = function(t)
  local d = D(t) local props = {} for k, v in pairs(d.props) do props[k] = v end
  local c = newInst(d.cls, d.name, props) local cd = D(c)
  cd.geo = cpGeo(d.geo) cd.rc = d.rc cd.node = nil cd.gnode = d.gnode or d.node cd.sn = d.sn cd.mk, cd.ms = d.mk, d.ms
  for name in pairs(d.tags or {}) do M.AddTag(c, name) end
  if d.attr then cd.attr = {} for k, v in pairs(d.attr) do cd.attr[k] = v end end
  if srcOf[t] then srcOf[c] = srcOf[t] end
  return c
end
local NOPE = { Players = 1, Workspace = 1, DataModel = 1, Player = 1 }
R.Instance = { new = function(cls, parent)
  cls = tostring(cls)
  if NOPE[cls] then error("Instance.new(\"" .. cls .. "\") can't be made", 2) end
  local t = newInst(cls, cls)
  if PART_CLS[cls] then D(t).geo = newGeo(cls) end
  if parent ~= nil then setParent(t, parent) end
  return t
end, fromExisting = function(x) return cloneOne(x) end }
---------------------------------------------------------------- what happens when something moves in the tree
local function inPlay(t) local p, g = t, 0 while p and g < 300 do if p == ws then return true end if not isInst(p) then return false end local pd = D(p) if pd.cls == "Tool" or pd.cls == "HopperBin" or pd.pl then return false end p = pd.parent g = g + 1 end return false end
local function myChar() return me and charOf(me) end
table.insert(hooks.reparent, function(t, old, new)
  local d = D(t)
  if X.inViewport and (d.geo or d.cls == "Model") and not inWorld(t) then X.inViewport(t) end
  -- parts are in the world only while they are in Workspace (not held in a tool or worn by a character)
  local live = new ~= nil and inPlay(t)
  local list = descendants(t, { t })
  for _, x in ipairs(list) do local xd = D(x)
    if xd.geo and not xd.pl then if live then placeWorld(x) else unplace(x) end end
    if xd.cls == "ProximityPrompt" then regPrompt(x) end
    if xd.cls == "Decal" or xd.cls == "Texture" then X.syncPic(x) if not live then X.toolDirty(x) end end
    if X.MESHC[xd.cls] then X.syncMesh(xd.parent) if x == t and isInst(old) then X.syncMesh(old) end elseif xd.cls == "MeshPart" then X.syncMesh(x) end
    if xd.cls == "Sound" and not live and xd.playing and xd.props.Looped then x:Stop() end
  end
  -- tools: in my character = in my hand
  if d.cls == "Tool" or d.cls == "HopperBin" then
    local mc = myChar()
    if mc and old == mc and new ~= mc then fire(t, "Unequipped") if d.cls == "HopperBin" then fire(t, "Deselected") end out({ op = "held" }) end
    if mc and new == mc and old ~= mc then
      for _, x in ipairs(M.GetChildren(mc)) do if x ~= t and (D(x).cls == "Tool" or D(x).cls == "HopperBin") then setParent(x, X.__backpack(me)) end end
      local h = M.FindFirstChild(t, "Handle") if X.role == "client" and not X.applying then X.toHost({ o = "eq", i = d.nid }) end out({ op = "held", id = d.uid, node = d.node or d.gnode, grip = gripOf(d), model = toolModel(t), handle = h and D(h).uid or nil }) fire(t, "Equipped", mouse) if d.cls == "HopperBin" then fire(t, "Selected", mouse) end
    end
    if X.role == "client" and not X.applying and mc and old == mc and new ~= mc then X.toHost({ o = "eq" }) end
    if X.role == "host" then local a, b = isInst(old) and D(old).pl, isInst(new) and D(new).pl if a and a ~= me and D(old).cls == "Model" then X.fireS(t, "Unequipped") end if b and b ~= me and D(new).cls == "Model" then X.fireS(t, "Equipped", mouse) end end
    if me then local bp = X.__backpack(me) if old == bp or new == bp or old == mc or new == mc then sendGear() end end
  end
  -- the classic sword swing: a StringValue "toolanim" put in the tool you hold
  if d.cls == "StringValue" and d.name == "toolanim" and isInst(new) and D(new).cls == "Tool" and D(new).parent == myChar() then
    delay(0, function() out({ op = "toolanim", v = tostring(d.props.Value or "Slash") }) end)
  end
  if isA(d.cls, "ValueBase") then pushStat(t) end
  if d.name == "leaderstats" and isInst(new) and D(new).plr then for _, v in ipairs(d.kids) do pushStat(v) end end
  if d.cls == "Explosion" and live then explode(t) end
  if (d.cls == "Hint" or d.cls == "Message") and new == nil then if d.cls == "Hint" then ui.status("") end end
  if (d.cls == "Message" or d.cls == "Hint") and new ~= nil and d.props.Text and d.props.Text ~= "" then if d.cls == "Hint" then ui.status(d.props.Text) else ui.announce(d.props.Text, 5) end end
  if new ~= nil then startReady(t, list) end
end)
X.__watchTouch = function(t) local d = D(t) if not d.part then return end d.part.touched:connect(function(pl) fire(t, "Touched", M.FindFirstChild(charOf(pl), "Left Leg")) end) end
--@SYNC
---------------------------------------------------------------- start: build the game's objects from the Nest
scriptEnvMT = { __index = function(_, k) local v = R[k] if v ~= nil then return v end return G[k] end }
local function placedPart(pd) return proxy(pd) end
rbxHooks.player = function(pd)
  local pl = pp(pd)
  plrInst(pl) charOf(pl)
  if pd.isMe then me = pl end
  X.joined(pl)
  delay(0.2, function() if plrs[pl] then fire(plrs[pl], "CharacterAdded", charOf(pl)) fire(PlayersI, "PlayerSpawned", plrs[pl]) fire(plrs[pl], "CharacterAppearanceLoaded", charOf(pl)) end end)
end
rbxHooks.motion = function(pd, oldHealth, sample)
  if sample.dead or pd.health <= 0 then X.returnFlag(pp(pd)) end
  local ch = chars[pp(pd)]
  local h = ch and M.FindFirstChild(ch, "Humanoid")
  if not h then return end
  local d, direction = D(h), sample.direction
  if direction then d.direction = V(direction[1], 0, direction[2]) end
  local state = pd.health <= 0 and "Dead" or sample.climbing and "Climbing" or sample.airborne and ((sample.vy or 0)>0 and "Jumping" or "Freefall") or "Running"
  if state ~= d.state then
    local old = d.state or "Running"
    d.state = state
    if old ~= state then
      fire(h, "StateChanged", old, state)
      if state == "Jumping" or old == "Jumping" then fire(h, "Jumping", state == "Jumping") end
      if state == "Freefall" or old == "Freefall" then fire(h, "FreeFalling", state == "Freefall") end
    end
  end
  local speed = state == "Running" and (sample.speed or 0) or 0
  if math.abs(speed-(d.lastSpeed or 0)) > 0.05 then d.lastSpeed = speed fire(h,"Running",speed) end
  if oldHealth ~= pd.health then fire(h, "HealthChanged", pd.health) changed(h, "Health", pd.health) end
end
rbxHooks.respawn = function(pd) local pl = pp(pd) if plrs[pl] then fire(plrs[pl], "CharacterAdded", charOf(pl)) fire(PlayersI, "PlayerSpawned", plrs[pl]) end end
rbxHooks.leave = function(pd) local pl = pp(pd) local w, c = plrs[pl], chars[pl] if c then D(c).noDestroy = nil setParent(c, nil) end if w then setParent(w, nil) end plrs[pl], chars[pl] = nil, nil end
G.players.chatted:connect(function(pl, text) local w = plrs[pl] if w then fire(w, "Chatted", text) end end)
rbxHooks.sync = function() if X.sync then X.syncAll() end end
X.srcNode, X.shop, X.passes, X.ready = {}, {}, {}, true
rbxHooks.init = function(m)
  if m.sync then X.sync = true for pl, c in pairs(chars) do X.joints(c, pl) end rbxHooks.maxParts = 20000 X.tdata = m.tdata and jsonIn(m.tdata) or nil end
  for _, it in ipairs(m.shop or {}) do X.shop[it.kind .. it.id] = it end
  for k, v in pairs(m.sounds or {}) do soundMap[k] = v end
  for k, v in pairs(m.assets or {}) do assetMap[k] = v end
  for _, a in ipairs(m.anims or {}) do animData[a.name] = a end
  -- the world's parts, by their key in the object tree
  local byK = {}
  for _, pd in ipairs(m.parts or {}) do if pd.k ~= nil then byK[pd.k] = pd end end
  local nodes = {}
  local function attach(t, parent) local d = D(t) d.parent = parent table.insert(D(parent).kids, t) end
  local srcByNode = {}
  for _, s in ipairs(m.scripts or {}) do if s.node ~= nil then srcByNode[s.node] = s end end
  local V2K = { AnchorPoint = 1, CanvasPosition = 1, ImageRectOffset = 1, ImageRectSize = 1, MinSize = 1, MaxSize = 1 }
  local used, promptsIn, autoSounds, fxl = {}, {}, {}, {}
  local FXC = { Humanoid = 1, Shirt = 1, Pants = 1, ShirtGraphic = 1, BodyColors = 1, Sky = 1, ColorCorrectionEffect = 1, BlurEffect = 1, PointLight = 1, SpotLight = 1, SurfaceLight = 1, ParticleEmitter = 1, Fire = 1, Smoke = 1, Sparkles = 1, Beam = 1, Trail = 1 }
  for i, n in ipairs(m.tree or {}) do
    if i % 1000 == 1 then stage("Building objects… " .. (i-1) .. " / " .. #m.tree) end
    local t
    if n.p == -1 then t = svc[n.c] or newInst(n.c, n.n) if not svc[n.c] then attach(t, gameI) end
    elseif (n.c == "StarterPlayerScripts" or n.c == "StarterCharacterScripts") and nodes[n.p] == svc.StarterPlayer then t = svc[n.c]
    else
      t = newInst(n.c, n.n) local d = D(t) d.node = i - 1
      local a = n.a or {}
      if n.k ~= nil and byK[n.k] then local pd = parts[byK[n.k].id] if pd then d.geo = geoFrom(pd) d.part = placedPart(pd) byPid[pd.id] = t used[pd.id] = true end
      elseif n.g then d.geo = geoFrom(n.g) end
      if a.v ~= nil then local v = a.v if type(v) == "table" then v = n.c == "CFrameValue" and CFr(V(v[1], v[2], v[3]), a.rot) or V(v[1], v[2], v[3]) elseif n.c == "Color3Value" or n.c == "BrickColorValue" then v = n.c == "Color3Value" and hexC(v) or bcHex(v) end
        if n.c == "IntValue" and type(v) == "number" then v = math.floor(v) end if n.c == "Message" or n.c == "Hint" then d.props.Text = v else d.props.Value = v end end
      if a.off then d.props.Disabled = true if n.c == "ProximityPrompt" then d.props.Enabled = false end end
      if a.targetPosition then d.props.Position = V(a.targetPosition[1], a.targetPosition[2], a.targetPosition[3]) end
      if a.sid then d.props.SoundId = a.sid end if a.vol then d.props.Volume = a.vol end if a.loop then d.props.Looped = true end
      if a.aid then d.props.AnimationId = a.aid end
      if a.grip then local g = a.grip d.props.Grip = CFr(V(g[1], g[2], g[3]), { g[4], g[5], g[6], g[7], g[8], g[9], g[10], g[11], g[12] }) end
      if a.mt then d.props.MeshType = a.mt elseif n.c == "SpecialMesh" and a.meshId then d.props.MeshType = "FileMesh" end if a.sc then d.props.Scale = V(a.sc[1], a.sc[2], a.sc[3]) end if a.of then d.props.Offset = V(a.of[1], a.of[2], a.of[3]) end if a.c and n.c == "SpecialMesh" then local x = hexC(a.c) d.props.VertexColor = V(x.R, x.G, x.B) end d.mk, d.ms = a.mk, a.ms
      if a.meshId then d.props.MeshId = a.meshId d.props.MeshContent = a.meshId end
      if a.noHandle then d.props.RequiresHandle = false end if a.tip then d.props.ToolTip = a.tip end if a.tex then d.props[n.c == "MeshPart" and "TextureID" or "TextureId"] = a.tex end
      if n.c == "Decal" or n.c == "Texture" then
        d.pic = "n" .. (i - 1) d.props.Texture = a.pic or "" d.props.Face = X.FACES[(a.face or 5) + 1] d.props.Transparency = a.al or 0 if a.c then d.props.Color3 = hexC(a.c) end
        if a.tile then d.props.StudsPerTileU, d.props.StudsPerTileV, d.props.OffsetStudsU, d.props.OffsetStudsV = a.tile[1], a.tile[2], a.tile[3], a.tile[4] end
      end
      if a.mh then d.props.Health = a.mh d.maxHealth = a.mh end if a.ws then d.props.WalkSpeed = a.ws end
      if a.key then d.props.KeyboardKeyCode = a.key end
      if a.dist then d.props.MaxActivationDistance = a.dist end
      if a.act then d.props.ActionText = a.act end if a.obj then d.props.ObjectText = a.obj end if a.hold then d.props.HoldDuration = a.hold end
      if a.rc then d.rc = a.rc end
      if a.gui then for k, v in pairs(a.gui) do
        if type(v) == "table" and #v == 4 then v = k == "SliceCenter" and R.Rect.new(v[1], v[2], v[3], v[4]) or R.UDim2.new(v[1], v[2], v[3], v[4])
        elseif type(v) == "table" and #v == 2 then v = V2K[k] and V2n(v[1], v[2]) or R.UDim.new(v[1], v[2])
        elseif type(v) == "string" and v:match("^#%x%x%x%x%x%x$") and (k:match("Color3$") or k == "Color") then v = hexC(v) end
        d.props[k] = v end end
      d.autoplay = a.play
      if n.c == "ProximityPrompt" then promptsIn[#promptsIn + 1] = t elseif n.c == "Sound" and a.play then autoSounds[#autoSounds + 1] = t end
      local s = srcByNode[i - 1] if s then srcOf[t] = s.source d.sn = i - 1 X.srcNode[i - 1] = s.source end
      local parent = nodes[n.p] or ws
      attach(t, parent)
    end
    local meta, data = n.a or {}, D(t)
    if X.sync then X.track(t, n.p ~= -1 and i - 1 or nil) if FXC[n.c] then fxl[#fxl + 1] = t end end
    if meta.px then for k, v in pairs(meta.px) do data.props[k] = X.px(v) end end
    if n.c == "Workspace" and meta.Gravity then data.props.Gravity = meta.Gravity X.nativeGravity = true end
    if n.c == "StarterPlayer" then
      for _, key in ipairs({"CharacterWalkSpeed","CharacterJumpPower","CharacterJumpHeight","CharacterUseJumpPower"}) do data.props[key] = meta[key] end
      if meta.CharacterJumpPower or meta.CharacterJumpHeight or meta.CharacterUseJumpPower ~= nil then X.nativeGravity = true end
      if me then
        local hd = D(M.FindFirstChild(charOf(me),"Humanoid"))
        hd.speed, hd.jump, hd.height = meta.CharacterWalkSpeed, meta.CharacterJumpPower, meta.CharacterJumpHeight
      end
    end
    if n.c == "Lighting" and meta.hour then data.props.ClockTime = meta.hour end
    if n.c == "Humanoid" then
      data.props.MaxHealth = meta.mh or 100
      data.props.Health = meta.health or data.props.MaxHealth
      data.props.WalkSpeed = meta.ws or 16
      data.props.JumpPower = meta.jump or 50
    end
    for _, tag in ipairs(meta.tags or {}) do M.AddTag(t, tag) end
    for _, attr in ipairs(meta.attrs or {}) do
      local ty, v = attr[2], attr[3]
      if ty == 15 then v = C(v[1],v[2],v[3])
      elseif ty == 16 then v = V2n(v[1],v[2])
      elseif ty == 17 then v = V(v[1],v[2],v[3]) end
      M.SetAttribute(t, attr[1], v)
    end
    nodes[i - 1] = t
  end
  for i, n in ipairs(m.tree or {}) do
    local meta, props = n.a or {}, D(nodes[i-1]).props
    if n.c == "FlagStand" then X.bindFlag(nodes[i-1]) end
    if meta.ref ~= nil then props.Value = nodes[meta.ref] end
    for key, ref in pairs(meta.links or {}) do props[key] = nodes[ref] end
  end
  -- parts made in Eggverse Studio (not from an imported file) are plain parts in Workspace
  for id, pd in pairs(parts) do if not used[id] then local t = newInst("Part", pd.name) D(t).geo = geoFrom(pd) D(t).part = proxy(pd) byPid[id] = t attach(t, ws) if X.sync then X.track(t, "x" .. id) end end end
  for _, tm in ipairs(teams.list()) do if not M.FindFirstChild(TeamsI, tm.name) then attach(newInst("Team", tm.name), TeamsI) end end
  -- scripts written in Eggverse Studio run from ServerScriptService
  for _, s in ipairs(m.scripts or {}) do if s.node == nil or not nodes[s.node] then local t = newInst("Script", s.name) srcOf[t] = s.source attach(t, svc.ServerScriptService) end end
  X.startPlayer = function()
  -- the local player gets the StarterPack tools, the player and character scripts and the StarterGui
  if me then
    local pi = plrInst(me) local bp = X.__backpack(me)
    if not X.sync then for _, x in ipairs(M.GetChildren(svc.StarterPack)) do setParent(x, bp) end end
    for _, x in ipairs(M.GetChildren(svc.StarterPlayerScripts)) do setParent(x, M.FindFirstChild(pi, "PlayerScripts")) end
    for _, x in ipairs(M.GetChildren(svc.StarterCharacterScripts)) do setParent(x, charOf(me)) end
    for _, x in ipairs(M.GetChildren(svc.StarterGui)) do setParent(x, M.FindFirstChild(pi, "PlayerGui")) end
    sendGear()
  end
  -- found while building the tree: walking a big tree again costs seconds in the browser
  for _, x in ipairs(promptsIn) do if inWorld(x) then regPrompt(x) end end
  end
  X.autoSounds = function()
  for _, x in ipairs(autoSounds) do if D(x).cls == "Sound" and D(x).autoplay and (inPlay(x) or D(x).parent == svc.SoundService) then x:Play() end end
  end
  if X.sync then X.keep() X.fxStart(fxl) X.worldGuis() if not m.wait then X.role = "solo" X.begin() end return end
  X.startPlayer() stage("Preparing scripts…") startReady(gameI) X.autoSounds()
end
---------------------------------------------------------------- screen GUIs (ScreenGui, Frame, TextLabel, TextButton, TextBox, ImageLabel...), drawn by the page over the game
local guiEvent
do
  local GC = { CanvasGroup = "GuiObject", ScreenGui = "LayerCollector", BillboardGui = "LayerCollector", SurfaceGui = "LayerCollector", Frame = "GuiObject", ScrollingFrame = "GuiObject", TextLabel = "GuiLabel", TextButton = "GuiButton", TextBox = "GuiObject",
    ImageLabel = "GuiLabel", ImageButton = "GuiButton", GuiButton = "GuiObject", GuiLabel = "GuiObject", GuiObject = "GuiBase2d", LayerCollector = "GuiBase2d", GuiBase2d = "Instance",
    UICorner = "UIComponent", UIStroke = "UIComponent", UIListLayout = "UIComponent", UIGridLayout = "UIComponent", UIPadding = "UIComponent", UIScale = "UIComponent", UIAspectRatioConstraint = "UIComponent", UIGradient = "UIComponent", UISizeConstraint = "UIComponent", UITextSizeConstraint = "UIComponent", UIPageLayout = "UIComponent", UITableLayout = "UIListLayout", ViewportFrame = "GuiObject", VideoFrame = "GuiObject", UIComponent = "Instance" }
  for k, v in pairs(GC) do BASE[k] = v end
  local UD = function(a, b, c, d) return R.UDim2.new(a, b, c, d) end
  local DEF = {
    CellSize = function() return UD(0,100,0,100) end, CellPadding = function() return UD(0,5,0,5) end,
    Scale = function() return 1 end, AspectRatio = function() return 1 end, DominantAxis = function() return "Width" end,
    GroupTransparency = function() return 0 end, LayoutOrder = function() return 0 end,
    Size = function(c) return c == "ScreenGui" and nil or UD(0, 100, 0, 100) end, Position = function() return UD(0, 0, 0, 0) end, AnchorPoint = function() return V2n(0, 0) end,
    BackgroundColor3 = function() return C(163 / 255, 162 / 255, 165 / 255) end, BackgroundTransparency = function() return 0 end, Visible = function() return true end, Enabled = function() return true end,
    ZIndex = function() return 1 end, TextColor3 = function() return C(27 / 255, 42 / 255, 53 / 255) end, TextSize = function() return 14 end, TextScaled = function() return false end, TextTransparency = function() return 0 end,
    TextWrapped = function() return false end, BorderSizePixel = function() return 1 end, BorderColor3 = function() return C(27 / 255, 42 / 255, 53 / 255) end, Rotation = function() return 0 end,
    Image = function() return "" end, ImageTransparency = function() return 0 end, ImageColor3 = function() return C(1, 1, 1) end, ClipsDescendants = function() return false end, AutoButtonColor = function() return true end,
    Text = function(c) return c == "TextLabel" and "Label" or c == "TextButton" and "Button" or "" end, PlaceholderText = function() return "" end, ClearTextOnFocus = function() return true end,
    TextXAlignment = function() return "Center" end, TextYAlignment = function() return "Center" end, Font = function() return "SourceSans" end, ResetOnSpawn = function() return true end, DisplayOrder = function() return 0 end,
    CornerRadius = function() return R.UDim.new(0, 8) end, Padding = function() return R.UDim.new(0, 0) end, FillDirection = function() return "Vertical" end, Thickness = function() return 1 end, Color = function() return C(0, 0, 0) end,
    PaddingLeft = function() return R.UDim.new(0, 0) end, PaddingRight = function() return R.UDim.new(0, 0) end, PaddingTop = function() return R.UDim.new(0, 0) end, PaddingBottom = function() return R.UDim.new(0, 0) end,
    CanvasSize = function() return UD(0, 0, 2, 0) end, ScrollBarThickness = function() return 12 end, Modal = function() return false end, Active = function() return true end, Selectable = function() return true end }
  local EV = { MouseButton1Click = 1, MouseButton1Down = 1, MouseButton1Up = 1, MouseButton2Click = 1, Activated = 1, MouseEnter = 1, MouseLeave = 1, FocusLost = 1, Focused = 1, InputBegan = 1, InputEnded = 1 }
  local screen = V2n(1280, 720)
  local function absOf(t) -- size and position in pixels (screen size from the page)
    local d = D(t) if d.cls == "BillboardGui" then local s = d.props.Size return V2n(0, 0), s and V2n(s.X.Offset + s.X.Scale * 50, s.Y.Offset + s.Y.Scale * 50) or V2n(200, 50) elseif d.cls == "SurfaceGui" then return V2n(0, 0), d.props.CanvasSize or V2n(800, 600) end if d.cls == "ScreenGui" or d.cls == "PlayerGui" or not isA(d.cls, "GuiObject") then return V2n(0, 0), screen end
    local pp, ps = absOf(d.parent)
    local s, p = t.Size, t.Position
    local sz = V2n(s.X.Scale * ps.X + s.X.Offset, s.Y.Scale * ps.Y + s.Y.Offset)
    local an = t.AnchorPoint
    return V2n(pp.X + p.X.Scale * ps.X + p.X.Offset - an.X * sz.X, pp.Y + p.Y.Scale * ps.Y + p.Y.Offset - an.Y * sz.Y), sz
  end
  GET.GuiBase2d = function(t, d, k)
    if EV[k] then return rsig(sig(t, k)), true end
    if k == "AbsoluteSize" then local _, s = absOf(t) return s, true elseif k == "AbsolutePosition" then local p = absOf(t) return p, true end
    if k == "TweenPosition" or k == "TweenSize" or k == "TweenSizeAndPosition" then
      return function(self, a, b, ...) local args = { ... }
        if k == "TweenSizeAndPosition" then self.Size = a self.Position = b else self[k == "TweenPosition" and "Position" or "Size"] = a end
        local cb = args[#args] if type(cb) == "function" then spawnTask(cb, "Completed") end return true end, true end
    if k == "CaptureFocus" or k == "ReleaseFocus" then
      return function(_, enter) out({op="guiFocus", id=d.uid, active=k=="CaptureFocus", enter=enter==true}) end, true
    elseif k == "IsFocused" then return function() return d.focused == true end, true end
    if d.props[k] == nil and DEF[k] then return DEF[k](d.cls), true end
    return nil, false
  end
  GET.UIComponent = function(t, d, k) if d.props[k] == nil and DEF[k] then return DEF[k](d.cls), true end return nil, false end
  GET.UIPageLayout = function(t, d, k)
    if k ~= "JumpTo" and k ~= "JumpToIndex" and k ~= "Next" and k ~= "Previous" then return nil, false end
    return function(_, to) local l, at = {}, 0 for _, x in ipairs(kidsOf(d.parent)) do if isA(D(x).cls, "GuiObject") then l[#l + 1] = x if x == d.props.CurrentPage then at = #l - 1 end end end if #l == 0 then return end
      if k == "Next" then to = l[(at + 1) % #l + 1] elseif k == "Previous" then to = l[(at - 1) % #l + 1] elseif k == "JumpToIndex" then to = l[(tonumber(to) or 0) % #l + 1] end t.CurrentPage = to end, true
  end
  local queued = false
  local function pg() return me and M.FindFirstChild(plrInst(me), "PlayerGui") end
  local function hx(c) if getmetatable(c) == C3 then return cHex(c) end return nil end
  local function ud(u) if type(u) ~= "table" or not u.X then return nil end return { u.X.Scale or 0, u.X.Offset or 0, u.Y.Scale or 0, u.Y.Offset or 0 } end
  local function u1(u) if type(u) ~= "table" then return nil end return { u.Scale or 0, u.Offset or 0 } end
  local img = X.assetRef
  -- an object as js/guilayout.js reads it: only the properties that were set, colors as text and places as numbers
  local SKIP = { Parent = 1, Name = 1, Source = 1, Archivable = 1 }
  local function plainV(k, v)
    local t = type(v)
    if t == "string" then if k == "Image" then return img(v) end if k == "Text" or k == "PlaceholderText" then return v:sub(1, 4000) end return (v:match("^Enum%..*%.([%w]+)$") or v):sub(1, 200)
    elseif t == "number" or t == "boolean" then if v ~= v or v == math.huge or v == -math.huge then return nil end return v end
    if t ~= "table" or isInst(v) then return nil end
    if getmetatable(v) == C3 or getmetatable(v) == BCm then return cHex(v) elseif getmetatable(v) == V2 then return { v.X, v.Y }
    elseif rawget(v, "Keypoints") then local o = {} for i2, q in ipairs(v.Keypoints) do if i2 > 20 then break end o[#o + 1] = q.Time or 0 o[#o + 1] = type(q.Value) == "table" and cHex(q.Value) or tonumber(q.Value) or 0 end return o
    elseif rawget(v, "Min") and type(v.Min) == "table" then return { v.Min.X, v.Min.Y, v.Max.X, v.Max.Y }
    elseif rawget(v, "Family") then return tostring(v.Family) .. "|" .. tostring(v.Weight or 400) .. "|" .. (v.Italic and "i" or "")
    elseif type(rawget(v, "X")) == "table" then return ud(v) elseif rawget(v, "Scale") then return u1(v) end
    return nil
  end
  local function snap(obj, pid)
    local d = D(obj) local c = d.cls
    if d.snapshot and d.snapshot.p == pid then return d.snapshot end
    local v = {} for k, x in pairs(d.props) do if type(k) == "string" and not SKIP[k] then v[k] = plainV(k, x) end end
    if (c == "TextLabel" or c == "TextButton") and v.Text == nil then v.Text = c == "TextLabel" and "Label" or "Button" end
    if c == "UIPageLayout" and isInst(d.props.CurrentPage) and isInst(d.parent) then local n = 0 for _, k in ipairs(D(d.parent).kids) do if isA(D(k).cls, "GuiObject") then if k == d.props.CurrentPage then v.CurrentPage = n end n = n + 1 end end end
    if c == "ViewportFrame" then -- the parts inside and the camera, for a small picture of their own
      local l = {} for _, x in ipairs(descendants(obj)) do local g = D(x).geo if g and g.alpha > 0.02 and #l < 300 then local r = g.r l[#l + 1] = { m = { g.p.X, g.p.Y, g.p.Z, r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9] }, s = { g.s.X, g.s.Y, g.s.Z }, c = g.c, shape = g.shape, mesh = g.mesh, a = g.alpha, md = X.meshDesc(x) } end end
      local cam = d.props.CurrentCamera cam = isInst(cam) and D(cam).props or {} local cf = cam.CFrame or cam.CoordinateFrame if isCF(cf) then local L = cf.LookVector v.eye = { cf.p.X, cf.p.Y, cf.p.Z } v.at = { cf.p.X + L.X, cf.p.Y + L.Y, cf.p.Z + L.Z } end v.fov = tonumber(cam.FieldOfView) or 70 v.items = l
    end
    local n = { id = d.uid, p = pid, c = c, n = d.name:sub(1, 40), v = v }
    d.snapshot = n
    return n
  end
  local WG, wq = { BillboardGui = 1, SurfaceGui = 1 }, {}
  X.worldGui = function(t) local g = 0 while isInst(t) and g < 60 do if WG[D(t).cls] then return t end t = D(t).parent g = g + 1 end end
  -- a GUI in the world: its part, how it is placed, and its objects
  local function sendWorld(t)
    if wq[t] then return end wq[t] = true
    delay(0, function()
      wq[t] = nil local d = D(t) local p = d.props local a = isInst(p.Adornee) and p.Adornee or d.parent local o = V(0, 0, 0)
      if isInst(a) and D(a).cls == "Attachment" then local q = D(a).props o = isCF(q.CFrame) and q.CFrame.p or q.Position or o a = D(a).parent end
      if isInst(a) and D(a).cls == "Model" then a = modelPrimary(a, D(a)) end
      local ad = isInst(a) and D(a) or {} local mine = pg() local up, inPg, g = d.parent, false, 0
      while isInst(up) and g < 60 do if D(up).cls == "PlayerGui" then inPg = up end up = D(up).parent g = g + 1 end
      if d.destroyed or not (ad.part or ad.pl) or p.Enabled == false or (inPg and inPg ~= mine) or not (inWorld(t) or inPg) then out({ op = "gui3", key = d.uid }) return end
      local list = {} local function walk(x, pid) for _, k in ipairs(D(x).kids) do if GC[D(k).cls] and #list < 300 then local n = snap(k, pid) if n then list[#list + 1] = n walk(k, n.id) end end end end walk(t, d.uid)
      local so, sw = p.StudsOffset or V(0, 0, 0), p.StudsOffsetWorldSpace or V(0, 0, 0) local f = 5 for i, n in ipairs(X.FACES) do if n == (tostring(p.Face or "Front"):match("%a+$")) then f = i - 1 end end
      local cs = p.CanvasSize
      if D(t).cls == "SurfaceGui" and (tostring(p.SizingMode or ""):match("PixelsPerStud$") or not cs) and ad.geo then local s, k = ad.geo.s, math.max(10, math.min(200, tonumber(p.PixelsPerStud) or 50)) if (f == 0 or f == 3) then cs = V2n(s.Z * k, s.Y * k) elseif f == 1 or f == 4 then cs = V2n(s.X * k, s.Z * k) else cs = V2n(s.X * k, s.Y * k) end end
      out({ op = "gui3", key = d.uid, c = d.cls, pid = ad.part and ad.part.id or nil, pl = ad.pl and ad.pl.id or nil, off = { (ad.offx or 0) + o.X, (ad.pl and ad.off or 0) + o.Y, o.Z }, size = ud(p.Size) or { 0, 200, 0, 50 }, so = { so.X, so.Y, so.Z }, sw = { sw.X, sw.Y, sw.Z },
        top = p.AlwaysOnTop == true, max = tonumber(p.MaxDistance) or 0, face = f, cs = cs and { cs.X, cs.Y } or { 800, 600 }, nodes = list })
    end)
  end
  X.worldGuis = function() for _, x in ipairs(descendants(gameI)) do if WG[D(x).cls] then sendWorld(x) end end end
  local function send()
    if queued then return end queued = true
    spawnTask(function()
      queued = false local root = pg() if not root then return end
      local list = {}
      local function walk(t, pid) for _, k in ipairs(D(t).kids) do local kc = D(k).cls if WG[kc] and pid == 0 then elseif GC[kc] and #list < 1500 then local n = snap(k, pid) if n then list[#list + 1] = n if isA(kc, "GuiBase2d") then walk(k, n.id) end end elseif kc == "Folder" then walk(k, pid) end end end
      walk(root, 0)
      out({ op = "gui", nodes = list })
    end)
  end
  local function touches(t) local p = pg() return p ~= nil and isInst(t) and (t == p or M.IsDescendantOf(t, p)) end
  hooks.reparent[#hooks.reparent + 1] = function(t, old, new) local w = X.worldGui(new) or X.worldGui(old) or X.worldGui(t) if w then sendWorld(w) elseif not GC[D(t).cls] and #D(t).kids > 0 then for _, x in ipairs(descendants(t)) do if WG[D(x).cls] then sendWorld(x) end end end if GC[D(t).cls] and (touches(old) or touches(new) or touches(t)) then send() end end
  local function viewport(t) if D(t).part then return end local g = 0 t = D(t).parent while isInst(t) and g < 30 do if D(t).cls == "ViewportFrame" then return t end t = D(t).parent g = g + 1 end end
  X.inViewport = function(t) local v = viewport(t) if v then D(v).snapshot = nil if touches(v) then send() end end end
  X.onChange = function(t, k)
    local d = D(t)
    if d.cls == "Camera" then for _, x in ipairs(descendants(pg() or t)) do if D(x).props.CurrentCamera == t then D(x).snapshot = nil send() end end elseif d.geo and not d.part then X.inViewport(t) end
    if GC[d.cls] then d.snapshot = nil local w = X.worldGui(t) if w then sendWorld(w) return end if touches(t) then send() end end
  end
  guiEvent = function(m)
    if m.ev == "screen" then screen = V2n(tonumber(m.w) or 1280, tonumber(m.h) or 720) return end
    local t = byUid[tonumber(m.id) or -1] if not t or not (touches(t) or X.worldGui(t)) then return end
    local ev = m.ev
    if X.role == "client" and D(t).nid and not touches(t) then for _, e in ipairs(ev == "click" and { "MouseButton1Click", "Activated" } or ev == "down" and { "MouseButton1Down" } or {}) do X.toHost({ o = "gc", i = D(t).nid, e = e }) end end
    if ev == "down" then fire(t, "MouseButton1Down")
    elseif ev == "up" then fire(t, "MouseButton1Up")
    elseif ev == "click" then
      if m.keyboard then fire(t, "MouseButton1Down") fire(t, "MouseButton1Up") end
      fire(t, "MouseButton1Click") fire(t, "Activated")
    elseif ev == "rclick" then fire(t, "MouseButton2Click")
    elseif ev == "enter" then fire(t, "MouseEnter") elseif ev == "leave" then fire(t, "MouseLeave")
    elseif ev == "focus" then
      D(t).focused = true
      if t.ClearTextOnFocus then D(t).props.Text = "" changed(t, "Text", "") end
      fire(t, "Focused")
    elseif ev == "scroll" then D(t).props.CanvasPosition = V2n(tonumber(m.x), tonumber(m.y)) D(t).snapshot = nil if D(t).pc and D(t).pc.CanvasPosition then D(t).pc.CanvasPosition:fire() end
    elseif ev == "text" then D(t).props.Text = tostring(m.text or ""):sub(1, 2000) changed(t, "Text", D(t).props.Text)
    elseif ev == "blur" then D(t).focused = false D(t).props.Text = tostring(m.text or ""):sub(1, 2000) changed(t, "Text", D(t).props.Text) fire(t, "FocusLost", m.enter == true) end
  end
end
---------------------------------------------------------------- seats (the page sits the Eggo when it touches one)
local seatEvent
do
  local seatOf = {}
  X.seat = function(pl, t, th, st) if t and not PART_CLS[D(t).cls] then t = nil end seatEvent({ th = math.max(-1, math.min(1, th)), st = math.max(-1, math.min(1, st)) }, pl, t) end
  local function pcf(t, k) local d = D(t) if d.pc and d.pc[k] then d.pc[k]:fire() end end
  X.__seatOf = function(pl) return seatOf[pl] end
  GET.Seat = function(t, d, k)
    if k == "Occupant" then return d.occ, true
    elseif k == "Disabled" then return d.props.Disabled == true, true
    elseif k == "Sit" then return function(_, hum)
      if isInst(hum) and D(hum).pl and D(hum).pl == me and d.part and d.props.Disabled ~= true then out({ op = "sit", pid = d.part.id }) end end, true
    end
    return nil, false
  end
  GET.VehicleSeat = function(t, d, k)
    if k == "Throttle" or k == "ThrottleFloat" then return d.occ and d.th or 0, true
    elseif k == "Steer" or k == "SteerFloat" then return d.occ and d.st or 0, true
    elseif k == "MaxSpeed" then return d.props.MaxSpeed or 25, true elseif k == "Torque" then return d.props.Torque or 10, true
    elseif k == "TurnSpeed" then return d.props.TurnSpeed or 1, true elseif k == "HeadsUpDisplay" then return true, true
    end
    return GET.Seat(t, d, k)
  end
  seatEvent = function(m, who, seat)
    local me = who or me if not me then return end
    local hum = M.FindFirstChild(charOf(me), "Humanoid")
    local old, new = seatOf[me], seat
    if m.pid and m.pid ~= 0 then new = byPid[m.pid] end
    if not who and X.role == "client" then X.toHost({ o = "st", i = new and D(new).nid, th = m.th, st = m.st }) end
    local inp = new and D(new) or old and D(old) or { th = 0, st = 0 } inp.th, inp.st = inp.th or 0, inp.st or 0
    if old ~= new then
      if old then D(old).occ = nil pcf(old, "Occupant") end
      seatOf[me] = new
      if new then D(new).occ = hum pcf(new, "Occupant") end
      if hum then fire(hum, "Seated", new ~= nil, new) pcf(hum, "Sit") pcf(hum, "SeatPart") end
    end
    local th, st = math.floor((tonumber(m.th) or 0) + 0.5), math.floor((tonumber(m.st) or 0) + 0.5)
    if th ~= inp.th or st ~= inp.st then
      inp.th, inp.st = th, st
      if new then pcf(new, "Throttle") pcf(new, "Steer") pcf(new, "ThrottleFloat") pcf(new, "SteerFloat") end
    end
  end
end
rbxHooks.event = function(m)
  local t = m.t
  if X.netEvent(m) then return end
  if t == "close" then for _, f in ipairs(X.closers or {}) do spawnTask(f) end return end
  if t == "path" then local s = X.paths and X.paths[m.rid] if s then X.paths[m.rid] = nil s:fire(m.ok == true, m.pts) end return end
  if t == "phys" then X.physEvent(m) return elseif t == "ds" then X.dsReply(m) return elseif t == "receipt" or t == "pass" then X.shopEvent(m) return end
  if t == "focus" then if m.active then focused:fire() else blurred:fire() end return end
  if t == "arrived" and me then
    local h = M.FindFirstChild(charOf(me), "Humanoid")
    if h then fire(h, "MoveToFinished", m.success) end
    return
  end
  if t == "gui" then guiEvent(m) return end
  if t == "seat" then seatEvent(m) return end
  if t == "equip" then
    if not me then return end
    local mc = charOf(me) local tool = byUid[m.id]
    if tool and D(tool).parent == mc then return end
    for _, x in ipairs(M.GetChildren(mc)) do if D(x).cls == "Tool" or D(x).cls == "HopperBin" then setParent(x, X.__backpack(me)) end end
    if tool and D(tool).parent == X.__backpack(me) then setParent(tool, mc) end
  elseif t == "act" or t == "aim" then
    local mm = rawget(mouse, "__m")
    if m.hit then mm.hit = V(m.hit[1], m.hit[2], m.hit[3]) end if m.origin then mm.origin = V(m.origin[1], m.origin[2], m.origin[3]) end
    mm.target = m.target and byPid[m.target] or nil
    if t ~= "aim" and X.role == "client" and byUid[m.id] then X.toHost({ o = "act", i = D(byUid[m.id]).nid, dn = m.down }) end
    if t == "aim" then mouseFire("Move") pointerChanged:fire({ UserInputType = "MouseMovement", Position = V(mouse.X or 0, mouse.Y or 0, 0) }, false) return end
    local tool = byUid[m.id]
    if m.down then mouseFire("Button1Down") if tool and tool.Enabled ~= false and not D(tool).props.ManualActivationOnly then fire(tool, "Activated") end
    else mouseFire("Button1Up") if tool then fire(tool, "Deactivated") end end
  elseif t == "htouch" then
    local h = byUid[m.id] local pd = players[m.player] if h and pd then if X.role == "client" then X.toHost({ o = "ht", i = D(h).nid, pl = X.pidOf(pp(pd)) }) end fire(h, "Touched", M.FindFirstChild(charOf(pp(pd)), "Torso")) end
  elseif t == "click" then
    local p = byPid[m.pid] if not p or not me then return end
    local cd = M.FindFirstChildOfClass(p, "ClickDetector") or (isInst(D(p).parent) and M.FindFirstChildOfClass(D(p).parent, "ClickDetector"))
    if cd and (m.distance or 0) <= cd.MaxActivationDistance then
      local ev = m.event or "MouseClick"
      if ev == "MouseHoverEnter" then D(cd).hovering = true
      elseif ev == "MouseHoverLeave" then
        if not D(cd).hovering then return end
        D(cd).hovering = false
      end
      if X.role == "client" then X.toHost({ o = "ck", i = D(cd).nid, e = ev }) end
      fire(cd, ev, plrInst(me))
    end
  elseif t == "prompt" then
    local pr = byUid[m.id]
    if pr and me then
      if X.role == "client" then X.toHost({ o = "pr", i = D(pr).nid, ph = m.phase }) end
      X.promptEvent(pr, m.phase, plrInst(me), fire)
    end
  end
end
X.promptEvent = function(pr, phase, player, fire) local m = { phase = phase }
      if m.phase == "shown" then fire(pr,"PromptShown")
      elseif m.phase == "hidden" then fire(pr,"PromptHidden")
      elseif m.phase == "begin" then fire(pr,"PromptButtonHoldBegan",player)
      elseif m.phase == "cancel" then fire(pr,"PromptButtonHoldEnded",player)
      elseif m.phase == "release" then fire(pr,"PromptButtonHoldEnded",player) fire(pr,"TriggerEnded",player)
      elseif pr.Enabled ~= false then
        fire(pr,"Triggered",player)
        if m.phase ~= "held" then fire(pr,"TriggerEnded",player) end
      end
end
-- things for Executor runs
X.scriptFor = function(name) local t = newInst("Script", name) D(t).started = true D(t).parent = svc.ServerScriptService return t end
rbxEnv.__X = X
R.tick = time
R.ypcall = R.ypcall or pcall R.unpack = unpack
R.loadstring = function(src, n) return compile(tostring(src), "=" .. tostring(n or "loadstring"):sub(1, 40), setmetatable({}, { __index = function(_, k) return R[k] end })) end
R.os = { time = function() return math.floor(time()) end, clock = time, date = function() return "*t" end }
R.math = setmetatable({ mod = math.fmod, clamp = function(x, a, b) return math.max(a, math.min(b, x)) end, round = function(x) return math.floor(x + 0.5) end, sign = function(x) return x > 0 and 1 or x < 0 and -1 or 0 end,
  noise = function(x, y, z) return (math.sin((x or 0) * 12.9898 + (y or 0) * 78.233 + (z or 0) * 37.719) * 43758.5453) % 1 * 2 - 1 end, lerp = function(a, b, t) return a + (b - a) * t end }, { __index = math })
R.table = setmetatable({ find = function(t, v, init) for i = init or 1, #t do if t[i] == v then return i end end return nil end, clear = function(t) for k in pairs(t) do t[k] = nil end end,
  create = function(n, v) local r = {} for i = 1, n do r[i] = v end return r end, freeze = function(t) return t end, isfrozen = function() return false end, clone = function(t) local r = {} for k, v in pairs(t) do r[k] = v end return r end,
  getn = function(t) return #t end, foreach = function(t, f) for k, v in pairs(t) do f(k, v) end end }, { __index = table })
R.typeof = function(v) if isV(v) then return "Vector3" elseif getmetatable(v) == C3 then return "Color3" elseif isCF(v) then return "CFrame" elseif isInst(v) then return "Instance" elseif getmetatable(v) == BCm then return "BrickColor" elseif getmetatable(v) == V2 then return "Vector2" end return type(v) end
R.wait = function(s) local t0 = time() wait(s or 0.03) return time() - t0, time() end R.spawn = function(f) spawn(f) end R.delay = function(s, f) delay(s, f) end
-- Only support profiling markers. The Lua debug library remains private.
R.debug = { profilebegin = function() end, profileend = function() end }
R.Spawn = R.spawn R.Delay = R.delay R.Wait = R.wait
R.task = { wait = function(s) local t0 = time() wait(s or 0.03) return time() - t0 end, spawn = function(f, ...) if type(f) == "thread" then error("task.spawn with a thread is not supported yet", 2) end spawn(f, ...) end,
  defer = function(f, ...) spawn(f, ...) end, delay = function(s, f, ...) delay(s, f, ...) end, cancel = function() end, synchronize = function() end, desynchronize = function() end }
R.elapsedTime = time R.ElapsedTime = time R.time = time R.version = function() return "eggverse" end R.settings = function() return stub("Settings") end
do
  local settings = { ComputerMovementMode = "KeyboardMouse", TouchMovementMode = "Thumbstick",
    ComputerCameraMovementMode = "Classic", MouseSensitivity = 1, RotationType = "MovementRelative",
    Changed = rsig(newSignal()), GetPropertyChangedSignal = function() return rsig(newSignal()) end }
  local user = { GameSettings = settings, UserGameSettings = settings }
  function user:GetService(name) return self[name] or stub(name) end
  R.UserSettings = function() return user end
end
R.LoadLibrary = function(n)
  if n ~= "RbxUtility" then return nil, "Eggverse only has RbxUtility" end
  local u = { EncodeJSON = function(v) return jenc(v) end, DecodeJSON = function(s) return jdec(tostring(s)) end }
  u.CreateSignal = function() local s = newSignal() local r = rsig(s) return setmetatable({ fire = function(_, ...) s:fire(...) end }, { __index = r }) end
  u.Create = function(cls) return function(props) local o = R.Instance.new(cls) local par for k, v in pairs(props or {}) do if k == "Parent" then par = v elseif type(k) == "number" then v.Parent = o else o[k] = v end end if par then o.Parent = par end return o end end
  return u
end
R.printidentity = function() print("Current identity is 2") end R.stats = function() return stub("Stats") end
R.utf8 = utf8
string.split = function(s, sep) local r = {} sep = sep or "," if sep == "" then for i = 1, #s do r[i] = s:sub(i, i) end return r end for piece in (s .. sep):gmatch("(.-)" .. sep:gsub("%p", "%%%0")) do r[#r + 1] = piece end return r end
end)()
`;
  if (typeof module === 'object' && module.exports) module.exports = root.EggLuaRoblox;
})(typeof self !== 'undefined' ? self : this);
