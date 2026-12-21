/* The few Shell Engine helpers that nests.js and usernest.js need, for pages that do not load the whole
 * Shell Engine (the Eggverse Player at /client/). */
(function (G) {
  'use strict';
  if (G.ShellEngine) return;
  function hex(h) { h = String(h).replace('#', ''); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255]; }
  function shaped(b) { return !!((b.shape && b.shape !== 'block') || b.r); }
  G.ShellEngine = { lite: true, hex: hex, shaped: shaped, addMesh: function () {}, hasMesh: function () { return false; } };
})(window);
