(function () {
  'use strict';
  var CFG = window.EGG_CONFIG || {}, $ = function (id) { return document.getElementById(id); };
  var b = $('instA');
  b.onclick = function () { if (window.EggPWA && window.EggPWA.canInstall()) window.EggPWA.install(); else $('andSteps').hidden = false; };
  if (window.EggSite && window.EggSite.standalone) { b.textContent = 'Installed ✓'; b.disabled = true; }
})();
