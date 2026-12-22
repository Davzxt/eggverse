/*
 * Eggverse Lua runtime core. Runs Nest scripts (Lua 5.3, via Fengari) in a sandbox:
 *  - only the base, coroutine, table, string, math and utf8 libraries (no os, io, require, debug, load of bytecode)
 *  - every resume of a script has an instruction budget, so an endless loop stops that script only
 *  - scripts talk to the game only through messages (this runs inside a Web Worker, with no page access)
 * Used by js/lua-worker.js in the browser and by tests in Node.
 */
(function (root) {
  'use strict';

  var PRELUDE = [
    'local out, reset, compile, stage, jsonOut, jsonIn = __out, __reset, __compile, __stage, __enc, __dec',
    '__out, __reset, __compile, __stage, __enc, __dec = nil, nil, nil, nil, nil, nil',
    'local unpack, pack, insert, remove = table.unpack, table.pack, table.insert, table.remove',
    'local co_create, co_resume, co_status, co_running, co_yield = coroutine.create, coroutine.resume, coroutine.status, coroutine.running, coroutine.yield',
    'local clock = 0',
    'local G = _G',
    'local rbxEnv = {}',
    'local rbxHooks = {}',
    // ---- vectors
    'local Vec = {}',
    'Vec.__index = Vec',
    'local function vec(x, y, z) return setmetatable({ x = tonumber(x) or 0, y = tonumber(y) or 0, z = tonumber(z) or 0 }, Vec) end',
    'Vec.__add = function(a, b) return vec(a.x + b.x, a.y + b.y, a.z + b.z) end',
    'Vec.__sub = function(a, b) return vec(a.x - b.x, a.y - b.y, a.z - b.z) end',
    'Vec.__mul = function(a, b) if type(a) == "number" then return vec(b.x * a, b.y * a, b.z * a) end if type(b) == "number" then return vec(a.x * b, a.y * b, a.z * b) end return vec(a.x * b.x, a.y * b.y, a.z * b.z) end',
    'Vec.__div = function(a, b) return vec(a.x / b, a.y / b, a.z / b) end',
    'Vec.__unm = function(a) return vec(-a.x, -a.y, -a.z) end',
    'Vec.__eq = function(a, b) return a.x == b.x and a.y == b.y and a.z == b.z end',
    'Vec.__tostring = function(a) return string.format("(%g, %g, %g)", a.x, a.y, a.z) end',
    'function Vec:length() return math.sqrt(self.x * self.x + self.y * self.y + self.z * self.z) end',
    'function Vec:unit() local l = self:length() if l == 0 then return vec(0, 0, 0) end return self / l end',
    'function Vec:distance(o) return (self - o):length() end',
    'local function isvec(v) return getmetatable(v) == Vec end',
    'G.vec = vec',
    'G.color = function(r, g, b) local c = function(v) v = math.floor(math.max(0, math.min(255, tonumber(v) or 0))) return v end return string.format("#%02x%02x%02x", c(r), c(g), c(b)) end',
    // ---- scheduler
    'local tasks = {}',
    'local current = nil',
    'local function spawnTask(fn, ...) insert(tasks, { co = co_create(fn), at = 0, args = pack(...), side = current and current.side }) end',
    'local function runReady()',
    '  local ready, n, keep = {}, 0, 0',
    '  local count = #tasks',
    '  for k = 1, count do local t = tasks[k] if t.at <= clock then n = n + 1 ready[n] = t else keep = keep + 1 if keep ~= k then tasks[keep] = t end end end',
    '  for k = keep + 1, count do tasks[k] = nil end',
    '  for _, t in ipairs(ready) do',
    '    reset(true) current = t',
    '    local ok, err = co_resume(t.co, unpack(t.args, 1, t.args.n))',
    '    current = nil reset(false)',
    '    if not ok then out({ op = "error", text = tostring(err), script = t.script }) end',
    '  end',
    'end',
    'G.wait = function(s)',
    '  s = tonumber(s) or 0 if s < 0.03 then s = 0.03 end',
    '  local co, main = co_running() if main then error("wait() can only be used inside a script", 2) end',
    '  insert(tasks, { co = co, at = clock + s, args = pack(s), side = current and current.side, script = current and current.script })',
    '  return co_yield()',
    'end',
    'G.spawn = function(fn, ...) if type(fn) ~= "function" then error("spawn needs a function", 2) end spawnTask(fn, ...) end',
    'G.delay = function(s, fn, ...) if type(fn) ~= "function" then error("delay needs a function", 2) end local a = pack(...) insert(tasks, { co = co_create(function() fn(unpack(a, 1, a.n)) end), at = clock + (tonumber(s) or 0), args = pack(), side = current and current.side }) end',
    'G.every = function(s, fn) s = math.max(0.05, tonumber(s) or 1) spawnTask(function() while true do wait(s) fn() end end) end',
    'G.time = function() return clock end',
    'G.random = function(a, b) if a == nil then return math.random() end if b == nil then return math.random(a) end return math.random(a, b) end',
    'G.print = function(...) local t = pack(...) for i = 1, t.n do t[i] = tostring(t[i]) end out({ op = "log", text = table.concat(t, "  ") }) end',
    'G.warn = function(...) local t = pack(...) for i = 1, t.n do t[i] = tostring(t[i]) end out({ op = "error", warn = true, text = table.concat(t, "  ") }) end',
    // ---- signals
    'local Signal = {}',
    'Signal.__index = Signal',
    'local function newSignal(onFirst) return setmetatable({ fns = {}, onFirst = onFirst }, Signal) end',
    'function Signal:connect(fn)',
    '  if type(fn) ~= "function" then error("connect needs a function", 2) end',
    '  if self.onFirst then self.onFirst() self.onFirst = nil end',
    '  local c = { fn = fn, on = true, side = current and current.side } insert(self.fns, c)',
    '  return { disconnect = function() c.on = false end }',
    'end',
    'function Signal:fire(...) local off = 0 for _, c in ipairs(self.fns) do if c.on then spawnTask(c.fn, ...) tasks[#tasks].side = c.side else off = off + 1 end end if off > 20 then local l = {} for _, c in ipairs(self.fns) do if c.on then l[#l + 1] = c end end self.fns = l end end',
    'function Signal:wait()',
    '  local co = co_running() local got local c local me = current',
    '  c = self:connect(function(...) if not got then got = pack(...) c.disconnect() insert(tasks, { co = co, at = 0, args = got, side = me and me.side, script = me and me.script }) end end)',
    '  return co_yield()',
    'end',
    // ---- parts
    'local parts, proxies, signals, created = {}, {}, {}, 0',
    'local Part = {}',
    'local function center(d) return vec(d.x + d.w / 2, d.y + d.h / 2, d.z + d.d / 2) end',
    'local function set(d, k, v) out({ op = "set", id = d.id, k = k, v = v }) end',
    'local function proxy(d) local p = proxies[d.id] if not p then p = setmetatable({ __id = d.id }, Part) proxies[d.id] = p end return p end',
    'local function dataOf(p) local d = parts[rawget(p, "__id")] if not d then error("this part was destroyed", 3) end return d end',
    'local methods = {}',
    'function methods.destroy(p) local d = dataOf(p) parts[d.id] = nil out({ op = "del", id = d.id }) end',
    'function methods.clone(p) local d = dataOf(p) return G.world.create({ name = d.name, position = center(d), size = vec(d.w, d.h, d.d), color = d.c, collide = not d.noCollide, visible = not d.invisible, deadly = d.kill and true or false }) end',
    'function methods.move(p, v) local d = dataOf(p) local c = center(d) + v p.position = c end',
    // place: center, rotation (row by row) and real size at once (the box around it is worked out here)
    'function methods.place(p, cx, cy, cz, r, sx, sy, sz)',
    '  local d = dataOf(p) sx, sy, sz = math.max(0.05, math.min(2048, sx)), math.max(0.05, math.min(2048, sy)), math.max(0.05, math.min(2048, sz))',
    '  local ident = (not r) or (math.abs(r[1] - 1) < 1e-4 and math.abs(r[5] - 1) < 1e-4 and math.abs(r[9] - 1) < 1e-4)',
    '  local w, h, dd = sx, sy, sz',
    '  if not ident then w = math.abs(r[1]) * sx + math.abs(r[2]) * sy + math.abs(r[3]) * sz h = math.abs(r[4]) * sx + math.abs(r[5]) * sy + math.abs(r[6]) * sz dd = math.abs(r[7]) * sx + math.abs(r[8]) * sy + math.abs(r[9]) * sz end',
    '  d.w, d.h, d.d = w, h, dd d.x, d.y, d.z = cx - w / 2, cy - h / 2, cz - dd / 2',
    '  d.r = (not ident) and { r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9] } or nil d.s = { sx, sy, sz }',
    '  out({ op = "place", id = d.id, x = d.x, y = d.y, z = d.z, w = w, h = h, d = dd, r = d.r, s = d.s, i = rbxHooks.smooth })',
    'end',
    'Part.__index = function(p, k)',
    '  if methods[k] then return methods[k] end',
    '  local d = dataOf(p)',
    '  if k == "name" then return d.name elseif k == "position" then return center(d) elseif k == "size" then return vec(d.w, d.h, d.d)',
    '  elseif k == "color" then return d.c elseif k == "collide" then return not d.noCollide elseif k == "visible" then return not d.invisible',
    '  elseif k == "deadly" then return d.kill and true or false elseif k == "id" then return d.id',
    '  elseif k == "rot" then return d.r elseif k == "realSize" then local s = d.s if s then return vec(s[1], s[2], s[3]) end return vec(d.w, d.h, d.d) elseif k == "shape" then return d.shape or "block" elseif k == "alpha" then return d.alpha or 1',
    '  elseif k == "touched" then local s = signals[d.id] if not s then s = newSignal(function() out({ op = "watch", id = d.id }) end) signals[d.id] = s end return s end',
    '  return nil',
    'end',
    'Part.__newindex = function(p, k, v)',
    '  local d = dataOf(p)',
    '  if k == "name" then d.name = tostring(v):sub(1, 40) set(d, "name", d.name)',
    '  elseif k == "position" then if not isvec(v) then error("position must be a vec", 2) end d.x, d.y, d.z = v.x - d.w / 2, v.y - d.h / 2, v.z - d.d / 2 out({ op = "move", id = d.id, x = d.x, y = d.y, z = d.z })',
    '  elseif k == "size" then if not isvec(v) then error("size must be a vec", 2) end local c = center(d) d.w, d.h, d.d = math.max(0.1, math.min(1024, v.x)), math.max(0.1, math.min(1024, v.y)), math.max(0.1, math.min(1024, v.z)) d.x, d.y, d.z = c.x - d.w / 2, c.y - d.h / 2, c.z - d.d / 2 out({ op = "resize", id = d.id, x = d.x, y = d.y, z = d.z, w = d.w, h = d.h, d = d.d })',
    '  elseif k == "color" then if type(v) ~= "string" or not v:match("^#%x%x%x%x%x%x$") then error("color must look like \\"#ff0000\\" (use color(r, g, b))", 2) end d.c = v set(d, "c", v)',
    '  elseif k == "collide" then d.noCollide = not v set(d, "noCollide", not v)',
    '  elseif k == "visible" then d.invisible = not v set(d, "invisible", not v)',
    '  elseif k == "deadly" then d.kill = v and true or false set(d, "kill", d.kill)',
    '  elseif k == "alpha" then d.alpha = math.max(0, math.min(1, tonumber(v) or 1)) set(d, "alpha", d.alpha)',
    '  elseif k == "climb" then d.climb = v and true or false set(d, "climb", d.climb)',
    '  else error("parts have no property \\"" .. tostring(k) .. "\\"", 2) end',
    'end',
    'Part.__tostring = function(p) local d = parts[rawget(p, "__id")] return "Part(" .. (d and d.name or "destroyed") .. ")" end',
    'G.world = {',
    '  find = function(name) for _, d in pairs(parts) do if d.name == name then return proxy(d) end end return nil end,',
    '  findAll = function(name) local r = {} for _, d in pairs(parts) do if d.name == name then insert(r, proxy(d)) end end return r end,',
    '  parts = function() local r = {} for _, d in pairs(parts) do insert(r, proxy(d)) end return r end,',
    '  create = function(o)',
    '    o = o or {} created = created + 1 if created > (rbxHooks.maxParts or 3000) then error("too many parts created by scripts", 2) end',
    '    local s = isvec(o.size) and o.size or vec(4, 1, 2) local c = isvec(o.position) and o.position or vec(0, 10, 0)',
    '    local d = { id = 100000 + created, name = tostring(o.name or "Part"):sub(1, 40), w = s.x, h = s.y, d = s.z, x = c.x - s.x / 2, y = c.y - s.y / 2, z = c.z - s.z / 2,',
    '      c = (type(o.color) == "string" and o.color:match("^#%x%x%x%x%x%x$")) and o.color or "#a3a2a5", noCollide = o.collide == false, invisible = o.visible == false, kill = o.deadly and true or false }',
    '    if o.shape == "wedge" or o.shape == "cwedge" or o.shape == "ball" or o.shape == "cyl" then d.shape = o.shape end',
    '    if o.shape == "mesh" and type(o.mesh) == "string" and o.mesh:match("^mesh_%w+$") then d.shape, d.mesh = "mesh", o.mesh end',
    '    if o.alpha then d.alpha = math.max(0, math.min(1, tonumber(o.alpha) or 1)) end if o.climb then d.climb = true end d.sf = o.sf if o.smooth then d.smooth = true end',
    '    parts[d.id] = d',
    '    if type(o.rot) == "table" or d.shape then local p = proxy(d) local rs = isvec(o.realSize) and o.realSize or s methods.place(p, c.x, c.y, c.z, o.rot, rs.x, rs.y, rs.z) end',
    '    out({ op = "new", part = d }) return proxy(d)',
    '  end,',
    '  setSpawn = function(v) if not isvec(v) then error("setSpawn needs a vec", 2) end out({ op = "spawn", x = v.x, y = v.y, z = v.z }) end,',
    '}',
    // ---- players
    'local players, pproxies = {}, {}',
    'local Player = {}',
    'local function pp(d) local p = pproxies[d.id] if not p then p = setmetatable({ __id = d.id }, Player) pproxies[d.id] = p end return p end',
    'local function pd(p) local d = players[rawget(p, "__id")] if not d then error("that player left", 3) end return d end',
    'local function cmd(d, c, a, b) if rbxHooks.cmd and rbxHooks.cmd(d, c, a, b) then return end out({ op = "player", id = d.id, cmd = c, a = a, b = b }) end',
    'local pm = {}',
    'function pm.teleport(p, v) local d = pd(p) if not isvec(v) then error("teleport needs a vec", 2) end cmd(d, "teleport", { x = v.x, y = v.y, z = v.z }) end',
    'function pm.damage(p, n) cmd(pd(p), "damage", tonumber(n) or 10) end',
    'function pm.heal(p, n) cmd(pd(p), "heal", tonumber(n) or 100) end',
    'function pm.kill(p) cmd(pd(p), "kill") end',
    'function pm.setSpeed(p, n) cmd(pd(p), "speed", math.max(0, math.min(100, tonumber(n) or 16))) end',
    'function pm.setJump(p, n) cmd(pd(p), "jump", math.max(0, math.min(150, tonumber(n) or 50))) end',
    'function pm.message(p, text, sub) cmd(pd(p), "toast", tostring(text):sub(1, 120), sub and tostring(sub):sub(1, 120) or nil) end',
    'function pm.setStat(p, name, v) local d = pd(p) name = tostring(name):sub(1, 16) if d.statN >= 4 and d.stats[name] == nil then error("up to 4 stats per player", 2) end if d.stats[name] == nil then d.statN = d.statN + 1 end d.stats[name] = v out({ op = "stats", id = d.id, stats = d.stats }) end',
    'function pm.getStat(p, name) return pd(p).stats[tostring(name)] end',
    'function pm.addStat(p, name, n) local v = (tonumber(pm.getStat(p, name)) or 0) + (tonumber(n) or 1) pm.setStat(p, name, v) return v end',
    'Player.__index = function(p, k)',
    '  if pm[k] then return pm[k] end',
    '  local d = pd(p)',
    '  if k == "name" then return d.name elseif k == "id" then return d.id elseif k == "position" then return vec(d.x, d.y, d.z)',
    '  elseif k == "health" then return d.health elseif k == "dead" then return d.dead elseif k == "isLocal" then return d.isMe elseif k == "isBot" then return d.bot',
    '  elseif k == "died" then d.died = d.died or newSignal() return d.died',
    '  elseif k == "team" then return d.team and d.team.name or nil elseif k == "teamColor" then return d.team and d.team.color or nil end',
    '  return nil',
    'end',
    'Player.__newindex = function() error("player properties are read-only; use methods like player:teleport()", 2) end',
    'Player.__tostring = function(p) local d = players[rawget(p, "__id")] return "Player(" .. (d and d.name or "left") .. ")" end',
    'local added, removedS, chatted = newSignal(), newSignal(), newSignal()',
    'G.players = { added = added, removed = removedS, chatted = chatted,',
    '  list = function() local r = {} for _, d in pairs(players) do insert(r, pp(d)) end return r end,',
    '  find = function(name) for _, d in pairs(players) do if d.name == name then return pp(d) end end return nil end,',
    '}',
    'local function addPlayer(o, silent) local d = { team = o.team, id = o.id, name = o.name, isMe = o.isMe and true or false, bot = o.bot and true or false, x = o.x or 0, y = o.y or 0, z = o.z or 0, health = 100, dead = false, stats = {}, statN = 0 } players[d.id] = d if d.isMe then G.players.me = pp(d) end if rbxHooks.player then rbxHooks.player(d) end if not silent then added:fire(pp(d)) end end',
    // ---- ui, sound, saved data
    'G.ui = {',
    '  toast = function(t, sub) out({ op = "ui", kind = "toast", text = tostring(t):sub(1, 120), sub = sub and tostring(sub):sub(1, 120) or nil }) end,',
    '  status = function(t) out({ op = "ui", kind = "status", text = t and tostring(t):sub(1, 160) or "" }) end,',
    '  announce = function(t, secs) out({ op = "ui", kind = "announce", text = tostring(t):sub(1, 80), secs = tonumber(secs) or 3 }) end,',
    '  image = function(id, secs) out({ op = "ui", kind = "image", id = tostring(id), secs = tonumber(secs) or 4 }) end,',
    '}',
    'G.sound = { play = function(name, volume) out({ op = "sound", name = tostring(name), volume = tonumber(volume) or 1 }) end }',
    // ---- require(assetId): Lua modules uploaded to the Eggverse asset library (the host loads them before the code runs)
    'local modules, loadedMods = {}, {}',
    'G.require = function(id)',
    '  id = tostring(id)',
    '  if loadedMods[id] ~= nil then return loadedMods[id] end',
    '  local src = modules[id]',
    '  if not src then error("module " .. id .. " is not available (use the id of a Lua module from the Eggverse asset library, written as require(\\"ast_...\\"))", 2) end',
    '  loadedMods[id] = false',
    '  local fn, err = compile(src, "=module " .. id, setmetatable({ script = { name = "module " .. id, Name = id } }, { __index = function(_, k) local v = rbxEnv[k] if v ~= nil then return v end return G[k] end }))',
    '  if not fn then error(err, 2) end',
    '  local r = fn()',
    '  if r == nil then r = true end',
    '  loadedMods[id] = r',
    '  return r',
    'end',
    'local saved = {}',
    'G.data = {',
    '  get = function(player, key) local d = pd(player) if not d.isMe then return nil end return saved[tostring(key)] end,',
    '  set = function(player, key, v) local d = pd(player) if not d.isMe then return end local t = type(v) if t ~= "number" and t ~= "string" and t ~= "boolean" and v ~= nil then error("data can save numbers, text or true/false", 2) end if t == "string" then v = v:sub(1, 4000) end key = tostring(key):sub(1, 64) if saved[key] == nil and v ~= nil then local n = 0 for _ in pairs(saved) do n = n + 1 end if n >= 200 then error("up to 200 saved keys per Nest", 2) end end saved[key] = v out({ op = "save", key = key, v = v }) end,',
    '}',
    // ---- keyboard, teams, sky
    'local keysDown, keyDown, keyUp = {}, newSignal(), newSignal()',
    'G.input = { keyDown = keyDown, keyUp = keyUp, isDown = function(k) return keysDown[tostring(k)] == true end }',
    'local teamList = {}',
    'G.teams = { list = function() local r = {} for i, t in ipairs(teamList) do r[i] = { name = t.name, color = t.color } end return r end,',
    '  of = function(p) local d = pd(p) return d.team and { name = d.team.name, color = d.team.color } or nil end,',
    '  set = function(p, name) local d = pd(p) for _, t in ipairs(teamList) do if t.name == name then if rbxHooks.cmd and rbxHooks.cmd(d, "team", name) then return true end out({ op = "team", id = d.id, name = t.name }) return true end end error("no team named " .. tostring(name), 2) end }',
    'G.sky = function(name) out({ op = "sky", sky = tostring(name) }) end',
    'local heartbeat = newSignal()',
    'G.game = { heartbeat = heartbeat, time = G.time }',
    'G.shared = {}',
    // ---- string.rep guard
    'string.dump = nil',
    'local rep = string.rep',
    'string.rep = function(s, n, sep) if #tostring(s) * (tonumber(n) or 0) > 100000 then error("string.rep result too big", 2) end return rep(s, n, sep) end',
    // ---- Admin Executor: extra commands, only for code run by the person who has executor access
    'local adminApi = {',
    '  announce = function(text) out({ op = "admin", cmd = "announce", text = tostring(text) }) end,',
    '  kick = function(p, reason) out({ op = "admin", cmd = "kick", name = type(p) == "table" and p.name or tostring(p), reason = reason and tostring(reason) or nil }) end,',
    '  mute = function(p, minutes, reason) out({ op = "admin", cmd = "mute", name = type(p) == "table" and p.name or tostring(p), minutes = tonumber(minutes) or 10, reason = reason and tostring(reason) or nil }) end,',
    '}',
    // ---- host events
    'function __dispatch(m)',
    '  local t = m.t',
    '  for k, v in pairs(m.modules or {}) do modules[k] = v end',
    '  if t == "init" then',
    '    for _, d in ipairs(m.parts or {}) do parts[d.id] = d end',
    '    for k, v in pairs(m.saved or {}) do saved[k] = v end',
    '    for _, tm in ipairs(m.teams or {}) do insert(teamList, { name = tostring(tm.name), color = tostring(tm.color) }) end',
    // players are known before scripts start (so LocalPlayer works); PlayerAdded fires for them right after
    '    for _, p in ipairs(m.players or {}) do addPlayer(p, true) end',
    '    if rbxHooks.init then rbxHooks.init(m) else',
    '      for _, s in ipairs(m.scripts or {}) do',
    '        local env = setmetatable({ script = { name = s.name } }, { __index = G })',
    '        local fn, err = compile(s.source, "=" .. s.name, env)',
    '        if not fn then out({ op = "error", text = err, script = s.name }) else insert(tasks, { co = co_create(fn), at = 0, args = pack(), script = s.name }) end',
    '      end',
    '    end',
    '    stage("Starting scripts…")',
    '    runReady()',
    '    for _, d in pairs(players) do added:fire(pp(d)) end',
    '  elseif t == "run" then',
    '    local env = setmetatable({ script = { name = m.name, Name = m.name, Parent = rbxEnv.workspace }, executor = { by = m.by, mine = m.mine and true or false }, admin = m.mine and adminApi or nil }, { __index = function(_, k) local v = rbxEnv[k] if v ~= nil then return v end return G[k] end })',
    '    local fn, err = compile(m.source, "=" .. m.name, env)',
    '    if not fn then out({ op = "error", text = err, script = m.name }) else insert(tasks, { co = co_create(fn), at = 0, args = pack(), script = m.name }) end',
    '  elseif t == "tick" then',
    '    clock = m.time or clock',
    '    for _, s in ipairs(m.players or {}) do local d = players[s.id] if d then local oldHealth = d.health d.x, d.y, d.z, d.health = s.x, s.y, s.z, s.health if rbxHooks.motion then rbxHooks.motion(d, oldHealth, s) end if s.dead and not d.dead and d.died then d.died:fire() end if d.dead and not s.dead and rbxHooks.respawn then rbxHooks.respawn(d) end d.dead = s.dead and true or false end end',
    '    heartbeat:fire(m.dt or 0)',
    '  elseif t == "touch" then local s = signals[m.part] local d = players[m.player] if s and d and parts[m.part] then s:fire(pp(d)) end',
    '  elseif t == "padd" then addPlayer(m.p)',
    '  elseif t == "prem" then local d = players[m.id] if d then removedS:fire(pp(d)) if rbxHooks.leave then rbxHooks.leave(d) end players[m.id] = nil end',
    '  elseif t == "chat" then local d = players[m.id] if d then chatted:fire(pp(d), m.text) end',
    '  elseif t == "key" then local k = tostring(m.key) keysDown[k] = m.down and true or nil if m.down then keyDown:fire(k) else keyUp:fire(k) end',
    '  elseif t == "team" then local d = players[m.id] if d then d.team = m.team end',
    '  elseif rbxHooks.event then rbxHooks.event(m)',
    '  end',
    '  if rbxHooks.sync then rbxHooks.sync() end',
    '  runReady()',
    '  if rbxHooks.after then rbxHooks.after() end',
    'end'
  ].join('\n');

  if (!root.EggLuaSync && typeof require === 'function') { try { root.EggLuaSync = require('./lua-sync.js'); } catch (e) { /* the browser loads it by itself */ } }
  function create(fengari, onOut, opts) {
    opts = opts || {};
    var lua = fengari.lua, lauxlib = fengari.lauxlib, lualib = fengari.lualib, S = fengari.to_luastring;
    var L = lauxlib.luaL_newstate();
    // user code gets LIMIT instructions each time it runs until its next wait(); the engine's own work (building
    // the object tree of a big game, GUI snapshots) only has a much larger safety cap, so it never stops a game
    var LIMIT = opts.budget || 3000000, SAFE = opts.safeBudget || 400000000, used = 0, inUser = false, outbox = [];
    [['_G', lualib.luaopen_base], ['coroutine', lualib.luaopen_coroutine], ['table', lualib.luaopen_table], ['string', lualib.luaopen_string], ['math', lualib.luaopen_math], ['utf8', lualib.luaopen_utf8]].forEach(function (l) {
      lauxlib.luaL_requiref(L, S(l[0]), l[1], 1); lua.lua_pop(L, 1);
    });
    // remove anything that loads code from outside or reaches the host
    ['dofile', 'loadfile', 'load', 'loadstring', 'require', 'collectgarbage', 'module', 'package', 'debug', 'os', 'io', 'js', 'fengari'].forEach(function (k) { lua.lua_pushnil(L); lua.lua_setglobal(L, S(k)); });

    var KEY = Object.create(null); // field names repeat a lot (big object trees), so convert each once
    function push(v, depth) {
      depth = depth || 0;
      if (v === null || v === undefined || depth > 8) lua.lua_pushnil(L);
      else if (typeof v === 'boolean') lua.lua_pushboolean(L, v);
      else if (typeof v === 'number' && (v | 0) === v) lua.lua_pushinteger(L, v);
      else if (typeof v === 'number') lua.lua_pushnumber(L, v);
      else if (typeof v === 'string') lua.lua_pushstring(L, S(v));
      else if (Array.isArray(v)) { lua.lua_createtable(L, v.length, 0); for (var i = 0; i < v.length; i++) { push(v[i], depth + 1); lua.lua_rawseti(L, -2, i + 1); } }
      else if (typeof v === 'object') { lua.lua_newtable(L); for (var k in v) { if (!Object.prototype.hasOwnProperty.call(v, k)) continue; push(v[k], depth + 1); lua.lua_setfield(L, -2, KEY[k] || (KEY[k] = S(k))); } }
      else lua.lua_pushnil(L);
    }
    function read(L, idx, depth) {
      depth = depth || 0; idx = lua.lua_absindex(L, idx);
      var t = lua.lua_type(L, idx);
      if (t === lua.LUA_TBOOLEAN) return lua.lua_toboolean(L, idx);
      if (t === lua.LUA_TNUMBER) return lua.lua_tonumber(L, idx);
      if (t === lua.LUA_TSTRING) return lua.lua_tojsstring(L, idx);
      if (t !== lua.LUA_TTABLE || depth > 6) return null;
      var o = {}, arr = [], isArr = true, n = 0;
      lua.lua_pushnil(L);
      while (lua.lua_next(L, idx) !== 0) {
        if (++n > 4000) { lua.lua_pop(L, 2); break; }
        var kt = lua.lua_type(L, -2), val = read(L, -1, depth + 1);
        if (kt === lua.LUA_TNUMBER) { var kn = lua.lua_tonumber(L, -2); arr[kn - 1] = val; o[kn] = val; }
        else if (kt === lua.LUA_TSTRING) { isArr = false; o[lua.lua_tojsstring(L, -2)] = val; }
        lua.lua_pop(L, 1);
      }
      return isArr && n ? arr : o;
    }
    lua.lua_pushjsfunction(L, function (L2) { if (outbox.length < 5000) outbox.push(read(L2, 1)); return 0; });
    lua.lua_setglobal(L, S('__out'));
    lua.lua_pushjsfunction(L, function (L2) { used = 0; inUser = lua.lua_toboolean(L2, 1); return 0; });
    lua.lua_setglobal(L, S('__reset'));
    lua.lua_pushjsfunction(L, function (L2) { if (opts.progress) opts.progress(lua.lua_tojsstring(L2, 1)); return 0; });
    lua.lua_setglobal(L, S('__stage'));
    // JSON for the messages between players
    function deep(v, d) {
      if (v === null || v === undefined || d > 60) lua.lua_pushnil(L); else if (typeof v !== 'object') push(v);
      else if (Array.isArray(v)) { lua.lua_createtable(L, v.length, 0); for (var i = 0; i < v.length; i++) { deep(v[i], d + 1); lua.lua_rawseti(L, -2, i + 1); } }
      else { lua.lua_newtable(L); for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) { deep(v[k], d + 1); lua.lua_setfield(L, -2, KEY[k] || (KEY[k] = S(k))); } }
    }
    function flat(L2, idx, d) {
      idx = lua.lua_absindex(L2, idx); var t = lua.lua_type(L2, idx);
      if (t !== lua.LUA_TTABLE) return t === lua.LUA_TBOOLEAN ? lua.lua_toboolean(L2, idx) : t === lua.LUA_TNUMBER ? lua.lua_tonumber(L2, idx) : t === lua.LUA_TSTRING ? lua.lua_tojsstring(L2, idx) : null;
      if (d > 60) return null;
      var n = lua.lua_rawlen(L2, idx), o, c = 0;
      if (n) { o = []; for (var i = 1; i <= n; i++) { lua.lua_rawgeti(L2, idx, i); o.push(flat(L2, -1, d + 1)); lua.lua_pop(L2, 1); } return o; }
      o = {}; lua.lua_pushnil(L2);
      while (lua.lua_next(L2, idx) !== 0) { if (lua.lua_type(L2, -2) === lua.LUA_TSTRING) { o[lua.lua_tojsstring(L2, -2)] = flat(L2, -1, d + 1); c++; } lua.lua_pop(L2, 1); }
      return o;
    }
    lua.lua_pushjsfunction(L, function (L2) { lua.lua_pushstring(L2, S(JSON.stringify(flat(L2, 1, 0)))); return 1; }); lua.lua_setglobal(L, S('__enc'));
    lua.lua_pushjsfunction(L, function (L2) { var v = null; try { v = JSON.parse(lua.lua_tojsstring(L2, 1)); } catch (e) { /* nil */ } var keep = L; L = L2; try { deep(v, 0); } finally { L = keep; } return 1; }); lua.lua_setglobal(L, S('__dec'));
    // compile(source, chunkname, env): text only, never bytecode
    lua.lua_pushjsfunction(L, function (L2) {
      var src = lauxlib.luaL_checklstring(L2, 1), name = lauxlib.luaL_checklstring(L2, 2);
      if (src.length > 200000) { lua.lua_pushnil(L2); lua.lua_pushstring(L2, S('script is too long')); return 2; }
      var st = lauxlib.luaL_loadbufferx(L2, src, src.length, name, S('t'));
      if (st !== lua.LUA_OK) { lua.lua_pushnil(L2); lua.lua_insert(L2, -2); return 2; }
      lua.lua_pushvalue(L2, 3);
      if (!lua.lua_setupvalue(L2, -2, 1)) lua.lua_pop(L2, 1);
      return 1;
    });
    lua.lua_setglobal(L, S('__compile'));
    // instruction budget: hooks are inherited by coroutines created later
    lua.lua_sethook(L, function (L2) { used += 1000; if (used > (inUser ? LIMIT : SAFE)) { used = 0; lauxlib.luaL_error(L2, S(inUser ? 'script ran too long without wait() (endless loop?)' : 'the game is too big for scripts to start')); } }, lua.LUA_MASKCOUNT, 1000);
    var full = PRELUDE.replace(/\nfunction __dispatch/, function () { return '\n' + (root.EggLuaRoblox || '').replace('--@SYNC', function () { return root.EggLuaSync || ''; }) + '\nfunction __dispatch'; });
    if (lauxlib.luaL_dostring(L, S(full)) !== lua.LUA_OK) throw new Error('Lua prelude failed: ' + lua.lua_tojsstring(L, -1));

    function dispatch(msg) {
      used = 0; inUser = false;
      lua.lua_getglobal(L, S('__dispatch'));
      push(msg);
      var failure;
      if (lua.lua_pcall(L, 1, 0, 0) !== lua.LUA_OK) {
        failure = String(lua.lua_tojsstring(L, -1));
        outbox.push({ op: 'error', text: failure });
        lua.lua_pop(L, 1);
      }
      if (outbox.length) { var o = outbox; outbox = []; onOut(o); }
      return failure;
    }
    return { dispatch: dispatch };
  }
  /* The same runtime on Lua compiled to WebAssembly (vendor/wasmoon.js), many times faster. A message goes in as the
   * text of a Lua table and what the scripts ask for comes out as JSON, so each message crosses only once.
   * Time is the limit here, as in Roblox: a script that runs 10 seconds without wait() is stopped. */
  var HEAD = [
    'local load, concat, format, floor, jsOut, jsDec = load, table.concat, string.format, math.floor, __out, __dec',
    'local ESC = {} for i = 0, 31 do ESC[string.char(i)] = format("\\\\u%04x", i) end ESC["\\""] = "\\\\\\"" ESC["\\\\"] = "\\\\\\\\"',
    'local function put(v, b, d)',
    '  local t = type(v)',
    '  if t == "string" then b[#b + 1] = "\\"" .. v:gsub("[%c\\"\\\\]", ESC) .. "\\""',
    '  elseif t == "number" then if v ~= v or v == math.huge or v == -math.huge then b[#b + 1] = "null" elseif v == floor(v) and v < 1e15 and v > -1e15 then b[#b + 1] = format("%d", v) else b[#b + 1] = format("%.10g", v) end',
    '  elseif t == "boolean" then b[#b + 1] = v and "true" or "false"',
    '  elseif t ~= "table" or d > 60 then b[#b + 1] = "null"',
    '  elseif rawlen(v) > 0 then b[#b + 1] = "[" for i = 1, rawlen(v) do if i > 1 then b[#b + 1] = "," end put(rawget(v, i), b, d + 1) end b[#b + 1] = "]"',
    '  else b[#b + 1] = "{" local first = true for k, x in next, v do if type(k) == "string" or type(k) == "number" then if first then first = false else b[#b + 1] = "," end put(tostring(k), b, d) b[#b + 1] = ":" put(x, b, d + 1) end end b[#b + 1] = "}" end',
    'end',
    '__enc = function(v) local b = {} put(v, b, 0) return concat(b) end',
    '__dec = function(s) local src = jsDec(tostring(s)) if not src then return nil end local f = load(src, "=data", "t", {}) return f and f() end',
    'local box, boxN = {}, 0',
    '__out = function(op) if boxN < 20000 then boxN = boxN + 1 local b = {} put(op, b, 0) box[boxN] = concat(b) end end',
    '__compile = function(src, name, env) if #src > 200000 then return nil, "script is too long" end return load(src, name, "t", env) end',
    '__flush = function() if boxN > 0 then local s = "[" .. concat(box, ",") .. "]" box, boxN = {}, 0 jsOut(s) end end',
    'for _, k in ipairs({ "dofile", "loadfile", "load", "loadstring", "require", "collectgarbage", "module", "package", "debug", "os", "io", "warn" }) do _G[k] = nil end',
    ''].join('\n');
  // a value as Lua source. Strings only use escapes Lua reads as single bytes, so nothing in them can end the string
  function source(v, d) {
    if (v === null || v === undefined || d > 60) return 'nil';
    if (typeof v === 'number') return v !== v ? '(0/0)' : v === Infinity ? 'math.huge' : v === -Infinity ? '-1e999' : Number.isInteger(v) && Math.abs(v) < 1e15 ? String(v) : /[.e]/.test(String(v)) ? String(v) : v + '.0';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (typeof v === 'string') return quote(v);
    if (Array.isArray(v)) { var l = []; for (var i = 0; i < v.length; i++) l.push(source(v[i], d + 1)); return '{' + l.join(',') + '}'; }
    if (typeof v !== 'object') return 'nil';
    var o = []; for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k) && v[k] != null) o.push('[' + quote(k) + ']=' + source(v[k], d + 1));
    return '{' + o.join(',') + '}';
  }
  function quote(s) { return '"' + s.replace(/[\x00-\x1f"\\\x7f]/g, function (c) { return '\\' + ('00' + c.charCodeAt(0)).slice(-3); }) + '"'; }
  function createWasm(wasm, onOut, opts) {
    opts = opts || {};
    if (!root.EggLuaSync && typeof require === 'function') { try { root.EggLuaSync = require('./lua-sync.js'); } catch (e) { /* the browser loads it by itself */ } }
    var L = wasm.luaL_newstate(), M = wasm.module, LIMIT = opts.seconds ? opts.seconds * 1000 : 10000, SAFE = 60000, from = Date.now(), inUser = false;
    function lib(name, open) { M.ccall('luaL_requiref', null, ['number', 'string', 'number', 'number'], [L, name, open, 1]); wasm.lua_settop(L, -2); }
    void lib;
    ['base', 'coroutine', 'table', 'string', 'math', 'utf8'].forEach(function (n) { wasm['luaopen_' + n](L); if (n === 'base') wasm.lua_settop(L, -2); else wasm.lua_setglobal(L, n); });
    function fn(name, f) { wasm.lua_pushcclosure(L, M.addFunction(f, 'ii'), 0); wasm.lua_setglobal(L, name); }
    fn('__out', function (l) { onOut(JSON.parse(wasm.lua_tolstring(l, 1, null))); return 0; });
    fn('__dec', function (l) { var t; try { t = 'return ' + source(JSON.parse(wasm.lua_tolstring(l, 1, null)), 0); } catch (e) { return 0; } text(l, t); return 1; });
    fn('__reset', function (l) { from = Date.now(); inUser = !!wasm.lua_toboolean(l, 1); return 0; });
    fn('__stage', function (l) { if (opts.progress) opts.progress(wasm.lua_tolstring(l, 1, null)); return 0; });
    var hook = M.addFunction(function (l) {
      if (opts.memory && inUser && M.HEAPU8.length > opts.memory) { wasm.lua_pushstring(l, 'this game uses too much memory'); wasm.lua_error(l); }
      if (Date.now() - from < (inUser ? LIMIT : SAFE)) return;
      from = Date.now(); wasm.lua_pushstring(l, inUser ? 'script ran too long without wait() (endless loop?)' : 'the game is too big for scripts to start'); wasm.lua_error(l);
    }, 'vii');
    wasm.lua_sethook(L, hook, 8, 200000); // LUA_MASKCOUNT; coroutines made later have it too
    function text(l, s) { var n = M.lengthBytesUTF8(s), p = M._malloc(n + 1); M.stringToUTF8(s, p, n + 1); wasm.lua_pushlstring(l, p, n); M._free(p); }
    function run(src, name) { // the source is copied to the heap: a big game does not fit the stack
      var n = M.lengthBytesUTF8(src), p = M._malloc(n + 1); M.stringToUTF8(src, p, n + 1);
      var bad = wasm.luaL_loadbufferx(L, p, n, name, 't'); M._free(p);
      if (!bad) bad = wasm.lua_pcallk(L, 0, 0, 0, 0, null);
      if (!bad) return null; var e = wasm.lua_tolstring(L, -1, null); wasm.lua_settop(L, -2); return String(e);
    }
    var full = PRELUDE.replace(/\nfunction __dispatch/, function () { return '\n' + (root.EggLuaRoblox || '').replace('--@SYNC', function () { return root.EggLuaSync || ''; }) + '\nfunction __dispatch'; });
    var bad = run('do ' + HEAD + ' end ' + full, '=runtime'); if (bad) throw new Error('Lua prelude failed: ' + bad);
    return { wasm: true, dispatch: function (msg) {
      from = Date.now(); inUser = false;
      var failure = run('__dispatch(' + source(msg, 0) + ')', '=message') || undefined; if (failure) onOut([{ op: 'error', text: failure }]);
      from = Date.now(); run('__flush()', '=flush'); return failure;
    } };
  }
  root.EggLuaCore = { create: create, createWasm: createWasm };
  if (typeof module === 'object' && module.exports) module.exports = root.EggLuaCore;
})(typeof self !== 'undefined' ? self : this);
