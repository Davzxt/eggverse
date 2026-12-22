/*
 * One shared game for everyone in a room, like a Roblox server (part of js/lua-roblox.js, which includes this text).
 *
 * The room's host runs the server Scripts and the physics: a locked-down process of the Eggverse server
 * (server/src/roomhost.js), or a player's browser when the server has no room for one more. The players run only their
 * LocalScripts and receive what the host's Scripts change. If a player was the host and leaves, another one becomes the
 * host and the game's server side starts again.
 *
 *   X.role   "solo" (alone, or not online), "wait" (not connected yet), "host", "client"
 *   side     "s" code of a Script, "c" code of a LocalScript, nil the engine. What a LocalScript changes stays local.
 *   nid      the name of an object that is the same for every player: "n12" (object 12 of the file), "sWorkspace",
 *            "p:<player>", "c:<player>/Torso", "h3.100200" (made by the host)
 */
(function (root) {
  'use strict';
  root.EggLuaSync = String.raw`
X.side = function() return current and current.side end
X.role = "solo"
local fireS -- fires only what server Scripts (and the engine) connected
do
local byNid, ever, pend, pendL, events, created, treeL = {}, {}, {}, {}, {}, {}, {}
local HOLD = { Workspace = 1, ReplicatedStorage = 1, ReplicatedFirst = 1, Lighting = 1, SoundService = 1, Teams = 1, Players = 1, StarterGui = 1, StarterPack = 1, StarterPlayer = 1, Chat = 1 }
local GEOK = { Position = 1, CFrame = 1, Size = 1, Orientation = 1, Rotation = 1, Color = 1, BrickColor = 1, Transparency = 1, CanCollide = 1 }
local LOOK = { Anchored = 1, Shape = 1 }
fireS = function(t, name, ...) local s = D(t).sig and D(t).sig[name] if s then for _, c in ipairs(s.fns) do if c.on and c.side ~= "c" then spawnTask(c.fn, ...) tasks[#tasks].side = c.side end end end end
X.fireS = fireS
local function pidOf(pl) if pl.isLocal then return X.myId or "me" end return pl.id end
local function plBy(id) if id == X.myId or id == "me" then return me end local pd = players[id] return pd and pp(pd) or nil end
X.pidOf = pidOf
local function nid(t)
  if not isInst(t) then return nil end local d = D(t)
  if d.nid then return d.nid elseif d.plr then return "p:" .. pidOf(d.plr) elseif d.pl and d.cls == "Motor6D" then return "j:" .. pidOf(d.pl) .. "/" .. d.name elseif d.pl then return "c:" .. pidOf(d.pl) .. (d.cls == "Model" and "" or "/" .. d.name)
  elseif d.eng and isInst(d.parent) and D(d.parent).plr then return "p:" .. pidOf(D(d.parent).plr) .. "/" .. d.name end
  return nil
end
local function find(n)
  if type(n) ~= "string" then return nil end
  local t = byNid[n] if t then return t end
  local kind, id, rest = n:match("^([pcj]):([^/]+)/?(.*)$") local pl = kind and plBy(id) if not pl then return nil end
  t = kind == "p" and plrInst(pl) or charOf(pl)
  if kind == "j" then for _, l in ipairs(D(t).kids) do for _, m in ipairs(D(l).kids) do if D(m).name == rest and D(m).pl then return m end end end return nil end
  if rest ~= "" then for _, k in ipairs(D(t).kids) do if D(k).name == rest and (D(k).eng or D(k).pl) then return k end end return nil end
  return t
end
X.nid, X.find = nid, find
local function r3(v) return math.floor(v * 1000 + 0.5) / 1000 end
local function enc(v, depth)
  depth = depth or 0 local ty = type(v)
  if ty == "number" or ty == "string" or ty == "boolean" then return v end
  if ty ~= "table" or depth > 12 then return { T = "n" } end
  if isInst(v) then return { T = "i", v = nid(v) }
  elseif isV(v) then return { T = "v", x = v.X, y = v.Y, z = v.Z }
  elseif isCF(v) then local o = { v.p.X, v.p.Y, v.p.Z } for i = 1, 9 do o[i + 3] = v.r[i] end return { T = "f", v = o }
  elseif getmetatable(v) == C3 then return { T = "c", x = v.R, y = v.G, z = v.B } elseif getmetatable(v) == BCm then return { T = "b", v = v.__hex }
  elseif getmetatable(v) == V2 then return { T = "2", x = v.X, y = v.Y }
  elseif type(rawget(v, "X")) == "table" and v.X.Scale then return { T = "u", v = { v.X.Scale, v.X.Offset, v.Y.Scale, v.Y.Offset } }
  elseif rawget(v, "Scale") and rawget(v, "Offset") then return { T = "d", x = v.Scale, y = v.Offset } end
  local ks, vs, n = {}, {}, 0
  for k, x in pairs(v) do if (type(k) == "number" or type(k) == "string") and type(x) ~= "function" and n < 5000 then n = n + 1 ks[n] = k vs[n] = enc(x, depth + 1) end end
  if n == #v then for i = 1, n do vs[i] = enc(v[i], depth + 1) end return { T = "a", v = vs } end
  return { T = "o", k = ks, v = vs }
end
local function dec(v)
  if type(v) ~= "table" then return v end local T, a = v.T, v.v
  if T == "i" then return find(a) elseif T == "v" then return V(v.x, v.y, v.z)
  elseif T == "f" then return CFr(V(a[1], a[2], a[3]), { a[4], a[5], a[6], a[7], a[8], a[9], a[10], a[11], a[12] })
  elseif T == "c" then return C(v.x, v.y, v.z) elseif T == "b" then return bcHex(a) elseif T == "2" then return V2n(v.x, v.y)
  elseif T == "u" then return R.UDim2.new(a[1], a[2], a[3], a[4]) elseif T == "d" then return R.UDim.new(v.x, v.y)
  elseif T == "a" then local r = {} for i, x in ipairs(a or {}) do r[i] = dec(x) end return r
  elseif T == "o" then local r = {} for i, k in ipairs(v.k or {}) do r[k] = dec(a[i]) end return r end
  return nil
end
local function args(...) local n, r = select("#", ...), {} for i = 1, n do r[i] = enc((select(i, ...))) end return r end
local function unargs(a) a = type(a) == "table" and a or {} local r = {} for i = 1, #a do r[i] = dec(a[i]) end return unpack(r, 1, #a) end
-- messages: lists of small tables as JSON, in pieces that fit one network message
local function send(ops, to)
  local buf, n = {}, 0
  local function push() if #buf > 0 then out({ op = "net", to = to, d = "[" .. table.concat(buf, ",") .. "]" }) buf, n = {}, 0 end end
  for _, o in ipairs(ops) do local s = jsonOut(o)
    if #s > 28000 then warnOnce("netbig", "Something too big to share with the other players was left out (28,000 characters).")
    else if n + #s > 28000 then push() end buf[#buf + 1] = s n = n + #s + 1 end end
  push()
end
X.toHost = function(o) if X.role == "client" then send({ o }, "host") end end
local function toPlayer(pl, o) if X.role == "host" and not pl.isLocal then events[#events + 1] = { to = pl.id, o = o } end end
local function toAll(o) if X.role == "host" and X.net then events[#events + 1] = { o = o } end end
------------------------------------------------ what changed
X.limbJoint = function(d) return d.pl and d.cls == "Motor6D" end
local function tracked() if not X.sync or X.quiet or X.side() == "c" and not X.applying then return false end return X.role ~= "client" or X.applying end
local function mark(t, k)
  local e = ever[t] if not e then e = {} ever[t] = e end e[k] = true
  if X.role == "host" and X.net and not X.applying then local p = pend[t] if not p then p = {} pend[t] = p pendL[#pendL + 1] = t end p[k] = true end
end
-- before the first change of an object from the file: keep how it was, for a new start
X.pre = function(d, k) if d.n0 and not d.p0 and not GEOK[k] then local c = {} for a, b in pairs(d.props) do c[a] = b end d.p0 = c end end
X.changed = function(t, k)
  if not X.sync then return end local d = D(t)
  if X.limbJoint(d) and not d.nid then d.nid = nid(t) byNid[d.nid] = t end
  if d.nid and (not d.pl or X.limbJoint(d)) and not d.plr and tracked() then if d.geo and GEOK[k] then return end mark(t, LOOK[k] and "%l" or k) end
  if X.propHook then X.propHook(t, d, k) end
end
X.geoChanged = function(t, what) local d = D(t) if X.sync and d.nid and tracked() then mark(t, what == "place" and "%g" or "%l") end end
X.attrChanged = function(t, k) local d = D(t) if X.sync and d.nid and tracked() then mark(t, "@" .. k) end end
X.tagChanged = function(t, k) local d = D(t) if X.sync and d.nid and tracked() then mark(t, "#" .. k) end end
local function held(p) local g = 0 while isInst(p) and g < 300 do local d = D(p) if HOLD[d.cls] and D(p).parent == gameI then return true end p = d.parent g = g + 1 end return false end
local function name(t) local d = D(t) if d.nid or d.pl or d.plr or d.eng then return end d.nid = "h" .. (X.epoch or 0) .. "." .. d.uid byNid[d.nid] = t created[#created + 1] = t end
hooks.reparent[#hooks.reparent + 1] = function(t, old, new)
  local d = D(t) if not X.sync or d.pl or d.plr or d.eng or not X.begun and not X.applying or not tracked() then return end
  if d.nid then mark(t, "Parent") elseif new ~= nil and held(new) then for _, x in ipairs(descendants(t, { t })) do name(x) end mark(t, "+") end
end
------------------------------------------------ sending
local function geoOf(g) local x, y, z, w = rToQuat(g.r) return { r3(g.p.X), r3(g.p.Y), r3(g.p.Z), r3(g.s.X), r3(g.s.Y), r3(g.s.Z), r3(x), r3(y), r3(z), r3(w) } end
local function lookOf(g) return { g.c, g.alpha, g.collide and 1 or 0, g.anchored and 1 or 0, g.shape or "", g.mesh or "", g.climb and 1 or 0, g.smooth and 1 or 0 } end
local function entry(t, late)
  local d = D(t) local e = { i = d.nid, c = d.cls, n = d.name, p = nid(d.parent), k = {}, v = {} }
  for k, v in pairs(d.props) do if type(k) == "string" and type(v) ~= "function" then if isInst(v) then late[#late + 1] = { o = "s", i = d.nid, k = k, v = v } else e.k[#e.k + 1] = k e.v[#e.k] = enc(v) end end end
  if d.geo then e.g, e.l = geoOf(d.geo), lookOf(d.geo) end
  if d.attr and next(d.attr) then e.a = enc(d.attr) end if d.tags and next(d.tags) then e.t = M.GetTags(t) end
  if d.sn then e.s = d.sn end if d.rc then e.r = d.rc end if d.gnode or d.node then e.d = d.gnode or d.node end
  return e
end
local function propOps(t, ks, ops)
  local d = D(t)
  for k in pairs(ks) do
    if k == "%g" then if d.geo then ops[#ops + 1] = { o = "g", i = d.nid, v = geoOf(d.geo) } end
    elseif k == "%l" then if d.geo then ops[#ops + 1] = { o = "l", i = d.nid, v = lookOf(d.geo) } end
    elseif k == "Name" then ops[#ops + 1] = { o = "n", i = d.nid, v = d.name }
    elseif k == "Parent" or k == "+" then
    elseif k:sub(1, 1) == "@" then ops[#ops + 1] = { o = "a", i = d.nid, k = k:sub(2), v = enc(d.attr and d.attr[k:sub(2)]) }
    elseif k:sub(1, 1) == "#" then ops[#ops + 1] = { o = "t", i = d.nid, k = k:sub(2), v = M.HasTag(t, k:sub(2)) }
    else ops[#ops + 1] = { o = "s", i = d.nid, k = k, v = enc(d.props[k]) } end
  end
end
local lastFlush = 0
X.flush = function(now)
  if #pendL == 0 and #events == 0 then return end
  if X.role ~= "host" or not X.net then pend, pendL, events = {}, {}, {} return end
  local gap = #pendL > 200 and 0.2 or #pendL > 60 and 0.1 or 0.066
  if not now and #events == 0 and clock - lastFlush < gap then return end
  lastFlush = clock
  local L, P, E = pendL, pend, events pend, pendL, events = {}, {}, {}
  local ops, late, gone = {}, {}, {}
  for _, t in ipairs(L) do local ks, d = P[t], D(t)
    if not ks then
    elseif d.destroyed then if not ks["+"] then gone[#gone + 1] = d.nid end P[t] = nil
    elseif ks["+"] then
      local list = descendants(t, { t })
      for i = 1, #list, 40 do local es = {} for j = i, math.min(#list, i + 39) do es[#es + 1] = entry(list[j], late) if list[j] ~= t then P[list[j]] = nil end end ops[#ops + 1] = { o = "+", l = es } end
      P[t] = nil
    end
  end
  for _, t in ipairs(L) do local ks = P[t] if ks and ks.Parent then ops[#ops + 1] = { o = "p", i = D(t).nid, p = nid(D(t).parent) } end end
  if #gone > 0 then for i = 1, #gone, 200 do ops[#ops + 1] = { o = "x", l = { unpack(gone, i, math.min(#gone, i + 199)) } } end end
  for _, l in ipairs(late) do l.v = enc(l.v) ops[#ops + 1] = l end
  -- when thousands of parts move at once, each message carries a share of them and the rest goes in the next ones
  local moving = 0
  for _, t in ipairs(L) do local ks = P[t] if ks then
    if ks["%g"] then moving = moving + 1 if moving > 450 then ks["%g"] = nil pend[t] = { ["%g"] = true } pendL[#pendL + 1] = t end end
    propOps(t, ks, ops) end end
  if #ops > 0 then send(ops) end
  local i = 1
  while i <= #E do local to, l = E[i].to, {} while i <= #E and E[i].to == to do l[#l + 1] = E[i].o i = i + 1 end send(l, to) end
end
-- everything that is different from the file, for someone who just came in
local function snapshot(to)
  X.flush(true)
  local ops, late, sent, live = { { o = "snap0" } }, {}, {}, {}
  local function emit(t) if sent[t] then return end sent[t] = true local par = D(t).parent if isInst(par) and D(par).nid and not D(par).n0 then emit(par) end
    if nid(par) then ops[#ops + 1] = { o = "+", l = { entry(t, late) } } end end
  for _, t in ipairs(created) do if not D(t).destroyed then live[#live + 1] = t end end created = live
  for _, t in ipairs(live) do emit(t) end
  local gone = {}
  for t, ks in pairs(ever) do local d = D(t) if d.n0 then if d.destroyed then gone[#gone + 1] = d.nid elseif ks.Parent then ops[#ops + 1] = { o = "p", i = d.nid, p = nid(d.parent) } end end end
  for i = 1, #gone, 200 do ops[#ops + 1] = { o = "x", l = { unpack(gone, i, math.min(#gone, i + 199)) } } end
  for _, l in ipairs(late) do l.v = enc(l.v) ops[#ops + 1] = l end
  for t, ks in pairs(ever) do if D(t).n0 and not D(t).destroyed then propOps(t, ks, ops) end end
  ops[#ops + 1] = { o = "snap1" } send(ops, to)
end
------------------------------------------------ receiving
local function setGeo(g, v) g.p = V(v[1], v[2], v[3]) g.s = V(v[4], v[5], v[6]) g.r = quatToR(v[7], v[8], v[9], v[10]) end
local function setLook(g, l) g.c, g.alpha, g.collide, g.anchored = l[1], l[2], l[3] == 1, l[4] == 1 g.shape = l[5] ~= "" and l[5] or nil g.mesh = l[6] ~= "" and l[6] or nil g.climb, g.smooth = l[7] == 1, l[8] == 1 or nil end
local calls, callN = {}, 0
local function call(o, sendIt) -- RemoteFunction: ask, then wait for the answer
  callN = callN + 1 local id, s = (X.myId or "me") .. ":" .. callN, newSignal() calls[id] = s o.q = id o.b = X.myId sendIt(o)
  delay(30, function() if calls[id] then calls[id] = nil s:fire(false, "The other side did not answer") end end)
  local r = pack(s:wait()) if not r[1] then error(tostring(r[2]), 3) end return unpack(r, 2, r.n)
end
local function answer(o, fn, reply, ...)
  local a = pack(...) spawnTask(function()
    local r if type(fn) ~= "function" then r = pack(false, "Nothing is set to answer this call") else r = pack(pcall(fn, unpack(a, 1, a.n))) end
    reply({ o = "r", q = o.q, ok = r[1] == true, a = args(unpack(r, 2, r.n)) }) end)
end
local reset
local IN = {}
IN["+"] = function(o)
  local new, roots = {}, {}
  for _, e in ipairs(o.l) do if not byNid[e.i] then
    local t = newInst(e.c, e.n) local d = D(t) d.nid = e.i byNid[e.i] = t created[#created + 1] = t new[e.i] = t
    if e.g then d.geo = {} setGeo(d.geo, e.g) setLook(d.geo, e.l) end
    for i, k in ipairs(e.k or {}) do d.props[k] = dec(e.v[i]) end
    if e.a then d.attr = dec(e.a) end for _, g in ipairs(e.t or {}) do M.AddTag(t, g) end
    -- code never comes from the network: only which script of the published game this is a copy of
    if e.s and D(t).cls:find("Script") and X.srcNode[e.s] then srcOf[t] = X.srcNode[e.s] d.sn = e.s end
    d.rc = e.r d.gnode = e.d
    local par = new[e.p] if par then d.parent = par table.insert(D(par).kids, t) else roots[#roots + 1] = { t, e.p } end
  end end
  for _, r in ipairs(roots) do setParent(r[1], find(r[2])) end
end
IN.p = function(o) local t = find(o.i) if t then setParent(t, find(o.p)) end end
IN.x = function(o) for _, i in ipairs(o.l) do local t = byNid[i] if t then M.Destroy(t) if not D(t).n0 then byNid[i] = nil end end end end
IN.s = function(o) local t = find(o.i) if t then t[o.k] = dec(o.v) end end
IN.n = function(o) local t = find(o.i) if t then t.Name = o.v end end
IN.a = function(o) local t = find(o.i) if t then M.SetAttribute(t, o.k, dec(o.v)) end end
IN.t = function(o) local t = find(o.i) if t then if o.v then M.AddTag(t, o.k) else M.RemoveTag(t, o.k) end end end
IN.g = function(o) local t = find(o.i) if t and D(t).geo then setGeo(D(t).geo, o.v) rbxHooks.smooth = true pushGeo(t, "place") rbxHooks.smooth = nil changed(t, "CFrame") end end
IN.l = function(o) local t = find(o.i) if t and D(t).geo then local g = D(t).geo local c, a, co = g.c, g.alpha, g.collide setLook(g, o.v) if c ~= g.c then pushGeo(t, "c") end if a ~= g.alpha then pushGeo(t, "alpha") end if co ~= g.collide then pushGeo(t, "collide") end end end
IN.e = function(o) local t = find(o.i) if t then fire(t, "OnClientEvent", unargs(o.a)) end end
IN.q = function(o) local t = find(o.i) answer(o, t and D(t).props.OnClientInvoke, X.toHost, unargs(o.a)) end
IN.r = function(o) local s = calls[o.q] if s then calls[o.q] = nil s:fire(o.ok, unargs(o.a)) end end
IN.snd = function(o) local t = find(o.i) if t then if o.k == "Play" then t:Play() else t:Stop() end end end
IN.ranim = function(o) out({ op = "ranim", key = find(o.i) and D(find(o.i)).uid, name = o.a, speed = o.speed, loop = o.loop, stop = o.stop }) end
X.rigAnim = function(h, a, o) o = o or {} out({ op = "ranim", key = D(h).uid, name = a, speed = o.speed, loop = o.loop, stop = o.stop }) if X.side() ~= "c" then toAll({ o = "ranim", i = D(h).nid, a = a, speed = o.speed, loop = o.loop, stop = o.stop }) end end
IN.cmd = function(o) -- what a server Script does to my Eggo
  if not me then return end local h = M.FindFirstChild(charOf(me), "Humanoid") local hd = h and D(h) or {}
  if o.c == "team" then pcall(function() teams.set(me, o.a) end) return elseif o.c == "buy" then X.buy(o.a, o.b) return elseif o.c == "go" then X.go(o.a, o.b) return
  elseif o.c == "anim" then out({ op = "anim", name = o.a, speed = o.b and o.b.speed, loop = o.b and o.b.loop, stop = o.b and o.b.stop }) return
  elseif o.c == "kick" then out({ op = "kick", text = tostring(o.a or "You were removed from this game"):sub(1, 200) }) return end
  if o.c == "speed" then hd.speed = o.a changed(h, "WalkSpeed", o.a) elseif o.c == "jump" then hd.jump = o.a end
  if ({ teleport = 1, damage = 1, heal = 1, kill = 1, speed = 1, jump = 1, toast = 1, respawn = 1, jumpNow = 1 })[o.c] then out({ op = "player", id = me.id, cmd = o.c, a = o.a, b = o.b }) end
end
IN.snap0 = function() X.synced = true end
IN.snap1 = function() X.begin() end
IN.rst = function() if X.begun then reset() else X.synced = true end end
-- from the players, on the host
local HOST = {}
HOST.hi = function(o, pl) snapshot(pl.id) end
HOST.E = function(o, pl) local t = find(o.i) if t then fire(t, "OnServerEvent", plrInst(pl), unargs(o.a)) end end
HOST.Q = function(o, pl) local t = find(o.i) answer(o, t and D(t).props.OnServerInvoke, function(r) toPlayer(pl, r) end, plrInst(pl), unargs(o.a)) end
HOST.r = IN.r
local function mineTool(o, pl) local t = find(o.i) if t and D(t).cls == "Tool" and (D(t).parent == charOf(pl) or D(t).parent == X.__backpack(pl)) then return t end end
HOST.eq = function(o, pl) local t = mineTool(o, pl) for _, x in ipairs(M.GetChildren(charOf(pl))) do if D(x).cls == "Tool" and x ~= t then setParent(x, X.__backpack(pl)) end end if t then setParent(t, charOf(pl)) end end
HOST.act = function(o, pl) local t = mineTool(o, pl) if t and D(t).parent == charOf(pl) then fireS(t, o.dn and "Activated" or "Deactivated") end end
HOST.ht = function(o, pl) local h, v = find(o.i), plBy(o.pl) if h and v and M.IsDescendantOf(h, charOf(pl)) then fireS(h, "Touched", M.FindFirstChild(charOf(v), "Torso")) end end
HOST.ck = function(o, pl) local cd = find(o.i) local p = cd and D(cd).cls == "ClickDetector" and partAncestor(cd) if p and ({ MouseClick = 1, RightMouseClick = 1, MouseHoverEnter = 1, MouseHoverLeave = 1 })[o.e] then
  local a = pl.position if (partCF(D(p)).p - V(a.x, a.y, a.z)).Magnitude <= cd.MaxActivationDistance + D(p).geo.s.Magnitude + 8 then fireS(cd, o.e, plrInst(pl)) end end end
HOST.pr = function(o, pl) local pr = find(o.i) if pr and D(pr).cls == "ProximityPrompt" and pr.Enabled then X.promptEvent(pr, o.ph, plrInst(pl), fireS) end end
HOST.gc = function(o, pl) local t = find(o.i) if t and ({ MouseButton1Click = 1, MouseButton1Down = 1, MouseButton1Up = 1, Activated = 1 })[o.e] and X.worldGui(t) then fireS(t, o.e, plrInst(pl)) end end
HOST.st = function(o, pl) X.seat(pl, find(o.i), tonumber(o.th) or 0, tonumber(o.st) or 0) end
local function receive(m)
  local pl = m.from and plBy(m.from)
  if m.from then if X.role ~= "host" or not pl then return end elseif X.role ~= "client" then return end
  for _, o in ipairs(jsonIn(m.d) or {}) do
    local f if m.from then f = HOST[o.o] elseif X.synced or o.o == "snap0" or o.o == "rst" or o.o == "cmd" then f = IN[o.o] end
    if f then X.applying = not m.from local ok, err = pcall(f, o, pl) X.applying = false if not ok then warnOnce("sync:" .. tostring(o.o), "Sync: " .. tostring(err)) end end
  end
end
------------------------------------------------ a new start: the world goes back to how the file has it
reset = function()
  X.applying = true
  for _, t in ipairs(created) do if not D(t).destroyed then pcall(M.Destroy, t) end byNid[D(t).nid] = nil end created = {}
  for _, t in ipairs(treeL) do local ks, d = ever[t], D(t)
    if ks then
      if d.destroyed then d.destroyed, d.locked = nil, nil end
      if d.g0 then local a = d.g0 for k, v in pairs(a) do d.geo[k] = v end d.geo.shape, d.geo.mesh = a.shape, a.mesh end
      if d.parent ~= d.par0 then setParent(t, d.par0) end
      if d.geo and d.part then pushGeo(t, "place") pushGeo(t, "c") pushGeo(t, "alpha") pushGeo(t, "collide") end
      d.name = d.name0
      if d.p0 then local old = d.props d.props = {} for k, v in pairs(d.p0) do d.props[k] = v end for k in pairs(old) do if old[k] ~= d.props[k] then local v = d.props[k] if v ~= nil then pcall(function() t[k] = v end) else changed(t, k) end end end end
      if d.attr then for k in pairs(ks) do if k:sub(1, 1) == "@" then M.SetAttribute(t, k:sub(2), d.a0 and d.a0[k:sub(2)]) end end end
      d.started = nil
    end
  end
  ever, pend, pendL, events = {}, {}, {}, {} X.applying = false
end
------------------------------------------------ remotes and roles
X.remote = function(t, d, k)
  if k == "FireServer" then return function(_, ...) if X.role == "client" then if d.nid then X.toHost({ o = "E", i = d.nid, a = args(...) }) end else fire(t, "OnServerEvent", meP(), ...) end end
  elseif k == "FireClient" then return function(_, p, ...) if not isInst(p) or not D(p).plr then error("FireClient needs a player", 2) end if p == meP() then fire(t, "OnClientEvent", ...) else toPlayer(D(p).plr, { o = "e", i = d.nid, a = args(...) }) end end
  elseif k == "FireAllClients" then return function(_, ...) if X.role == "client" then error("FireAllClients can only be called from a server script", 2) end fire(t, "OnClientEvent", ...) toAll({ o = "e", i = d.nid, a = args(...) }) end
  elseif k == "InvokeServer" and X.role == "client" then return function(_, ...) return call({ o = "Q", i = d.nid, a = args(...) }, X.toHost) end
  elseif k == "InvokeClient" then return function(_, p, ...) if p == meP() then local f = d.props.OnClientInvoke if not f then error("OnClientInvoke is not set on " .. d.name, 2) end return f(...) end return call({ o = "q", i = d.nid, a = args(...) }, function(o) toPlayer(D(p).plr, o) end) end
  end
end
X.sound = function(t, k) if X.sync and X.role == "host" and X.side() ~= "c" and D(t).nid and not X.applying then toAll({ o = "snd", i = D(t).nid, k = k }) end end
X.animate = function(pl, a, b) toPlayer(pl, { o = "cmd", c = "anim", a = a, b = b }) end
X.tell = function(pl, c, a, b) if X.role == "host" then toPlayer(pl, { o = "cmd", c = c, a = a, b = b }) end end
-- a command for someone else's Eggo: the host sends it to them; a LocalScript can only change its own player
rbxHooks.cmd = function(pd, c, a, b) if not X.sync or pd.isMe then return false end X.tell(pp(pd), c, a, b) return true end
rbxHooks.after = function() if X.sync then X.flush() end end
X.owner = function(t) local p, g = D(t).parent, 0 while isInst(p) and g < 300 do local d = D(p) if d.pl or d.plr then return d.pl or d.plr end p = d.parent g = g + 1 end end
X.kit = function(pl) for _, x in ipairs(M.GetChildren(svc.StarterPack)) do local c = M.Clone(x) if c then setParent(c, X.__backpack(pl)) end end end
X.arrive = function(pl, srv) local w = plrs[pl] if not w then return end local f = srv and fireS or fire f(w, "CharacterAdded", charOf(pl)) f(PlayersI, "PlayerSpawned", w) f(w, "CharacterAppearanceLoaded", charOf(pl)) end
X.track = function(t, i) local d = D(t) d.nid = i and "n" .. i or "s" .. d.cls d.n0 = i ~= nil byNid[d.nid] = t if i then treeL[#treeL + 1] = t end end
X.keep = function() for _, t in ipairs(treeL) do local d = D(t) d.par0, d.name0 = d.parent, d.name if d.geo then local c = {} for k, v in pairs(d.geo) do c[k] = v end d.g0 = c end if d.attr then d.a0 = M.GetAttributes(t) end end end
local function allPlayers(srv) for _, pl in ipairs(G.players.list()) do if srv then for _, c in ipairs(G.players.added.fns) do if c.on and c.side ~= "c" then spawnTask(c.fn, pl) tasks[#tasks].side = c.side end end else G.players.added:fire(pl) end end end
X.begin = function()
  if X.begun then return end X.begun = true X.applying = false
  if X.role ~= "client" then X.physStart() for _, pl in ipairs(G.players.list()) do X.kit(pl) end end
  X.quiet = true X.startPlayer() X.quiet = nil stage("Starting scripts…") startReady(gameI) X.autoSounds()
  delay(0.05, function() allPlayers() end) delay(0.25, function() for _, pl in ipairs(G.players.list()) do X.arrive(pl) end end)
  out({ op = "begun", role = X.role })
end
X.joined = function(pl) if X.sync and X.begun and X.role == "host" and not pl.isLocal then X.kit(pl) end end
X.netEvent = function(m)
  if m.t == "rp" then receive(m) return true end
  if m.t ~= "net" then return false end
  local was = X.role X.epoch = m.epoch or X.epoch or 0
  if m.id and me then X.myId = m.id local pd = players[me.id] if m.name then pd.name = m.name D(plrInst(me)).name = m.name D(charOf(me)).name = m.name end end
  X.role = m.role X.net = m.role ~= "solo" X.saves = X.net
  if m.role == "client" then if not X.begun then X.toHost({ o = "hi" }) end
  elseif not X.begun then X.begin()
  elseif was == "client" then -- the host left and this device takes over: the server side starts again
    reset() toAll({ o = "rst" }) X.physStart()
    for _, pl in ipairs(G.players.list()) do X.kit(pl) end startReady(gameI)
    delay(0.05, function() allPlayers(true) end) delay(0.25, function() for _, pl in ipairs(G.players.list()) do X.arrive(pl, true) end end)
    out({ op = "begun", role = X.role, again = true })
  end
  return true
end
end
------------------------------------------------ saved data, shop and teleports (the page asks the Eggverse server)
do
local waiting, n = {}, 0
local function ask(op, s, k, v)
  if X.side() == "c" then error("DataStores can only be used from server scripts", 3) end
  if k ~= nil then k = tostring(k) if #k == 0 or #k > 100 then error("A DataStore key needs 1 to 100 characters", 3) end end
  n = n + 1 local id, sg = n, newSignal() waiting[id] = sg out({ op = "ds", rid = id, k = { op = op, s = s, k = k, v = v } })
  delay(20, function() if waiting[id] then waiting[id] = nil sg:fire(false, "The server did not answer") end end)
  local ok, r = sg:wait() if not ok then error("DataStore: " .. tostring(r), 3) end return r
end
X.dsReply = function(m) local s = waiting[m.rid] if s then waiting[m.rid] = nil s:fire(m.ok == true, m.v) end end
local function dec(s) if type(s) ~= "string" then return nil end local t = jsonIn(s) return type(t) == "table" and t.v or nil end
X.store = function(name)
  local o = {}
  function o.GetAsync(_, k) return dec(ask("get", name, k)) end
  function o.SetAsync(_, k, v) if v == nil then error("SetAsync needs a value", 2) end local s = jsonOut({ v = v }) if #s > 28000 then error("A saved value can have up to 28,000 characters", 2) end ask("set", name, k, s) end
  function o.UpdateAsync(self, k, fn) local v = fn(self:GetAsync(k)) if v ~= nil then self:SetAsync(k, v) end return v end
  function o.IncrementAsync(self, k, d) local v = (tonumber(self:GetAsync(k)) or 0) + (tonumber(d) or 1) self:SetAsync(k, v) return v end
  function o.RemoveAsync(self, k) local v = self:GetAsync(k) ask("del", name, k) return v end
  function o.GetSortedAsync(_, asc, size, lo, hi)
    local l, at = jsonIn(ask("list", name, nil, jsonOut({ asc = asc == true, lo = lo, hi = hi })) or "[]") or {}, 1 size = math.max(1, math.min(100, tonumber(size) or 50))
    local p = { IsFinished = #l <= size }
    function p.GetCurrentPage() local r = {} for i = at, math.min(#l, at + size - 1) do r[#r + 1] = { key = l[i][1], value = l[i][2] } end return r end
    function p.AdvanceToNextPageAsync() at = at + size p.IsFinished = at + size > #l end
    return p
  end
  return o
end
X.buy = function(kind, id) out({ op = "buy", kind = kind, id = tostring(id) }) end
X.go = function(place, data) out({ op = "go", place = tostring(place), data = data }) end
end
------------------------------------------------ effects, joints and physics
do
local FX = { Humanoid = 1, Shirt = 1, Pants = 1, ShirtGraphic = 1, BodyColors = 1, Sky = 1, ColorCorrectionEffect = 1, BlurEffect = 1, PointLight = 1, SpotLight = 1, SurfaceLight = 1, ParticleEmitter = 1, Fire = 1, Smoke = 1, Sparkles = 1, Beam = 1, Trail = 1 }
local RIGID = { Weld = 1, ManualWeld = 1, Snap = 1, Glue = 1, Motor6D = 1, Motor = 1, WeldConstraint = 1, RigidConstraint = 1 }
local JOINT = { Rotate = 1, RotateP = 1, RotateV = 1, HingeConstraint = 1, BallSocketConstraint = 1, RodConstraint = 1, RopeConstraint = 1, SpringConstraint = 1, PrismaticConstraint = 1, CylindricalConstraint = 1 }
local MOVER = { BodyVelocity = 1, BodyPosition = 1, BodyGyro = 1, BodyForce = 1, BodyThrust = 1, BodyAngularVelocity = 1, VectorForce = 1, LinearVelocity = 1, AngularVelocity = 1, AlignPosition = 1, AlignOrientation = 1 }
for k in pairs(RIGID) do JOINT[k] = 1 end
local dirty, list, joints, npcs = {}, {}, {}, {}
local function queue(t) if not dirty[t] then dirty[t] = true list[#list + 1] = t end end
local function v3(v) v = toV(v) return { v.X, v.Y, v.Z } end
local function m12(c) local o = { c.p.X, c.p.Y, c.p.Z } for i = 1, 9 do o[i + 3] = c.r[i] end return o end
local function attCF(a) local p = D(a).props if isCF(p.CFrame) then return p.CFrame end return CFr(p.Position and toV(p.Position) or V(0, 0, 0)) end
-- the part (or body part) something sits on, and where on it
local function hostOf(t)
  local p, at = isInst(t) and t or nil, CFr(V(0, 0, 0))
  if p and D(p).cls == "Attachment" then at = attCF(p) p = D(p).parent end
  if not isInst(p) then return nil end local d = D(p)
  if d.part then return { pid = d.part.id, o = v3(at.p) }, p, at elseif d.pl then return { pl = d.pl.id, o = { (d.offx or 0) + at.p.X, (d.off or 3) + at.p.Y, at.p.Z } }, p, at end
end
local function seq(v, color) -- a sequence as {t, value, t, value...}
  if v == nil then return nil end local k = type(v) == "table" and rawget(v, "Keypoints") or nil local o = {}
  if not k then k = { { Time = 0, Value = v } } end
  for i, p in ipairs(k) do if i > 20 then break end o[#o + 1] = p.Time or 0 if color then local r, g, b = hex(cHex(p.Value)) o[#o + 1] = r / 255 o[#o + 1] = g / 255 o[#o + 1] = b / 255 else o[#o + 1] = tonumber(p.Value) or 0 end end
  return o
end
local function range(v, a) if type(v) == "table" and v.Min then return { v.Min, v.Max } end v = tonumber(v) or a return { v, v } end
local JOINTS = { torso = { "Torso", "UpperTorso", "LowerTorso" }, head = { "Head" }, larm = { "Left Arm", "LeftUpperArm", "LeftLowerArm", "LeftHand" }, rarm = { "Right Arm", "RightUpperArm", "RightLowerArm", "RightHand" }, lleg = { "Left Leg", "LeftUpperLeg", "LeftLowerLeg", "LeftFoot" }, rleg = { "Right Leg", "RightUpperLeg", "RightLowerLeg", "RightFoot" } }
local BODY = { Head = "HeadColor3", Torso = "TorsoColor3", UpperTorso = "TorsoColor3", LowerTorso = "TorsoColor3", ["Left Arm"] = "LeftArmColor3", LeftUpperArm = "LeftArmColor3", LeftLowerArm = "LeftArmColor3", LeftHand = "LeftArmColor3", ["Right Arm"] = "RightArmColor3", RightUpperArm = "RightArmColor3", RightLowerArm = "RightArmColor3", RightHand = "RightArmColor3",
  ["Left Leg"] = "LeftLegColor3", LeftUpperLeg = "LeftLegColor3", LeftLowerLeg = "LeftLegColor3", LeftFoot = "LeftLegColor3", ["Right Leg"] = "RightLegColor3", RightUpperLeg = "RightLegColor3", RightLowerLeg = "RightLegColor3", RightFoot = "RightLegColor3" }
local function clothes(m) local function of(cls, k) local x = M.FindFirstChildOfClass(m, cls) return x and X.assetRef(D(x).props[k]) or nil end return of("Shirt", "ShirtTemplate"), of("Pants", "PantsTemplate"), of("ShirtGraphic", "Graphic") end
-- a character that is not a player: its parts by joint, so that the page can move the arms and legs, dress it and write its name
local function rigOf(t, d)
  local m, p = d.parent, d.props if not isInst(m) then return nil end
  local o = { rig = true, parts = {}, name = tostring(p.DisplayName and p.DisplayName ~= "" and p.DisplayName or D(m).name):sub(1, 40), hp = t.Health, max = t.MaxHealth, hide = tostring(p.DisplayDistanceType or ""):match("None$") ~= nil or p.NameDisplayDistance == 0, far = tonumber(p.NameDisplayDistance) or 100, moving = d.goal ~= nil }
  local any = false
  for j, names in pairs(JOINTS) do local l = {} for _, n in ipairs(names) do local x = M.FindFirstChild(m, n) if x and D(x).part then l[#l + 1] = D(x).part.id any = true end end o.parts[j] = l end
  if not any then return nil end o.shirt, o.pants, o.tee = clothes(m) return o
end
local function fxOf(t, d)
  local p, c = d.props, d.cls local on = p.Enabled ~= false
  if c == "Humanoid" then if d.pl then return nil end return rigOf(t, d) end
  if c == "Sky" then local l = {} for i, k in ipairs({ "SkyboxFt", "SkyboxRt", "SkyboxUp", "SkyboxBk", "SkyboxLf", "SkyboxDn" }) do l[i] = X.assetRef(p[k]) if not l[i] then return nil end end return { sky = l } end
  if c == "ColorCorrectionEffect" then return { on = on, b = tonumber(p.Brightness) or 0, k = tonumber(p.Contrast) or 0, s = tonumber(p.Saturation) or 0, tint = cHex(p.TintColor or C(1, 1, 1)) } elseif c == "BlurEffect" then return { on = on, size = tonumber(p.Size) or 24 } end
  if c == "Beam" or c == "Trail" then
    local a, b = hostOf(p.Attachment0), hostOf(p.Attachment1) if not a or not b then return nil end
    return { a = a, b = b, on = on, col = seq(p.Color or C(1, 1, 1), true), al = seq(p.Transparency or (c == "Beam" and 0.5 or 0)), w0 = tonumber(p.Width0) or 1, w1 = tonumber(p.Width1) or 1, c0 = tonumber(p.CurveSize0) or 0, c1 = tonumber(p.CurveSize1) or 0, seg = tonumber(p.Segments) or 10,
      d0 = v3(attCF(p.Attachment0).RightVector), d1 = v3(attCF(p.Attachment1).RightVector), life = tonumber(p.Lifetime) or 2, tex = X.assetRef(p.Texture), glow = tonumber(p.LightEmission) or 0 }
  end
  local a, part = hostOf(d.parent) if not a then return nil end a = { a = a, on = on }
  if isA(c, "Light") then a.col = { hex(cHex(p.Color or C(1, 1, 1))) } a.pow = tonumber(p.Brightness) or 1 a.r = tonumber(p.Range) or (c == "PointLight" and 8 or 16) a.ang = c ~= "PointLight" and (tonumber(p.Angle) or 90) or nil
    if c ~= "PointLight" then local f = 5 for i, n in ipairs(X.FACES) do if n == (tostring(p.Face or "Front"):match("%a+$")) then f = i - 1 end end a.face = f end
  elseif c == "ParticleEmitter" then a.col = seq(p.Color or C(1, 1, 1), true) a.al = seq(p.Transparency or 0) a.size = seq(p.Size or 1) a.rate = tonumber(p.Rate) or 20 a.life = range(p.Lifetime, 5) a.sp = range(p.Speed, 5) a.rot = range(p.Rotation, 0) a.rs = range(p.RotSpeed, 0)
    local sa = p.SpreadAngle a.ang = type(sa) == "table" and { sa.X or 0, sa.Y or 0 } or { 0, 0 } a.acc = p.Acceleration and v3(p.Acceleration) or { 0, 0, 0 } a.drag = tonumber(p.Drag) or 0 a.dir = tostring(p.EmissionDirection or "Top"):match("%a+$") a.tex = X.assetRef(p.Texture) a.glow = tonumber(p.LightEmission) or 0 a.lock = p.LockedToPart == true
  else a.col = { hex(cHex(p.Color or p.SparkleColor or (c == "Fire" and C(0.93, 0.55, 0.27) or c == "Smoke" and C(1, 1, 1) or C(0.56, 0.1, 1)))) } a.col2 = c == "Fire" and { hex(cHex(p.SecondaryColor or C(0.55, 0.31, 0.22))) } or nil a.size = tonumber(p.Size) or (c == "Fire" and 5 or 1) a.heat = tonumber(p.Heat) or 9 a.rise = tonumber(p.RiseVelocity) or 1 a.op = tonumber(p.Opacity) or 0.5 end
  return a
end
local function frames(d) -- Part0/Part1 or the attachments: both parts and the joint's place on each
  local p = d.props
  if isInst(p.Attachment0) or isInst(p.Attachment1) then local a, _, ca = hostOf(p.Attachment0) local b, _, cb = hostOf(p.Attachment1) return a and a.pid, b and b.pid, ca, cb end
  local a, b = p.Part0, p.Part1 a, b = isInst(a) and D(a).part, isInst(b) and D(b).part
  return a and a.id, b and b.id, isCF(p.C0) and p.C0 or CFr(V(0, 0, 0)), isCF(p.C1) and p.C1 or CFr(V(0, 0, 0))
end
local function phys(o) o.op = "phys" out(o) end
local function live(t) return not D(t).destroyed and inWorld(t) end
local function physOf(t, d)
  local p, c = d.props, d.cls
  if JOINT[c] then
    local a, b, ca, cb if live(t) and p.Enabled ~= false then a, b, ca, cb = frames(d) end
    if RIGID[c] and p.Terrain and live(t) and (a == nil) ~= (b == nil) then -- welded to the terrain, or to the world: it stays where it is
      local id = a or b if d.pin ~= id then d.pin = id joints[t] = true phys({ k = "joint", id = d.uid, c = c, rigid = true, a = -1, b = id, f0 = m12(partCF(D(byPid[id]))), f1 = m12(CFr(V(0, 0, 0))) }) end return end
    d.pin = nil
    if not a or not b or a == b then if joints[t] then joints[t] = nil phys({ k = "unjoint", id = d.uid }) end return end
    if c == "WeldConstraint" then local A, B = partCF(D(byPid[a])), partCF(D(byPid[b])) if d.relA ~= a or d.relB ~= b then d.relA, d.relB, d.rel = a, b, A:Inverse() * B end ca, cb = d.rel, CFr(V(0, 0, 0)) end
    joints[t] = true
    phys({ k = "joint", id = d.uid, c = c, rigid = RIGID[c] and true or nil, a = a, b = b, f0 = m12(ca), f1 = m12(cb), len = tonumber(p.Length or p.FreeLength or p.CurrentDistance) or 5, stiff = tonumber(p.Stiffness) or 0, damp = tonumber(p.Damping) or 0,
      motor = tostring(p.ActuatorType or "None"):match("%a+$"), vel = tonumber(p.AngularVelocity or p.Velocity) or 0, torque = tonumber(p.MotorMaxTorque or p.MotorMaxForce) or 0, target = tonumber(p.TargetAngle or p.TargetPosition) or 0, speed = tonumber(p.AngularSpeed or p.Speed) or 0, stop = tonumber(p.ServoMaxTorque or p.ServoMaxForce) or 0,
      lim = p.LimitsEnabled == true, lo = tonumber(p.LowerAngle or p.LowerLimit) or -45, hi = tonumber(p.UpperAngle or p.UpperLimit) or 45 })
  elseif MOVER[c] then
    local par = d.parent local a = live(t) and p.Enabled ~= false and hostOf(isInst(p.Attachment0) and p.Attachment0 or par) if not a or not a.pid then phys({ k = "unmove", id = d.uid }) return end
    local v = p.Velocity or p.velocity or p.VectorVelocity or p.Position or p.position or p.Force or p.force or p.AngularVelocity or p.angularvelocity
    if c == "AlignPosition" and isInst(p.Attachment1) then local h, q, at = hostOf(p.Attachment1) if h then v = (partCF(D(q)) * at).p end end
    local g = p.CFrame or p.cframe if c == "AlignOrientation" and isInst(p.Attachment1) then local h, q, at = hostOf(p.Attachment1) if h then g = partCF(D(q)) * at end end
    local mx = p.MaxForce or p.maxForce or p.MaxTorque or p.maxTorque if type(mx) == "table" and isV(mx) then mx = v3(mx) elseif c == "BodyVelocity" or c == "BodyPosition" or c == "BodyGyro" or c == "BodyAngularVelocity" then mx = { 4000, c == "BodyGyro" and 0 or 4000, 4000 } mx = tonumber(p.MaxForce) or mx else mx = tonumber(mx) or 1e9 end
    phys({ k = "move", id = d.uid, c = c, a = a.pid, v = v and v3(v) or { 0, c == "BodyVelocity" and 2 or 0, 0 }, g = isCF(g) and m12(g) or nil, max = mx, P = tonumber(p.P or p.Responsiveness) or 0 })
  elseif c == "Humanoid" and not d.pl then
    local m = d.parent local r = live(t) and isInst(m) and (M.FindFirstChild(m, "HumanoidRootPart") or M.FindFirstChild(m, "Torso") or modelPrimary(m, D(m)))
    if r and D(r).part and t.Health > 0 then npcs[d.uid] = t local rs = D(r).geo.s phys({ k = "npc", id = d.uid, a = D(r).part.id, hip = (tonumber(p.HipHeight) or 0) > 0 and p.HipHeight + rs.Y / 2 or 3 }) elseif npcs[d.uid] then npcs[d.uid] = nil phys({ k = "unnpc", id = d.uid }) end
  end
end
X.propHook = function(t, d, k)
  if FX[d.cls] or RIGID[d.cls] or (X.phOn and (JOINT[d.cls] or MOVER[d.cls])) then queue(t)
  elseif d.cls == "Attachment" and (k == "CFrame" or k == "Position") then for x in pairs(d.users or {}) do queue(x) end
  elseif d.geo and k == "Anchored" and d.part and X.phOn then phys({ k = "loose", id = d.part.id, on = not d.geo.anchored }) end
end
X.syncAll = function() -- once per message, after the scripts ran
  if #list == 0 then return end local l = list list, dirty = {}, {}
  for _, t in ipairs(l) do local d = D(t)
    for _, k in ipairs({ "Part0", "Part1", "Attachment0", "Attachment1" }) do local x = d.props[k] if isInst(x) then local xd = D(x) xd.users = xd.users or {} xd.users[t] = true end end
    if d.cls == "Shirt" or d.cls == "Pants" or d.cls == "ShirtGraphic" or d.cls == "BodyColors" then
      local m = d.parent if not isInst(m) then m = d.worn end d.worn = m
      if isInst(m) and D(m).pl then local a, b, c = clothes(m) out({ op = "fx", key = "wear" .. D(m).uid, c = "Wear", pl = D(m).pl.id, shirt = a, pants = b, tee = c })
      elseif isInst(m) then
        if d.cls == "BodyColors" then for _, x in ipairs(D(m).kids) do local col = BODY[D(x).name] and d.props[BODY[D(x).name]] if col and D(x).geo then D(x).geo.c = cHex(col) pushGeo(x, "c") end end end
        local h = M.FindFirstChildOfClass(m, "Humanoid") if h then queue(h) end end
    elseif FX[d.cls] then local o = (live(t) or ((d.cls == "Sky" or d.cls:find("Effect$")) and isInst(d.parent) and (d.parent == svc.Lighting or D(d.parent).cls == "Camera"))) and fxOf(t, d) or nil if o then o.op, o.key, o.c = "fx", d.uid, d.cls d.fx = true out(o) elseif d.fx then d.fx = nil out({ op = "fx", key = d.uid }) end
    end
    if RIGID[d.cls] then X.limbOf(t, d) end
    if X.phOn and not d.pl and (JOINT[d.cls] or MOVER[d.cls] or d.cls == "Humanoid") then physOf(t, d) end end
end
X.placed = function(t) local d = D(t) if X.phOn and d.part and not d.geo.anchored then phys({ k = "loose", id = d.part.id, on = true }) end end
hooks.reparent[#hooks.reparent + 1] = function(t, old, new)
  if not X.sync then return end
  for _, x in ipairs(descendants(t, { t })) do local c = D(x).cls
    if FX[c] or RIGID[c] or (X.phOn and (JOINT[c] or MOVER[c] or (c == "Humanoid" and not D(x).pl))) then queue(x) end
    if D(x).part and X.phOn then for k in pairs(D(x).users or {}) do queue(k) end end end
end
X.fxStart = function(l) for _, t in ipairs(l) do queue(t) end end
X.physStart = function()
  X.phOn = true phys({ k = "start", g = ws.Gravity })
  for _, t in pairs(byPid) do X.placed(t) end
  for _, x in ipairs(descendants(ws)) do local d = D(x) if JOINT[d.cls] or MOVER[d.cls] or (d.cls == "Humanoid" and not d.pl) then queue(x) end end
end
X.vel = function(t, v, what) local d = D(t) if d.part and X.phOn then phys({ k = "vel", id = d.part.id, v = v3(v), w = what }) end end
X.blast = function(pos, rad, pw) if X.phOn then phys({ k = "blast", v = v3(pos), r = rad, p = pw }) end end
-- parts that touch with studs, glue or weld surfaces stick together (js/physics.js finds them)
X.pids = function(t) local l = {} for _, x in ipairs(descendants(t, { t })) do if D(x).part then l[#l + 1] = D(x).part.id end end return l end
X.glue = function(k, t) if not X.phOn then return end local l = X.pids(t) for i = 1, #l, 3000 do phys({ k = k, ids = { unpack(l, i, math.min(#l, i + 2999)) } }) end end
X.makeJoints = function(t) X.glue("auto", t) end
X.surface = function(t, sf) if X.phOn then phys({ k = "surf", id = D(t).part.id, sf = sf }) end end
-- a weld or motor between the body and an arm, leg or head of a player's Eggo turns that limb
X.LIMB = { ["Left Arm"] = "larm", ["Right Arm"] = "rarm", ["Left Leg"] = "lleg", ["Right Leg"] = "rleg", Head = "head" }
X.limbOf = function(t, d)
  local p = d.props local a, b = p.Part0, p.Part1 local x, y = isInst(a) and D(a) or {}, isInst(b) and D(b) or {}
  local j, c, flip if x.pl and x.pl == y.pl then if x.name == "Torso" then j = X.LIMB[y.name] elseif y.name == "Torso" then j, flip = X.LIMB[x.name], true end end
  local on = j and not d.destroyed and isInst(d.parent) and p.Enabled ~= false
  if d.limb and (not on or d.limb[1] ~= x.pl or d.limb[2] ~= j) then out({ op = "arm", pl = rawget(d.limb[1], "__id"), j = d.limb[2], key = d.uid }) d.limb = nil end
  if not on then return end
  c = (isCF(p.C0) and p.C0 or CFr(V(0, 0, 0))) * (isCF(p.C1) and p.C1 or CFr(V(0, 0, 0))):Inverse() if flip then c = c:Inverse() end
  local qx, qy, qz, qw = rToQuat(c.r) d.limb = { x.pl, j } out({ op = "arm", pl = rawget(x.pl, "__id"), j = j, key = d.uid, q = { qx, qy, qz, qw }, p = { c.p.X, c.p.Y, c.p.Z }, motor = d.pl ~= nil })
end
X.breakJoints = function(t) X.glue("unauto", t) local set = {} for _, x in ipairs(descendants(t, { t })) do set[x] = true end
  for j in pairs(joints) do local p = D(j).props if set[p.Part0] or set[p.Part1] or set[j] then M.Destroy(j) end end end
-- humanoids that are not players
X.walk = function(t, pos) local d = D(t) d.goal = toV(pos) phys({ k = "walk", id = d.uid, x = d.goal.X, z = d.goal.Z, s = t.WalkSpeed }) end
X.hop = function(t) phys({ k = "hop", id = D(t).uid, v = tonumber(t.JumpPower) or 50 }) end
X.physEvent = function(m)
  X.applying, X.applyingPhys = false, true
  for _, q in ipairs(m.m or {}) do local t = byPid[q[1]]
    if t then local d = D(t) d.geo.p = V(q[2], q[3], q[4]) d.geo.r = quatToR(q[5], q[6], q[7], q[8]) d.vel, d.rvel = V(q[9], q[10], q[11]), V(q[12], q[13], q[14])
      rbxHooks.smooth = true pushGeo(t, "place") rbxHooks.smooth = nil if d.pc or d.sig and d.sig.Changed then changed(t, "CFrame") end
      if q[3] < -500 then M.Destroy(t) end end end
  for _, h in ipairs(m.h or {}) do local a, b = byPid[h[1]], byPid[h[2]] if a and b then if D(a).watching then fire(a, "Touched", b) end if D(b).watching then fire(b, "Touched", a) end end end
  for _, r in ipairs(m.r or {}) do local t = npcs[r[1]] if t then fire(t, "MoveToFinished", r[2]) end end
end
end
`;
  if (typeof module === 'object' && module.exports) module.exports = root.EggLuaSync;
})(typeof self !== 'undefined' ? self : globalThis);
