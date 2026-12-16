/* Catalog: browse, search, buy and wear items with Crumbs. */
(function () {
  'use strict';
  var Store = window.EggStore, Eggo = window.Eggo, esc = window.EggSite.esc;
  var $ = function (id) { return document.getElementById(id); };
  var CATS = [['featured', 'Featured'], ['hat', 'Hats'], ['shell', 'Shells'], ['face', 'Faces'], ['back', 'Backs'], ['free', 'Free Items'], ['owned', 'My Items']];
  var cat = (location.hash.slice(1) || 'featured'), q = '', catalog = null, thumbs = {};
  function renderCats() { $('ccat').innerHTML = '<h4>Browse</h4>' + CATS.map(function (c) { return '<li><button data-c="' + c[0] + '"' + (c[0] === cat ? ' class="on"' : '') + '>' + c[1] + '</button></li>'; }).join(''); }
  $('ccat').onclick = function (e) { var b = e.target.closest('button'); if (b) { cat = b.dataset.c; q = ''; $('q').value = ''; history.replaceState(null, '', '#' + cat); renderCats(); render(); } };
  $('qgo').onclick = function () { q = $('q').value.trim().toLowerCase(); render(); };
  $('q').onkeydown = function (e) { if (e.key === 'Enter') $('qgo').click(); };
  $('qreset').onclick = function () { q = ''; $('q').value = ''; render(); };
  function thumb(it) { return thumbs[it.id] || (thumbs[it.id] = Eggo.itemThumb(it, catalog, 150)); }
  function priceTag(it) { return Store.owns(it.id) ? '<span class="pr own">Owned' + (worn(it) ? ' · Wearing' : '') + '</span>' : it.price === 0 ? '<span class="pr">Free</span>' : '<span class="pr">' + it.price + ' Crumbs</span>'; }
  function worn(it) { var a = Store.get().avatar; return a[it.type] === it.id; }
  function badge(it) { return Store.owns(it.id) ? '<span class="tago">OWNED</span>' : it.price === 0 ? '<span class="tagf">FREE</span>' : it.price >= 500 ? '<span class="tagw">RARE</span>' : ''; }
  function list() {
    var all = catalog.list;
    if (q) return all.filter(function (it) { return (it.name + ' ' + it.desc + ' ' + it.type).toLowerCase().indexOf(q) >= 0; });
    if (cat === 'featured') return ['hat_crown', 'shell_rainbow', 'hat_chick', 'back_jetpack', 'shell_golden', 'hat_wizard', 'face_cool', 'back_wings', 'hat_tophat', 'shell_dino', 'hat_halo', 'shell_midnight', 'hat_propeller', 'back_cape', 'hat_nest'].map(function (id) { return catalog.byId[id]; });
    if (cat === 'free') return all.filter(function (it) { return it.price === 0; });
    if (cat === 'owned') return all.filter(function (it) { return Store.owns(it.id); });
    return all.filter(function (it) { return it.type === cat; });
  }
  function render() {
    var items = list(), c = CATS.filter(function (x) { return x[0] === cat; })[0];
    $('ctitle').textContent = q ? 'Search: ' + q : (cat === 'featured' ? 'Featured Items' : c ? c[1] : 'Items');
    $('cgrid').innerHTML = items.map(function (it) {
      return '<button class="card" data-id="' + it.id + '"><div class="th" data-th="' + it.id + '"' + (thumbs[it.id] ? ' style="background-image:url(' + thumbs[it.id] + ')"' : '') + '>' + badge(it) + '</div><b>' + esc(it.name) + '</b>' + priceTag(it) + '</button>';
    }).join('') || '<p>Nothing here yet.</p>';
    $('ccount').textContent = items.length + ' item' + (items.length === 1 ? '' : 's') + ' · You have ' + Store.get().crumbs + ' Crumbs';
    // fill thumbnails progressively
    var pending = items.filter(function (it) { return !thumbs[it.id]; }), i = 0;
    (function next() { var it = pending[i++]; if (!it) return; var url = thumb(it), el = document.querySelector('[data-th="' + it.id + '"]'); if (el) el.style.backgroundImage = 'url(' + url + ')'; setTimeout(next, 0); })();
  }
  $('cgrid').onclick = function (e) { var b = e.target.closest('.card'); if (b) detail(catalog.byId[b.dataset.id]); };
  function detail(it) {
    var m = document.createElement('div'); m.className = 'modal';
    function draw() {
      var own = Store.owns(it.id), p = Store.get(), w = worn(it);
      m.innerHTML = '<div class="mwin" role="dialog" aria-modal="true"><div class="ph"><span>' + esc(it.name) + '</span><button aria-label="Close">×</button></div><div class="in detail">' +
        '<div class="pic" style="background-image:url(' + Eggo.portrait(Object.assign({}, p.avatar, (function () { var o = {}; o[it.type] = it.id; return o; })()), catalog, { size: 240, head: it.type === 'hat' || it.type === 'face' || it.type === 'shell', yaw: it.type === 'back' ? 2.6 : -.35 }) + ')"></div>' +
        '<div class="info"><h2>' + esc(it.name) + '</h2>' + badge(it) + '<p>' + esc(it.desc) + '</p><p><b>Type:</b> ' + esc(it.type[0].toUpperCase() + it.type.slice(1)) + '<br><b>Creator:</b> Eggverse</p>' +
        '<div class="pr">' + (it.price ? it.price + ' Crumbs' : 'Free') + '</div>' +
        (own ? '<button class="btn ' + (w && it.type !== 'shell' && it.type !== 'face' ? 'grey' : 'green') + ' big" id="wear">' + (w ? (it.type === 'hat' || it.type === 'back' ? 'Take Off' : 'Wearing') : 'Wear It') + '</button>'
          : '<button class="btn green big" id="buy"' + (p.crumbs < it.price ? ' disabled' : '') + '>Buy Now</button>' + (p.crumbs < it.price ? '<p class="err">You need ' + (it.price - p.crumbs) + ' more Crumbs. <a href="/games.html">Play to earn them!</a></p>' : '')) +
        '<p class="err" id="derr"></p><p style="font-size:12px;color:#555">The preview shows it on your Eggo.</p></div></div></div>';
      m.querySelector('.ph button').onclick = close;
      var buy = m.querySelector('#buy'), wear = m.querySelector('#wear');
      if (buy) buy.onclick = function () { buy.disabled = true; Store.buy(it).then(function () { Store.equip(it); draw(); render(); }).catch(function (e) { m.querySelector('#derr').textContent = e.message; buy.disabled = false; }); };
      if (wear) wear.onclick = function () { if (!(w && (it.type === 'shell' || it.type === 'face'))) Store.equip(it); draw(); render(); };
    }
    function close() { m.remove(); }
    m.onclick = function (e) { if (e.target === m) close(); };
    document.body.appendChild(m); draw();
  }
  Store.catalog().then(function (c) { catalog = c; renderCats(); render(); });
})();
