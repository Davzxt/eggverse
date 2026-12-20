/* Web Worker that runs a Nest's Lua scripts. It has no access to the page, cookies or storage. */
self.window = self;
importScripts('/vendor/fengari-web.js', '/js/lua-roblox.js', '/js/lua-core.js');
var vm = null;
self.onmessage = function (e) {
  var m = e.data;
  try {
    if (m.t === 'init') vm = self.EggLuaCore.create(self.fengari, function (ops) { self.postMessage({ t: 'out', ops: ops }); }, { budget: 2000000 });
    if (vm) vm.dispatch(m);
  } catch (err) { self.postMessage({ t: 'out', ops: [{ op: 'error', text: 'Lua runtime: ' + err.message }] }); }
};
