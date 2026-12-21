/* Service worker registration and "install app" prompt. */
(function () {
  'use strict';
  var deferred = null;
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); });
    // a new version was published: offer a reload so the page doesn't keep running old code
    var hadCtl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadCtl || document.getElementById('upd')) return;
      var d = document.createElement('div'); d.id = 'upd'; d.setAttribute('role', 'status');
      d.style.cssText = 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:9999;background:#1d1d22;color:#fff;border:2px solid #000;padding:8px 12px;font:600 14px sans-serif;display:flex;gap:10px;align-items:center';
      d.innerHTML = '<span>Eggverse was updated.</span><button style="font:inherit;padding:3px 10px;cursor:pointer">Reload</button>';
      d.querySelector('button').onclick = function () { location.reload(); };
      document.body.appendChild(d);
    });
  }
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true || /[?&]app=1\b/.test(location.search);
  var inGame = /play\.html/.test(location.pathname);
  function dismissed() { try { return +localStorage.getItem('eggverse_install_no') > Date.now(); } catch (e) { return false; } }
  function snooze() { try { localStorage.setItem('eggverse_install_no', String(Date.now() + 7 * 864e5)); } catch (e) {} }
  function banner(html, onYes) {
    if (inGame || standalone || dismissed() || document.getElementById('install')) return;
    var d = document.createElement('div'); d.id = 'install';
    d.innerHTML = '<span class="ic"></span><div>' + html + '</div>' + (onYes ? '<button class="btn green">Install</button>' : '') + '<button class="btn grey" aria-label="Not now">×</button>';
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
