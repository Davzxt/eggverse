/* Eggverse community pages: Home feed, Nest and item pages, Inventory, Flocks, Forum,
 * Notifications, Search, Settings and Crumbs. One file, picked by <body data-page>.
 * Feature set inspired by Mercury Core (public domain); code written for Eggverse. */
(function () {
  'use strict';
  var Store = window.EggStore, Site = window.EggSite, CFG = window.EGG_CONFIG || {}, Eggo = window.Eggo;
  var esc = Site.esc, page = document.body.getAttribute('data-page'), root = document.getElementById('page');
  var qs = new URLSearchParams(location.search), $ = function (id) { return document.getElementById(id); };
  var cat = null, portraits = {};
  function when(t) {
    var s = (Date.now() - t) / 1000;
    if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    if (s < 86400 * 30) return Math.floor(s / 86400) + ' d ago'; return new Date(t).toLocaleDateString();
  }
  function pic(avatar, size, head) {
    if (!avatar || !cat) return '';
    var k = JSON.stringify(avatar) + size + (head ? 'h' : '');
    if (!portraits[k]) { try { portraits[k] = Eggo.portrait(avatar, cat, { size: size, head: !!head }); } catch (e) { portraits[k] = ''; } }
    return portraits[k];
  }
  function av(a, size, head) { var u = pic(a, size || 48, head !== false); return '<span class="cav" style="width:' + (size || 48) + 'px;height:' + (size || 48) + 'px' + (u ? ';background-image:url(' + u + ')' : '') + '"></span>'; }
  function userLink(n) { return '<a href="/profile.html?u=' + encodeURIComponent(n) + '">' + esc(n) + '</a>'; }
  function emblem(e, size) { e = e || {}; return '<span class="emb emb-' + esc(e.icon || 'egg') + '" style="width:' + (size || 48) + 'px;height:' + (size || 48) + 'px;background-color:' + esc(e.color || '#1b5fc6') + '"></span>'; }
  function pager(p, pages, go) {
    if (pages <= 1) return '';
    return '<div class="pager">' + (p > 1 ? '<a href="' + go(p - 1) + '">« Prev</a>' : '<span>« Prev</span>') + '<b>Page ' + p + ' of ' + pages + '</b>' + (p < pages ? '<a href="' + go(p + 1) + '">Next »</a>' : '<span>Next »</span>') + '</div>';
  }
  function need(msg) { root.innerHTML = '<div class="box"><div class="in"><p>' + msg + '</p></div></div>'; }
  function needOnline() { if (!CFG.server) { need('This page needs the online game server.'); return false; } return true; }
  function needLogin() {
    if (!needOnline()) return false;
    if (!Store.loggedIn()) { need('Please <a href="#" id="nlog">log in</a> to see this page.'); $('nlog').onclick = function (e) { e.preventDefault(); Site.loginModal('login'); }; return false; }
    return true;
  }
  function fail(err) { need('<span class="err">' + esc(err.message || 'Something went wrong') + '</span>'); }
  function form(el, fn) { el.onsubmit = function (e) { e.preventDefault(); var b = el.querySelector('[type=submit]'); if (b) b.disabled = true; var er = el.querySelector('.err'); if (er) er.textContent = ''; Promise.resolve(fn()).catch(function (err) { if (er) er.textContent = err.message; }).then(function () { if (b) b.disabled = false; }); }; }

  /* comments box (Nests and items) */
  function comments(target, box) {
    function load(p) {
      Store.api('/comments?target=' + encodeURIComponent(target) + '&page=' + (p || 1)).then(function (j) {
        box.innerHTML = '<h2 class="ph">Comments</h2><div class="box"><div class="in">' +
          (Store.loggedIn() ? '<form class="cform"><textarea maxlength="300" rows="2" placeholder="Write a comment. Be nice!" required></textarea><button class="btn blue" type="submit">Post Comment</button><p class="err"></p></form>' : '<p class="note"><a href="#" class="clog">Log in</a> to comment.</p>') +
          (j.comments.map(function (c) { return '<div class="cmt">' + av(c.author && c.author.avatar, 44) + '<div><div class="who">' + userLink(c.by) + ' <small>' + when(c.at) + '</small>' + (Store.loggedIn() && (c.by === Store.get().name || Store.isStaff()) ? ' <button class="lnk" data-del="' + c.id + '">Delete</button>' : '') + '</div><p>' + esc(c.text) + '</p></div></div>'; }).join('') || '<p class="note">No comments yet.</p>') +
          (j.pages > 1 ? '<div class="pager">' + (j.page > 1 ? '<button class="lnk" data-p="' + (j.page - 1) + '">« Newer</button>' : '') + ' <b>Page ' + j.page + ' of ' + j.pages + '</b> ' + (j.page < j.pages ? '<button class="lnk" data-p="' + (j.page + 1) + '">Older »</button>' : '') + '</div>' : '') + '</div></div>';
        var f = box.querySelector('.cform'); if (f) form(f, function () { return Store.api('/comments', { target: target, text: f.querySelector('textarea').value }).then(function () { load(1); }); });
        var cl = box.querySelector('.clog'); if (cl) cl.onclick = function (e) { e.preventDefault(); Site.loginModal('login'); };
        box.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { Store.api('/comments/delete', { id: b.dataset.del }).then(function () { load(j.page); }); }; });
        box.querySelectorAll('[data-p]').forEach(function (b) { b.onclick = function () { load(+b.dataset.p); }; });
      }).catch(function () { box.innerHTML = ''; });
    }
    if (CFG.server) load(1);
  }

  /* ---------------- Home (logged-in dashboard) ---------------- */
  function home() {
    if (!needLogin()) return;
    var p = Store.get();
    root.innerHTML = '<div class="hello box white"><div class="in">' + av(p.avatar, 110, false) + '<div><h1>Hello, ' + esc(p.name) + '!</h1><p>' + p.crumbs + ' Crumbs · <a href="/crumbs.html">See your Crumbs</a></p>' +
      '<form id="stf" class="stf"><input id="stv" maxlength="140" placeholder="What are you up to?"><button class="btn blue" type="submit">Share</button><span class="err"></span></form></div></div></div>' +
      '<div class="cols"><div class="main"><h2 class="ph">Friends <small><a href="/profile.html#friends">See all</a></small></h2><div class="box"><div class="in frow" id="hfr"></div></div>' +
      '<h2 class="ph">Recently Played</h2><div class="ngrid" id="hrec"></div><h2 class="ph">My Feed</h2><div class="box"><div class="in" id="hfeed"></div></div></div>' +
      '<div class="side" style="width:300px"><h2 class="ph">Eggverse News</h2><div class="box"><div class="in" id="hnews"></div></div><h2 class="ph">My Flocks</h2><div class="box"><div class="in" id="hfl"></div></div>' +
      '<div class="box"><div class="in"><a class="btn green big" style="display:flex" href="/games.html">Play a Game</a><a class="btn grey" style="display:flex;margin-top:6px" href="/studio.html">Make a Nest</a></div></div></div></div>';
    form($('stf'), function () { return Store.api('/me/status', { text: $('stv').value }).then(function () { $('stv').value = ''; load(); }); });
    function load() {
      Store.api('/feed').then(function (j) {
        if (j.status) $('stv').placeholder = '"' + j.status.text + '"';
        $('hfr').innerHTML = j.friends.slice(0, 9).map(function (f) { return '<a class="fr' + (f.online ? ' on' : '') + '" href="/profile.html?u=' + encodeURIComponent(f.name) + '">' + av(f.avatar, 70) + '<b>' + esc(f.name) + '</b><small>' + (f.online ? 'Online' : 'Offline') + '</small></a>'; }).join('') || '<p class="note">No friends yet. Meet Eggos in a game and add them!</p>';
        $('hrec').innerHTML = j.recent.map(nestCard).join('') || '<p class="note" style="padding:8px">Play a community Nest and it shows up here.</p>';
        $('hfeed').innerHTML = j.feed.map(function (f) {
          if (f.kind === 'shout') return '<div class="cmt">' + emblem(f.flock.emblem, 44) + '<div><div class="who"><a href="/flock.html?id=' + f.flock.id + '">' + esc(f.flock.name) + '</a> <small>shout by ' + esc(f.by) + ' · ' + when(f.at) + '</small></div><p>' + esc(f.text) + '</p></div></div>';
          return '<div class="cmt">' + av(f.author && f.author.avatar, 44) + '<div><div class="who">' + userLink(f.by) + ' <small>' + when(f.at) + '</small></div><p>"' + esc(f.text) + '"</p></div></div>';
        }).join('') || '<p class="note">Your friends\' statuses and your Flocks\' shouts show up here.</p>';
        $('hnews').innerHTML = j.news.map(function (n) { return '<p><a href="/forum.html?p=' + n.id + '">' + esc(n.title) + '</a><br><small>' + when(n.at) + '</small></p>'; }).join('') || '<p class="note">No news yet.</p>';
        $('hfl').innerHTML = j.flocks.map(function (f) { return '<a class="fl" href="/flock.html?id=' + f.id + '">' + emblem(f.emblem, 32) + '<b>' + esc(f.name) + '</b></a>'; }).join('') || '<p class="note"><a href="/flocks.html">Find a Flock</a> to join.</p>';
      }).catch(fail);
    }
    load();
  }
  function nestCard(n) {
    return '<div class="ncard"><a class="th" href="/nest.html?id=' + n.id + '" style="background:' + esc(n.color || '#1fa39a') + '"><span class="tagf">' + esc(String(n.tag || 'Other').toUpperCase()) + '</span></a><div class="bd"><b><a href="/nest.html?id=' + n.id + '">' + esc(n.title) + '</a></b><div class="meta">By ' + userLink(n.owner) + ' · ' + n.online + ' playing</div><a class="btn green" href="/play.html?nest=u-' + n.id + '">Play</a></div></div>';
  }

  /* ---------------- Nest page ---------------- */
  function nest() {
    var id = qs.get('id'); if (!id) return need('No Nest picked. <a href="/games.html">Browse games</a>.');
    if (!needOnline()) return;
    Store.api('/nest?id=' + encodeURIComponent(id)).then(function (j) {
      var n = j.nest, total = n.likes + n.dislikes, pct = total ? Math.round(n.likes * 100 / total) : 0;
      document.title = n.title + ' · Eggverse';
      root.innerHTML = '<div class="bar"><h1>' + esc(n.title) + '</h1></div><div class="nestpg"><div class="nthumb" style="background:' + esc(n.color || '#1fa39a') + '"><span class="tagf">' + esc(String(n.tag || 'Other').toUpperCase()) + '</span></div>' +
        '<div class="box ninfo"><div class="in"><p>By ' + userLink(n.owner) + '</p><a class="btn green huge" style="display:flex" href="' + (n.engine === 'client' ? '/client/?nest=' : '/play.html?nest=u-') + n.id + '">Play</a>' +
        '<div class="vote"><button class="btn grey" data-v="1">Like ' + n.likes + '</button><div class="vbar"><i style="width:' + pct + '%"></i></div><button class="btn grey" data-v="-1">Dislike ' + n.dislikes + '</button></div>' +
        '<p><button class="btn grey" id="nfav">' + (n.fav ? 'Unfavorite' : 'Favorite') + '</button> <button class="btn grey" id="nrep">Report</button></p>' +
        '<table class="mt"><tr><td>Playing</td><td>' + n.online + '</td></tr><tr><td>Visits</td><td>' + n.plays + '</td></tr><tr><td>Created</td><td>' + new Date(n.created).toLocaleDateString() + '</td></tr><tr><td>Updated</td><td>' + when(n.updated) + '</td></tr></table></div></div></div>' +
        '<h2 class="ph">Description</h2><div class="box"><div class="in"><p class="pre">' + esc(n.desc || 'No description.') + '</p></div></div><div id="ncom"></div>';
      root.querySelectorAll('[data-v]').forEach(function (b) { b.onclick = function () { if (!Store.loggedIn()) return Site.loginModal('login'); var v = +b.dataset.v; Store.api('/nests/vote', { id: n.id, vote: n.myVote === v ? 0 : v }).then(nest, function (e) { alertBox(e.message); }); }; });
      $('nfav').onclick = function () { if (!Store.loggedIn()) return Site.loginModal('login'); Store.api('/nests/fav', { id: n.id, on: !n.fav }).then(nest); };
      $('nrep').onclick = function () { Site.reportModal({ nest: n.id, title: n.title }); };
      comments('nest:' + n.id, $('ncom'));
    }).catch(fail);
  }
  function alertBox(t) { var d = document.createElement('div'); d.className = 'notices'; d.innerHTML = '<div class="notice warn"><div>' + esc(t) + '</div><button aria-label="Close">×</button></div>'; d.querySelector('button').onclick = function () { d.remove(); }; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 5000); }

  /* ---------------- Item page ---------------- */
  function item() {
    var id = qs.get('id'), it = cat.byId[id]; if (!it) return need('No such item. <a href="/catalog.html">Back to the Catalog</a>.');
    document.title = it.name + ' · Eggverse Catalog';
    var p = Store.get(), owned = p.owned.indexOf(it.id) >= 0, rar = (cat.rarities || []).filter(function (r) { return r.id === it.rarity; })[0];
    var look = Object.assign({}, p.avatar); look[it.type] = it.id;
    root.innerHTML = '<div class="bar"><h1>' + esc(it.name) + '</h1></div><div class="nestpg"><div class="nthumb ithumb" style="background-image:url(' + Eggo.portrait(look, cat, { size: 320, head: it.type === 'hat' || it.type === 'face' || it.type === 'shell', yaw: it.type === 'back' ? 2.6 : -.35 }) + ')"></div>' +
      '<div class="box ninfo"><div class="in"><p>By <a href="/about.html">Eggverse</a> · <span style="color:' + esc(rar ? rar.color : '#666') + ';font-weight:700">' + esc(rar ? rar.name : '') + '</span> ' + esc(it.type) + '</p>' +
      '<div class="price">' + (it.earn ? 'Earned with a badge' : it.price ? it.price + ' Crumbs' : 'Free') + '</div><div id="ibuy"></div><table class="mt" id="istats"></table><p><button class="btn grey" id="ifav">Favorite</button></p></div></div></div>' +
      '<h2 class="ph">Description</h2><div class="box"><div class="in"><p class="pre">' + esc(it.desc || '') + '</p></div></div><div id="icom"></div>';
    function buyBox() {
      p = Store.get(); owned = p.owned.indexOf(it.id) >= 0;
      $('ibuy').innerHTML = owned ? '<p><b>You own this item.</b> <a href="/character.html">Wear it</a></p>' : it.earn ? '' : '<button class="btn green big" id="buy"' + (p.crumbs < it.price ? ' disabled' : '') + '>' + (it.price ? 'Buy Now' : 'Get It Free') + '</button>' + (p.crumbs < it.price ? '<p class="err">You need ' + (it.price - p.crumbs) + ' more Crumbs.</p>' : '') + '<p class="err" id="berr"></p>';
      var b = $('buy'); if (b) b.onclick = function () { b.disabled = true; Store.buy(it).then(function () { buyBox(); stats(); }, function (e) { $('berr').textContent = e.message; b.disabled = false; }); };
    }
    function stats() {
      if (!CFG.server) return;
      Store.api('/item?id=' + encodeURIComponent(it.id)).then(function (j) {
        $('istats').innerHTML = '<tr><td>Owners</td><td>' + j.owners + '</td></tr>' + (it.limited ? '<tr><td>Limited</td><td>' + j.sold + ' of ' + it.limited.stock + ' sold</td></tr>' : '') + (j.serial ? '<tr><td>Your copy</td><td>#' + j.serial + '</td></tr>' : '');
        $('ifav').textContent = j.favorite ? 'Unfavorite' : 'Favorite';
        $('ifav').onclick = function () { if (!Store.loggedIn()) return Site.loginModal('login'); Store.api('/item/fav', { id: it.id, on: !j.favorite }).then(stats); };
      }).catch(function () {});
    }
    buyBox(); stats(); comments('item:' + it.id, $('icom'));
  }

  /* ---------------- Inventory ---------------- */
  function inventory() {
    var who = qs.get('u') || (Store.loggedIn() ? Store.get().name : null), type = qs.get('t') || 'hat';
    var TYPES = [['hat', 'Hats'], ['face', 'Faces'], ['shell', 'Shells'], ['back', 'Back']];
    function draw(owned, serials, name, priv) {
      root.innerHTML = '<div class="bar"><h1>' + esc(name) + '\'s Inventory</h1></div><div class="cols"><div class="side"><ul class="menu">' + TYPES.map(function (t) { return '<li><a href="?' + (qs.get('u') ? 'u=' + encodeURIComponent(qs.get('u')) + '&' : '') + 't=' + t[0] + '"' + (t[0] === type ? ' class="on"' : '') + '>' + t[1] + '</a></li>'; }).join('') + '</ul></div><div class="main"><div class="grid" id="igrid"></div></div></div>';
      if (priv) { $('igrid').innerHTML = '<p class="note" style="padding:10px">' + esc(name) + ' keeps their inventory private.</p>'; return; }
      var l = owned.filter(function (id) { return cat.byId[id] && cat.byId[id].type === type; });
      $('igrid').innerHTML = l.map(function (id) { var it = cat.byId[id], o = {}; o[it.type] = it.id; return '<a class="card" href="/item.html?id=' + encodeURIComponent(id) + '"><div class="th" style="background-image:url(' + Eggo.portrait(Object.assign({}, Store.get().avatar, o), cat, { size: 140, head: type !== 'back', yaw: type === 'back' ? 2.6 : -.35 }) + ')"></div><b>' + esc(it.name) + '</b>' + (serials[id] ? '<span class="pr">#' + serials[id] + '</span>' : '') + '</a>'; }).join('') || '<p class="note" style="padding:10px">Nothing here yet.</p>';
    }
    if (!CFG.server || (!qs.get('u') && !Store.loggedIn())) { var p = Store.get(); return draw(p.owned, p.serials || {}, p.name, false); }
    Store.api('/inventory?name=' + encodeURIComponent(who)).then(function (j) { var s = {}; j.items.forEach(function (i) { if (i.serial) s[i.id] = i.serial; }); draw(j.items.map(function (i) { return i.id; }), s, j.name, j.private); }).catch(fail);
  }

  /* ---------------- Flocks ---------------- */
  function flocks() {
    if (!needOnline()) return;
    var q = qs.get('q') || '';
    Store.api('/flocks?q=' + encodeURIComponent(q)).then(function (j) {
      root.innerHTML = '<div class="bar"><h1>Flocks</h1><form id="fsf" style="display:flex;gap:6px"><input type="search" id="fsq" placeholder="Search Flocks" value="' + esc(q) + '"><button class="btn grey">Search</button></form></div>' +
        '<div class="cols"><div class="side" style="width:250px"><h2 class="ph">My Flocks</h2><div class="box"><div class="in">' + (j.mine.map(function (f) { return '<a class="fl" href="/flock.html?id=' + f.id + '">' + emblem(f.emblem, 32) + '<b>' + esc(f.name) + '</b></a>'; }).join('') || '<p class="note">You are not in a Flock yet.</p>') +
        '</div></div><div class="box"><div class="in"><button class="btn green big" id="fmk" style="width:100%">Create a Flock</button><p class="note">Costs ' + j.price + ' Crumbs.</p></div></div></div>' +
        '<div class="main"><div class="flgrid">' + (j.flocks.map(function (f) { return '<a class="flcard" href="/flock.html?id=' + f.id + '">' + emblem(f.emblem, 90) + '<b>' + esc(f.name) + '</b><small>' + f.members + ' member' + (f.members === 1 ? '' : 's') + '</small></a>'; }).join('') || '<p class="note">No Flocks found.</p>') + '</div></div></div>';
      $('fsf').onsubmit = function (e) { e.preventDefault(); location.search = '?q=' + encodeURIComponent($('fsq').value); };
      $('fmk').onclick = function () { if (!Store.loggedIn()) return Site.loginModal('login'); makeFlock(j); };
    }).catch(fail);
  }
  function makeFlock(j) {
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="mwin" role="dialog" aria-modal="true" style="max-width:420px"><div class="ph"><span>Create a Flock</span><button aria-label="Close">×</button></div><form class="in"><label>Name<input id="fn" maxlength="40" required style="width:100%"></label>' +
      '<label>Description<textarea id="fd" maxlength="500" rows="3" style="width:100%"></textarea></label><label>Emblem</label><div class="embpick">' + j.emblems.map(function (e, i) { return '<label><input type="radio" name="em" value="' + e + '"' + (i ? '' : ' checked') + '>' + emblem({ icon: e, color: '#1b5fc6' }, 36) + '</label>'; }).join('') + '</div>' +
      '<label>Color <input type="color" id="fc" value="#1b5fc6"></label><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="fo" checked> Anyone can join (otherwise they ask first)</label>' +
      '<p class="note">Costs ' + j.price + ' Crumbs. You have ' + Store.get().crumbs + '.</p><p class="err"></p><button class="btn green" type="submit">Create</button></form></div>';
    document.body.appendChild(m); m.querySelector('.ph button').onclick = function () { m.remove(); };
    form(m.querySelector('form'), function () {
      return Store.api('/flocks/create', { name: $('fn').value, desc: $('fd').value, open: $('fo').checked, emblem: { icon: m.querySelector('[name=em]:checked').value, color: $('fc').value } }).then(function (r) { return Store.refresh().then(function () { location.href = '/flock.html?id=' + r.id; }); });
    });
  }
  function flock() {
    var id = qs.get('id'); if (!id) return need('No Flock picked. <a href="/flocks.html">Browse Flocks</a>.');
    if (!needOnline()) return;
    Store.api('/flock?id=' + encodeURIComponent(id)).then(function (j) {
      var f = j.flock, me = f.myRank, act = function (r, b) { return Store.api(r, Object.assign({ id: f.id }, b)).then(flock, function (e) { alertBox(e.message); }); };
      document.title = f.name + ' · Flocks · Eggverse';
      root.innerHTML = '<div class="bar"><h1>' + esc(f.name) + '</h1></div><div class="cols"><div class="side" style="width:250px"><div class="box"><div class="in" style="text-align:center">' + emblem(f.emblem, 150) + '<p>Owned by ' + userLink(f.owner) + '</p><p>' + f.members + ' members</p>' +
        (me ? '<p>Your rank: <b>' + esc(f.myRankName || '') + '</b></p>' + (me < 255 ? '<button class="btn grey" id="flv">Leave Flock</button>' : '') : f.requested ? '<p class="note">Join request sent.</p>' : '<button class="btn green big" id="fjn">' + (f.open ? 'Join Flock' : 'Ask to Join') + '</button>') +
        (Store.isStaff() ? '<p><button class="btn red" id="fhide">' + (f.hidden ? 'Show (staff)' : 'Hide (staff)') + '</button></p>' : '') + '</div></div></div>' +
        '<div class="main"><h2 class="ph">About</h2><div class="box"><div class="in"><p class="pre">' + esc(f.desc || 'No description.') + '</p>' + (me >= 100 ? '<details><summary>Edit Flock</summary><form id="fed"><textarea id="fedd" maxlength="500" rows="3" style="width:100%">' + esc(f.desc || '') + '</textarea><label><input type="checkbox" id="fedo"' + (f.open ? ' checked' : '') + '> Anyone can join</label> <button class="btn blue" type="submit">Save</button><span class="err"></span></form></details>' : '') + '</div></div>' +
        '<h2 class="ph">Shout</h2><div class="box"><div class="in">' + (f.shout ? '<p class="shout">"' + esc(f.shout.text) + '"<br><small>' + esc(f.shout.by) + ' · ' + when(f.shout.at) + '</small></p>' : '<p class="note">No shout.</p>') + (me >= 50 ? '<form id="fsh" class="stf"><input id="fshv" maxlength="200" placeholder="Shout to the Flock"><button class="btn blue" type="submit">Shout</button><span class="err"></span></form>' : '') + '</div></div>' +
        (j.requests.length ? '<h2 class="ph">Join Requests</h2><div class="box"><div class="in">' + j.requests.map(function (r) { return '<div class="cmt">' + av(r.avatar, 40) + '<div>' + userLink(r.name) + ' <button class="btn green" data-acc="' + esc(r.name) + '">Accept</button> <button class="btn grey" data-dec="' + esc(r.name) + '">Decline</button></div></div>'; }).join('') + '</div></div>' : '') +
        '<h2 class="ph">Members</h2><div class="box"><div class="in frow">' + j.members.map(function (m) { var rn = (j.ranks.filter(function (r) { return r.id === m.rank; })[0] || {}).name; return '<div class="fr' + (m.online ? ' on' : '') + '"><a href="/profile.html?u=' + encodeURIComponent(m.name) + '">' + av(m.avatar, 70) + '<b>' + esc(m.name) + '</b></a><small>' + esc(rn || '') + '</small>' + (me >= 100 && m.rank < me ? '<select data-rk="' + esc(m.name) + '"><option value="">Change…</option>' + j.ranks.filter(function (r) { return r.id < me || (me === 255 && r.id === 255); }).map(function (r) { return '<option value="' + r.id + '">' + (r.id === 255 ? 'Make owner' : r.name) + '</option>'; }).join('') + '<option value="kick">Kick</option></select>' : '') + '</div>'; }).join('') + '</div></div>' +
        '<h2 class="ph">Wall</h2><div class="box"><div class="in">' + (me ? '<form id="fwl" class="cform"><textarea maxlength="300" rows="2" placeholder="Say something to the Flock" required></textarea><button class="btn blue" type="submit">Post</button><p class="err"></p></form>' : '<p class="note">Join the Flock to post on its wall.</p>') +
        (j.wall.map(function (w) { return '<div class="cmt">' + av(w.author && w.author.avatar, 44) + '<div><div class="who">' + userLink(w.by) + ' <small>' + when(w.at) + '</small>' + (me >= 50 || w.by === Store.get().name || Store.isStaff() ? ' <button class="lnk" data-wd="' + w.id + '">Delete</button>' : '') + '</div><p>' + esc(w.text) + '</p></div></div>'; }).join('') || '<p class="note">Nothing on the wall yet.</p>') + '</div></div></div></div>';
      var b;
      if ((b = $('fjn'))) b.onclick = function () { if (!Store.loggedIn()) return Site.loginModal('login'); act('/flock/join'); };
      if ((b = $('flv'))) b.onclick = function () { if (confirm('Leave ' + f.name + '?')) act('/flock/leave'); };
      if ((b = $('fhide'))) b.onclick = function () { Store.api('/mod/flock', { id: f.id, action: f.hidden ? 'show' : 'hide' }).then(flock); };
      if ((b = $('fed'))) form(b, function () { return Store.api('/flock/edit', { id: f.id, desc: $('fedd').value, open: $('fedo').checked }).then(flock); });
      if ((b = $('fsh'))) form(b, function () { return Store.api('/flock/shout', { id: f.id, text: $('fshv').value }).then(flock); });
      if ((b = $('fwl'))) form(b, function () { return Store.api('/flock/wall', { id: f.id, text: b.querySelector('textarea').value }).then(flock); });
      root.querySelectorAll('[data-acc]').forEach(function (x) { x.onclick = function () { act('/flock/request', { name: x.dataset.acc, accept: true }); }; });
      root.querySelectorAll('[data-dec]').forEach(function (x) { x.onclick = function () { act('/flock/request', { name: x.dataset.dec, accept: false }); }; });
      root.querySelectorAll('[data-wd]').forEach(function (x) { x.onclick = function () { act('/flock/wall/delete', { post: x.dataset.wd }); }; });
      root.querySelectorAll('[data-rk]').forEach(function (x) { x.onchange = function () { var v = x.value; if (!v) return; if (v === 'kick') { if (confirm('Kick ' + x.dataset.rk + '?')) act('/flock/rank', { name: x.dataset.rk, kick: true }); return; } if (v === '255' && !confirm('Give the Flock to ' + x.dataset.rk + '? You become an Admin.')) return; act('/flock/rank', { name: x.dataset.rk, rank: +v }); }; });
    }).catch(fail);
  }

  /* ---------------- Forum ---------------- */
  function forum() {
    if (!needOnline()) return;
    if (qs.get('p')) return forumPost(qs.get('p'));
    if (qs.get('c')) return forumCat(qs.get('c'));
    Store.api('/forum').then(function (j) {
      root.innerHTML = '<div class="bar"><h1>Forum</h1></div><div class="box"><table class="forum"><thead><tr><th>Category</th><th>Posts</th><th>Last post</th></tr></thead><tbody>' + j.categories.map(function (c) {
        return '<tr><td><a href="?c=' + c.id + '"><b>' + esc(c.name) + '</b></a><br><small>' + esc(c.desc) + '</small></td><td>' + c.posts + '</td><td>' + (c.last ? '<a href="?p=' + c.last.id + '">' + esc(c.last.title) + '</a><br><small>by ' + esc(c.last.by) + ' · ' + when(c.last.last) + '</small>' : '<small>None yet</small>') + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="note">Be kind, keep personal info to yourself and follow the <a href="/about.html#rules">Community Rules</a>. Moderators read the forum.</p>';
    }).catch(fail);
  }
  function forumCat(c) {
    var p = +qs.get('page') || 1, q = qs.get('q') || '';
    Store.api('/forum/category?id=' + encodeURIComponent(c) + '&page=' + p + '&q=' + encodeURIComponent(q)).then(function (j) {
      document.title = j.category.name + ' · Forum · Eggverse';
      root.innerHTML = '<div class="bar"><h1><a href="/forum.html">Forum</a> » ' + esc(j.category.name) + '</h1><form id="fq" style="display:flex;gap:6px"><input type="search" id="fqv" value="' + esc(q) + '" placeholder="Search this category"><button class="btn grey">Search</button></form></div>' +
        (Store.loggedIn() && (!j.category.staffOnly || Store.isStaff()) ? '<p><button class="btn green" id="fnew">New Post</button></p><div id="fnewf"></div>' : '') +
        '<div class="box"><table class="forum"><thead><tr><th>Post</th><th>Replies</th><th>Last reply</th></tr></thead><tbody>' + (j.posts.map(function (t) {
          return '<tr><td>' + (t.pinned ? '<span class="pill">Pinned</span> ' : '') + (t.locked ? '<span class="pill grey">Locked</span> ' : '') + '<a href="?p=' + t.id + '"><b>' + esc(t.title) + '</b></a><br><small>by ' + esc(t.by) + ' · ' + when(t.at) + ' · ▲ ' + t.up + '</small></td><td>' + t.replies + '</td><td><small>' + when(t.last) + '</small></td></tr>';
        }).join('') || '<tr><td colspan="3"><small>No posts yet.</small></td></tr>') + '</tbody></table></div>' + pager(j.page, j.pages, function (n) { return '?c=' + c + '&page=' + n + (q ? '&q=' + encodeURIComponent(q) : ''); });
      $('fq').onsubmit = function (e) { e.preventDefault(); location.search = '?c=' + c + '&q=' + encodeURIComponent($('fqv').value); };
      var b = $('fnew'); if (b) b.onclick = function () {
        $('fnewf').innerHTML = '<div class="box"><form class="in" id="fnf"><label>Title<input id="fnt" maxlength="80" required style="width:100%"></label><label>Message<textarea id="fnb" maxlength="4000" rows="6" required style="width:100%"></textarea></label><p class="err"></p><button class="btn blue" type="submit">Post</button></form></div>';
        form($('fnf'), function () { return Store.api('/forum/post', { cat: c, title: $('fnt').value, body: $('fnb').value }).then(function (r) { location.search = '?p=' + r.id; }); });
      };
    }).catch(fail);
  }
  function forumPost(id) {
    var p = +qs.get('page') || 1;
    Store.api('/forum/post?id=' + encodeURIComponent(id) + '&page=' + p).then(function (j) {
      var t = j.post, me = Store.get().name, staff = Store.isStaff();
      document.title = t.title + ' · Forum · Eggverse';
      var mod = function (k, i, own) { return (own || staff ? '<button class="lnk" data-md="delete" data-' + k + '="' + i + '">Delete</button>' : ''); };
      root.innerHTML = '<div class="bar"><h1><a href="/forum.html">Forum</a> » <a href="?c=' + j.category.id + '">' + esc(j.category.name) + '</a></h1></div>' +
        '<div class="box"><div class="fpost"><div class="fauth">' + av(t.author && t.author.avatar, 90, false) + userLink(t.by) + (t.byRole !== 'user' ? '<span class="pill">' + esc(t.byRole) + '</span>' : '') + '</div><div class="fbody"><h2>' + esc(t.title) + '</h2><small>' + new Date(t.at).toLocaleString() + '</small><p class="pre">' + esc(t.body) + '</p>' +
        '<div class="fact"><button class="btn grey" data-fv="1"' + (t.myVote > 0 ? ' style="outline:2px solid #3fb52f"' : '') + '>▲ ' + t.up + '</button> <button class="btn grey" data-fv="-1"' + (t.myVote < 0 ? ' style="outline:2px solid #d6402f"' : '') + '>▼ ' + t.down + '</button> ' + mod('post', t.id, t.by === me) +
        (staff ? ' <button class="lnk" data-md="' + (t.pinned ? 'unpin' : 'pin') + '" data-post="' + t.id + '">' + (t.pinned ? 'Unpin' : 'Pin') + '</button> <button class="lnk" data-md="' + (t.locked ? 'unlock' : 'lock') + '" data-post="' + t.id + '">' + (t.locked ? 'Unlock' : 'Lock') + '</button>' : '') + ' <button class="lnk" id="frep">Report</button></div></div></div>' +
        j.replies.map(function (r) { return '<div class="fpost"><div class="fauth">' + av(r.author && r.author.avatar, 64, false) + userLink(r.by) + '</div><div class="fbody"><small>' + new Date(r.at).toLocaleString() + '</small><p class="pre">' + esc(r.body) + '</p><div class="fact">' + mod('reply', r.id, r.by === me) + '</div></div></div>'; }).join('') + '</div>' +
        pager(j.page, j.pages, function (n) { return '?p=' + id + '&page=' + n; }) +
        (t.locked && !staff ? '<p class="note">This post is locked.</p>' : Store.loggedIn() ? '<div class="box"><form class="in" id="frf"><label>Reply<textarea maxlength="2000" rows="4" required style="width:100%"></textarea></label><p class="err"></p><button class="btn blue" type="submit">Post Reply</button></form></div>' : '<p class="note"><a href="#" id="flog">Log in</a> to reply.</p>');
      root.querySelectorAll('[data-fv]').forEach(function (b) { b.onclick = function () { if (!Store.loggedIn()) return Site.loginModal('login'); var v = +b.dataset.fv; Store.api('/forum/vote', { post: t.id, vote: t.myVote === v ? 0 : v }).then(function () { forumPost(id); }); }; });
      root.querySelectorAll('[data-md]').forEach(function (b) { b.onclick = function () { if (b.dataset.md === 'delete' && !confirm('Delete this?')) return; Store.api('/forum/moderate', { action: b.dataset.md, post: b.dataset.post, reply: b.dataset.reply }).then(function () { if (b.dataset.post && b.dataset.md === 'delete') location.search = '?c=' + j.category.id; else forumPost(id); }, function (e) { alertBox(e.message); }); }; });
      $('frep').onclick = function () { Site.reportModal({ name: t.by }); };
      var f = $('frf'); if (f) form(f, function () { return Store.api('/forum/reply', { post: t.id, body: f.querySelector('textarea').value }).then(function () { location.search = '?p=' + id + '&page=999'; }); });
      var l = $('flog'); if (l) l.onclick = function (e) { e.preventDefault(); Site.loginModal('login'); };
    }).catch(fail);
  }

  /* ---------------- Notifications ---------------- */
  function notifications() {
    if (!needLogin()) return;
    Store.api('/notifications').then(function (j) {
      root.innerHTML = '<div class="bar"><h1>Notifications</h1></div><div class="cols"><div class="main"><h2 class="ph">Friend Requests</h2><div class="box"><div class="in">' +
        (j.friendRequests.map(function (r) { return '<div class="cmt">' + av(r.avatar, 44) + '<div>' + userLink(r.name) + ' wants to be your friend. <button class="btn green" data-fa="' + esc(r.name) + '">Accept</button> <button class="btn grey" data-fd="' + esc(r.name) + '">Decline</button></div></div>'; }).join('') || '<p class="note">No friend requests.</p>') + '</div></div>' +
        (j.flockRequests.length ? '<h2 class="ph">Flock Join Requests</h2><div class="box"><div class="in">' + j.flockRequests.map(function (r) { return '<div class="cmt">' + av(r.user.avatar, 44) + '<div>' + userLink(r.user.name) + ' asked to join <a href="/flock.html?id=' + r.flock.id + '">' + esc(r.flock.name) + '</a></div></div>'; }).join('') + '</div></div>' : '') +
        '<h2 class="ph">Messages from Eggverse</h2><div class="box"><div class="in">' + (j.notices.map(function (n) { return '<div class="ntc' + (n.seen ? '' : ' new') + '"><b>' + esc(n.type) + '</b> ' + esc(n.text) + (n.post ? ' <a href="/forum.html?p=' + n.post + '">Open</a>' : '') + ' <small>' + when(n.at) + '</small></div>'; }).join('') || '<p class="note">Nothing yet.</p>') + '</div></div></div></div>';
      root.querySelectorAll('[data-fa]').forEach(function (b) { b.onclick = function () { Store.api('/friend', { name: b.dataset.fa }).then(notifications); }; });
      root.querySelectorAll('[data-fd]').forEach(function (b) { b.onclick = function () { Store.api('/friend/decline', { name: b.dataset.fd }).then(notifications); }; });
      Store.seenNotices && Store.seenNotices();
    }).catch(fail);
  }

  /* ---------------- Search ---------------- */
  function search() {
    var q = qs.get('q') || '';
    root.innerHTML = '<div class="bar"><h1>Search</h1><form id="sf" style="display:flex;gap:6px"><input type="search" id="sq" value="' + esc(q) + '" placeholder="Eggos, Nests, items, Flocks, posts" autofocus><button class="btn grey">Search</button></form></div><div id="sres"></div>';
    $('sf').onsubmit = function (e) { e.preventDefault(); location.search = '?q=' + encodeURIComponent($('sq').value); };
    if (q.length < 2) return;
    var items = cat.list.filter(function (i) { return (i.name + ' ' + (i.desc || '')).toLowerCase().indexOf(q.toLowerCase()) >= 0; }).slice(0, 12);
    var show = function (j) {
      var sec = function (t, l, f) { return l.length ? '<h2 class="ph">' + t + '</h2><div class="box"><div class="in frow">' + l.map(f).join('') + '</div></div>' : ''; };
      $('sres').innerHTML = sec('Eggos', j.users, function (u) { return '<a class="fr' + (u.online ? ' on' : '') + '" href="/profile.html?u=' + encodeURIComponent(u.name) + '">' + av(u.avatar, 70) + '<b>' + esc(u.name) + '</b></a>'; }) +
        (j.nests.length ? '<h2 class="ph">Nests</h2><div class="ngrid">' + j.nests.map(nestCard).join('') + '</div>' : '') +
        sec('Catalog', items, function (i) { var o = {}; o[i.type] = i.id; return '<a class="fr" href="/item.html?id=' + encodeURIComponent(i.id) + '"><span class="cav" style="width:70px;height:70px;background-image:url(' + Eggo.portrait(Object.assign({}, Store.get().avatar, o), cat, { size: 70, head: i.type !== 'back', yaw: i.type === 'back' ? 2.6 : -.35 }) + ')"></span><b>' + esc(i.name) + '</b></a>'; }) +
        sec('Flocks', j.flocks, function (f) { return '<a class="fr" href="/flock.html?id=' + f.id + '">' + emblem(f.emblem, 70) + '<b>' + esc(f.name) + '</b></a>'; }) +
        (j.posts.length ? '<h2 class="ph">Forum</h2><div class="box"><div class="in">' + j.posts.map(function (t) { return '<p><a href="/forum.html?p=' + t.id + '">' + esc(t.title) + '</a> <small>by ' + esc(t.by) + '</small></p>'; }).join('') + '</div></div>' : '') || '<p class="note">Nothing found.</p>';
    };
    if (!CFG.server) return show({ users: [], nests: [], flocks: [], posts: [] });
    Store.api('/search/all?q=' + encodeURIComponent(q)).then(show).catch(function () { show({ users: [], nests: [], flocks: [], posts: [] }); });
  }

  /* ---------------- Settings ---------------- */
  function settings() {
    if (!needLogin()) return;
    var p = Store.get();
    Store.api('/user?name=' + encodeURIComponent(p.name)).then(function (j) {
      root.innerHTML = '<div class="bar"><h1>Settings</h1></div><div class="cols"><div class="main">' +
        '<h2 class="ph">About Me</h2><div class="box"><form class="in" id="sb"><textarea id="sbt" maxlength="400" rows="3" style="width:100%" placeholder="Tell other Eggos about yourself (no personal info!)">' + esc(j.user.blurb || '') + '</textarea><p class="err"></p><button class="btn blue" type="submit">Save</button></form></div>' +
        '<h2 class="ph">Privacy</h2><div class="box"><form class="in" id="sp"><label><input type="checkbox" id="spi"> Keep my inventory private</label><br><label><input type="checkbox" id="sps"' + (p.safeChat ? ' checked' : '') + '> Safe Chat only</label><p class="err"></p><button class="btn blue" type="submit">Save</button></form></div>' +
        '<h2 class="ph">Password</h2><div class="box"><form class="in" id="spw"><label>Current password<input type="password" id="spo" autocomplete="current-password" required></label><label>New password<input type="password" id="spn" autocomplete="new-password" minlength="8" required></label><p class="err"></p><button class="btn blue" type="submit">Change Password</button></form></div>' +
        '<h2 class="ph">Sessions</h2><div class="box"><div class="in"><button class="btn red" id="sout">Log out everywhere</button></div></div>' +
        '<h2 class="ph">Blocked Eggos</h2><div class="box"><div class="in" id="sbl"></div></div></div></div>';
      Store.api('/inventory?name=' + encodeURIComponent(p.name)).then(function (iv) { $('spi').checked = !!iv.private; }).catch(function () {});
      form($('sb'), function () { return Store.api('/profile/settings', { blurb: $('sbt').value }).then(function () { $('sb').querySelector('.err').textContent = 'Saved!'; }); });
      form($('sp'), function () { return Promise.all([Store.api('/profile/settings', { invPrivate: $('spi').checked }), Store.setSafeChat($('sps').checked)]).then(function () { $('sp').querySelector('.err').textContent = 'Saved!'; return Store.refresh(); }); });
      form($('spw'), function () { return Store.changePassword($('spo').value, $('spn').value).then(function () { $('spw').reset(); $('spw').querySelector('.err').textContent = 'Password changed. Other devices were logged out.'; }); });
      $('sout').onclick = function () { Store.logout(true); setTimeout(function () { location.href = '/'; }, 300); };
      Store.api('/friends').then(function (f) { $('sbl').innerHTML = f.blocked.map(function (n) { return '<p>' + userLink(n) + ' <button class="btn grey" data-ub="' + esc(n) + '">Unblock</button></p>'; }).join('') || '<p class="note">You haven\'t blocked anyone.</p>'; $('sbl').querySelectorAll('[data-ub]').forEach(function (b) { b.onclick = function () { Store.api('/unblock', { name: b.dataset.ub }).then(settings); }; }); });
    }).catch(fail);
  }

  /* ---------------- Crumbs ---------------- */
  function crumbs() {
    if (!needLogin()) return;
    Store.api('/crumbs').then(function (j) {
      root.innerHTML = '<div class="bar"><h1>My Crumbs</h1></div><div class="cols"><div class="side" style="width:280px"><div class="box"><div class="in" style="text-align:center"><div class="bigcr">' + j.balance + '</div><p>Crumbs</p><p class="note">Crumbs are earned only by playing: daily rewards, game rewards and badges. Everything in Eggverse is free.</p></div></div>' +
        '<h2 class="ph">Send to a Friend</h2><div class="box">' + (j.gift.canGift ? '<form class="in" id="cg"><label>Friend\'s name<input id="cgn" maxlength="20" required style="width:100%"></label><label>Crumbs<input id="cga" type="number" min="' + j.gift.min + '" max="' + Math.min(j.gift.max, j.gift.leftToday) + '" required style="width:100%"></label><label>Note (optional)<input id="cgm" maxlength="80" style="width:100%"></label><p class="note">Up to ' + j.gift.leftToday + ' more today. Gifts can\'t be undone, and staff will never ask you for Crumbs.</p><p class="err"></p><button class="btn green" type="submit">Send</button></form>' : '<div class="in"><p class="note">Accounts can send Crumbs to friends after they are ' + j.gift.minAgeDays + ' days old.</p></div>') + '</div></div>' +
        '<div class="main"><h2 class="ph">History</h2><div class="box"><table class="forum ledger"><thead><tr><th>When</th><th>What</th><th>Crumbs</th></tr></thead><tbody>' + (j.transactions.map(function (t) {
          var me = Store.get().name, plus = t.to && t.to.name === me, other = plus ? t.from : t.to;
          return '<tr><td><small>' + new Date(t.at).toLocaleString() + '</small></td><td>' + esc(t.note) + (t.kind === 'transfer' && other ? ' <small>(' + (plus ? 'from ' : 'to ') + esc(other.name) + ')</small>' : '') + '</td><td class="' + (plus ? 'plus' : 'minus') + '">' + (plus ? '+' : '−') + t.amount + '</td></tr>';
        }).join('') || '<tr><td colspan="3"><small>No Crumbs moved yet.</small></td></tr>') + '</tbody></table></div></div></div>';
      var f = $('cg'); if (f) form(f, function () { return Store.api('/crumbs/gift', { name: $('cgn').value, amount: +$('cga').value, note: $('cgm').value }).then(function () { return Store.refresh().then(crumbs); }); });
    }).catch(fail);
  }

  var PAGES = { feed: home, nest: nest, item: item, inventory: inventory, flocks: flocks, flock: flock, forum: forum, notifications: notifications, search: search, settings: settings, crumbs: crumbs };
  Store.catalog().then(function (c) { cat = c; if (!cat.byId) { cat.byId = {}; cat.list.forEach(function (i) { cat.byId[i.id] = i; }); } (PAGES[page] || function () {})(); });
})();
