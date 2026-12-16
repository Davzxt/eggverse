/* Shared website chrome: header, nav, account box, footer, login, mobile app tab bar. */
(function () {
  'use strict';
  var Store = window.EggStore, CFG = window.EGG_CONFIG || {};
  var page = document.body.getAttribute('data-page') || '';
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true || /[?&]app=1\b/.test(location.search);
  if (standalone) document.body.classList.add('app');
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };

  var NAV = [['home', '/', 'Home', '🏠'], ['games', '/games.html', 'Games', '🎮'], ['catalog', '/catalog.html', 'Catalog', '🛍️'], ['character', '/character.html', 'My Eggo', '🥚'], ['download', '/download.html', 'Download', '⬇️'], ['about', '/about.html', 'Help', '❔']];

  var top = document.getElementById('hdr');
  if (top) {
    top.outerHTML =
      '<div id="top" class="wrap">' +
      '<div id="banner" role="img" aria-label="Eggos on a studded baseplate"></div>' +
      '<a class="logo" href="/" aria-label="Eggverse home"><b>EGGVERSE</b><i></i></a>' +
      '<div id="acct"></div>' +
      '<a id="playTop" class="playnow" href="/games.html">PLAY NOW</a>' +
      '<nav id="nav">' + NAV.map(function (n) { return '<a href="' + n[1] + '"' + (n[0] === page ? ' class="on"' : '') + '>' + n[2] + '</a>'; }).join('') + '<span class="sp"></span><a class="cr" href="/catalog.html" id="navCr"></a></nav>' +
      '</div>';
  }
  var foot = document.getElementById('ftr');
  if (foot) {
    foot.outerHTML = '<footer id="foot" class="wrap">' +
      '<div class="l1"><a href="/about.html#privacy">Privacy Policy</a> | <a href="/about.html#parents">Parents</a> | <a href="/about.html">About Us</a> | <a href="/download.html">Get the App</a> | <a href="/about.html#terms">Terms</a></div>' +
      '<div class="l2"><a href="/play.html?nest=sunny-plate">Build</a>|<a href="/play.html?nest=lava-leap">Obby</a>|<a href="/play.html?nest=egg-hunt">Egg Hunt</a>|<a href="/play.html?nest=sky-storm">Survival</a>|<a href="/play.html?nest=egg-town">Hangout</a></div>' +
      '<p>Eggverse, the Eggo, the Shell Engine and all Eggverse art are original works of the Eggverse project. Eggverse is not affiliated with, sponsored or endorsed by any other game, toy or brick company. Use of this site means you accept the <a href="/about.html#terms">Terms</a>.</p>' +
      '<p>Shell Engine ' + esc(CFG.version || '') + ' · ' + (CFG.server ? 'Online' : 'Offline mode (no game server configured)') + '</p></footer>';
  }
  var tb = document.createElement('nav'); tb.id = 'tabbar';
  tb.innerHTML = NAV.slice(0, 5).map(function (n) { return '<a href="' + n[1] + '"' + (n[0] === page ? ' class="on"' : '') + '><span>' + n[3] + '</span>' + n[2] + '</a>'; }).join('');
  document.body.appendChild(tb);

  /* account box */
  var portraitUrl = null;
  function renderAcct() {
    var p = Store.get(), el = document.getElementById('acct'), cr = document.getElementById('navCr');
    if (cr) cr.textContent = 'Crumbs: ' + p.crumbs;
    if (!el) return;
    el.innerHTML = '<span class="av"' + (portraitUrl ? ' style="background-image:url(' + portraitUrl + ')"' : '') + '></span><span><b>' + esc(p.name) + '</b><span class="cr">' + p.crumbs + ' Crumbs</span><br>' +
      (Store.online() ? (Store.loggedIn() ? '<a href="#" id="lnkOut">Log out</a>' : '<a href="#" id="lnkIn">Log in</a> · <a href="#" id="lnkReg">Sign up</a>') : '<a href="/character.html">Edit Eggo</a>') + '</span>';
    var a = document.getElementById('lnkIn'), r = document.getElementById('lnkReg'), o = document.getElementById('lnkOut');
    if (a) a.onclick = function (e) { e.preventDefault(); loginModal('login'); };
    if (r) r.onclick = function (e) { e.preventDefault(); loginModal('register'); };
    if (o) o.onclick = function (e) { e.preventDefault(); Store.logout(); location.reload(); };
  }
  Store.onChange(renderAcct);
  renderAcct();
  Store.refresh();

  /* login / sign up dialog (only when a game server is configured) */
  function loginModal(mode) {
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="mwin" role="dialog" aria-modal="true" style="max-width:360px"><div class="ph"><span>' + (mode === 'login' ? 'Log In' : 'Create Account') + '</span><button aria-label="Close">×</button></div>' +
      '<form class="in login" style="width:auto"><label for="lu">Username</label><input id="lu" autocomplete="username" maxlength="20" required>' +
      '<label for="lp">Password</label><input id="lp" type="password" autocomplete="' + (mode === 'login' ? 'current' : 'new') + '-password" minlength="8" required>' +
      '<p class="err" id="lerr"></p><button class="btn blue big" type="submit">' + (mode === 'login' ? 'Log In' : 'Sign Up') + '</button>' +
      '<p class="note">' + (mode === 'login' ? 'New here? <a href="#" data-sw>Create an account</a>' : 'Your current Eggo look comes with you. Already have an account? <a href="#" data-sw>Log in</a>') + '</p></form></div>';
    document.body.appendChild(m);
    var close = function () { m.remove(); };
    m.querySelector('.ph button').onclick = close; m.onclick = function (e) { if (e.target === m) close(); };
    m.querySelector('[data-sw]').onclick = function (e) { e.preventDefault(); close(); loginModal(mode === 'login' ? 'register' : 'login'); };
    m.querySelector('#lu').focus();
    m.querySelector('form').onsubmit = function (e) {
      e.preventDefault();
      var u = m.querySelector('#lu').value.trim(), p = m.querySelector('#lp').value;
      m.querySelector('#lerr').textContent = '';
      (mode === 'login' ? Store.login(u, p) : Store.register(u, p)).then(function () { close(); location.reload(); })
        .catch(function (err) { m.querySelector('#lerr').textContent = err.message === 'offline' ? 'The game server is offline.' : err.message; });
    };
  }
  window.EggSite = { loginModal: loginModal, esc: esc, standalone: standalone };

  /* banner: a small 3D scene rendered once by the Shell Engine (cached for the session) */
  var banner = document.getElementById('banner');
  Store.catalog().then(function (cat) {
    try { portraitUrl = window.Eggo.portrait(Store.get().avatar, cat, { size: 72, head: true }); renderAcct(); } catch (e) {}
    if (!banner) return;
    var key = 'eggverse_banner_v4_' + (banner.clientWidth > 600 ? 'w' : 'n');
    var cached = null; try { cached = sessionStorage.getItem(key); } catch (e) {}
    if (cached) { banner.style.backgroundImage = 'url(' + cached + ')'; return; }
    var SE = window.ShellEngine, M = SE.M, hex = SE.hex, Eggo = window.Eggo;
    var W = Math.max(320, banner.clientWidth), H = banner.clientHeight || 150;
    var boxes = [{ x: -120, y: -1, z: -120, w: 240, h: 1, d: 240, c: hex('#4b974b') }];
    [[-30, -8, '#c4281c', 3], [-26, -9, '#0d69ac', 2], [24, -10, '#f5cd30', 4], [30, -6, '#f2f0e6', 2], [-44, -20, '#8b6fc9', 6], [40, -22, '#1fa39a', 8]].forEach(function (b) { for (var i = 0; i < b[3]; i++) boxes.push({ x: b[0] + (i % 2), y: i, z: b[1], w: 4, h: 1, d: 2, c: hex(b[2]) }); });
    [[-58, -30], [52, -34], [-20, -60], [70, -10]].forEach(function (t) { boxes.push({ x: t[0] - 1, y: 0, z: t[1] - 1, w: 2, h: 6, d: 2, c: hex('#a0703c'), smooth: 1 }, { x: t[0] - 3, y: 6, z: t[1] - 3, w: 6, h: 4, d: 6, c: hex('#2f7d32') }); });
    var avs = [
      { colors: { shell: '#f2f0e6', torso: '#c4281c', larm: '#f7e0b5', rarm: '#f7e0b5', lleg: '#2c3e74', rleg: '#2c3e74' }, hat: 'hat_tophat', shell: 'shell_plain', face: 'face_grin' },
      { colors: { shell: '#f7e0b5', torso: '#0d69ac', larm: '#0d69ac', rarm: '#0d69ac', lleg: '#2b2b2e', rleg: '#2b2b2e' }, hat: 'hat_chick', shell: 'shell_speckled', face: 'face_smile', back: 'back_wings' },
      { colors: { shell: '#ffe1ec', torso: '#8b6fc9', larm: '#f2f0e6', rarm: '#f2f0e6', lleg: '#8b6fc9', rleg: '#8b6fc9' }, hat: 'hat_wizard', shell: 'shell_polka', face: 'face_cool' },
      { colors: { shell: '#dff1ff', torso: '#f5a623', larm: '#f5a623', rarm: '#f5a623', lleg: '#4b974b', rleg: '#4b974b' }, hat: 'hat_crown', shell: 'shell_golden', face: 'face_grin', back: 'back_cape' },
      { colors: { shell: '#f2f0e6', torso: '#1fa39a', larm: '#f7e0b5', rarm: '#f7e0b5', lleg: '#2c3e74', rleg: '#2c3e74' }, hat: 'hat_propeller', shell: 'shell_striped', face: 'face_smile', back: 'back_jetpack' }
    ];
    var spots = [[-36, 0, -4, .5, 'wave'], [-24, 0, 2, .25, 'cheer'], [24, 0, 2, -.25, 'dance'], [36, 0, -4, -.5, 'cheer'], [-5, 0, -26, .1, 'wave']];
    var list = [];
    avs.forEach(function (a, i) { var s = spots[i]; list.push.apply(list, Eggo.build(a, cat, { p: [s[0], s[1], s[2]], yaw: s[3], t: 1.2 + i * .3, emote: s[4] })); list.push({ mesh: 'disc', m: M.chain(M.T(s[0], .05, s[2]), M.S(3, 1, 2.3)), c: [0, 0, 0], alpha: .25 }); });
    var url = Eggo.snapshot({ w: W, h: H, boxes: boxes, list: list, sky: window.EggNests ? window.EggNests.SKIES.day : null, cam: { eye: [0, 6.5, 46], target: [0, 3.6, 0], fov: .3 } });
    banner.style.backgroundImage = 'url(' + url + ')';
    try { sessionStorage.setItem(key, url); } catch (e) {}
  });
})();
