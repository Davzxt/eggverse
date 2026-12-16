/* Service worker registration and "install app" prompt. */
(function () {
  'use strict';
  var deferred = null;
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); });
  }
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true || /[?&]app=1\b/.test(location.search);
  var inGame = /play\.html/.test(location.pathname);
  function dismissed() { try { return +localStorage.getItem('eggverse_install_no') > Date.now(); } catch (e) { return false; } }
  function snooze() { try { localStorage.setItem('eggverse_install_no', String(Date.now() + 7 * 864e5)); } catch (e) {} }
  function banner(html, onYes) {
    if (inGame || standalone || dismissed() || document.getElementById('install')) return;
    var d = document.createElement('div'); d.id = 'install';
    d.innerHTML = '<span class="ic"></span><div>' + html + '</div>' + (onYes ? '<button class="btn green">Install</button>' : '') + '<button class="btn grey" aria-label="Not now">✕</button>';
    document.body.appendChild(d);
    if (onYes) d.querySelector('.btn.green').onclick = function () { d.remove(); onYes(); };
    d.querySelector('.btn.grey').onclick = function () { d.remove(); snooze(); };
  }
  addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferred = e;
    setTimeout(function () { banner('<b>Get the Eggverse app</b>Full screen, faster to open, works offline.', install); }, 2500);
  });
  function install() { if (!deferred) return; deferred.prompt(); deferred.userChoice.then(function () { deferred = null; }); }
  var iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (iOS && !standalone) setTimeout(function () { banner('<b>Install Eggverse</b>Tap Share <span aria-hidden="true">⎙</span> then "Add to Home Screen".'); }, 3000);
  window.EggPWA = { canInstall: function () { return !!deferred; }, install: install };
})();
