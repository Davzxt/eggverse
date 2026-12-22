/* Eggverse Lua host: starts the script Worker for a Nest and applies what scripts ask for to the game. */
(function (G) {
  'use strict';
  var worker = null, A = null, watched = {}, touching = {}, stats = {}, tickT = 0, busy = 0, owed = 0, ready = false, queue = [];
  function post(m) { if (!worker) return; if (!ready && m.t !== 'init') { if (queue.length < 200) queue.push(m); return; } worker.postMessage(m); }
  function lid(a) { return String(a.luaId || a.id); }
  function pinfo(a) { return { id: lid(a), name: a.name, isMe: !!a.isMe, bot: !!a.bot, x: a.p[0], y: a.p[1], z: a.p[2], team: a.team ? { name: a.team.name, color: a.team.color } : null }; }
  var Lua = {
    // adapter: { boxes(), partById(id), addPart(d), removePart(box), dirty(), toast(t, sub), status(t), announce(t, secs), sfx(n), actorById(id), log(text, err), setSpawn(p), stats(id, s), save(key, v), saved }
    start: function (scripts, parts, actors, adapter) {
      if (!scripts || !window.Worker) return false;
      if (worker) return true;
      A = adapter;
      try { worker = new Worker('/js/lua-worker.js'); } catch (e) { A.log('Scripts could not start: ' + e.message, true); return false; }
      function fail(err) {
        A.log(err.message, true);
        if (A.initialized) A.initialized(err.message);
      }
      worker.onmessage = function (e) {
        var m = e.data;
        try {
          if (m.t === 'out') apply(m.ops);
          if (m.t === 'tock') { busy = 0; return; }
          if (m.t === 'beat' && A.beat) A.beat();
          if (m.t === 'progress' && A.progress) A.progress(m.message);
          if (m.t === 'initialized' && A.initialized) A.initialized(m.error);
        } catch (err) { fail(err); }
      };
      worker.onerror = function (e) { fail(new Error('Script engine error: ' + (e.message || 'the script engine did not load') + (e.filename ? ' (' + String(e.filename).split('/').pop() + ':' + e.lineno + ')' : '') + '. Reload the page; if it stays, clear this site\'s data.')); };
      // Roblox-style code (Luau) becomes plain Lua here, on this device
      scripts = scripts.map(function (s) { var q = { name: s.name, source: luau(s.source) }; if (s.cls) q.cls = s.cls; if (s.node != null) q.node = s.node; return q; });
      var init = { t: 'init', scripts: scripts, saved: A.saved || {}, players: actors.map(pinfo), teams: A.teams || [], tree: A.tree || null, anims: A.anims || [], sounds: A.sounds || {}, assets: A.assets || {}, sync: !!A.sync, wait: !!A.wait, shop: A.shop || [], tdata: A.tdata || null, ground: A.sync && A.ground || null,
        parts: parts.map(function (b) {
          var q = { id: b.pid, name: b.name || 'Part', x: b.x, y: b.y, z: b.z, w: b.w, h: b.h, d: b.d, c: b.hexc || '#a3a2a5', kill: !!b.kill, noCollide: !!b.ghost, invisible: !!b.invis };
          if (b.k != null) q.k = b.k; if (b.r) q.r = b.r; if (b.s) q.s = b.s; if (b.shape) q.shape = b.shape; if (b.mesh) q.mesh = b.mesh; if (b.alpha != null) q.alpha = b.alpha; if (b.climb) q.climb = true; if (b.loose) q.loose = 1; if (b.sf) q.sf = b.sf;
          return q;
        }) };
      modulesFor(scripts.map(function (s) { return s.source; }).join('\n')).then(function (mods) {
        init.modules = mods; worker.postMessage(init);
        ready = true; queue.forEach(function (m) { worker.postMessage(m); }); queue = [];
      }).catch(fail);
      return true;
    },
    running: function () { return !!worker; },
    // Admin Executor: run code in the same sandbox (mine = this player ran it, so the admin commands work)
    run: function (source, name, by, mine) { source = luau(source); modulesFor(source).then(function (mods) { post({ t: 'run', source: source, name: name || 'Executor', by: by || '', mine: !!mine, modules: mods }); }); },
    tick: function (dt, time, actors) {
      if (!worker) return;
      tickT -= dt; owed += dt;
      // touches: local actors overlapping watched parts (sent once when the touch starts)
      var ids = Object.keys(watched);
      if (ids.length) actors.forEach(function (a) {
        if ((a.remote && !A.sync) || a.dead) return;
        ids.forEach(function (id) {
          var b = A.partById(+id), k = id + ':' + a.id; if (!b) return;
          var hit = a.p[0] + .9 > b.x && a.p[0] - .9 < b.x + b.w && a.p[1] + 5.6 > b.y && a.p[1] - .1 < b.y + b.h && a.p[2] + .9 > b.z && a.p[2] - .9 < b.z + b.d;
          if (hit && !touching[k]) post({ t: 'touch', part: +id, player: lid(a) });
          touching[k] = hit;
        });
      });
      // one tick at a time: when the scripts are behind, the missed time goes in the next one instead of queueing up
      if (tickT > 0 || (busy && performance.now() - busy < 15000)) return; tickT = Math.max(0, tickT + 1 / 30);
      var step = Math.min(.25, owed); owed = 0; if (ready) busy = performance.now();
      post({ t: 'tick', dt: step, time: time, players: actors.map(function (a) { return { id: lid(a), x: a.p[0], y: a.p[1], z: a.p[2], health: a.hp, direction: a.direction, airborne: !!a.air, climbing: !!a.climbing, vy: a.v[1], speed: Math.hypot(a.v[0], a.v[2]), dead: !!a.dead }; }) });
    },
    // shared games: messages of the room ({ t: 'net' | 'rp' | 'ds' | 'receipt' | 'pass' })
    room: function (m) { if (m.t === 'rp' && !m.from) m = { t: 'rp', d: tidy(m.d) }; post(m); },
    beat: function (on) { post({ t: 'beat', on: on }); },
    playerAdded: function (a) { post({ t: 'padd', p: pinfo(a) }); },
    playerRemoved: function (a) { post({ t: 'prem', id: lid(a) }); },
    chat: function (a, text) { post({ t: 'chat', id: lid(a), text: String(text) }); },
    focus: function (active) { post({ t: 'focus', active: active }); },
    key: function (key, down) { post({ t: 'key', key: String(key), down: !!down }); },
    teamChanged: function (a) { post({ t: 'team', id: lid(a), team: a.team ? { name: a.team.name, color: a.team.color } : null }); },
    // tools and the mouse (Roblox-style games)
    equip: function (id) { post({ t: 'equip', id: id || 0 }); },
    act: function (id, down, aim) { post({ t: 'act', id: id, down: !!down, hit: aim && aim.hit, origin: aim && aim.origin, target: aim && aim.target }); },
    aim: function (aim) { post({ t: 'aim', hit: aim.hit, origin: aim.origin, target: aim.target }); },
    handleTouch: function (handleId, a) { post({ t: 'htouch', id: handleId, player: lid(a) }); },
    click: function (pid, event, distance) { post({ t: 'click', pid: pid, event: event, distance: distance }); },
    arrived: function (success) { post({ t: 'arrived', success: success }); },
    seat: function (pid, th, st) { post({ t: 'seat', pid: pid || 0, th: th || 0, st: st || 0 }); },
    prompt: function (id, phase) { post({ t: 'prompt', id: id, phase: phase }); },
    gui: function (m) { m.t = 'gui'; post(m); },
    myStats: function () { return stats.me || null; },
    statsOf: function (id) { return stats[String(id)] || null; }
  };
  // require("ast_...") modules come from the Eggverse asset library; load them (and the modules they require) before running
  var modCache = {}, MOD_RE = /require\s*\(?\s*["'](ast_[a-f0-9]{10})["']/g;
  function modulesFor(src) {
    var want = {}, out = {};
    function scan(text, depth) {
      var ids = [], m; MOD_RE.lastIndex = 0;
      while ((m = MOD_RE.exec(text))) if (!want[m[1]]) { want[m[1]] = 1; ids.push(m[1]); }
      if (!ids.length || depth > 6 || !A.fetchModule) return Promise.resolve();
      return Promise.all(ids.map(function (id) {
        var p = modCache[id] || (modCache[id] = A.fetchModule(id).catch(function (e) { delete modCache[id]; A.log('Could not load module ' + id + ': ' + e.message, true); return null; }));
        return p.then(function (code) { if (code == null) return; code = luau(code); out[id] = code; return scan(code, depth + 1); });
      }));
    }
    return scan(src, 0).then(function () { return out; });
  }
  // x += 1 (and -=, *=, /=, //=, %=, ^=, ..=) anywhere a statement can be: becomes x = x + (1)
  var STOP = /^(end|else|elseif|until|local|return|break|if|for|while|repeat|do|function|goto)\b/;
  function compound(src) {
    var out = '', i = 0, re = /(\/\/|\.\.|[-+*\/%^])=(?!=)/g, m;
    while ((m = re.exec(src))) {
      var at = m.index;
      if (m[1] === '-' && src[at - 1] === '-') continue; // a comment marker, not -=
      // the target: a name with .field, :method and [index] parts, right before the operator
      var j = at; while (j > 0 && /[ \t]/.test(src[j - 1])) j--;
      var end = j, depth = 0;
      while (j > 0) { var c = src[j - 1]; if (c === ']' || c === ')') depth++; else if (c === '[' || c === '(') { if (!depth) break; depth--; } else if (!depth && !/[\w.:\u0001\u0002]/.test(c)) break; j--; }
      var lhs = src.slice(j, end);
      if (!/^[A-Za-z_]/.test(lhs) || i > j) continue;
      // the value: up to the end of the line, a ";" or the next statement word, with brackets balanced
      var k = m.index + m[0].length, d2 = 0, stop = src.length;
      for (var q = k; q < src.length; q++) {
        var ch = src[q];
        if (ch === '"' || ch === "'") { var qe = q + 1; while (qe < src.length && src[qe] !== ch && src[qe] !== '\n') { if (src[qe] === '\\') qe++; qe++; } q = qe; continue; }
        // a new statement on the same line: "n += 1 label.Text = ..." (a value followed by a name, with no operator between)
        if (!d2 && /\s/.test(ch)) { var r0 = q; while (r0 < src.length && /[ \t]/.test(src[r0])) r0++; var pc = src.slice(k, q).replace(/\s+$/, '').slice(-1);
          if (pc && /[\w)\]"'\u0002]/.test(pc) && /[A-Za-z_]/.test(src[r0] || '') && !/^(and|or|not)\b/.test(src.slice(r0, r0 + 4)) && !/(^|[^\w.:])(and|or|not|return)$/.test(src.slice(k, q).replace(/\s+$/, '')) && src.slice(k, q).trim()) { stop = q; break; } }
        if (ch === '(' || ch === '[' || ch === '{') d2++;
        else if (ch === ')' || ch === ']' || ch === '}') { if (!d2) { stop = q; break; } d2--; }
        else if (!d2 && (ch === '\n' || ch === ';')) { stop = q; break; }
        else if (!d2 && /\s/.test(src[q - 1] || ' ') && STOP.test(src.slice(q, q + 9))) { stop = q; break; }
      }
      var rhs = src.slice(k, stop).replace(/\s+$/, '');
      if (!rhs.trim()) continue;
      out += src.slice(i, j) + lhs + ' = ' + lhs + ' ' + m[1] + ' (' + rhs.trim() + ')';
      i = k + rhs.length; re.lastIndex = i;
    }
    return out + src.slice(i);
  }
  // Roblox Luau syntax -> Lua 5.3: compound assignments (x += 1), type annotations, `type` lines, `continue`, backtick strings
  function luau(src) {
    src = String(src);
    var strs = [], k = 0;
    // keep long strings and comments untouched
    src = src.replace(/`[^`\n]*`|--\[(=*)\[[\s\S]*?\]\1\]|\[(=*)\[[\s\S]*?\]\2\]|--[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, function (m) { if (m[0] === '`') return m; strs.push(m); return '\u0001' + (k++) + '\u0002'; });
    src = src.replace(/`([^`\n]*)`/g, function (_, body) {
      var parts = body.split(/\{([^{}]+)\}/g);
      return '(' + parts.map(function (part, i) {
        if (i % 2) return 'tostring(' + part + ')';
        strs.push('"' + part.replace(/\\.|"/g, function (v) { return v === '"' ? '\\"' : v; }) + '"');
        return '\u0001' + (k++) + '\u0002';
      }).join(' .. ') + ')';
    });
    // Strip balanced multi-line type declarations, retaining diagnostic line numbers.
    var depth = 0, alias = false;
    src = src.split('\n').map(function (line, index, lines) {
      if (!alias && !/^\s*(?:export\s+)?type\s+\w+(?:<[^>]*>)?\s*=/.test(line)) return line;
      for (var i = 0; i < line.length; i++) {
        if ('({['.includes(line[i])) depth++;
        if (')}]'.includes(line[i])) depth = Math.max(0, depth - 1);
      }
      alias = depth > 0 || /[=|&]\s*$/.test(line) || /^\s*[|&]/.test(lines[index + 1] || '');
      return '';
    }).join('\n');
    src = compound(src);
    src = src.replace(/\bfor[ \t]+([^\n=]+?)[ \t]+in\b/g, function (_, vars) {
      return 'for ' + vars.replace(/(\w+)[ \t]*:[ \t]*(?:\{[^}]*\}|[\w.]+\??)/g, '$1') + ' in';
    });
    src = src.replace(/([,(][ \t]*)if\s+([^\n]+?)\s+then\s+([^\n]+?)\s+else\s+([^()\n]+?)\)/g,
      '$1(function() if $2 then return $3 else return $4 end end)())');
    // Return from the selected branch so nil and false are preserved.
    src = src.replace(/([=,+-]|\breturn)[ \t]+if[ \t]+([^\n]+?)[ \t]+then\s+([^\n;]+?(?:\r?\n[ \t]+[^\n;]+?){0,3}?)[ \t]+else[ \t]+([^\n;]+?)([ \t]*(?:\x01\d+\x02)?[ \t]*\r?)$/gm,
      function (_, head, cond, yes, no, tail) {
        if (tail.trim() && !/^--/.test(strs[Number(tail.trim().slice(1,-1))])) { no += tail; tail = ''; }
        if (no.endsWith(',')) { no = no.slice(0,-1); tail = ',' + tail; }
        return head + ' (function() if ' + cond + ' then return ' + yes + ' else return ' + no + ' end end)()' + tail;
      });
    src = src.replace(/(\w)\.(\x01(\d+)\x02)/g, function (m, obj, key, i) {
      return /^["']/.test(strs[i]) ? obj + '[' + key + ']' : m;
    });
    src = src.replace(/\blocal[ \t]+([A-Za-z_]\w*)[ \t]*:[ \t]*[^=\n]+?[ \t]*(?==|\n|$)/g, 'local $1 ');
    src = src.replace(/([\w)\]}])[ \t]*::[ \t]*(?:[A-Za-z_][\w.]*(?:<[^>\n]*>)?|\{[^}\n]*\}|\(\([^()\n]*\)\s*->\s*\([^()\n]*\)\))\??(?![\w.]|[ \t]*::)/g, '$1'); // (x :: Type) casts
    src = src.replace(/(\w+)[ \t]*:[ \t]*\([^()\n]*\)[ \t]*->[ \t]*\([^()\n]*\)/g, '$1');
    src = src.replace(/(\w+)[ \t]*:[ \t]*\(\([^()\n]*\)[ \t]*->[ \t]*\([^()\n]*\)\)\??/g, '$1');
    src = src.replace(/(function[ \t]*[\w.:]*[ \t]*\()([^)]*)\)([ \t]*:[ \t]*(?:\([^()\n]*\)|\{[^}\n]*\}|[A-Za-z_][\w.]*(?:<[^>\n]*>)?\??)(?:[ \t]*\|[ \t]*[\w.]+\??)*)?/g, function (m, head, params) { return head + params.replace(/([A-Za-z_]\w*|\.\.\.)[ \t]*:[ \t]*[^,]+/g, '$1') + ')'; });
    // Luau permits direct iteration over tables. Keep iterator triples intact.
    src = src.replace(/\b(for[ \t]+[A-Za-z_]\w*(?:[ \t]*,[ \t]*[A-Za-z_]\w*)*[ \t]+in[ \t]+)([^\n;]+?)[ \t]+do\b/g,
      function (_, head, expr) { return head + '__eggIter(' + expr + ') do'; });
    // continue -> goto continue label before the loop's end (simple loops: the label goes before the last `end` of the block on the same indentation)
    if (/\bcontinue\b/.test(src)) {
      var lines = src.split('\n'), stack = [];
      for (var i = 0; i < lines.length; i++) {
        var ln = lines[i], ind = ln.match(/^[ \t]*/)[0];
        if (/^\s*(for|while)\b.*\bdo\s*$/.test(ln)) stack.push({ ind: ind, used: false });
        if (/\bcontinue\b/.test(ln) && stack.length) { stack[stack.length - 1].used = true; lines[i] = ln.replace(/\bcontinue\b/g, 'goto continue'); }
        if (stack.length && /^\s*end\b/.test(ln) && ind === stack[stack.length - 1].ind) { var top = stack.pop(); if (top.used) lines[i] = ind + '  ::continue::\n' + ln; }
      }
      src = lines.join('\n');
    }
    return src.replace(/\u0001(\d+)\u0002/g, function (m, n) { return strs[+n]; });
  }
  Lua.luau = luau;
  var F = G.EggFilter;
  // texts that come from another player's device go through the filter here, before anyone reads them
  function tidy(d) {
    if (!F || !/"(\w*Text)"/.test(d)) return d; var l; try { l = JSON.parse(d); } catch (e) { return '[]'; }
    function say(k, v) { if (typeof v !== 'string' || !/Text$/.test(k) || !v) return v; var r = F.check(v, { max: 2000 }); return r.action === 'blocked' ? '' : r.text; }
    l.forEach(function (o) { if (o.o === 's') o.v = say(o.k, o.v); else if (o.o === '+') o.l.forEach(function (e) { (e.k || []).forEach(function (k, i) { e.v[i] = say(k, e.v[i]); }); }); });
    return JSON.stringify(l);
  }
  function clean(t) { if (!F) return String(t); var r = F.check(String(t), { max: 160 }); return r.action === 'blocked' ? '' : r.text; }
  function apply(ops) {
    var dirty = false;
    // parts changed by scripts are drawn every frame instead of being baked into the static world mesh
    function dyn(b) { b._ch = performance.now(); if (b.dynamic) return; b.dynamic = 1; b.hidden = 1; A.addDynamic(b); dirty = true; }
    ops.forEach(function (o) {
      if (!o) return;
      switch (o.op) {
        case 'log': A.log(String(o.text).slice(0, 300), false); break;
        case 'error': A.log((o.script ? o.script + ': ' : '') + String(o.text).slice(0, 300), true, !!o.warn); break;
        case 'watch': watched[o.id] = 1; break;
        case 'set': { var b = A.partById(o.id); if (!b) break; if (o.k === 'c') { b.hexc = o.v; b.c = G.ShellEngine.hex(o.v); dyn(b); } else if (o.k === 'noCollide') { b.ghost = !!o.v; if (A.solidChanged) A.solidChanged(b); } else if (o.k === 'invisible') { b.invis = !!o.v; b.hidden = b.invis || !!b.dynamic; if (!b.dynamic) dirty = true; } else if (o.k === 'kill') b.kill = !!o.v; else if (o.k === 'name') b.name = o.v; else if (o.k === 'alpha') { b.alpha = o.v; dyn(b); } else if (o.k === 'climb') b.climb = !!o.v; break; }
        case 'move': case 'resize': { var m = A.partById(o.id); if (!m) break; m.x = o.x; m.y = o.y; m.z = o.z; if (o.op === 'resize') { m.w = o.w; m.h = o.h; m.d = o.d; } delete m._o; dyn(m); break; }
        case 'place': { var pl = A.partById(o.id); if (!pl) break; if (o.i && A.glide) { pl.s = o.s; A.glide(pl, o); dyn(pl); break; } delete pl._to; pl.x = o.x; pl.y = o.y; pl.z = o.z; pl.w = o.w; pl.h = o.h; pl.d = o.d; if (o.r) pl.r = o.r; else delete pl.r; pl.s = o.s; delete pl._o; if (A.reshape) A.reshape(pl); dyn(pl); break; }
        case 'sit': if (A.sit) A.sit(o.pid || 0); break;
        case 'gear': if (A.gear) A.gear(Array.isArray(o.tools) ? o.tools : (o.tools ? Object.values(o.tools) : [])); break;
        case 'guiFocus': if (A.guiFocus) A.guiFocus(o); break;
        case 'gui': if (A.gui) A.gui(Array.isArray(o.nodes) ? o.nodes : []); break;
        case 'held': if (A.held) A.held(o); break;
        case 'anim': if (A.anim) A.anim(o); break;
        case 'toolanim': if (A.toolAnim) A.toolAnim(String(o.v || 'Slash')); break;
        case 'prompt': if (A.promptAdd) A.promptAdd(o); break;
        case 'promptdel': if (A.promptDel) A.promptDel(o.id); break;
        case 'decal': if (A.decal) A.decal(o); break;
        case 'mesh': if (A.mesh) A.mesh(o); break;
        case 'gearnow': if (A.gearNow) A.gearNow(o); break;
        case 'fx': if (A.fx) A.fx(o); break;
        case 'arm': if (A.arm) A.arm(o); break;
        case 'ranim': if (A.rigAnim) A.rigAnim(o); break;
        case 'gui3': if (A.gui3) A.gui3(o); break;
        case 'net': if (A.netSend) A.netSend({ t: 'rp', to: o.to, d: o.d }); break;
        case 'ds': if (A.ds) A.ds(o); break;
        case 'begun': if (A.begun) A.begun(o.role, o.again); break;
        case 'buy': if (A.buy) A.buy(o.kind, o.id); break;
        case 'granted': if (A.netSend) A.netSend({ t: 'granted', rid: o.rid }); break;
        case 'go': if (A.go) A.go(o.place, o.data); break;
        case 'kick': if (A.kicked) A.kicked(clean(o.text)); break;
        case 'boom': if (A.boom) A.boom(o); break;
        case 'soundstop': if (A.stopSound) A.stopSound(o.key); break;
        case 'new': A.addPart(o.part); dirty = true; break;
        case 'del': { var dl = A.partById(o.id); if (dl) { A.removePart(dl); dirty = true; } delete watched[o.id]; break; }
        case 'ui': if (o.kind === 'toast') A.toast(clean(o.text), o.sub ? clean(o.sub) : ''); else if (o.kind === 'image') { if (A.showImage && /^(ast_[a-f0-9]{10}|eggasset:\/\/\d+)$/.test(o.id)) A.showImage(o.id, o.secs); } else if (o.kind === 'status') A.status(clean(o.text)); else A.announce(clean(o.text), o.secs); break;
        case 'sound': if (/^eggverse:\/\/audio\/[a-z]+$/.test(o.name)) { if (A.playBuiltin) A.playBuiltin(o); } else if (/^(ast_[a-f0-9]{10}|eggasset:\/\/\d+)$/.test(o.name)) { if (A.playAsset) A.playAsset(o.name, o.volume, o.loop, o.key); } else A.sfx(o.name); break;
        case 'admin': if (A.adminOp) A.adminOp(o); break;
        case 'spawn': A.setSpawn([o.x, o.y, o.z]); break;
        case 'gravity': if (A.gravity) A.gravity(o.value); break;
        case 'sky': if (A.setSky && /^(day|warm|storm|night|lava)$/.test(o.sky)) A.setSky(o.sky); break;
        case 'team': if (A.setTeam) A.setTeam(String(o.id), String(o.name || '')); break;
        case 'save': A.save(o.key, o.v); break;
        case 'stats': stats[String(o.id)] = o.stats; A.stats(String(o.id), o.stats); break;
        case 'player': {
          var a = A.actorById(String(o.id)); if (!a) break;
          if (a.remote) { if ((o.cmd === 'damage' || o.cmd === 'kill') && A.hitRemote) A.hitRemote(a, o.cmd === 'kill' ? 100 : o.a); break; } // other players: the server checks the hit
          if (o.cmd === 'move' && a.isMe && Number.isFinite(o.x) && Number.isFinite(o.z)) {
            var length = Math.max(1, Math.hypot(o.x, o.z));
            a.scriptMove = o.x || o.z ? { x: o.x / length, z: o.z / length, relative: o.relative } : null;
          } else if (o.cmd === 'moveTo' && a.isMe && Number.isFinite(o.x) && Number.isFinite(o.z)) a.goal = {x:o.x, z:o.z, remaining:8};
          else if (o.cmd === 'teleport' && o.a) { a.p = [o.a.x, o.a.y, o.a.z]; a.v = [0, 0, 0]; }
          else if (o.cmd === 'damage') A.damage(a, o.a);
          else if (o.cmd === 'heal') { a.hp = Math.min(100, a.hp + (o.a || 100)); }
          else if (o.cmd === 'kill') A.kill(a);
          else if (o.cmd === 'speed') a.speed = o.a;
          else if (o.cmd === 'respawn') { if (A.respawn) A.respawn(a); }
          else if (o.cmd === 'jumpNow') a.luaJump = true;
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
