/* Home page: login box, live showcase, featured nest, stats. */
(function () {
  'use strict';
  var Store = window.EggStore, Eggo = window.Eggo, Nests = window.EggNests, SE = window.ShellEngine, M = SE.M, CFG = window.EGG_CONFIG || {};
  var esc = window.EggSite.esc;
  var $ = function (id) { return document.getElementById(id); };

  function loginBox(cat) {
    var p = Store.get(), el = $('loginBox');
    var pic = '<div style="width:110px;height:130px;margin:0 auto 6px;background:url(' + Eggo.portrait(p.avatar, cat, { w: 110, h: 130 }) + ') center/contain no-repeat"></div>';
    if (Store.online() && !Store.loggedIn()) {
      el.innerHTML = '<h3>Member Login</h3><form id="lf"><label for="hu">Username:</label><input id="hu" autocomplete="username" maxlength="20"><label for="hp">Password:</label><input id="hp" type="password" autocomplete="current-password">' +
        '<p class="err" id="herr"></p><button class="btn" type="submit">Login</button><button class="btn" type="button" id="hreg">Register</button></form><p class="note">Or just press Play: you join as <b>' + esc(p.name) + '</b>.</p>';
      $('lf').onsubmit = function (e) { e.preventDefault(); Store.login($('hu').value.trim(), $('hp').value).then(function () { location.reload(); }).catch(function (err) { $('herr').textContent = err.message; }); };
      $('hreg').onclick = function () { window.EggSite.loginModal('register'); };
    } else {
      el.innerHTML = '<h3>' + (Store.loggedIn() ? 'Welcome back!' : 'Your Eggo') + '</h3>' + pic + '<b>' + esc(p.name) + '</b><br><span style="color:#1d7a12;font-weight:700">' + p.crumbs + ' Crumbs</span>' +
        '<a class="btn" href="/character.html">Customize</a>' + (Store.online() ? '' : '<form id="rn" style="margin-top:6px"><label for="nn">Change name</label><input id="nn" maxlength="20" placeholder="New name"><p class="err" id="nerr"></p><button class="btn grey" type="submit">Save</button></form><p class="note">Your Eggo is saved on this device.</p>');
      var rn = $('rn');
      if (rn) rn.onsubmit = function (e) {
        e.preventDefault(); var v = $('nn').value.trim();
        if (!/^[A-Za-z][A-Za-z0-9_]{2,19}$/.test(v)) { $('nerr').textContent = '3-20 letters, numbers or _'; return; }
        Store.rename(v); loginBox(cat);
      };
    }
  }

  function featured(cat) {
    var day = Math.floor(Date.now() / 864e5), n = Nests.list[day % Nests.list.length], p = Store.get();
    var w = n.build(), pic = Eggo.snapshot({ w: 480, h: 270, boxes: w.boxes.filter(function (b) { return !b.mover; }), sky: n.sky, cam: { eye: n.shot.eye, target: n.shot.target, fov: .9 }, list: [] });
    var host = { colors: { shell: '#f2f0e6', torso: '#2b2b2e', larm: '#f7e0b5', rarm: '#f7e0b5', lleg: '#2b2b2e', rleg: '#2b2b2e' }, hat: 'hat_chef', shell: 'shell_speckled', face: 'face_grin' };
    $('feat').innerHTML = '<h3>Featured Free Nest: <span>' + esc(n.name) + '</span></h3><div class="row"><a class="pic" href="/play.html?nest=' + n.id + '" style="background-image:url(' + pic + ')" aria-label="Play ' + esc(n.name) + '"></a>' +
      '<div class="st"><a class="btn blue big" style="width:100%" href="/play.html?nest=' + n.id + '">Play This</a><p><b>Type:</b> ' + esc(n.tag) + '</p><p><b>Your visits:</b> ' + (p.visits[n.id] || 0) + '</p><p>' + esc(n.blurb) + '</p>' +
      '<div class="av" style="background-image:url(' + Eggo.portrait(host, cat, { size: 120 }) + ')"></div><span>By: <a href="/about.html">Eggverse</a></span></div></div>';
  }

  function stats(cat) {
    var el = $('stats'), p = Store.get();
    var row = function (v, l) { return '<div class="stat"><span class="ic"></span><span><b>' + v + '</b>' + l + '</span></div>'; };
    el.innerHTML = row(Nests.list.length, 'Nests to play') + row(cat.list.length, 'Catalog items') + row(Object.keys(p.visits).reduce(function (a, k) { return a + p.visits[k]; }, 0), 'Your visits');
    if (CFG.server) Store.api('/status').then(function (s) {
      var on = 0; for (var k in s.online) on += s.online[k];
      el.innerHTML = row(on, 'Eggos playing now') + row(s.users, 'Registered Eggos') + row(Nests.list.length, 'Nests to play');
    }).catch(function () {});
  }

  /* live showcase: Yolkton Town with dancing Eggos and an orbiting camera */
  function showcase(cat) {
    var cv = $('showcase'), eng = SE.create(cv, { lowPower: true }), n = Nests.byId('egg-town'), w = n.build();
    eng.setStatic(w.boxes); eng.setSky(n.sky);
    var crowd = [];
    for (var i = 0; i < 7; i++) {
      var cols = ['#c4281c', '#0d69ac', '#f5cd30', '#4b974b', '#8b6fc9', '#f5a623', '#1fa39a', '#ff7fb0'];
      var hats = ['hat_party', 'hat_tophat', 'hat_chick', 'hat_straw', 'hat_propeller', 'hat_wizard', 'hat_phones'];
      var shells = ['shell_plain', 'shell_speckled', 'shell_polka', 'shell_striped', 'shell_sunrise', 'shell_dino', 'shell_crack'];
      var a = i / 7 * Math.PI * 2;
      crowd.push({ av: { colors: { shell: '#f2f0e6', torso: cols[i], larm: '#f7e0b5', rarm: '#f7e0b5', lleg: cols[(i + 3) % 8], rleg: cols[(i + 3) % 8] }, hat: hats[i], shell: shells[i], face: ['face_smile', 'face_grin', 'face_cool'][i % 3], back: i % 3 === 0 ? 'back_cape' : null },
        p: [Math.cos(a) * 9, .3, 8 + Math.sin(a) * 9], yaw: -a - Math.PI / 2, emote: ['dance', 'cheer', 'wave'][i % 3] });
    }
    var vis = true, t0 = performance.now(), last = t0;
    if (window.IntersectionObserver) new IntersectionObserver(function (e) { vis = e[0].isIntersecting; }).observe(cv);
    function size() { var r = cv.getBoundingClientRect(), d = Math.min(1.5, window.devicePixelRatio || 1); eng.resize(Math.round(r.width * d), Math.round(r.height * d)); }
    addEventListener('resize', size); size();
    function frame(now) {
      requestAnimationFrame(frame);
      if (!vis || document.hidden || now - last < 30) return; last = now;
      var t = (now - t0) / 1000, list = [];
      crowd.forEach(function (c) { list.push.apply(list, Eggo.build(c.av, cat, { p: c.p, yaw: c.yaw, t: t + c.p[0], emote: c.emote })); list.push({ mesh: 'disc', m: M.chain(M.T(c.p[0], .35, c.p[2]), M.S(3, 1, 2.3)), c: [0, 0, 0], alpha: .25 }); });
      var a = t * .15;
      eng.render({ eye: [Math.sin(a) * 34, 13 + Math.sin(t * .2) * 3, 8 + Math.cos(a) * 34], target: [0, 4, 8], fov: .9 }, list, t);
      var s = Math.floor(t); $('showT').textContent = Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); $('showBar').style.width = (t % 60) / 60 * 100 + '%';
    }
    requestAnimationFrame(frame);
  }

  Store.catalog().then(function (cat) {
    loginBox(cat); stats(cat);
    try { showcase(cat); } catch (e) { console.warn(e); }
    setTimeout(function () { featured(cat); }, 50);
    Store.onChange(function () { loginBox(cat); });
  });
})();
