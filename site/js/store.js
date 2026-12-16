/* Eggverse profile store: local first, synced with the game server when one is configured. */
(function (G) {
  'use strict';
  var KEY = 'eggverse_profile_v2';
  var CFG = G.EGG_CONFIG || {};
  var DEFAULT_COLORS = { shell: '#f2f0e6', torso: '#1fa39a', larm: '#f7e0b5', rarm: '#f7e0b5', lleg: '#2c3e74', rleg: '#2c3e74' };
  var catalog = null, catalogPromise = null, listeners = [];

  function guestName() { var n = 5 + Math.floor(Math.random() * 3), s = String(1 + Math.floor(Math.random() * 9)); while (s.length < n) s += Math.floor(Math.random() * 10); return 'guest_' + s; }
  function fresh() {
    return { v: 2, name: guestName(), guest: true, crumbs: 250, owned: ['shell_plain', 'face_smile'],
      avatar: { colors: Object.assign({}, DEFAULT_COLORS), hat: null, shell: 'shell_plain', face: 'face_smile', back: null },
      visits: {}, wins: {}, best: {}, joined: Date.now(), token: null, place: null };
  }
  var profile;
  try { profile = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { profile = null; }
  if (!profile || profile.v !== 2) profile = fresh();
  profile.avatar.colors = Object.assign({}, DEFAULT_COLORS, profile.avatar.colors);

  function save() { try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch (e) {} listeners.forEach(function (f) { try { f(profile); } catch (e) {} }); }

  function api(path, body) {
    if (!CFG.server) return Promise.reject(new Error('offline'));
    return fetch(CFG.server.replace(/\/$/, '') + '/api' + path, {
      method: body ? 'POST' : 'GET',
      headers: Object.assign({ 'Content-Type': 'application/json' }, profile.token ? { Authorization: 'Bearer ' + profile.token } : {}),
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; }); });
  }
  function adopt(p) { // server profile -> local
    if (!p) return;
    profile.name = p.name; profile.guest = !!p.guest; profile.crumbs = p.crumbs; profile.owned = p.owned;
    if (p.avatar) { profile.avatar = p.avatar; profile.avatar.colors = Object.assign({}, DEFAULT_COLORS, p.avatar.colors); }
    save();
  }

  var Store = {
    get: function () { return profile; },
    online: function () { return !!CFG.server; },
    loggedIn: function () { return !!profile.token && !profile.guest; },
    onChange: function (f) { listeners.push(f); },
    save: save,
    catalog: function () {
      if (catalog) return Promise.resolve(catalog);
      if (!catalogPromise) catalogPromise = fetch('/data/catalog.json').then(function (r) { return r.json(); }).then(function (j) {
        catalog = { list: j.items, byId: {} }; j.items.forEach(function (it) { catalog.byId[it.id] = it; }); return catalog; });
      return catalogPromise;
    },
    owns: function (id) { return profile.owned.indexOf(id) >= 0; },
    buy: function (item) {
      if (Store.owns(item.id)) return Promise.resolve(profile);
      if (CFG.server && profile.token) return api('/buy', { item: item.id }).then(function (j) { adopt(j.profile); return profile; });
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
    pushAvatar: function () { if (CFG.server && profile.token) api('/avatar', { avatar: profile.avatar }).catch(function () {}); },
    reward: function (amount, reason) { // offline rewards are local; online the server decides
      if (CFG.server && profile.token) return api('/reward', { reason: reason }).then(function (j) { adopt(j.profile); return j.amount; }).catch(function () { return 0; });
      profile.crumbs += amount; save(); return Promise.resolve(amount);
    },
    visit: function (nest) { profile.visits[nest] = (profile.visits[nest] || 0) + 1; save(); },
    rename: function (n) { profile.name = n; save(); },
    register: function (name, pass) { return api('/register', { name: name, password: pass, guestAvatar: profile.avatar }).then(function (j) { profile.token = j.token; adopt(j.profile); return profile; }); },
    login: function (name, pass) { return api('/login', { name: name, password: pass }).then(function (j) { profile.token = j.token; adopt(j.profile); return profile; }); },
    logout: function () { if (profile.token) api('/logout', {}).catch(function () {}); var p = fresh(); p.avatar = profile.avatar; profile = p; save(); },
    refresh: function () { if (!(CFG.server && profile.token)) return Promise.resolve(profile); return api('/me').then(function (j) { adopt(j.profile); return profile; }).catch(function (e) { if (/unauthor/i.test(e.message)) { profile.token = null; profile.guest = true; save(); } return profile; }); },
    api: api,
    DEFAULT_COLORS: DEFAULT_COLORS
  };
  G.EggStore = Store;
})(window);
