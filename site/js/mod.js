/* Moderation panel: report queue, user lookup and actions, action log, staff list. Staff only (the server checks every call). */
(function () {
  'use strict';
  var Store = window.EggStore, Eggo = window.Eggo, esc = window.EggSite.esc;
  var $ = function (id) { return document.getElementById(id); };
  var tab = 'open', catalog = null, main = $('mmain');
  function when(t) { return t ? new Date(t).toLocaleString() : ''; }
  function err(e) { main.innerHTML = '<div class="box"><div class="in"><b>' + esc(e.message === 'offline' ? 'The game server is offline.' : e.message) + '</b></div></div>'; }
  function chatLog(ctx) {
    if (!ctx || !ctx.chat) return ctx && ctx.nest ? '<p>Nest: ' + esc(ctx.title || ctx.nest) + '</p>' : '';
    return '<div class="chatlog">' + ctx.chat.map(function (l) { return '<div' + (l.action === 'blocked' ? ' class="x"' : '') + '>[' + new Date(l.at).toLocaleTimeString() + '] <b>' + esc(l.name) + ':</b> ' + esc(l.text) + (l.action !== 'ok' ? ' <i>(' + esc(l.action) + ')</i>' : '') + '</div>'; }).join('') + '</div><p style="font-size:11px;color:#666">Chat recorded by the server in ' + esc(ctx.nest) + ' (Clutch ' + ctx.clutch + '). Red lines were blocked by the filter and nobody saw them.</p>';
  }
  function actions(name, reportId) {
    return '<form class="act" data-name="' + esc(name) + '" data-report="' + (reportId || '') + '" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px">' +
      '<select name="action"><option value="warn">Warn</option><option value="mute">Mute</option><option value="kick">Kick from game</option><option value="ban">Ban</option><option value="rename">Reset username</option><option value="reset-avatar">Reset avatar</option><option value="unmute">Unmute</option><option value="unban">Unban</option></select>' +
      '<select name="minutes"><option value="10">10 min</option><option value="60">1 hour</option><option value="1440">1 day</option><option value="4320">3 days</option><option value="10080">7 days</option><option value="43200">30 days</option><option value="0">Forever (admins)</option></select>' +
      '<input name="reason" placeholder="Reason the user will see" maxlength="200" style="flex:1;min-width:160px"><button class="btn red">Apply</button><span class="m"></span></form>';
  }
  main.addEventListener('submit', function (e) {
    var f = e.target; if (!f.classList.contains('act')) return; e.preventDefault();
    var body = { name: f.dataset.name, action: f.action.value, minutes: +f.minutes.value, reason: f.reason.value, report: f.dataset.report || undefined };
    if (body.action === 'ban' && !window.confirm('Ban ' + body.name + (body.minutes ? ' for ' + f.minutes.selectedOptions[0].text : ' forever') + '?')) return;
    Store.api('/mod/action', body).then(function () { f.querySelector('.m').textContent = 'Done.'; if (body.report) setTimeout(load, 600); }).catch(function (x) { f.querySelector('.m').textContent = x.message; });
  });
  main.addEventListener('click', function (e) {
    var b = e.target.closest('[data-close],[data-user],[data-reopen]'); if (!b) return; e.preventDefault();
    if (b.dataset.user) return lookup(b.dataset.user);
    Store.api('/mod/resolve', { id: b.dataset.close || b.dataset.reopen, status: b.dataset.reopen ? 'open' : 'closed', note: b.dataset.close ? (prompt('Note (optional): what did you decide?') || 'No action needed') : '' }).then(load).catch(err);
  });
  function reports(status) {
    Store.api('/mod/reports?status=' + status).then(function (j) {
      main.innerHTML = '<h2 class="ph">' + (status === 'open' ? 'Open' : 'Closed') + ' reports <small>' + j.reports.length + '</small></h2>' + (j.reports.map(function (r) {
        return '<div class="box"><div class="in"><b>#' + r.id + ' · ' + esc(r.category) + '</b> · ' + when(r.at) + (r.auto ? ' · <span class="pill">AUTO</span>' : '') +
          '<p>Reported: <a href="#" data-user="' + esc(r.target.name) + '"><b>' + esc(r.target.name) + '</b></a>' + (r.target.guest ? ' (guest, no account)' : '') + ' · by ' + esc(r.reporter.name) + '</p>' + (r.note ? '<p>“' + esc(r.note) + '”</p>' : '') + chatLog(r.context) +
          (r.status === 'open' ? (r.target.guest ? '<p>Guests have no account: they are already limited to Safe Chat.</p>' : actions(r.target.name, r.id)) + '<p><a href="#" data-close="' + r.id + '">Close without action</a></p>'
            : '<p>Closed by ' + esc(r.resolvedBy || '') + ': ' + esc(r.resolution || '') + ' · <a href="#" data-reopen="' + r.id + '">Reopen</a></p>') + '</div></div>';
      }).join('') || '<div class="box"><div class="in">Nothing here. </div></div>');
    }).catch(err);
  }
  function lookup(name) {
    Store.api('/mod/user?name=' + encodeURIComponent(name)).then(function (j) {
      var u = j.user;
      main.innerHTML = '<h2 class="ph">' + esc(u.name) + ' <small>' + esc(u.role) + '</small></h2><div class="box"><div class="in" style="display:flex;gap:12px;flex-wrap:wrap"><div style="width:140px;height:140px;background:url(' + Eggo.portrait(u.avatar, catalog, { size: 140 }) + ') center/contain no-repeat"></div><div>' +
        '<p>Joined ' + when(u.created) + '<br>Crumbs: ' + u.crumbs + '<br>' + (u.online ? 'Online in ' + esc(u.online) : 'Offline') + '<br>Safe Chat: ' + (u.safeChat ? 'on' : 'off') + '<br>' +
        (u.ban ? '<b style="color:#b3261b">BANNED ' + (u.ban.until ? 'until ' + when(u.ban.until) : 'forever') + '</b>: ' + esc(u.ban.reason) : 'Not banned') + '<br>' + (u.mutedUntil > Date.now() ? '<b>Muted until ' + when(u.mutedUntil) + '</b>' : 'Not muted') + '</p>' +
        '<p><a href="/profile.html?u=' + encodeURIComponent(u.name) + '" target="_blank">Public profile</a></p></div></div><div class="in">' + actions(u.name) + '</div></div>' +
        '<h2 class="ph">History</h2><table class="mt"><tr><th>When</th><th>Action</th><th>By</th><th>Reason</th></tr>' + (u.history.slice().reverse().map(function (h) { return '<tr><td>' + when(h.at) + '</td><td>' + esc(h.action) + (h.minutes ? ' ' + h.minutes + 'm' : '') + '</td><td>' + esc(h.by || '') + '</td><td>' + esc(h.reason || h.from || '') + '</td></tr>'; }).join('') || '<tr><td colspan="4">Clean record.</td></tr>') + '</table>' +
        '<h2 class="ph" style="margin-top:8px">Reports about this user</h2>' + (u.reports.map(function (r) { return '<div class="box"><div class="in">#' + r.id + ' · ' + esc(r.category) + ' · ' + when(r.at) + ' · ' + esc(r.status) + (r.note ? '<br>“' + esc(r.note) + '”' : '') + chatLog(r.context) + '</div></div>'; }).join('') || '<div class="box"><div class="in">None.</div></div>');
    }).catch(err);
  }
  // pictures and sounds that wait for a moderator before other players get them
  function reviewTab() {
    Store.api('/ad/queue').then(function (j) {
      var b = Store.viaRelay() ? '/gs' : window.EGG_CONFIG.server.replace(/\/$/, '');
      main.innerHTML = '<h2 class="ph">Files to review <small>' + j.assets.length + '</small></h2>' + (j.assets.map(function (a) {
        var u = b + String(a.preview || '').replace(/^\/gs/, '');
        return '<div class="box"><div class="in" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">' + (a.kind === 'image' ? '<img src="' + esc(u) + '" alt="" style="width:120px;height:120px;object-fit:contain;background:#ddd">' : '<audio controls preload="none" src="' + esc(u) + '"></audio>') +
          '<div style="flex:1;min-width:160px"><b>' + esc(a.name) + '</b><br>#' + a.id + ' · by <a href="#" data-user="' + esc(a.owner) + '">' + esc(a.owner) + '</a> · ' + when(a.updated) + '</div><button class="btn" data-asset="' + a.id + '" data-ok="1">Approve</button><button class="btn red" data-asset="' + a.id + '">Reject</button></div></div>';
      }).join('') || '<div class="box"><div class="in">Nothing to review.</div></div>');
    }).catch(err);
  }
  main.addEventListener('click', function (e) {
    var b = e.target.closest('[data-asset]'); if (!b) return; var ok = !!b.dataset.ok, why = ok ? '' : prompt('Reason the creator will see', 'Breaks the Community Rules'); if (why === null) return;
    Store.api('/ad/review', { id: +b.dataset.asset, ok: ok, reason: why }).then(function () { b.closest('.box').remove(); }).catch(err);
  });
  function modLog() {
    Store.api('/mod/log').then(function (j) {
      main.innerHTML = '<h2 class="ph">Action log</h2><table class="mt"><tr><th>When</th><th>Staff</th><th>Action</th><th>User</th><th>Detail</th></tr>' + j.log.map(function (l) { return '<tr><td>' + when(l.at) + '</td><td>' + esc(l.actor) + '</td><td>' + esc(l.action) + '</td><td>' + (l.target ? '<a href="#" data-user="' + esc(l.target) + '">' + esc(l.target) + '</a>' : '') + '</td><td>' + esc(l.detail) + '</td></tr>'; }).join('') + '</table>';
    }).catch(err);
  }
  function staff() {
    Store.api('/mod/staff').then(function (j) {
      var canRole = Store.get().role === 'owner' || Store.get().role === 'admin';
      main.innerHTML = '<h2 class="ph">Staff</h2><table class="mt"><tr><th>Name</th><th>Role</th></tr>' + j.staff.map(function (s) { return '<tr><td><a href="#" data-user="' + esc(s.name) + '">' + esc(s.name) + '</a></td><td>' + esc(s.role) + '</td></tr>'; }).join('') + '</table>' +
        (canRole ? '<div class="box" style="margin-top:8px"><form class="in" id="rf"><b>Change a role</b><br><input id="rfn" placeholder="Username"> <select id="rfr"><option value="mod">Moderator</option>' + (Store.get().role === 'owner' ? '<option value="admin">Admin</option>' : '') + '<option value="user">Normal user</option></select> <button class="btn">Save</button> <span id="rfm"></span><p class="note">The owner account is only created on the VPS with <code>node src/admin.js</code>.</p></form></div>' : '');
      var f = $('rf'); if (f) f.onsubmit = function (e) { e.preventDefault(); Store.api('/mod/role', { name: $('rfn').value.trim(), role: $('rfr').value }).then(function () { staff(); }).catch(function (x) { $('rfm').textContent = x.message; }); };
    }).catch(err);
  }
  /* ---------------- admin panel (admins and the owner) ---------------- */
  function ago(sec) { var d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60); return (d ? d + 'd ' : '') + h + 'h ' + m + 'm'; }
  function dash() {
    Store.api('/mod/stats').then(function (j) {
      var tile = function (n, l) { return '<div class="box" style="flex:1;min-width:120px"><div class="in" style="text-align:center"><div style="font-size:26px;font-weight:700">' + esc(String(n)) + '</div>' + esc(l) + '</div></div>'; };
      main.innerHTML = '<h2 class="ph">Dashboard</h2><div style="display:flex;gap:8px;flex-wrap:wrap">' + tile(j.online, 'Playing now') + tile(j.users, 'Accounts') + tile(j.nests, 'Community Nests') + tile(j.openReports, 'Open reports') + '</div>' +
        '<div class="box"><div class="in">Server ' + esc(j.version) + ' · database ' + esc(j.db) + ' · up ' + ago(j.uptime) + ' · ' + j.memoryMB + ' MB · ' + j.clutches + ' active Clutches · ' + j.hiddenNests + ' Nests taken down</div></div>' +
        '<h2 class="ph">Playing now by Nest</h2><table class="mt"><tr><th>Nest</th><th>Players</th></tr>' + (Object.keys(j.onlineByNest).filter(function (k) { return j.onlineByNest[k]; }).map(function (k) { return '<tr><td>' + esc(k) + '</td><td>' + j.onlineByNest[k] + '</td></tr>'; }).join('') || '<tr><td colspan="2">Nobody is playing right now.</td></tr>') + '</table>';
    }).catch(err);
  }
  /* ---- live servers: who is where, close a server or all of them ---- */
  function serversTab() {
    Store.api('/mod/servers').then(function (j) {
      main.innerHTML = '<h2 class="ph">Live servers</h2>' + (j.maintenance ? '<div class="box"><div class="in"><b>Maintenance mode is on:</b> ' + esc(j.maintenance.text) + '</div></div>' : '') +
        '<p><button class="btn grey" id="srvAll">Close all servers</button> <button class="btn grey" id="srvRe">Refresh</button></p>' +
        (j.servers.length ? j.servers.map(function (c) {
          return '<div class="box"><div class="in"><b>' + esc(c.nest) + '</b> · server ' + (c.idx + 1) + ' · ' + c.players.length + ' playing · ' + c.edits + ' builds <button class="btn grey" data-close-srv="' + esc(c.key) + '" style="float:right">Close server</button><br>' +
            c.players.map(function (p) { return '<a href="#" data-user="' + esc(p.name) + '" class="role-' + esc(p.role || 'user') + '">' + esc(p.name) + '</a>' + (p.guest ? ' (guest)' : '') + (p.exec ? ' ' : ''); }).join(' · ') + '</div></div>';
        }).join('') : '<p>Nobody is playing right now.</p>');
      $('srvRe').onclick = serversTab;
      $('srvAll').onclick = function () { var r = prompt('Close every server? Players see this reason:', 'Eggverse is restarting for an update. Come back in a minute!'); if (r == null) return; Store.api('/mod/server', { key: '*', action: 'close', reason: r }).then(function (k) { alert(k.players + ' players were sent out.'); serversTab(); }).catch(err); };
      Array.prototype.forEach.call(main.querySelectorAll('[data-close-srv]'), function (b) { b.onclick = function () { var r = prompt('Reason players will see:', 'This server was restarted by an admin.'); if (r == null) return; Store.api('/mod/server', { key: b.dataset.closeSrv, action: 'close', reason: r }).then(serversTab).catch(err); }; });
    }).catch(err);
  }
  /* ---- chat log from every server (blocked messages included) ---- */
  function economyTab(who) { // every Crumbs movement (the ledger), newest first
    Store.api('/mod/transactions' + (who ? '?name=' + encodeURIComponent(who) : '')).then(function (j) {
      main.innerHTML = '<h2 class="ph">Crumbs ledger</h2><form id="ecf" style="margin:8px 0;display:flex;gap:6px"><input id="ecn" placeholder="Only this user" value="' + esc(who || '') + '"><button class="btn grey">Filter</button></form><table class="mt"><tr><th>When</th><th>Kind</th><th>From</th><th>To</th><th>Crumbs</th><th>Note</th></tr>' +
        j.transactions.map(function (t) { return '<tr><td>' + new Date(t.at).toLocaleString() + '</td><td>' + esc(t.kind) + '</td><td>' + (t.from ? esc(t.from.name) : '—') + '</td><td>' + (t.to ? esc(t.to.name) : '—') + '</td><td>' + t.amount + '</td><td>' + esc(t.note) + '</td></tr>'; }).join('') + '</table>';
      $('ecf').onsubmit = function (e) { e.preventDefault(); economyTab($('ecn').value.trim()); };
    }).catch(err);
  }
  function communityTab() { // latest forum posts and Flocks, with quick actions
    Store.api('/mod/forum').then(function (j) {
      main.innerHTML = '<h2 class="ph">Forum posts</h2><table class="mt"><tr><th>When</th><th>By</th><th>Title</th><th></th></tr>' + j.posts.map(function (p) { return '<tr' + (p.deleted ? ' style="opacity:.5"' : '') + '><td>' + new Date(p.at).toLocaleString() + '</td><td>' + esc(p.by) + '</td><td><a href="/forum.html?p=' + p.id + '" target="_blank">' + esc(p.title) + '</a></td><td>' + (p.deleted ? 'deleted' : '<button class="btn grey" data-fp="' + p.id + '">Delete</button>') + '</td></tr>'; }).join('') + '</table>' +
        '<h2 class="ph" style="margin-top:8px">Flocks</h2><table class="mt"><tr><th>Name</th><th>Owner</th><th>Members</th><th></th></tr>' + j.flocks.map(function (f) { return '<tr><td><a href="/flock.html?id=' + f.id + '" target="_blank">' + esc(f.name) + '</a></td><td>' + esc(f.owner) + '</td><td>' + f.members + '</td><td><button class="btn grey" data-fl="' + f.id + '" data-a="' + (f.hidden ? 'show' : 'hide') + '">' + (f.hidden ? 'Show' : 'Hide') + '</button> <button class="btn grey" data-fl="' + f.id + '" data-a="clear-shout">Clear shout</button></td></tr>'; }).join('') + '</table>';
      main.querySelectorAll('[data-fp]').forEach(function (b) { b.onclick = function () { Store.api('/forum/moderate', { post: b.dataset.fp, action: 'delete' }).then(communityTab, err); }; });
      main.querySelectorAll('[data-fl]').forEach(function (b) { b.onclick = function () { Store.api('/mod/flock', { id: b.dataset.fl, action: b.dataset.a }).then(communityTab, err); }; });
    }).catch(err);
  }
  function chatTab() {
    Store.api('/mod/chat').then(function (j) {
      main.innerHTML = '<h2 class="ph">Chat log</h2><p>The last messages on every server, newest first. Red ones were blocked by the filter. <button class="btn grey" id="chRe">Refresh</button></p><table class="mt"><tr><th>When</th><th>Where</th><th>Who</th><th>Message</th></tr>' +
        j.chat.map(function (m) { return '<tr' + (m.action === 'blocked' ? ' style="color:#b3261b"' : '') + '><td>' + new Date(m.at).toLocaleTimeString() + '</td><td>' + esc(m.nest) + ' #' + (m.clutch + 1) + '</td><td><a href="#" data-user="' + esc(m.name) + '">' + esc(m.name) + '</a></td><td>' + esc(m.text) + '</td></tr>'; }).join('') + '</table>';
      $('chRe').onclick = chatTab;
    }).catch(err);
  }
  /* ---- broadcast, site banner, gifts ---- */
  function toolsTab() {
    Store.api('/mod/settings').then(function (j) {
      main.innerHTML = '<h2 class="ph">Broadcast &amp; tools</h2>' +
        '<div class="box"><div class="in"><b>Message to every server</b><br><input id="bcT" maxlength="160" style="width:100%" placeholder="Shows on everyone\'s screen right now"> <button class="btn green" id="bcGo">Send</button> <span id="bcM"></span></div></div>' +
        '<div class="box"><div class="in"><b>Website banner</b>' + (j.motd ? ' (now: ' + esc(j.motd.text) + ')' : '') + '<br><input id="mdT" maxlength="200" style="width:100%" placeholder="Leave empty to remove the banner" value="' + esc(j.motd ? j.motd.text : '') + '"> for <input id="mdH" type="number" min="0" max="720" value="0" style="width:70px"> hours (0 = until removed) <button class="btn green" id="mdGo">Save</button> <span id="mdM"></span></div></div>' +
        '<div class="box"><div class="in"><b>Give a gift</b> (events, contest prizes)<br>User <input id="gvN" placeholder="name"> Crumbs <input id="gvC" type="number" value="0" style="width:90px"> Item <select id="gvI"><option value="">none</option>' + j.items.map(function (it) { return '<option value="' + esc(it.id) + '">' + esc(it.name) + (it.limited ? ' (Limited)' : '') + '</option>'; }).join('') + '</select> <button class="btn green" id="gvGo">Give</button> <span id="gvM"></span></div></div>';
      $('bcGo').onclick = function () { Store.api('/mod/broadcast', { text: $('bcT').value }).then(function (k) { $('bcM').textContent = 'Sent to ' + k.reached + ' players.'; $('bcT').value = ''; }).catch(function (x) { $('bcM').textContent = x.message; }); };
      $('mdGo').onclick = function () { Store.api('/mod/motd', { text: $('mdT').value, hours: +$('mdH').value }).then(function () { $('mdM').textContent = 'Saved.'; }).catch(function (x) { $('mdM').textContent = x.message; }); };
      $('gvGo').onclick = function () { Store.api('/mod/give', { name: $('gvN').value.trim(), crumbs: +$('gvC').value, item: $('gvI').value }).then(function (k) { $('gvM').textContent = 'Done. They now have ' + k.crumbs + ' Crumbs.'; }).catch(function (x) { $('gvM').textContent = x.message; }); };
    }).catch(err);
  }
  /* ---- extra blocked words and maintenance mode ---- */
  function safetyTab() {
    Store.api('/mod/settings').then(function (j) {
      var m = j.maintenance;
      main.innerHTML = '<h2 class="ph">Safety settings</h2>' +
        '<div class="box"><div class="in"><b>Extra blocked words</b> (one per line). They are blocked in chat on top of the built-in filter.<br><textarea id="wdT" rows="8" style="width:100%">' + esc(j.words.join('\n')) + '</textarea><br><button class="btn green" id="wdGo">Save words</button> <span id="wdM"></span></div></div>' +
        '<div class="box"><div class="in"><b>Maintenance mode</b>: only staff can join while it is on. ' + (m ? '<b style="color:#b3261b">It is on.</b>' : 'It is off.') + '<br><input id="mtT" maxlength="160" style="width:100%" value="' + esc(m ? m.text : 'Eggverse is getting an update. Come back in a few minutes!') + '"><br><label><input type="checkbox" id="mtK"> Also send out everyone who is playing now</label><br>' +
        '<button class="btn green" id="mtOn">Turn on</button> <button class="btn grey" id="mtOff">Turn off</button> <span id="mtM"></span></div></div>';
      $('wdGo').onclick = function () { Store.api('/mod/words', { words: $('wdT').value }).then(function (k) { $('wdM').textContent = 'Saved ' + k.words.length + ' words.'; }).catch(function (x) { $('wdM').textContent = x.message; }); };
      $('mtOn').onclick = function () { Store.api('/mod/maintenance', { on: true, text: $('mtT').value, kick: $('mtK').checked }).then(safetyTab).catch(function (x) { $('mtM').textContent = x.message; }); };
      $('mtOff').onclick = function () { Store.api('/mod/maintenance', { on: false }).then(safetyTab).catch(function (x) { $('mtM').textContent = x.message; }); };
    }).catch(err);
  }
  var upage = 0;
  function users(q) {
    Store.api('/mod/users?page=' + upage + (q ? '&q=' + encodeURIComponent(q) : '')).then(function (j) {
      main.innerHTML = '<h2 class="ph">Users</h2><div class="box"><div class="in"><input id="uq" placeholder="Search by name" value="' + esc(q || '') + '"> <button class="btn grey" id="ugo">Search</button></div></div>' +
        '<table class="mt"><tr><th>Name</th><th>Role</th><th>Joined</th><th>Status</th><th>Executor</th></tr>' + j.users.map(function (u) {
          return '<tr><td><a href="#" data-user="' + esc(u.name) + '">' + esc(u.name) + '</a></td><td class="role-' + esc(u.role) + '">' + esc(u.role) + '</td><td>' + new Date(u.created).toLocaleDateString() + '</td><td>' + (u.ban ? '<b style="color:#b3261b">banned</b>' : u.muted ? 'muted' : 'ok') + (u.online ? ' · <i>in ' + esc(u.online) + '</i>' : '') + '</td><td>' + (u.exec ? '' : '') + '</td></tr>';
        }).join('') + '</table>' + (q ? '' : '<p>' + (upage ? '<a href="#" id="uprev">← Newer</a> ' : '') + (j.users.length === 50 ? '<a href="#" id="unext">Older →</a>' : '') + '</p>');
      $('ugo').onclick = function () { upage = 0; users($('uq').value.trim()); };
      $('uq').onkeydown = function (e) { if (e.key === 'Enter') $('ugo').click(); };
      if ($('unext')) $('unext').onclick = function (e) { e.preventDefault(); upage++; users(); };
      if ($('uprev')) $('uprev').onclick = function (e) { e.preventDefault(); upage--; users(); };
    }).catch(err);
  }
  function nests() {
    Store.api('/mod/nests').then(function (j) {
      main.innerHTML = '<h2 class="ph">Community Nests <small>' + j.nests.length + '</small></h2><table class="mt"><tr><th>Nest</th><th>Owner</th><th>Visits</th><th>Like/Dislike</th><th>Parts</th><th>Status</th><th></th></tr>' + j.nests.map(function (n) {
        return '<tr><td><a href="/play.html?nest=u-' + esc(n.id) + '" target="_blank">' + esc(n.title) + '</a></td><td><a href="#" data-user="' + esc(n.owner) + '">' + esc(n.owner) + '</a></td><td>' + n.plays + '</td><td>' + n.likes + '/' + n.dislikes + '</td><td>' + n.parts + ' · ' + n.scripts + ' scripts</td><td>' + (n.hidden ? '<b style="color:#b3261b">taken down</b>' + (n.hiddenReason ? ': ' + esc(n.hiddenReason) : '') : 'public') + '</td><td>' +
          (n.hidden ? '<button class="btn grey" data-nest="' + esc(n.id) + '" data-na="show">Restore</button>' : '<button class="btn grey" data-nest="' + esc(n.id) + '" data-na="hide">Take down</button>') + ' <button class="btn red" data-nest="' + esc(n.id) + '" data-na="delete">Delete</button></td></tr>';
      }).join('') + '</table>';
    }).catch(err);
  }
  main.addEventListener('click', function (e) {
    var b = e.target.closest('[data-nest]'); if (!b) return; e.preventDefault();
    var a = b.dataset.na, reason = '';
    if (a !== 'show') { reason = prompt(a === 'delete' ? 'Delete this Nest forever? Reason for the owner:' : 'Reason for taking it down (the owner sees it):'); if (reason === null) return; }
    Store.api('/mod/nest', { id: b.dataset.nest, action: a, reason: reason }).then(nests).catch(function (x) { alert(x.message); });
  });
  function execTab() {
    Store.api('/mod/exec').then(function (j) {
      var owner = Store.get().role === 'owner';
      main.innerHTML = '<h2 class="ph">Eggverse Executor</h2><div class="box"><div class="in"><p>People with access see a <b> Executor</b> button in games. It runs Lua for everyone in their server (or only for themselves) using the normal script sandbox, plus <code>admin.announce</code>, <code>admin.kick</code> and <code>admin.mute</code>. Admins and the owner always have it. Only the owner can give it to someone else or remove it. Every run is saved below with its code.</p>' +
        (owner ? '<form id="xf"><input id="xfn" placeholder="Username"> <button class="btn green" data-on="1">Give access</button> <button class="btn red" data-on="0">Remove access</button> <span id="xfm"></span></form>' : '<p><i>Only the owner can change who has access.</i></p>') + '</div></div>' +
        '<h3>Who has access</h3><table class="mt"><tr><th>Name</th><th>Role</th><th>Since</th><th>Given by</th></tr><tr><td colspan="4"><i>Admins and the owner (always)</i></td></tr>' + j.access.map(function (a) { return '<tr><td><a href="#" data-user="' + esc(a.name) + '">' + esc(a.name) + '</a></td><td>' + esc(a.role) + '</td><td>' + when(a.since) + '</td><td>' + esc(a.by || '') + '</td></tr>'; }).join('') + '</table>' +
        '<h3>Recent runs</h3>' + (j.runs.map(function (r) { return '<details class="box"><summary class="in">#' + r.id + ' · ' + when(r.at) + ' · <b>' + esc(r.by) + '</b> · ' + esc(r.nest) + ' (Clutch ' + r.clutch + ', ' + r.players + ' players) · ' + (r.scope === 'me' ? 'only them' : 'everyone') + '</summary><pre class="code">' + esc(r.source) + '</pre></details>'; }).join('') || '<div class="box"><div class="in">No runs yet.</div></div>');
      var f = $('xf');
      if (f) f.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; e.preventDefault(); var n = $('xfn').value.trim(); if (!n) return; Store.api('/mod/exec', { name: n, on: b.dataset.on === '1' }).then(execTab).catch(function (x) { $('xfm').textContent = x.message; }); });
    }).catch(err);
  }
  function assetsTab() {
    Store.api('/mod/assets').then(function (j) {
      main.innerHTML = '<h2 class="ph">Assets <small>' + j.assets.length + '</small></h2><p>Lua modules, sounds and images uploaded to this server. Uploading is for admins and people with Executor access.</p><table class="mt"><tr><th>Asset</th><th>Kind</th><th>Owner</th><th>Size</th><th>When</th><th></th></tr>' + j.assets.map(function (a) {
        var view = a.kind === 'lua' ? '' : ' <a href="' + esc((window.EGG_CONFIG.server || '').replace(/\/$/, '') + '/api/asset/raw?id=' + a.id) + '" target="_blank" rel="noopener">open</a>';
        return '<tr><td>' + esc(a.name) + '<br><code>' + esc(a.id) + '</code>' + view + '</td><td>' + esc(a.kind) + '</td><td><a href="#" data-user="' + esc(a.owner) + '">' + esc(a.owner) + '</a></td><td>' + Math.round(a.size / 1024) + ' KB</td><td>' + when(a.at) + '</td><td><button class="btn red" data-adel="' + esc(a.id) + '">Delete</button></td></tr>';
      }).join('') + '</table>';
    }).catch(err);
  }
  main.addEventListener('click', function (e) { var b = e.target.closest('[data-adel]'); if (!b) return; if (!confirm('Delete this asset?')) return; Store.api('/assets/delete', { id: b.dataset.adel }).then(assetsTab).catch(function (x) { alert(x.message); }); });
  function load() { if (tab === 'open' || tab === 'closed') reports(tab); else if (tab === 'review') reviewTab(); else if (tab === 'log') modLog(); else if (tab === 'dash') dash(); else if (tab === 'users') users(); else if (tab === 'nests') nests(); else if (tab === 'exec') execTab(); else if (tab === 'assets') assetsTab(); else if (tab === 'servers') serversTab(); else if (tab === 'chat') chatTab(); else if (tab === 'economy') economyTab(); else if (tab === 'community') communityTab(); else if (tab === 'tools') toolsTab(); else if (tab === 'safety') safetyTab(); else staff(); }
  $('mtabs').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; tab = b.dataset.t; Array.prototype.forEach.call($('mtabs').querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); }); load(); };
  $('mgo').onclick = function () { var n = $('mq').value.trim(); if (n) lookup(n); };
  $('mq').onkeydown = function (e) { if (e.key === 'Enter') $('mgo').click(); };
  Store.catalog().then(function (c) { catalog = c; return Store.refresh(); }).then(function () {
    if (!Store.isStaff()) { main.innerHTML = '<div class="box"><div class="in">This page is only for Eggverse moderators.</div></div>'; return; }
    var r = Store.get().role;
    if (r === 'admin' || r === 'owner') {
      Array.prototype.forEach.call(document.querySelectorAll('#mtabs .adm'), function (el) { el.hidden = false; });
      $('mtitle').textContent = 'Admin Panel'; document.title = 'Admin Panel - Eggverse';
      tab = /exec/.test(location.hash) ? 'exec' : 'dash';
      Array.prototype.forEach.call($('mtabs').querySelectorAll('button'), function (x) { x.classList.toggle('on', x.dataset.t === tab); });
    }
    load();
  });
})();
