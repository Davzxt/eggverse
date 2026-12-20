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
      }).join('') || '<div class="box"><div class="in">Nothing here. 🎉</div></div>');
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
  function load() { if (tab === 'open' || tab === 'closed') reports(tab); else if (tab === 'log') modLog(); else staff(); }
  $('mtabs').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; tab = b.dataset.t; Array.prototype.forEach.call($('mtabs').querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); }); load(); };
  $('mgo').onclick = function () { var n = $('mq').value.trim(); if (n) lookup(n); };
  $('mq').onkeydown = function (e) { if (e.key === 'Enter') $('mgo').click(); };
  Store.catalog().then(function (c) { catalog = c; return Store.refresh(); }).then(function () {
    if (!Store.isStaff()) { main.innerHTML = '<div class="box"><div class="in">This page is only for Eggverse moderators.</div></div>'; return; }
    load();
  });
})();
