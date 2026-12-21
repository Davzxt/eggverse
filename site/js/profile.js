/* Profile page: anyone's public profile (?u=Name) or your own, with friends, requests, blocks and settings. */
(function () {
  'use strict';
  var Store = window.EggStore, Eggo = window.Eggo, Site = window.EggSite, esc = Site.esc;
  var $ = function (id) { return document.getElementById(id); };
  var qs = new URLSearchParams(location.search), who = qs.get('u'), me = Store.get(), catalog = null;
  var ROLE = { owner: 'Official', admin: 'Admin', mod: 'Moderator' };
  function ago(t) { return t ? new Date(t).toLocaleDateString() : ''; }
  function msg(t) { return '<p style="padding:10px">' + t + '</p>'; }

  $('fgo').onclick = function () {
    var q = $('fq').value.trim(); if (q.length < 2) return;
    if (!Store.online()) { $('presults').innerHTML = '<div class="box"><div class="in">Finding other Eggos needs the online server.</div></div>'; return; }
    Store.api('/search?q=' + encodeURIComponent(q)).then(function (j) {
      $('presults').innerHTML = '<h2 class="ph">Results</h2><div class="flist">' + (j.users.map(function (u) { return '<a class="f" href="/profile.html?u=' + encodeURIComponent(u.name) + '"><div class="av" style="background-image:url(' + Eggo.portrait(u.avatar, catalog, { size: 90, head: true }) + ')"></div><b class="role-' + esc(u.role) + '">' + esc(u.name) + '</b></a>'; }).join('') || '<p>No one found.</p>') + '</div>';
    }).catch(function (e) { $('presults').innerHTML = msg(esc(e.message)); });
  };
  $('fq').onkeydown = function (e) { if (e.key === 'Enter') $('fgo').click(); };

  function badges(got) {
    $('pbadges').innerHTML = catalog.badges.map(function (b) {
      var has = got && got[b.id];
      return '<div class="bg' + (has ? '' : ' no') + '" title="' + esc(b.desc) + '"><i></i><b>' + esc(b.name) + '</b><br>' + esc(b.desc) + (has ? '<br><small>' + ago(has) + '</small>' : '') + (b.item && catalog.byId[b.item] ? '<br><small>Reward: ' + esc(catalog.byId[b.item].name) + '</small>' : '') + '</div>';
    }).join('');
  }
  function rare(list) {
    $('prare').innerHTML = list.map(function (r) {
      var it = catalog.byId[r.id]; if (!it) return '';
      var rr = catalog.rarityById[it.rarity] || {};
      return '<div class="card"><div class="th" style="background-image:url(' + Eggo.itemThumb(it, catalog, 150) + ')">' + (it.limited ? '<span class="tagl">LIMITED</span>' : '') + '</div><b>' + esc(it.name) + '</b><span class="rar" style="color:' + rr.color + '">' + esc(rr.name || '') + '</span>' + (r.serial ? '<span class="left">#' + r.serial + ' of ' + r.stock + '</span>' : '') + '</div>';
    }).join('') || msg('No rare items yet.');
  }
  function nests(list) {
    $('pnests').innerHTML = (list || []).map(function (n) {
      return '<div class="ncard"><a class="th" href="/play.html?nest=u-' + n.id + '" style="background:' + esc(n.color || '#1fa39a') + '"><span class="tagf">' + esc((n.tag || 'NEST').toUpperCase()) + '</span></a><div class="bd"><b>' + esc(n.title) + '</b><div class="meta">Visits: ' + (n.plays || 0) + '</div><p>' + esc(n.desc || '') + '</p><a class="btn green" href="/play.html?nest=u-' + n.id + '"> Play</a></div></div>';
    }).join('') || msg('No published Nests yet. <a href="/studio.html">Make one in Eggverse Studio!</a>');
  }
  function card(u, extra) {
    $('ptitle').textContent = u.name;
    document.title = u.name + ' · Eggverse';
    $('pcard').innerHTML = '<div style="height:200px;background:url(' + Eggo.portrait(u.avatar, catalog, { w: 200, h: 200 }) + ') center/contain no-repeat"></div><h2 style="margin:6px 0 0" class="role-' + esc(u.role || 'user') + '">' + esc(u.name) + '</h2>' +
      (ROLE[u.role] ? '<span class="tago">' + ROLE[u.role].toUpperCase() + '</span> ' : '') +
      (u.online !== undefined ? '<p>' + (u.online ? '<span style="color:#1d7a12;font-weight:700">● Online</span>' + (u.playing ? ' in ' + esc(u.playing) : '') : '<span style="color:#888">Offline</span>') + '</p>' : '') +
      (u.status && u.status.text ? '<p class="shout">"' + esc(u.status.text) + '"</p>' : '') + (u.blurb ? '<p class="pre" style="text-align:left">' + esc(u.blurb) + '</p>' : '') +
      '<p>Joined ' + ago(u.joined) + (u.friends !== undefined ? '<br>' + u.friends + ' friend' + (u.friends === 1 ? '' : 's') : '') + '</p>' +
      (u.flocks && u.flocks.length ? '<p style="text-align:left"><b>Flocks:</b><br>' + u.flocks.map(function (f) { return '<a href="/flock.html?id=' + f.id + '">' + esc(f.name) + '</a>'; }).join('<br>') + '</p>' : '') +
      '<p><a class="btn grey" href="/inventory.html?u=' + encodeURIComponent(u.name) + '">Inventory</a></p>' + (extra || '');
  }

  function showOther(name) {
    Store.user(name).then(function (j) {
      var u = j.user; card(u); badges(u.badges); rare(u.rare.concat(u.items.filter(function (id) { return !u.rare.some(function (r) { return r.id === id; }); }).map(function (id) { return { id: id }; }))); nests(u.nests);
      var rel = u.relation, a = $('pacts');
      if (!Store.loggedIn()) { a.innerHTML = '<div class="in"><a href="#" id="pl">Log in</a> to add friends.</div>'; $('pl').onclick = function (e) { e.preventDefault(); Site.loginModal('login'); }; return; }
      if (rel === 'self') { location.replace('/profile.html'); return; }
      a.innerHTML = '<div class="in" style="display:flex;flex-direction:column;gap:6px">' +
        (rel === 'friend' ? '<button class="btn grey" data-a="unfriend">Unfriend</button>' + (u.playing ? '<a class="btn green" href="/play.html?nest=' + encodeURIComponent(u.playing) + '">Join Game</a>' : '')
          : rel === 'requested' ? '<button class="btn grey" disabled>Request sent</button>'
          : rel === 'requested-you' ? '<button class="btn green" data-a="friend">Accept Friend</button>'
          : rel === 'blocked' ? '' : '<button class="btn blue" data-a="friend">Add Friend</button>') +
        (rel === 'blocked' ? '<button class="btn grey" data-a="unblock">Unblock</button>' : '<button class="btn grey" data-a="block">Block</button>') +
        '<button class="btn red" data-a="report">Report</button><p class="err" id="perr"></p></div>';
      a.onclick = function (e) {
        var b = e.target.closest('[data-a]'); if (!b) return; var act = b.dataset.a;
        if (act === 'report') return Site.reportModal({ name: u.name });
        if (act === 'block' && !confirmBox('Block ' + u.name + '? You will stop seeing their chat and they can\'t friend you.')) return;
        Store[act](u.name).then(function () { showOther(u.name); }).catch(function (err) { $('perr').textContent = err.message; });
      };
    }).catch(function (e) { $('pcard').innerHTML = msg(e.message === 'offline' ? 'Profiles of other Eggos need the online server.' : esc(e.message)); });
  }
  function confirmBox(t) { return window.confirm(t); }

  function showSelf() {
    me = Store.get();
    card({ name: me.name, avatar: me.avatar, role: me.role, joined: me.joined }, '<p><b>' + me.crumbs + '</b> Crumbs' + (me.streak ? '<br>Daily streak: <b>' + me.streak.count + '</b> day' + (me.streak.count === 1 ? '' : 's') : '') + '</p><a class="btn" href="/character.html">Customize Eggo</a>');
    badges(me.badges);
    rare(me.owned.filter(function (id) { var it = catalog.byId[id]; return it && (it.limited || it.earn || it.event || it.rarity === 'epic' || it.rarity === 'legendary'); }).map(function (id) { var it = catalog.byId[id]; return { id: id, serial: me.serials && me.serials[id], stock: it.limited ? it.limited.stock : 0 }; }));
    nests([]);
    if (Store.loggedIn()) Store.api('/nests?by=' + encodeURIComponent(me.name)).then(function (j) { nests(j.nests); }).catch(function () {});
    var stats = me.stats || {};
    $('pacts').innerHTML = '<div class="in"><h3 style="margin-top:0">Stats</h3><p>Games played: ' + (stats.plays || 0) + '<br>Lava Leap wins: ' + (stats['win:lava-leap'] || 0) + '<br>Eggs found: ' + (stats.eggs || 0) + '<br>Storms survived: ' + (stats['survive:sky-storm'] || 0) + '<br>Best streak: ' + (stats.streak || 0) + '</p></div>';
    if (!Store.loggedIn()) {
      $('pself').innerHTML = Store.online() ? '<div class="box"><div class="in">You are playing as a guest. <a href="#" id="preg">Create a free account</a> to keep your Eggo, add friends and chat with your own words.</div></div>' : '<div class="box"><div class="in">Offline mode: your profile is saved on this device.</div></div>';
      var r = $('preg'); if (r) r.onclick = function (e) { e.preventDefault(); Site.loginModal('register'); };
      return;
    }
    $('pself').innerHTML = '<h2 class="ph" style="margin-top:8px">Friends</h2><div class="flist" id="pfr"><p>Loading…</p></div><div id="preq"></div>' +
      '<h2 class="ph" style="margin-top:8px">Settings</h2><div class="box"><div class="in"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="psafe"' + (me.safeChat ? ' checked' : '') + '> Safe Chat only (pick from ready-made messages)</label>' +
      '<form id="ppw" style="margin-top:10px;max-width:300px"><b>Change password</b><input type="password" id="pold" placeholder="Current password" autocomplete="current-password" style="display:block;width:100%;margin:4px 0"><input type="password" id="pnew" placeholder="New password (8+ characters)" autocomplete="new-password" minlength="8" style="display:block;width:100%;margin:4px 0"><button class="btn grey">Change</button><span id="ppwm"></span></form>' +
      '<p style="margin-top:10px"><button class="btn grey" id="pall">Log out on every device</button></p><div id="pblk"></div></div></div>';
    $('psafe').onchange = function () { Store.setSafeChat(this.checked); };
    $('ppw').onsubmit = function (e) { e.preventDefault(); Store.changePassword($('pold').value, $('pnew').value).then(function () { $('ppwm').textContent = ' Changed. Other devices were logged out.'; }).catch(function (err) { $('ppwm').textContent = ' ' + err.message; }); };
    $('pall').onclick = function () { Store.logout(true); location.href = '/'; };
    loadFriends();
  }
  function loadFriends() {
    Store.friends().then(function (j) {
      $('pfr').innerHTML = j.friends.map(function (f) { return '<a class="f" href="/profile.html?u=' + encodeURIComponent(f.name) + '"><div class="av" style="background-image:url(' + Eggo.portrait(f.avatar, catalog, { size: 90, head: true }) + ')"></div><b class="role-' + esc(f.role) + '">' + esc(f.name) + '</b><br>' + (f.online ? '<span class="on">● ' + (f.playing ? 'Playing' : 'Online') + '</span>' : '<span class="off">Offline</span>') + '</a>'; }).join('') || '<p>No friends yet. Find Eggos with the search box above or from the player list in a game.</p>';
      $('preq').innerHTML = j.requests.length ? '<h2 class="ph" style="margin-top:8px">Friend Requests</h2><div class="flist">' + j.requests.map(function (f) { return '<div class="f"><div class="av" style="background-image:url(' + Eggo.portrait(f.avatar, catalog, { size: 90, head: true }) + ')"></div><a href="/profile.html?u=' + encodeURIComponent(f.name) + '"><b>' + esc(f.name) + '</b></a><br><button class="btn green" data-acc="' + esc(f.name) + '">Accept</button> <button class="btn grey" data-dec="' + esc(f.name) + '">No</button></div>'; }).join('') + '</div>' : '';
      $('pblk').innerHTML = j.blocked.length ? '<p><b>Blocked:</b> ' + j.blocked.map(function (n) { return esc(n) + ' <a href="#" data-unb="' + esc(n) + '">unblock</a>'; }).join(' · ') + '</p>' : '';
    }).catch(function (e) { $('pfr').innerHTML = msg(esc(e.message)); });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-acc],[data-dec],[data-unb]'); if (!a) return; e.preventDefault();
    var p = a.dataset.acc ? Store.friend(a.dataset.acc) : a.dataset.dec ? Store.decline(a.dataset.dec) : Store.unblock(a.dataset.unb);
    p.then(function () { return Store.refresh(); }).then(loadFriends).catch(function () {});
  });

  Store.catalog().then(function (c) { catalog = c; if (who && who.toLowerCase() !== me.name.toLowerCase()) showOther(who); else Store.refresh().then(showSelf); });
})();
