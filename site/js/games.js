/* Games page: list of Nests with live-rendered thumbnails. */
(function () {
  'use strict';
  var Store = window.EggStore, Eggo = window.Eggo, Nests = window.EggNests, CFG = window.EGG_CONFIG || {}, esc = window.EggSite.esc;
  var $ = function (id) { return document.getElementById(id); };
  var cat = 'All', q = '', online = {}, thumbs = {};
  var tags = ['All'].concat(Nests.list.map(function (n) { return n.tag; }).filter(function (t, i, a) { return a.indexOf(t) === i; }));
  var COMM = [['c:popular', 'Popular'], ['c:top', 'Top Rated'], ['c:online', 'Playing Now'], ['c:new', 'New'], ['c:favorites', 'My Favorites'], ['c:drafts', 'My Studio Drafts']];
  if (/^#c:/.test(location.hash)) cat = location.hash.slice(1);
  function renderCats() {
    $('gcat').innerHTML = '<h4>Official Nests</h4>' + tags.map(function (t) { return '<li><button data-t="' + t + '"' + (t === cat ? ' class="on"' : '') + '>' + (t === 'All' ? 'All Official' : t) + '</button></li>'; }).join('') +
      '<h4>Community</h4>' + COMM.map(function (c) { return '<li><button data-t="' + c[0] + '"' + (c[0] === cat ? ' class="on"' : '') + '>' + c[1] + '</button></li>'; }).join('') + '<li><a href="/studio.html">+ Make a Nest</a></li>';
  }
  $('gcat').onclick = function (e) { var b = e.target.closest('button'); if (b) { cat = b.dataset.t; history.replaceState(null, '', /^c:/.test(cat) ? '#' + cat : location.pathname); renderCats(); render(); } };
  var qT = null;
  $('q').oninput = function () { q = this.value.toLowerCase(); clearTimeout(qT); qT = setTimeout(render, /^c:/.test(cat) ? 300 : 0); };
  function community() {
    var kind = cat.slice(2), title = COMM.filter(function (c) { return c[0] === cat; })[0][1];
    $('gtitle').textContent = 'Community · ' + title;
    if (kind === 'drafts') {
      if (!window.EggUserNests.isReady) { window.EggUserNests.ready().then(function () { window.EggUserNests.isReady = true; community(); }); return; }
      var P = window.EggUserNests.projects().projects, l = Object.keys(P).map(function (k) { return P[k]; }).sort(function (a, b) { return b.updated - a.updated; });
      $('ngrid').innerHTML = l.map(function (p) { return '<div class="ncard"><a class="th" href="/play.html?nest=local:' + p.id + '" style="background:' + esc(p.color || '#1fa39a') + '"><span class="tagf">DRAFT</span></a><div class="bd"><b>' + esc(p.title || 'Untitled') + '</b><div class="meta">Only on this device</div><p>' + esc(p.desc || '') + '</p><a class="btn green" href="/play.html?nest=local:' + p.id + '"> Play</a> <a class="btn" href="/studio.html?project=' + p.id + '">Edit</a></div></div>'; }).join('') || '<p style="padding:10px">No drafts yet. <a href="/studio.html">Open Eggverse Studio</a> to make one.</p>';
      return;
    }
    if (!CFG.server) { $('ngrid').innerHTML = '<p style="padding:10px">Community Nests need the online server. You can still <a href="/studio.html">make Nests in Studio</a> and play them on this device.</p>'; return; }
    if (kind === 'favorites' && !Store.loggedIn()) { $('ngrid').innerHTML = '<p style="padding:10px">Log in to keep favorites.</p>'; return; }
    $('ngrid').innerHTML = '<p style="padding:10px">Loading…</p>';
    Store.api('/nests?sort=' + kind + (q ? '&q=' + encodeURIComponent(q) : '')).then(function (j) {
      $('ngrid').innerHTML = j.nests.map(function (n) {
        var total = n.likes + n.dislikes, pct = total ? Math.round(n.likes / total * 100) + '% liked' : 'No ratings yet';
        return '<div class="ncard" data-n="' + n.id + '"><a class="th" href="/nest.html?id=' + n.id + '" style="background:' + esc(n.color || '#1fa39a') + '"><span class="tagf">' + esc(String(n.tag || 'Other').toUpperCase()) + '</span></a><div class="bd"><b><a href="/nest.html?id=' + n.id + '">' + esc(n.title) + '</a></b><div class="meta">By <a href="/profile.html?u=' + encodeURIComponent(n.owner) + '">' + esc(n.owner) + '</a> · ' + n.plays + ' visits · ' + n.online + ' playing · ' + pct + '</div><p>' + esc(n.desc || '') + '</p>' +
          '<a class="btn green" href="/play.html?nest=u-' + n.id + '"> Play</a> <button class="btn grey" data-v="1" title="Like"' + (n.myVote > 0 ? ' style="outline:2px solid #3fb52f"' : '') + '>Like ' + n.likes + '</button> <button class="btn grey" data-v="-1" title="Dislike"' + (n.myVote < 0 ? ' style="outline:2px solid #d6402f"' : '') + '>Dislike ' + n.dislikes + '</button> <button class="btn grey" data-f="' + (n.fav ? 0 : 1) + '" title="Favorite">' + (n.fav ? 'Unfavorite' : 'Favorite') + '</button> <button class="btn grey" data-r title="Report">Report</button></div></div>';
      }).join('') || '<p style="padding:10px">No Nests here yet. <a href="/studio.html">Be the first to make one!</a></p>';
    }).catch(function (e) { $('ngrid').innerHTML = '<p style="padding:10px">Could not load: ' + esc(e.message) + '</p>'; });
  }
  $('ngrid').addEventListener('click', function (e) {
    var card = e.target.closest('[data-n]'), b = e.target.closest('[data-v],[data-f],[data-r]'); if (!card || !b) return;
    if (!Store.loggedIn()) { window.EggSite.loginModal('login'); return; }
    var id = card.dataset.n;
    if (b.hasAttribute('data-r')) { window.EggSite.reportModal({ nest: id, title: card.querySelector('b').textContent }); return; }
    var p = b.hasAttribute('data-v') ? Store.api('/nests/vote', { id: id, vote: +b.dataset.v }) : Store.api('/nests/fav', { id: id, on: b.dataset.f === '1' });
    p.then(render).catch(function (x) { alert(x.message); });
  });
  function render() {
    if (/^c:/.test(cat)) return community();
    var p = Store.get();
    var list = Nests.list.filter(function (n) { return (cat === 'All' || n.tag === cat) && (!q || (n.name + ' ' + n.blurb + ' ' + n.tag).toLowerCase().indexOf(q) >= 0); });
    $('gtitle').textContent = cat === 'All' ? 'All Nests' : cat + ' Nests';
    $('ngrid').innerHTML = list.map(function (n) {
      return '<div class="ncard"><a class="th" id="th-' + n.id + '" href="/play.html?nest=' + n.id + '"' + (thumbs[n.id] ? ' style="background-image:url(' + thumbs[n.id] + ')"' : '') + ' aria-label="Play ' + esc(n.name) + '"><span class="tagf">' + esc(n.tag.toUpperCase()) + '</span></a>' +
        '<div class="bd"><b>' + esc(n.name) + '</b><div class="meta">By Eggverse · Your visits: ' + (p.visits[n.id] || 0) + (CFG.server ? ' · Playing now: ' + (online[n.id] || 0) : '') + '</div><p>' + esc(n.blurb) + '</p><a class="btn green big" href="/play.html?nest=' + n.id + '"> Play</a></div></div>';
    }).join('') || '<p style="padding:10px">No Nests match your search.</p>';
  }
  renderCats(); render();
  if (CFG.server) Store.api('/status').then(function (s) { online = s.online || {}; render(); }).catch(function () {});
  // render thumbnails one by one so the page stays responsive
  Store.catalog().then(function (c) {
    var i = 0;
    (function next() {
      var n = Nests.list[i++]; if (!n) return;
      var key = 'eggverse_thumb_v2_' + n.id, url = null;
      try { url = sessionStorage.getItem(key); } catch (e) {}
      if (!url) {
        var w = n.build(), av = Store.get().avatar, sp = w.spawn;
        url = Eggo.snapshot({ w: 420, h: 262, boxes: w.boxes.filter(function (b) { return !b.mover; }), sky: n.sky, cam: { eye: n.shot.eye, target: n.shot.target, fov: .9 }, list: Eggo.build(av, c, { p: sp, yaw: .8, t: 1, emote: 'wave' }) });
        try { sessionStorage.setItem(key, url); } catch (e) {}
      }
      thumbs[n.id] = url; var el = $('th-' + n.id); if (el) el.style.backgroundImage = 'url(' + url + ')';
      setTimeout(next, 30);
    })();
  });
})();
