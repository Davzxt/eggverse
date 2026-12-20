/* Eggverse network client: one WebSocket per Clutch (server room). */
(function (G) {
  'use strict';
  function connect(server, nestId, profile, h) {
    var url = server.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws?nest=' + encodeURIComponent(nestId);
    var ws, open = false, queue = [], closed = false;
    try { ws = new WebSocket(url); } catch (e) { setTimeout(function () { h.close && h.close(); }, 0); return { send: function () {} }; }
    ws.onopen = function () {
      open = true;
      ws.send(JSON.stringify({ t: 'hello', token: profile.token || null, name: profile.name, avatar: profile.avatar }));
      queue.forEach(function (m) { ws.send(m); }); queue = [];
    };
    ws.onmessage = function (ev) {
      var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      switch (m.t) {
        case 'welcome': h.welcome && h.welcome(m); break;
        case 'join': h.join && h.join(m.p); break;
        case 'leave': h.leave && h.leave(m.id); break;
        case 'S': h.state && h.state(m.l); break;
        case 'chat': h.chat && h.chat(m); break;
        case 'sys': h.sys && h.sys(m.text); break;
        case 'emote': h.emote && h.emote(m); break;
        case 'crack': h.crack && h.crack(m); break;
        case 'toss': h.toss && h.toss(m); break;
        case 'edit': h.edit && h.edit(m); break;
        case 'avatar': h.avatar && h.avatar(m); break;
        case 'kicked': h.kicked && h.kicked(m.text); break;
        case 'ls': h.ls && h.ls(m); break;
        case 'exec': h.exec && h.exec(m); break;
        case 'announce': h.announce && h.announce(m); break;
        case 'execaccess': h.execaccess && h.execaccess(m); break;
      }
    };
    ws.onclose = function () { if (!closed) { closed = true; h.close && h.close(); } };
    ws.onerror = function () {};
    return {
      send: function (m) { var s = JSON.stringify(m); if (open && ws.readyState === 1) ws.send(s); else if (queue.length < 50) queue.push(s); },
      close: function () { closed = true; ws.close(); }
    };
  }
  G.EggNet = { connect: connect };
})(window);
