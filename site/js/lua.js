/* Eggverse Lua host: starts the script Worker for a Nest and applies what scripts ask for to the game. */
(function (G) {
  'use strict';
  var worker = null, A = null, watched = {}, touching = {}, stats = {}, tickT = 0, ready = false, queue = [];
  function post(m) { if (!worker) return; if (!ready && m.t !== 'init') { if (queue.length < 200) queue.push(m); return; } worker.postMessage(m); }
  function lid(a) { return String(a.luaId || a.id); }
  function pinfo(a) { return { id: lid(a), name: a.name, isMe: !!a.isMe, bot: !!a.bot, x: a.p[0], y: a.p[1], z: a.p[2] }; }
  var Lua = {
    // adapter: { boxes(), partById(id), addPart(d), removePart(box), dirty(), toast(t, sub), status(t), announce(t, secs), sfx(n), actorById(id), log(text, err), setSpawn(p), stats(id, s), save(key, v), saved }
    start: function (scripts, parts, actors, adapter) {
      if (!scripts || !scripts.length || !window.Worker) return false;
      A = adapter;
      try { worker = new Worker('/js/lua-worker.js'); } catch (e) { A.log('Scripts could not start: ' + e.message, true); return false; }
      worker.onmessage = function (e) { if (e.data && e.data.t === 'out') apply(e.data.ops); };
      worker.onerror = function (e) { A.log('Script engine error: ' + (e.message || 'unknown'), true); };
      worker.postMessage({ t: 'init', scripts: scripts, saved: A.saved || {}, players: actors.map(pinfo),
        parts: parts.map(function (b) { return { id: b.pid, name: b.name || 'Part', x: b.x, y: b.y, z: b.z, w: b.w, h: b.h, d: b.d, c: b.hexc || '#a3a2a5', kill: !!b.kill, noCollide: !!b.ghost, invisible: !!b.hidden }; }) });
      ready = true; queue.forEach(function (m) { worker.postMessage(m); }); queue = [];
      return true;
    },
    running: function () { return !!worker; },
    tick: function (dt, time, actors) {
      if (!worker) return;
      tickT -= dt;
      // touches: local actors overlapping watched parts (sent once when the touch starts)
      var ids = Object.keys(watched);
      if (ids.length) actors.forEach(function (a) {
        if (a.remote || a.dead) return;
        ids.forEach(function (id) {
          var b = A.partById(+id), k = id + ':' + a.id; if (!b) return;
          var hit = a.p[0] + .9 > b.x && a.p[0] - .9 < b.x + b.w && a.p[1] + 5.6 > b.y && a.p[1] - .1 < b.y + b.h && a.p[2] + .9 > b.z && a.p[2] - .9 < b.z + b.d;
          if (hit && !touching[k]) post({ t: 'touch', part: +id, player: lid(a) });
          touching[k] = hit;
        });
      });
      if (tickT > 0) return; tickT = .05;
      post({ t: 'tick', dt: .05, time: time, players: actors.map(function (a) { return { id: lid(a), x: a.p[0], y: a.p[1], z: a.p[2], health: a.hp, dead: !!a.dead }; }) });
    },
    playerAdded: function (a) { post({ t: 'padd', p: pinfo(a) }); },
    playerRemoved: function (a) { post({ t: 'prem', id: lid(a) }); },
    chat: function (a, text) { post({ t: 'chat', id: lid(a), text: String(text) }); },
    myStats: function () { return stats.me || null; },
    statsOf: function (id) { return stats[String(id)] || null; }
  };
  var F = G.EggFilter;
  function clean(t) { if (!F) return String(t); var r = F.check(String(t), { max: 160 }); return r.action === 'blocked' ? '' : r.text; }
  function apply(ops) {
    var dirty = false;
    // parts changed by scripts are drawn every frame instead of being baked into the static world mesh
    function dyn(b) { if (b.dynamic) return; b.dynamic = 1; b.hidden = 1; A.addDynamic(b); dirty = true; }
    ops.forEach(function (o) {
      if (!o) return;
      switch (o.op) {
        case 'log': A.log(String(o.text).slice(0, 300), false); break;
        case 'error': A.log((o.script ? o.script + ': ' : '') + String(o.text).slice(0, 300), true); break;
        case 'watch': watched[o.id] = 1; break;
        case 'set': { var b = A.partById(o.id); if (!b) break; if (o.k === 'c') { b.hexc = o.v; b.c = G.ShellEngine.hex(o.v); dyn(b); } else if (o.k === 'noCollide') b.ghost = !!o.v; else if (o.k === 'invisible') { b.invis = !!o.v; b.hidden = b.invis || !!b.dynamic; if (!b.dynamic) dirty = true; } else if (o.k === 'kill') b.kill = !!o.v; else if (o.k === 'name') b.name = o.v; break; }
        case 'move': case 'resize': { var m = A.partById(o.id); if (!m) break; m.x = o.x; m.y = o.y; m.z = o.z; if (o.op === 'resize') { m.w = o.w; m.h = o.h; m.d = o.d; } dyn(m); break; }
        case 'new': A.addPart(o.part); dirty = true; break;
        case 'del': { var dl = A.partById(o.id); if (dl) { A.removePart(dl); dirty = true; } delete watched[o.id]; break; }
        case 'ui': if (o.kind === 'toast') A.toast(clean(o.text), o.sub ? clean(o.sub) : ''); else if (o.kind === 'status') A.status(clean(o.text)); else A.announce(clean(o.text), o.secs); break;
        case 'sound': A.sfx(o.name); break;
        case 'spawn': A.setSpawn([o.x, o.y, o.z]); break;
        case 'save': A.save(o.key, o.v); break;
        case 'stats': stats[String(o.id)] = o.stats; A.stats(String(o.id), o.stats); break;
        case 'player': {
          var a = A.actorById(String(o.id)); if (!a || a.remote) break;
          if (o.cmd === 'teleport' && o.a) { a.p = [o.a.x, o.a.y, o.a.z]; a.v = [0, 0, 0]; }
          else if (o.cmd === 'damage') A.damage(a, o.a);
          else if (o.cmd === 'heal') { a.hp = Math.min(100, a.hp + (o.a || 100)); }
          else if (o.cmd === 'kill') A.kill(a);
          else if (o.cmd === 'speed') a.speed = o.a;
          else if (o.cmd === 'jump') a.jumpPower = o.a;
          else if (o.cmd === 'toast' && a.isMe) A.toast(clean(o.a), o.b ? clean(o.b) : '');
          break;
        }
      }
    });
    if (dirty) A.dirty();
  }
  G.EggLua = Lua;
})(window);
