/* Eggverse network client: one connection per Clutch (server room), WebSocket or plain HTTP. */
(function (G) {
  'use strict';
  function dispatch(h, m) {
    if (!m || typeof m.t !== 'string') return;
      switch (m.t) {
        case 'welcome': h.welcome && h.welcome(m); break;
        case 'join': h.join && h.join(m.p); break;
        case 'leave': h.leave && h.leave(m.id); break;
        case 'S': h.state && h.state(m.l); break;
        case 'chat': h.chat && h.chat(m); break;
        case 'sys': h.sys && h.sys(m.text); break;
        case 'emote': h.emote && h.emote(m); break;
        case 'anim': h.anim && h.anim(m); break;
        case 'crack': h.crack && h.crack(m); break;
        case 'toss': h.toss && h.toss(m); break;
        case 'hit': h.hit && h.hit(m); break;
        case 'edit': h.edit && h.edit(m); break;
        case 'avatar': h.avatar && h.avatar(m); break;
        case 'kicked': h.kicked && h.kicked(m.text); break;
        case 'ls': h.ls && h.ls(m); break;
        case 'exec': h.exec && h.exec(m); break;
        case 'announce': h.announce && h.announce(m); break;
        case 'host': case 'rp': case 'ds': case 'receipt': case 'pass': case 'slog': h.room && h.room(m); break;
        case 'execaccess': h.execaccess && h.execaccess(m); break;
      }
  }

  /* the WebSocket transport; when it can't open (some networks and old browsers block it, and the site's relay
     can't carry it) the same messages go over plain HTTP: small batches up, long polling down */
  function connect(server, nestId, profile, h) {
    var S = G.EggStore, viaRelay = S && S.viaRelay && S.viaRelay();
    var base = server.replace(/\/$/, ''), opened = false, closed = false, impl = null, pending = [];
    var hello = function () { return { t: 'hello', token: profile.token || null, name: profile.name, avatar: profile.avatar }; };
    function finish() { if (!closed) { closed = true; h.close && h.close(); } }
    function useWs() {
      var url = base.replace(/^http/, 'ws') + '/ws?nest=' + encodeURIComponent(nestId), ws, open = false;
      try { ws = new WebSocket(url); } catch (e) { return usePoll(); }
      var timer = setTimeout(function () { if (!open) { try { ws.close(); } catch (e) {} } }, 6000);
      ws.onopen = function () { open = opened = true; clearTimeout(timer); ws.send(JSON.stringify(hello())); pending.forEach(function (m) { ws.send(m); }); pending = []; };
      ws.onmessage = function (ev) { var m; try { m = JSON.parse(ev.data); } catch (e) { return; } dispatch(h, m); };
      ws.onclose = function () { clearTimeout(timer); if (closed) return; if (!open) { try { sessionStorage.setItem('egg_poll', '1'); } catch (e) {} usePoll(); } else finish(); };
      ws.onerror = function () {};
      impl = { send: function (s) { if (open && ws.readyState === 1) ws.send(s); else if (pending.length < 50) pending.push(s); }, close: function () { ws.close(); } };
    }
    function usePoll() {
      var root = (viaRelay ? '/gs' : base) + '/api/rt', sid = null, out = [], sending = false, fails = 0;
      function post(path, body) { return fetch(root + path, { method: 'POST', credentials: 'omit', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }).then(function (r) { return r.json(); }); }
      function pump() {
        if (closed || !sid || sending || !out.length) return;
        sending = true; var batch = out.splice(0, 30);
        post('/send?sid=' + sid, { m: batch }).then(function (j) { sending = false; if (j && j.closed) finish(); else if (out.length) setTimeout(pump, 60); }, function () { sending = false; out = batch.concat(out); setTimeout(pump, 800); });
      }
      function poll() {
        if (closed) return;
        fetch(root + '/poll?sid=' + sid, { credentials: 'omit', cache: 'no-store' }).then(function (r) { if (r.status === 404) throw new Error('closed'); return r.json(); }).then(function (j) {
          fails = 0; (j.m || []).forEach(function (s) { var m; try { m = JSON.parse(s); } catch (e) { return; } dispatch(h, m); });
          if (j.closed) finish(); else poll();
        }, function (e) { if (e && e.message === 'closed') return finish(); if (++fails > 4) return finish(); setTimeout(poll, 1000 * fails); });
      }
      function open() {
        post('/open?nest=' + encodeURIComponent(nestId)).then(function (j) {
          if (!j || !j.sid) return finish();
          sid = j.sid; opened = true; out.unshift(JSON.stringify(hello())); out = out.concat(pending); pending = []; pump(); poll();
        }, function () { if (root.indexOf('/gs/') !== 0) { root = '/gs/api/rt'; open(); } else finish(); }); // last try: through the site's relay
      }
      open();
      impl = { send: function (s) { out.push(s); if (out.length > 600) out.splice(1, out.length - 600); if (sid) { clearTimeout(impl.t); impl.t = setTimeout(pump, 40); } }, close: function () { if (sid) post('/close?sid=' + sid).catch(function () {}); } };
    }
    var preferPoll = viaRelay; try { preferPoll = preferPoll || sessionStorage.getItem('egg_poll') === '1'; } catch (e) {}
    if (preferPoll || typeof WebSocket === 'undefined') usePoll(); else useWs();
    return {
      send: function (m) { impl && impl.send(JSON.stringify(m)); },
      close: function () { closed = true; impl && impl.close(); }
    };
  }
  G.EggNet = { connect: connect };
})(window);
