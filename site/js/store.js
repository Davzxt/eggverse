/* Eggverse profile store: local first, synced with the game server when one is configured.
 * Everything in Eggverse is free: Crumbs are earned only by playing. Rare items come from badges,
 * events and Limiteds (a fixed number of copies, each with a serial number). */
(function (G) {
  'use strict';
  var KEY = 'eggverse_profile_v2';
  var CFG = G.EGG_CONFIG || {};
  var DEFAULT_COLORS = { shell: '#f2f0e6', torso: '#1fa39a', larm: '#f7e0b5', rarm: '#f7e0b5', lleg: '#2c3e74', rleg: '#2c3e74' };
  var catalog = null, catalogPromise = null, listeners = [], stock = null;

  function guestName() { var n = 5 + Math.floor(Math.random() * 3), s = String(1 + Math.floor(Math.random() * 9)); while (s.length < n) s += Math.floor(Math.random() * 10); return 'guest_' + s; }
  function fresh() {
    return { v: 2, name: guestName(), guest: true, crumbs: 250, owned: ['shell_plain', 'face_smile'],
      avatar: { colors: Object.assign({}, DEFAULT_COLORS), hat: null, shell: 'shell_plain', face: 'face_smile', back: null },
      visits: {}, wins: {}, best: {}, joined: Date.now(), token: null, place: null,
      role: 'user', badges: {}, stats: {}, serials: {}, streak: null, notices: [], safeChat: false, mutedUntil: 0, friendRequests: 0 };
  }
  var profile;
  try { profile = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { profile = null; }
  if (!profile || profile.v !== 2) profile = fresh();
  var base = fresh();
  for (var k in base) if (profile[k] === undefined) profile[k] = base[k];
  profile.avatar.colors = Object.assign({}, DEFAULT_COLORS, profile.avatar.colors);

  function save() { try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch (e) {} listeners.forEach(function (f) { try { f(profile); } catch (e) {} }); }

  var RELAY = CFG.relay === undefined ? '/gs' : CFG.relay; // same-site path that Vercel forwards to the game server
  function relayOn(v) {
    try {
      if (v === undefined) return !!RELAY && sessionStorage.getItem('egg_relay') === '1';
      if (v) sessionStorage.setItem('egg_relay', '1'); else sessionStorage.removeItem('egg_relay');
    } catch (e) {}
    return !!v;
  }
  var DOWN_MSG = 'Can\'t reach the game server right now. It may be restarting: try again in a minute. You can still play offline.';
  // big bodies (a published game) are gzipped when the browser can: about 10 times smaller
  function packBody(body) {
    var txt = JSON.stringify(body);
    if (txt.length < 200000 || typeof CompressionStream === 'undefined' || typeof Response === 'undefined') return Promise.resolve({ data: txt, z: false });
    try { return new Response(new Blob([txt]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer().then(function (b) { return { data: b, z: true }; }, function () { return { data: txt, z: false }; }); }
    catch (e) { return Promise.resolve({ data: txt, z: false }); }
  }
  function api(path, body, tries) {
    if (!CFG.server) return Promise.reject(new Error('offline'));
    if (body && typeof body === 'object' && !body.__packed) return packBody(body).then(function (pk) { return api(path, { __packed: pk }, tries); });
    tries = tries == null ? (body ? 1 : 2) : tries; // GETs retry twice, POSTs once (only when the request never reached the server)
    var useRelay = relayOn(), pk = body && body.__packed;
    var url = (useRelay ? RELAY : CFG.server.replace(/\/$/, '')) + '/api' + path;
    if (pk && pk.z) url += (url.indexOf('?') < 0 ? '?' : '&') + 'z=1';
    return fetch(url, {
      method: body ? 'POST' : 'GET', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      headers: Object.assign(body ? { 'Content-Type': 'application/json' } : {}, profile.token ? { Authorization: 'Bearer ' + profile.token } : {}),
      body: pk ? pk.data : undefined
    }).then(function (r) {
      return r.json().catch(function () { var e = new Error(r.status >= 500 ? DOWN_MSG : 'HTTP ' + r.status); e.status = r.status; e.down = r.status >= 500; throw e; })
        .then(function (j) { if (!r.ok) { var e = new Error(j.error || ('HTTP ' + r.status)); e.status = r.status; e.data = j; throw e; } serverUp(true); return j; });
    }, function () {
      // this browser can't reach the server directly (old browser, blocker, network): go through the site's own relay
      if (!useRelay && RELAY) { relayOn(true); return api(path, body, tries); }
      if (useRelay) relayOn(false);
      if (tries > 0) return new Promise(function (ok) { setTimeout(ok, 1200); }).then(function () { return api(path, body, tries - 1); });
      serverUp(false); var e = new Error(DOWN_MSG); e.down = true; throw e;
    });
  }
  var upState = null, upListeners = [];
  function serverUp(v) { if (upState === v) return; upState = v; upListeners.forEach(function (f) { try { f(v); } catch (e) {} }); }
  function adopt(p) { // server profile -> local
    if (!p) return;
    ['name', 'crumbs', 'owned', 'role', 'badges', 'stats', 'serials', 'streak', 'notices', 'safeChat', 'mutedUntil', 'friendRequests', 'exec'].forEach(function (k) { if (p[k] !== undefined) profile[k] = p[k]; });
    profile.guest = !!p.guest;
    if (p.avatar) { profile.avatar = p.avatar; profile.avatar.colors = Object.assign({}, DEFAULT_COLORS, p.avatar.colors); }
    save();
  }
  function today(t) { return new Date(t || Date.now()).toISOString().slice(0, 10); }
  function onServer() { return !!(CFG.server && profile.token); }

  // offline badges: the same rules as the server, kept on this device only
  function localBadges() {
    if (!catalog || onServer()) return [];
    var got = [];
    (catalog.badges || []).forEach(function (b) {
      if (profile.badges[b.id] || (profile.stats[b.stat] || 0) < b.n) return;
      profile.badges[b.id] = Date.now(); got.push(b.id);
      if (b.item && profile.owned.indexOf(b.item) < 0) profile.owned.push(b.item);
      profile.notices.push({ id: 'l' + Date.now() + b.id, type: 'badge', text: 'You earned the ' + b.name + ' badge!' + (b.item && catalog.byId[b.item] ? ' You got the ' + catalog.byId[b.item].name + '.' : ''), at: Date.now(), seen: false, badge: b.id });
    });
    if (got.length) save();
    return got;
  }
  function bump(stat, n) { profile.stats[stat] = (profile.stats[stat] || 0) + (n || 1); }

  var Store = {
    get: function () { return profile; },
    online: function () { return !!CFG.server; },
    onServerState: function (f) { upListeners.push(f); if (upState !== null) f(upState); },
    viaRelay: function () { return relayOn(); },
    ping: function () { return api('/status', null, 0).then(function () { return true; }, function () { return false; }); },
    loggedIn: function () { return !!profile.token && !profile.guest; },
    isStaff: function () { return ['mod', 'admin', 'owner'].indexOf(profile.role) >= 0 && Store.loggedIn(); },
    onChange: function (f) { listeners.push(f); },
    save: save,
    today: today,
    catalog: function () {
      if (catalog) return Promise.resolve(catalog);
      if (!catalogPromise) catalogPromise = fetch('/data/catalog.json').then(function (r) { return r.json(); }).then(function (j) {
        catalog = { list: j.items, byId: {}, badges: j.badges || [], badgeById: {}, rarities: j.rarities || [], rarityById: {}, daily: j.daily };
        j.items.forEach(function (it) { catalog.byId[it.id] = it; });
        catalog.badges.forEach(function (b) { catalog.badgeById[b.id] = b; });
        catalog.rarities.forEach(function (r) { catalog.rarityById[r.id] = r; });
        return catalog; });
      return catalogPromise;
    },
    stock: function (force) { // sold counts of Limited items (server only)
      if (!CFG.server) return Promise.resolve(null);
      if (stock && !force) return Promise.resolve(stock);
      return api('/stock').then(function (j) { stock = j.stock; return stock; }).catch(function () { return null; });
    },
    owns: function (id) { return profile.owned.indexOf(id) >= 0; },
    // why an item can't be bought right now (null = it can)
    saleBlock: function (item) {
      if (item.earn) { var b = catalog && catalog.badgeById[item.earn]; return 'Earn it with the ' + (b ? b.name : item.earn) + ' badge'; }
      if (item.event) { var d = today(); if (d < item.event.from) return 'Comes out on ' + item.event.from; if (d > item.event.to) return 'The ' + item.event.name + ' event is over'; }
      if (item.limited) {
        if (!onServer()) return CFG.server ? 'Log in to buy Limited items' : 'Limited items need the online server';
        if (stock && stock[item.id] && stock[item.id].sold >= stock[item.id].stock) return 'Sold out';
      }
      return null;
    },
    buy: function (item) {
      if (Store.owns(item.id)) return Promise.resolve(profile);
      var why = Store.saleBlock(item); if (why) return Promise.reject(new Error(why));
      if (onServer()) return api('/buy', { item: item.id }).then(function (j) { adopt(j.profile); if (item.limited) Store.stock(true); return profile; });
      if (profile.crumbs < item.price) return Promise.reject(new Error('Not enough Crumbs'));
      profile.crumbs -= item.price; profile.owned.push(item.id); save(); return Promise.resolve(profile);
    },
    equip: function (item) {
      var a = profile.avatar;
      if (item.type === 'hat') a.hat = a.hat === item.id ? null : item.id;
      else if (item.type === 'back') a.back = a.back === item.id ? null : item.id;
      else a[item.type] = item.id;
      save(); Store.pushAvatar();
    },
    setColor: function (part, hexc) { profile.avatar.colors[part] = hexc; save(); },
    pushAvatar: function () { if (onServer()) api('/avatar', { avatar: profile.avatar }).catch(function () {}); },
    reward: function (amount, reason) { // offline rewards are local; online the server decides
      if (onServer()) return api('/reward', { reason: reason }).then(function (j) { adopt(j.profile); return j.amount; }).catch(function () { return 0; });
      profile.crumbs += amount;
      if (/^egg:/.test(reason)) {
        var h = profile.hunt && Date.now() - profile.hunt.start < 200e3 ? profile.hunt : { start: Date.now(), n: 0 };
        h.n++; profile.hunt = h; bump('eggs'); if (h.n === 30) bump('fullhunt');
      } else bump(reason);
      save(); return Store.catalog().then(function () { localBadges(); return amount; });
    },
    played: function () { if (!onServer()) { bump('plays'); save(); Store.catalog().then(localBadges); } },
    daily: function () { // claim today's reward (streak)
      if (onServer()) return api('/daily', {}).then(function (j) { adopt(j.profile); return j; });
      return Store.catalog().then(function (c) {
        var d = today(), last = profile.streak && profile.streak.day;
        if (last === d) return { amount: 0 };
        var count = last === today(Date.now() - 864e5) ? profile.streak.count + 1 : 1;
        profile.streak = { day: d, count: count, best: Math.max(count, (profile.streak && profile.streak.best) || 0) };
        var D = c.daily || { base: 20, perDay: 10, maxDays: 7 }, amount = D.base + D.perDay * (Math.min(count, D.maxDays) - 1);
        profile.crumbs += amount; profile.stats.streak = Math.max(profile.stats.streak || 0, count); save();
        return { amount: amount, streak: count, badges: localBadges() };
      });
    },
    seenNotices: function () { profile.notices.forEach(function (n) { n.seen = true; }); save(); if (onServer()) api('/notices/seen', {}).catch(function () {}); },
    setSafeChat: function (on) { profile.safeChat = !!on; save(); if (onServer()) return api('/settings', { safeChat: !!on }).then(function (j) { adopt(j.profile); }); return Promise.resolve(); },
    visit: function (nest) { profile.visits[nest] = (profile.visits[nest] || 0) + 1; save(); },
    rename: function (n) { profile.name = n; save(); },
    register: function (name, pass, safeChat) { return api('/register', { name: name, password: pass, guestAvatar: profile.avatar, safeChat: !!safeChat }).then(function (j) { profile.token = j.token; adopt(j.profile); return profile; }); },
    login: function (name, pass) { return api('/login', { name: name, password: pass }).then(function (j) { profile.token = j.token; adopt(j.profile); return profile; }); },
    logout: function (all) { if (profile.token) api(all ? '/logout-all' : '/logout', {}).catch(function () {}); var p = fresh(); p.avatar = profile.avatar; profile = p; save(); },
    changePassword: function (old, pw) { return api('/password', { old: old, password: pw }).then(function (j) { profile.token = j.token; adopt(j.profile); }); },
    refresh: function () {
      if (!onServer()) return Promise.resolve(profile);
      return api('/me').then(function (j) { adopt(j.profile); return profile; }).catch(function (e) {
        if (e.status === 401 || e.status === 403) { if (e.data && e.data.ban) profile.ban = e.data.ban; profile.token = null; profile.guest = true; save(); }
        return profile;
      });
    },
    // social (server only)
    friends: function () { return api('/friends'); },
    user: function (name) { return api('/user?name=' + encodeURIComponent(name)); },
    friend: function (name) { return api('/friend', { name: name }); },
    unfriend: function (name) { return api('/unfriend', { name: name }); },
    decline: function (name) { return api('/friend/decline', { name: name }); },
    block: function (name) { return api('/block', { name: name }); },
    unblock: function (name) { return api('/unblock', { name: name }); },
    report: function (o) { return api('/report', o); },
    api: api,
    DEFAULT_COLORS: DEFAULT_COLORS
  };
  G.EggStore = Store;
})(window);
