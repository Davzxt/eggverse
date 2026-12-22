/* Web Worker that runs a Nest's Lua scripts. It has no access to the page, cookies or storage.
 * Lua is WebAssembly (vendor/wasmoon.js); a browser that can't run it gets the slower one written in JavaScript. */
self.window = self;
importScripts('/js/lua-roblox.js', '/js/lua-sync.js', '/js/lua-core.js');
var vm = null, phys = null, beat = null, waiting = null, engine = false;
// the physics listens to what the scripts change; its own messages stay here
function give(ops) {
  if (phys) { phys.ops(ops); if (phys.note) { ops.push({ op: 'error', text: phys.note }); phys.note = null; } ops = ops.filter(function (o) { if (o && o.op === 'path') { setTimeout(function () { var r = phys.path(o.a, o.b, o.o); vm.dispatch({ t: 'path', rid: o.rid, ok: r.ok, pts: r.pts }); }, 0); return false; } return o && o.op !== 'phys'; }); }
  if (ops.length) self.postMessage({ t: 'out', ops: ops });
  if (phys && phys.wanted() && !engine) { // only where the physics really runs: a guest of a room never loads it
    engine = true; importScripts('/vendor/rapier.js'); self.RAPIER.init().then(function () { phys.engine(self.RAPIER); }).catch(function (e) { self.postMessage({ t: 'out', ops: [{ op: 'error', text: 'The physics did not start: ' + e.message }] }); });
  }
}
function progress(message) { self.postMessage({ t: 'progress', message: message }); }
function machine() {
  function slow() { importScripts('/vendor/fengari-web.js'); return self.EggLuaCore.create(self.fengari, give, { budget: 40000000, progress: progress }); }
  if (typeof WebAssembly !== 'object') return Promise.resolve(slow());
  return Promise.resolve().then(function () { importScripts('/vendor/wasmoon.js'); return self.wasmoon.LuaWasm.initialize('/vendor/wasmoon.wasm'); })
    .then(function (w) { return self.EggLuaCore.createWasm(w, give, { progress: progress }); }).catch(function (e) { if (self.console) console.warn('Lua in WebAssembly did not start, using the slower one: ' + e.message); return slow(); });
}
function handle(m) {
  var error;
  try {
    if (vm) error = vm.dispatch(m);
    if (vm && phys && m.t === 'tick') { var r = phys.step(m.dt, m.players); if (r) { r.t = 'phys'; vm.dispatch(r); } }
  } catch (err) { error = 'Lua runtime: ' + err.message; self.postMessage({ t: 'out', ops: [{ op: 'error', text: error }] }); }
  // FIFO ensures the page applies the initial world and GUI updates before allowing play.
  if (m.t === 'init') self.postMessage({ t: 'initialized', error: error || null });
  if (m.t === 'tick') self.postMessage({ t: 'tock' }); // the page sends the next tick only after this one
}
self.onmessage = function (e) {
  var m = e.data;
  // a hidden page's own clock almost stops: this one keeps a shared game going
  if (m.t === 'beat') { clearInterval(beat); beat = m.on ? setInterval(function () { self.postMessage({ t: 'beat' }); }, 50) : null; return; }
  if (waiting) { waiting.push(m); return; }
  if (m.t !== 'init') return handle(m);
  waiting = []; progress('Preparing script engine…');
  machine().then(function (v) {
    vm = v;
    if (m.sync) { importScripts('/js/physics.js'); phys = self.EggPhysics.create(null); phys.init(m.parts || []); if (m.ground) { importScripts('/js/terrain.js'); phys.ground(self.EggTerrain.ground(m.ground)); m.ground = null; } }
    handle(m); var l = waiting; waiting = null; l.forEach(handle);
  }).catch(function (err) { self.postMessage({ t: 'initialized', error: 'Lua runtime: ' + err.message }); });
};
