/* Games page: list of Nests with live-rendered thumbnails. */
(function () {
  'use strict';
  var Store = window.EggStore, Eggo = window.Eggo, Nests = window.EggNests, CFG = window.EGG_CONFIG || {}, esc = window.EggSite.esc;
  var $ = function (id) { return document.getElementById(id); };
  var cat = 'All', q = '', online = {}, thumbs = {};
  var tags = ['All'].concat(Nests.list.map(function (n) { return n.tag; }).filter(function (t, i, a) { return a.indexOf(t) === i; }));
  function renderCats() { $('gcat').innerHTML = '<h4>Browse</h4>' + tags.map(function (t) { return '<li><button data-t="' + t + '"' + (t === cat ? ' class="on"' : '') + '>' + (t === 'All' ? 'All Nests' : t) + '</button></li>'; }).join(''); }
  $('gcat').onclick = function (e) { var b = e.target.closest('button'); if (b) { cat = b.dataset.t; renderCats(); render(); } };
  $('q').oninput = function () { q = this.value.toLowerCase(); render(); };
  function render() {
    var p = Store.get();
    var list = Nests.list.filter(function (n) { return (cat === 'All' || n.tag === cat) && (!q || (n.name + ' ' + n.blurb + ' ' + n.tag).toLowerCase().indexOf(q) >= 0); });
    $('gtitle').textContent = cat === 'All' ? 'All Nests' : cat + ' Nests';
    $('ngrid').innerHTML = list.map(function (n) {
      return '<div class="ncard"><a class="th" id="th-' + n.id + '" href="/play.html?nest=' + n.id + '"' + (thumbs[n.id] ? ' style="background-image:url(' + thumbs[n.id] + ')"' : '') + ' aria-label="Play ' + esc(n.name) + '"><span class="tagf">' + esc(n.tag.toUpperCase()) + '</span></a>' +
        '<div class="bd"><b>' + esc(n.name) + '</b><div class="meta">By Eggverse · Your visits: ' + (p.visits[n.id] || 0) + (CFG.server ? ' · Playing now: ' + (online[n.id] || 0) : '') + '</div><p>' + esc(n.blurb) + '</p><a class="btn green big" href="/play.html?nest=' + n.id + '">▶ Play</a></div></div>';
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
