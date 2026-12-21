/* Web Worker that runs a Nest's Lua scripts. It has no access to the page, cookies or storage. */
self.window = self;
importScripts('/vendor/fengari-web.js', '/js/lua-roblox.js', '/js/lua-core.js');
var vm = null;
self.onmessage = function (e) {
  var m = e.data;
  function progress(message) { self.postMessage({ t: 'progress', message: message }); }
  var error;
  try {
    if (m.t === 'init') {
      progress('Preparing script engine…');
      vm = self.EggLuaCore.create(self.fengari, function (ops) {
        self.postMessage({ t: 'out', ops: ops });
      }, { budget: 2000000, progress: progress });
    }
    if (vm) error = vm.dispatch(m);
  } catch (err) {
    error = 'Lua runtime: ' + err.message;
    self.postMessage({ t: 'out', ops: [{ op: 'error', text: error }] });
  }
  // FIFO ensures the page applies the initial world and GUI updates before allowing play.
  if (m.t === 'init') self.postMessage({ t: 'initialized', error: error || null });
};
