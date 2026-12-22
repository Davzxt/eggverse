/* Screen GUIs made by a game's scripts (ScreenGui, Frame, TextLabel, TextButton, TextBox, ImageLabel, ImageButton,
 * ScrollingFrame, with UICorner, UIStroke, UIListLayout and UIPadding), drawn as page elements over the game.
 * The Lua side (js/lua-roblox.js) sends the whole tree of the player's PlayerGui when something changes;
 * clicks and typing go back to the scripts. Text is always set as text, never as HTML. */
(function (G) {
  'use strict';
  function create(root, opt) {
    var els = {}, nodes = {}, sizeT = null;
    function send(m) { if (opt.onEvent) opt.onEvent(m); }
    function screen() { send({ ev: 'screen', w: root.clientWidth || innerWidth, h: root.clientHeight || innerHeight }); }
    addEventListener('resize', function () { clearTimeout(sizeT); sizeT = setTimeout(function () { screen(); fit(); }, 150); });
    screen();
    function col(h, a) { if (!h || !/^#[0-9a-f]{6}$/i.test(h)) return ''; if (a == null || a >= 1) return h; var n = parseInt(h.slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + Math.max(0, a).toFixed(3) + ')'; }
    function len(sc, off) { sc = +sc || 0; off = +off || 0; return sc ? 'calc(' + (sc * 100).toFixed(3) + '% + ' + off + 'px)' : off + 'px'; }
    function make(n) {
      var el;
      if (n.c === 'TextBox') {
        el = document.createElement('input'); el.type = 'text'; el.maxLength = 2000; el.autocomplete = 'off'; el.spellcheck = false;
        el.addEventListener('focus', function () { if (nodes[n.id] && nodes[n.id].clr) el.value = ''; send({ ev: 'focus', id: n.id }); });
        el.addEventListener('input', function () { send({ ev: 'text', id: n.id, text: el.value }); });
        el.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { el._enter = true; el.blur(); } else if (e.key === 'Escape') el.blur(); });
        el.addEventListener('blur', function () { send({ ev: 'blur', id: n.id, text: el.value, enter: !!el._enter }); el._enter = false; });
      } else if (n.c === 'TextButton' || n.c === 'ImageButton') {
        el = document.createElement('button'); el.type = 'button';
        el.addEventListener('pointerdown', function (e) {
          if (e.button !== 0) return;
          el._pressed = e.pointerId;
          send({ev:'down', id:n.id});
        });
        function release(e) {
          if (el._pressed !== e.pointerId) return;
          el._pressed = null;
          send({ev:'up', id:n.id});
        }
        el.addEventListener('pointerup', release);
        el.addEventListener('pointercancel', release);
        el.addEventListener('pointerleave', release);
        el.addEventListener('click', function (e) { e.stopPropagation(); send({ ev: 'click', id: n.id, keyboard: e.detail === 0 }); });
        el.addEventListener('contextmenu', function (e) { e.preventDefault(); send({ ev: 'rclick', id: n.id }); });
      } else el = document.createElement('div');
      if (n.c !== 'ScreenGui') {
        el.addEventListener('pointerenter', function () { send({ ev: 'enter', id: n.id }); });
        el.addEventListener('pointerleave', function () { send({ ev: 'leave', id: n.id }); });
      }
      el.className = 'g-' + n.c;
      if (n.c === 'ImageLabel' || n.c === 'ImageButton') { var im = document.createElement('img'); im.alt = ''; im.draggable = false; el.appendChild(im); el._img = im; }
      if (n.c === 'TextLabel' || n.c === 'TextButton') { var sp = document.createElement('span'); el.appendChild(sp); el._txt = sp; }
      return el;
    }
    function style(el, n, kids) {
      var s = el.style;
      if (n.c === 'ScreenGui') { s.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:' + (10 + (n.z | 0)); el.hidden = !n.vis; return; }
      var list = kids.filter(function (k) { return k.c === 'UIListLayout'; })[0], corner = kids.filter(function (k) { return k.c === 'UICorner'; })[0],
        stroke = kids.filter(function (k) { return k.c === 'UIStroke'; })[0], pad = kids.filter(function (k) { return k.c === 'UIPadding'; })[0];
      var p = n.pos || [0, 0, 0, 0], z = n.size || [0, 100, 0, 100], an = n.an || [0, 0];
      var grid = kids.find(function (k) { return k.c === 'UIGridLayout'; });
      var scale = kids.find(function (k) { return k.c === 'UIScale'; });
      var aspect = kids.find(function (k) { return k.c === 'UIAspectRatioConstraint'; });
      var inList = el.parentNode && el.parentNode._list;
      if (el.parentNode._grid) z = [1,0,1,0];
      var css = (inList ? 'position:relative;flex:none;' : 'position:absolute;left:' + len(p[0], p[1]) + ';top:' + len(p[2], p[3]) + ';') +
        'width:' + len(z[0], z[1]) + ';height:' + len(z[2], z[3]) + ';box-sizing:border-box;' +
        'transform:' + (inList ? '' : 'translate(' + (-an[0] * 100) + '%,' + (-an[1] * 100) + '%) ') + 'rotate(' + (+n.rot || 0) + 'deg);' +
        'z-index:' + (n.z | 0) + ';background:' + (n.bgt >= 1 ? 'transparent' : col(n.bg, 1 - (n.bgt || 0))) + ';' +
        (n.bs > 0 && n.bgt < 1 ? 'box-shadow:inset 0 0 0 ' + Math.min(20, n.bs) + 'px ' + col(n.bc || '#1b2a35', 1 - (n.bgt || 0)) + ';' : '') +
        'overflow:' + (n.scroll ? 'auto' : n.clip ? 'hidden' : 'visible') + ';margin:0;border:0;outline:0;padding:0;font:700 14px/1.1 "Arial Black",Arial,sans-serif;color:#1b2a35;' +
        'pointer-events:' + (/Button|TextBox|ScrollingFrame/.test(n.c) ? 'auto' : 'none') + ';';
      if (corner) css += 'border-radius:' + (corner.r && corner.r[0] ? (corner.r[0] * 100) + '%' : ((corner.r ? corner.r[1] : 8) + 'px')) + ';';
      if (stroke) css += 'outline:' + Math.min(20, stroke.th || 1) + 'px solid ' + (col(stroke.sc) || '#000') + ';';
      if (pad) css += 'padding:' + ['pt', 'pr', 'pb', 'pl'].map(function (k) { var u = pad[k] || [0, 0]; return len(u[0], u[1]); }).join(' ') + ';';
      if (inList) css += 'order:' + (n.order | 0) + ';';
      if (list) css += 'display:flex;flex-direction:' + (list.dir === 'Horizontal' ? 'row' : 'column') + ';gap:' + (list.pad ? len(list.pad[0], list.pad[1]) : '0') + ';';
      if (n.text != null) {
        var ja = { Left: 'flex-start', Right: 'flex-end', Center: 'center' };
        css += 'display:flex;align-items:' + (ja[n.ya === 'Top' ? 'Left' : n.ya === 'Bottom' ? 'Right' : 'Center']) + ';justify-content:' + (ja[n.xa] || 'center') + ';text-align:' + (n.xa || 'center').toLowerCase() + ';' +
          'color:' + col(n.tc || '#1b2a35', 1 - (n.tt || 0)) + ';font-size:' + Math.max(6, Math.min(100, +n.ts || 14)) + 'px;white-space:' + (n.wrap || n.tsc ? 'normal' : 'pre') + ';word-break:break-word;';
        if (n.c === 'TextBox') css += 'text-align:' + (n.xa || 'center').toLowerCase() + ';';
      }
      if (n.c === 'TextButton' || n.c === 'ImageButton') css += 'cursor:pointer;';
      if (grid) {
        var cell = grid.cell, gap = grid.gap, vertical = grid.dir === 'Vertical';
        var count = grid.limit > 0 ? Math.max(1, Math.min(1500, grid.limit | 0)) : 'auto-fill';
        var w = len(cell[0], cell[1]), h = len(cell[2], cell[3]);
        css += 'display:grid;align-content:start;justify-content:start;gap:' + len(gap[2],gap[3]) + ' ' + len(gap[0],gap[1]) + ';';
        css += vertical ? 'grid-auto-flow:column;grid-template-rows:repeat(' + count + ',' + h + ');grid-auto-columns:' + w + ';'
                        : 'grid-template-columns:repeat(' + count + ',' + w + ');grid-auto-rows:' + h + ';';
      }
      if (aspect && aspect.ratio > 0) css += 'aspect-ratio:' + (+aspect.ratio) + ';' + (aspect.byHeight ? 'width:auto;' : 'height:auto;');
      if (scale) css += 'scale:' + Math.max(0, Math.min(100, scale.scale)) + ';transform-origin:' + (an[0]*100) + '% ' + (an[1]*100) + '%;';
      if (n.c === 'CanvasGroup') css += 'opacity:' + Math.max(0,1-n.transparency) + ';';
      if (!n.vis) css += 'display:none;';
      s.cssText = css; el.hidden = !n.vis; el._list = !!(list || grid); el._grid = !!grid;
      if (el._txt) el._txt.textContent = n.text || '';
      if (n.c === 'TextBox') { if (document.activeElement !== el) el.value = n.text || ''; el.placeholder = n.ph || ''; }
      if (el._img) { var src = n.img && opt.assetUrl ? opt.assetUrl(n.img) : ''; if (el._img.getAttribute('src') !== src) { if (src) el._img.src = src; else el._img.removeAttribute('src'); } el._img.style.cssText = 'width:100%;height:100%;object-fit:fill;display:' + (src ? 'block' : 'none') + ';opacity:' + (1 - (n.it || 0)) + ';pointer-events:none'; }
      if (n.tsc && n.text != null) el._fit = true; else el._fit = false;
    }
    function fit() { // TextScaled: the biggest text that fits the box
      Object.keys(els).forEach(function (id) {
        var el = els[id]; if (!el._fit || el.hidden) return;
        var h = el.clientHeight, w = el.clientWidth; if (!h || !w) return;
        var t = el._txt || el, n = (nodes[id] && nodes[id].text) || '', size = Math.min(100, h * .8, w / Math.max(1, n.length) * 1.9);
        el.style.fontSize = Math.max(6, Math.floor(size)) + 'px'; void t;
      });
    }
    function update(list) {
      var seen = {}, byParent = {};
      list.forEach(function (n) { seen[n.id] = 1; nodes[n.id] = n; (byParent[n.p] = byParent[n.p] || []).push(n); });
      Object.keys(els).forEach(function (id) { if (!seen[id]) { els[id].remove(); delete els[id]; delete nodes[id]; } });
      function build(pid, parentEl) {
        (byParent[pid] || []).forEach(function (n) {
          if (/^UI/.test(n.c)) return;
          var el = els[n.id]; if (!el || el._cls !== n.c) { if (el) el.remove(); el = els[n.id] = make(n); el._cls = n.c; }
          if (el.parentNode !== parentEl) parentEl.appendChild(el);
          style(el, n, byParent[n.id] || []);
          build(n.id, el);
        });
      }
      build(0, root);
      requestAnimationFrame(fit);
    }
    function focus(id, active, enter) {
      var el = els[id];
      if (!el || el._cls !== 'TextBox') return;
      if (active) el.focus();
      else { el._enter = enter; el.blur(); }
    }
    return { fit: fit, focus: focus, update: update, screen: screen, clear: function () { update([]); } };
  }
  G.EggGui = { create: create };
})(window);
