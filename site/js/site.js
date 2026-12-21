/* Shared website chrome: header, nav, account box, footer, login, mobile app tab bar. */
(function () {
  'use strict';
  var Store = window.EggStore, CFG = window.EGG_CONFIG || {};
  var page = document.body.getAttribute('data-page') || '';
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true || /[?&]app=1\b/.test(location.search);
  if (standalone) document.body.classList.add('app');
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };

  var homeUrl = Store.loggedIn() ? '/home.html' : '/';
  var NAV = [['home', homeUrl, 'Home'], ['games', '/games.html', 'Games'], ['catalog', '/catalog.html', 'Catalog'], ['character', '/character.html', 'My Eggo'], ['studio', '/studio.html', 'Create'], ['flocks', '/flocks.html', 'Flocks'], ['forum', '/forum.html', 'Forum'], ['profile', '/profile.html', 'Profile'], ['download', '/download.html', 'Get App'], ['about', '/about.html', 'Help']];
  var ALIAS = { feed: 'home', flock: 'flocks', nest: 'games', item: 'catalog', inventory: 'profile', crumbs: 'profile', settings: 'profile', notifications: 'profile' };
  var navOn = ALIAS[page] || page;

  var top = document.getElementById('hdr');
  if (top) {
    top.outerHTML =
      '<div id="top" class="wrap">' +
      '<div id="banner" role="img" aria-label="Eggos on a studded baseplate"></div>' +
      '<a class="logo" href="/" aria-label="Eggverse home"><b>EGGVERSE</b><i></i></a>' +
      '<div id="acct"></div>' +
      '<a id="playTop" class="playnow" href="/games.html">PLAY NOW</a>' +
      '<nav id="nav">' + NAV.map(function (n) { return '<a href="' + n[1] + '"' + (n[0] === navOn ? ' class="on"' : '') + '>' + n[2] + '</a>'; }).join('') + '<span class="sp"></span><form id="navSearch" action="/search.html" role="search"><input type="search" name="q" placeholder="Search" aria-label="Search Eggverse"></form><a class="cr" href="' + (Store.loggedIn() ? '/crumbs.html' : '/catalog.html') + '" id="navCr"></a></nav>' +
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
  tb.innerHTML = NAV.slice(0, 5).map(function (n) { return '<a href="' + n[1] + '"' + (n[0] === navOn ? ' class="on"' : '') + '>' + n[2] + '</a>'; }).join('');
  document.body.appendChild(tb);

  /* account box */
  var portraitUrl = null;
  function renderAcct() {
    var p = Store.get(), el = document.getElementById('acct'), cr = document.getElementById('navCr');
    if (cr) cr.textContent = 'Crumbs: ' + p.crumbs;
    if (!el) return;
    el.innerHTML = '<span class="av"' + (portraitUrl ? ' style="background-image:url(' + portraitUrl + ')"' : '') + '></span><span><b>' + esc(p.name) + '</b><span class="cr">' + p.crumbs + ' Crumbs</span><br>' +
      (Store.online() ? (Store.loggedIn() ? '<a href="/profile.html">Profile</a> · <a href="/notifications.html">Alerts</a>' + ((p.friendRequests || 0) + (p.notices || []).filter(function (n) { return !n.seen; }).length ? '<span class="pill">' + ((p.friendRequests || 0) + (p.notices || []).filter(function (n) { return !n.seen; }).length) + '</span>' : '') + ' · <a href="/settings.html">Settings</a>' + (Store.isStaff() ? ' · <a href="/mod.html">' + (p.role === 'admin' || p.role === 'owner' ? 'Admin' : 'Moderation') + '</a>' : '') + ' · <a href="#" id="lnkOut">Log out</a>' : '<a href="#" id="lnkIn">Log in</a> · <a href="#" id="lnkReg">Sign up</a>') : '<a href="/character.html">Edit Eggo</a>') + '</span>';
    var a = document.getElementById('lnkIn'), r = document.getElementById('lnkReg'), o = document.getElementById('lnkOut');
    if (a) a.onclick = function (e) { e.preventDefault(); loginModal('login'); };
    if (r) r.onclick = function (e) { e.preventDefault(); loginModal('register'); };
    if (o) o.onclick = function (e) { e.preventDefault(); Store.logout(); location.reload(); };
  }
  Store.onChange(renderAcct);
  renderAcct();
  /* game server status: a small banner while it can't be reached, re-checked until it is back */
  var downBar = null, downTimer = null;
  Store.onServerState(function (up) {
    if (up) { if (downBar) { downBar.remove(); downBar = null; } clearTimeout(downTimer); return; }
    if (!downBar) {
      downBar = document.createElement('div'); downBar.id = 'srvdown'; downBar.setAttribute('role', 'status');
      downBar.innerHTML = '<b>Game server offline.</b> It may be restarting. Trying again by itself… You can still play the official Nests offline. <button class="btn grey" type="button">Retry now</button>';
      downBar.querySelector('button').onclick = function () { Store.ping(); };
      document.body.insertBefore(downBar, document.body.firstChild);
    }
    clearTimeout(downTimer); downTimer = setTimeout(function again() { Store.ping().then(function (ok) { if (!ok) downTimer = setTimeout(again, 15000); }); }, 15000);
  });
  if (CFG.server) Store.api('/status', null, 0).then(function (st) { // the banner the admins set, and maintenance notices
    var t = st.maintenance ? 'Maintenance: ' + st.maintenance : st.motd; if (!t) return;
    var bar = document.createElement('div'); bar.id = 'motd'; bar.setAttribute('role', 'status'); bar.textContent = t;
    bar.style.cssText = 'background:' + (st.maintenance ? '#b3261b' : '#1b5fc6') + ';color:#fff;padding:7px 12px;text-align:center;font:700 13px Arial,sans-serif';
    document.body.insertBefore(bar, document.body.firstChild);
  }).catch(function () {});
  Store.refresh().then(function (p) {
    if (p.ban) { showBan(p.ban); delete p.ban; Store.save(); }
    showNotices(); daily();
  });

  /* ban message, notices (badges, warnings, mutes) and the daily reward */
  function showBan(b) {
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="banwall" role="alertdialog"><h2>Your account is banned</h2><p><b>Reason:</b> ' + esc(b.reason) + '</p><p>' + (b.until ? 'You can play again after <b>' + esc(new Date(b.until).toLocaleString()) + '</b>.' : 'This ban does not end.') + '</p><p>You were logged out. You can still play as a guest with Safe Chat. Please read the <a href="/about.html#rules">Community Rules</a>.</p><button class="btn grey">OK</button></div>';
    m.querySelector('button').onclick = function () { m.remove(); };
    document.body.appendChild(m);
  }
  function showNotices() {
    var p = Store.get(), list = (p.notices || []).filter(function (n) { return !n.seen; });
    if (!list.length || /play\.html/.test(location.pathname)) return;
    var box = document.createElement('div'); box.className = 'notices';
    list.slice(-4).forEach(function (n) {
      var el = document.createElement('div'); el.className = 'notice ' + (n.type === 'badge' ? 'badge' : n.type === 'warn' || n.type === 'mute' ? 'warn' : '');
      el.innerHTML = '<div><b>' + (n.type === 'badge' ? 'New badge!' : n.type === 'warn' ? 'Warning' : n.type === 'mute' ? 'Muted' : n.type === 'friend' ? 'Friends' : 'Eggverse') + '</b>' + esc(n.text) + '</div><button aria-label="Close">×</button>';
      el.querySelector('button').onclick = function () { el.remove(); if (!box.children.length) box.remove(); };
      box.appendChild(el);
    });
    document.body.appendChild(box);
    Store.seenNotices();
  }
  function daily() {
    var p = Store.get();
    if (p.streak && p.streak.day === Store.today()) return;
    if (Store.online() && !Store.loggedIn()) return; // guests on the server don't keep streaks
    Store.daily().then(function (r) {
      if (!r || !r.amount) return;
      var box = document.querySelector('.notices') || document.body.appendChild(Object.assign(document.createElement('div'), { className: 'notices' }));
      var el = document.createElement('div'); el.className = 'notice badge';
      el.innerHTML = '<div><b>Daily reward: +' + r.amount + ' Crumbs</b>Day ' + r.streak + ' in a row. Come back tomorrow for more!' + (r.streak < 7 ? ' Day 7 gives the Starry Eyes face.' : '') + '</div><button aria-label="Close">×</button>';
      el.querySelector('button').onclick = function () { el.remove(); };
      box.appendChild(el); renderAcct(); showNotices();
    }).catch(function () {});
  }

  /* login / sign up dialog (only when a game server is configured) */
  function loginModal(mode) {
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="mwin" role="dialog" aria-modal="true" style="max-width:360px"><div class="ph"><span>' + (mode === 'login' ? 'Log In' : 'Create Account') + '</span><button aria-label="Close">×</button></div>' +
      '<form class="in login" style="width:auto"><label for="lu">Username</label><input id="lu" autocomplete="username" maxlength="20" required>' +
      '<label for="lp">Password</label><input id="lp" type="password" autocomplete="' + (mode === 'login' ? 'current' : 'new') + '-password" minlength="8" required>' +
      (mode === 'login' ? '' : '<label style="display:flex;gap:6px;align-items:center;font-weight:400"><input type="checkbox" id="lsafe"> Safe Chat only (recommended for kids under 13)</label><label style="display:flex;gap:6px;align-items:flex-start;font-weight:400"><input type="checkbox" id="lrules" required> I will follow the <a href="/about.html#rules" target="_blank">Community Rules</a> and never share personal info.</label>') +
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
      (mode === 'login' ? Store.login(u, p) : Store.register(u, p, m.querySelector('#lsafe') && m.querySelector('#lsafe').checked)).then(function () { close(); location.reload(); })
        .catch(function (err) {
          var msg = err.message === 'offline' ? 'The game server is offline.' : err.message;
          if (err.data && err.data.ban) msg = 'This account is banned' + (err.data.ban.until ? ' until ' + new Date(err.data.ban.until).toLocaleString() : '') + '. Reason: ' + err.data.ban.reason;
          m.querySelector('#lerr').textContent = msg;
        });
    };
  }
  window.EggSite = { loginModal: loginModal, esc: esc, standalone: standalone, reportModal: reportModal };

  /* report a user or a Nest (server only) */
  function reportModal(o) { // o = { name } or { nest, title }
    if (!Store.loggedIn()) { loginModal('login'); return; }
    var cats = [['bullying', 'Bullying or being mean'], ['swearing', 'Swearing'], ['dating', 'Dating or flirting'], ['personal-info', 'Asking for or sharing personal info'], ['scam', 'Scam or trade trick'], ['inappropriate-name', 'Bad username'], ['inappropriate-avatar', 'Bad avatar'], ['inappropriate-nest', 'Bad Nest or script'], ['self-harm', 'Someone may be in danger'], ['other', 'Something else']];
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="mwin" role="dialog" aria-modal="true" style="max-width:400px"><div class="ph"><span>Report ' + esc(o.name || o.title || '') + '</span><button aria-label="Close">×</button></div><form class="in"><label for="rc">What happened?</label><select id="rc" style="width:100%;height:28px">' +
      cats.map(function (c) { return '<option value="' + c[0] + '">' + c[1] + '</option>'; }).join('') + '</select><label for="rn2" style="display:block;margin-top:8px">Tell us more (optional)</label><textarea id="rn2" maxlength="300" rows="3" style="width:100%"></textarea>' +
      '<p class="note">Moderators see this report and what happened. The person you report is not told who reported them.</p><p class="err" id="rerr"></p><button class="btn red" type="submit">Send Report</button></form></div>';
    document.body.appendChild(m);
    var close = function () { m.remove(); };
    m.querySelector('.ph button').onclick = close;
    m.querySelector('form').onsubmit = function (e) {
      e.preventDefault();
      Store.report({ name: o.name, nest: o.nest, category: m.querySelector('#rc').value, note: m.querySelector('#rn2').value })
        .then(function () { m.querySelector('form').innerHTML = '<p><b>Thank you!</b> Moderators will look at it.</p>'; setTimeout(close, 1800); })
        .catch(function (err) { m.querySelector('#rerr').textContent = err.message; });
    };
  }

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
