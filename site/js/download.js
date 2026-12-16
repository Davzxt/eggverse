(function () {
  'use strict';
  var CFG = window.EGG_CONFIG || {}, $ = function (id) { return document.getElementById(id); };
  var ua = navigator.userAgent, os = /Windows/i.test(ua) ? 'win' : /Mac OS X/i.test(ua) && !/iPhone|iPad/i.test(ua) ? 'mac' : /Linux/i.test(ua) && !/Android/i.test(ua) ? 'linux' : '';
  var rel = CFG.releases;
  var D = [['win', '🪟', 'Windows', 'Installer for Windows 10 and 11 (.msi / .exe)'], ['mac', '🍏', 'macOS', 'Disk image for Intel and Apple Silicon Macs (.dmg)'], ['linux', '🐧', 'Linux', 'AppImage and .deb packages']];
  $('desk').innerHTML = D.map(function (d) {
    return '<div class="dlc"' + (d[0] === os ? ' style="border:2px solid #3fb52f"' : '') + '><div class="os">' + d[1] + '</div><h3>' + d[2] + (d[0] === os ? ' <span class="tagf">YOUR PC</span>' : '') + '</h3><p>' + d[3] + '</p>' +
      (rel ? '<a class="btn green big" href="' + rel + '" rel="noopener">Download for ' + d[2] + '</a>' : '<button class="btn grey big" disabled>Coming soon</button>') + '</div>';
  }).join('');
  $('deskNote').textContent = rel ? 'Downloads are hosted on GitHub Releases. Pick the file for your system (.msi/.exe for Windows, .dmg for macOS, .AppImage/.deb for Linux).' :
    'The desktop client is being packaged. Until then, you can install Eggverse as an app right from Chrome or Edge: open the browser menu and choose "Install Eggverse".';
  var b = $('instA');
  b.onclick = function () { if (window.EggPWA && window.EggPWA.canInstall()) window.EggPWA.install(); else $('andSteps').hidden = false; };
  if (window.EggSite && window.EggSite.standalone) { b.textContent = 'Installed ✓'; b.disabled = true; }
})();
