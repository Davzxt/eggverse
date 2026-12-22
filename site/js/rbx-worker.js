/* One local binary place per worker. No script execution or network asset requests. */
importScripts('/vendor/fzstd.js', '/js/terrain.js', '/js/csg.js', '/js/rbx-import.js');
self.onmessage = function (event) {
  try { self.postMessage(self.EggRbx.convert(event.data.buffer, event.data.name)); }
  catch (error) { self.postMessage({ error: error.message || 'Invalid place file' }); }
};
