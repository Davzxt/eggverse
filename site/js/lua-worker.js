/* Web Worker that runs a Nest's Lua scripts. It has no access to the page, cookies or storage. */
self.window = self;
importScripts('/vendor/fengari-web.js', '/js/lua-roblox.js', '/js/lua-sync.js', '/js/lua-core.js');
var vm = null, phys = null, beat = null;
// the physics listens to what the scripts change; its own messages stay here
function give(ops) {
  if (phys) { phys.ops(ops); if (phys.note) { ops.push({ op: 'error', text: phys.note }); phys.note = null; } ops = ops.filter(function (o) { return o && o.op !== 'phys'; }); }
  if (ops.length) self.postMessage({ t: 'out', ops: ops });
}

self.onmessage = function (e) {
  var m = e.data;
  function progress(message) { self.postMessage({ t: 'progress', message: message }); }
  var error;
  // a hidden page's own clock almost stops: this one keeps a shared game going
  if (m.t === 'beat') { clearInterval(beat); beat = m.on ? setInterval(function () { self.postMessage({ t: 'beat' }); }, 50) : null; return; }
  try {
    if (m.t === 'init') {
      if (m.sync) { importScripts('/vendor/cannon-es.js', '/js/physics.js'); phys = self.EggPhysics.create(self.CANNON); phys.init(m.parts || []); }
      progress('Preparing script engine…');
      vm = self.EggLuaCore.create(self.fengari, give, { budget: 2000000, progress: progress });
    }
    if (vm) error = vm.dispatch(m);
    if (vm && phys && m.t === 'tick') { var r = phys.step(m.dt, m.players); if (r) { r.t = 'phys'; vm.dispatch(r); } }
  } catch (err) {
    error = 'Lua runtime: ' + err.message;
    self.postMessage({ t: 'out', ops: [{ op: 'error', text: error }] });
  }
  // FIFO ensures the page applies the initial world and GUI updates before allowing play.
  if (m.t === 'init') self.postMessage({ t: 'initialized', error: error || null });
};
