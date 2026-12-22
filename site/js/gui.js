/* Screen GUIs of a game (and BillboardGuis), as page elements over the game. js/guilayout.js works out every place in
 * pixels; here each object is one element, all side by side in drawing order, so ZIndex works across the whole GUI.
 * The Lua side (js/lua-roblox.js) sends the objects; clicks and typing go back to it. Text is never read as HTML. */
(function (G) {
  'use strict';
  var L = G.EggGuiLayout, val = L.val, rgba = L.rgba;
  function create(root, opt) {
    var els = {}, nodes = [], byId = {}, drawn = {}, scrolls = {}, sizeT = null, last = '', pics = {};
    function send(m) { if (opt.onEvent) opt.onEvent(m); }
    function W() { return opt.size ? opt.size()[0] : root.clientWidth || innerWidth; } function H() { return opt.size ? opt.size()[1] : root.clientHeight || innerHeight; }
    function screen() { send({ ev: 'screen', w: W(), h: H() }); }
    if (!opt.size) addEventListener('resize', function () { clearTimeout(sizeT); sizeT = setTimeout(function () { screen(); draw(); }, 100); });
    screen(); if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', function () { draw(); });
    function make(n) {
      var el, id = n.id;
      if (n.c === 'TextBox') {
        el = document.createElement(n.v.MultiLine ? 'textarea' : 'input'); if (!n.v.MultiLine) el.type = 'text'; el.maxLength = 2000; el.autocomplete = 'off'; el.spellcheck = false;
        el.addEventListener('focus', function () { var q = byId[id]; if (q && q.v.ClearTextOnFocus !== false) el.value = ''; send({ ev: 'focus', id: id }); });
        el.addEventListener('input', function () { send({ ev: 'text', id: id, text: el.value }); });
        el.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter' && el.tagName === 'INPUT') { el._enter = true; el.blur(); } else if (e.key === 'Escape') el.blur(); });
        el.addEventListener('blur', function () { send({ ev: 'blur', id: id, text: el.value, enter: !!el._enter }); el._enter = false; });
      } else if (/Button$/.test(n.c)) {
        el = document.createElement('button'); el.type = 'button';
        el.addEventListener('pointerdown', function (e) { if (e.button !== 0) return; el._pressed = e.pointerId; send({ ev: 'down', id: id }); });
        var release = function (e) { if (el._pressed !== e.pointerId) return; el._pressed = null; send({ ev: 'up', id: id }); };
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (k) { el.addEventListener(k, release); });
        el.addEventListener('click', function (e) { e.stopPropagation(); if (moved) return; send({ ev: 'click', id: id, keyboard: e.detail === 0 }); });
        el.addEventListener('contextmenu', function (e) { e.preventDefault(); send({ ev: 'rclick', id: id }); });
      } else el = document.createElement('div');
      el.addEventListener('pointerenter', function () { send({ ev: 'enter', id: id }); }); el.addEventListener('pointerleave', function () { send({ ev: 'leave', id: id }); });
      el.className = 'g-' + n.c; el._id = id; return el;
    }
    /* ---- scrolling: the wheel or a finger moves the canvas of the ScrollingFrame under it ---- */
    var drag = null, moved = false;
    function scrollAt(x, y) { var r = root.getBoundingClientRect(), best = null; Object.keys(drawn).forEach(function (id) { var o = drawn[id]; if (!o.scroll || (!o.scroll.mx && !o.scroll.my) || o.n.v.ScrollingEnabled === false) return; var a = x - r.left, b = y - r.top; if (a >= o.x && a <= o.x + o.w && b >= o.y && b <= o.y + o.h && (!best || o.i > best.i)) best = o; }); return best; }
    function scroll(o, dx, dy) { var s = o.scroll, x = Math.max(0, Math.min(s.mx, s.x + dx)), y = Math.max(0, Math.min(s.my, s.y + dy)); if (x === s.x && y === s.y) return false; scrolls[o.n.id] = [x, y]; draw(); send({ ev: 'scroll', id: o.n.id, x: x, y: y }); return true; }
    root.addEventListener('wheel', function (e) { var o = scrollAt(e.clientX, e.clientY); if (!o) return; var k = e.deltaMode ? 30 : 1, side = !o.scroll.my; if (scroll(o, (side ? e.deltaY + e.deltaX : e.deltaX) * k, side ? 0 : e.deltaY * k)) { e.preventDefault(); e.stopPropagation(); } }, { passive: false });
    root.addEventListener('pointerdown', function (e) { moved = false; if (e.pointerType !== 'touch') return; var o = scrollAt(e.clientX, e.clientY); if (o) drag = { id: o.n.id, x: e.clientX, y: e.clientY, p: e.pointerId }; });
    addEventListener('pointermove', function (e) { if (!drag || e.pointerId !== drag.p) return; var dx = drag.x - e.clientX, dy = drag.y - e.clientY; if (!moved && Math.hypot(dx, dy) < 8) return; moved = true; drag.x = e.clientX; drag.y = e.clientY; if (drawn[drag.id]) scroll(drawn[drag.id], dx, dy); });
    addEventListener('pointerup', function (e) { if (drag && e.pointerId === drag.p) drag = null; }); addEventListener('pointercancel', function () { drag = null; });
    /* ---- drawing ---- */
    var STYLE = { RobloxRound: ['#3c3c3c', '#fff'], RobloxSquare: ['#5a5a5a', '#fff'], RobloxGreen: ['#3f8f3f', '#fff'], RobloxBlue: ['#2f6fb0', '#fff'], RobloxRoundButton: ['#d6d6d6', '#222'], RobloxRoundDefaultButton: ['#2f86d6', '#fff'], RobloxRoundDropdownButton: ['#e4e4e4', '#222'], RobloxButton: ['#8d8d8d', '#fff'], RobloxButtonDefault: ['#3a78c2', '#fff'], ChatGreen: ['#2f7f3f', '#fff'], ChatBlue: ['#2f5f9f', '#fff'], ChatRed: ['#9f2f2f', '#fff'], DropShadow: ['#2b2b2b', '#fff'] };
    function gradient(u, a) { var c = u.v.Color, t = u.v.Transparency, k = [], i; if (typeof c === 'string') c = [0, c]; c = c || [0, '#ffffff']; function al(x) { if (!t || !t.length) return 1; for (var j = 2; j < t.length; j += 2) if (x <= t[j]) { var f = (x - t[j - 2]) / Math.max(1e-6, t[j] - t[j - 2]); return 1 - (t[j - 1] + (t[j + 1] - t[j - 1]) * f); } return 1 - t[t.length - 1]; } for (i = 0; i < c.length; i += 2) k.push(rgba(c[i + 1], a * al(c[i])) + ' ' + (c[i] * 100).toFixed(1) + '%'); if (k.length < 2) k.push(k[0]); return 'linear-gradient(' + (90 + (+u.v.Rotation || 0)) + 'deg,' + k.join(',') + ')'; }
    function mix(a, b) { var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), f = function (s) { return Math.round((x >> s & 255) * (y >> s & 255) / 255); }; return '#' + ((1 << 24) | f(16) << 16 | f(8) << 8 | f(0)).toString(16).slice(1); }
    function rich(el, t) { // <b> <i> <u> <s> <font color size> <br/> <uppercase>, everything else is plain text
      var stack = [el], re = /<(\/?)([a-z]+)((?:\s+[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|&(lt|gt|amp|quot|apos);|[^<&]+|[<&]/gi, m; el.textContent = '';
      while ((m = re.exec(t))) {
        var top = stack[stack.length - 1]; if (m[5]) { top.appendChild(document.createTextNode({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[m[5].toLowerCase()])); continue; } if (!m[2]) { top.appendChild(document.createTextNode(m[0])); continue; }
        var g = m[2].toLowerCase(); if (g === 'br') { top.appendChild(document.createTextNode('\n')); continue; } if (m[1]) { if (stack.length > 1) stack.pop(); continue; } if (m[4]) continue;
        var s = document.createElement('span'), st = s.style, at = {}; (m[3] || '').replace(/([a-z]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, function (_, k, a, b) { at[k.toLowerCase()] = a !== undefined ? a : b; });
        if (g === 'b') st.fontWeight = 700; else if (g === 'i') st.fontStyle = 'italic'; else if (g === 'u') st.textDecoration = 'underline'; else if (g === 's') st.textDecoration = 'line-through'; else if (g === 'uppercase' || g === 'uc') st.textTransform = 'uppercase'; else if (g === 'font') { if (/^#[0-9a-f]{6}$/i.test(at.color || '')) st.color = at.color; else if (/^rgb\([\d, ]+\)$/i.test(at.color || '')) st.color = at.color; if (+at.size > 0) st.fontSize = Math.min(100, +at.size) + 'px'; if (+at.transparency >= 0) st.opacity = 1 - at.transparency; }
        top.appendChild(s); stack.push(s);
      }
    }
    function image(el, n, o, css) { // an <img> for the plain ways, a canvas for slices, tiles and pieces of a sheet
      var url = n.v.Image && opt.assetUrl ? opt.assetUrl(n.v.Image) : '', how = val(n, 'ScaleType'), rs = n.v.ImageRectSize, tint = val(n, 'ImageColor3'), al = 1 - val(n, 'ImageTransparency'); if (!url || al <= 0) { if (el._pic) { el._pic.remove(); el._pic = null; } return; }
      var simple = (how === 'Stretch' || how === 'Fit' || how === 'Crop') && !(rs && rs[0] && rs[1]) && tint === '#ffffff', kind = simple ? 'IMG' : 'CANVAS';
      if (!el._pic || el._pic.tagName !== kind) { if (el._pic) el._pic.remove(); el._pic = document.createElement(kind); if (simple) { el._pic.alt = ''; el._pic.draggable = false; } el.insertBefore(el._pic, el.firstChild); }
      var p = el._pic; p.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;opacity:' + al + ';border-radius:inherit;object-fit:' + (how === 'Fit' ? 'contain' : how === 'Crop' ? 'cover' : 'fill') + (n.v.ResampleMode === 'Pixelated' ? ';image-rendering:pixelated' : ''); void css;
      if (simple) { if (p.getAttribute('src') !== url) p.src = url; return; }
      var im = pics[url]; if (!im) { im = pics[url] = new Image(); im.crossOrigin = 'anonymous'; im.onload = function () { im.ok = 1; last = ''; draw(); }; im.src = url; } if (!im.ok) return; var key = [url, how, o.w | 0, o.h | 0, tint, rs, n.v.ImageRectOffset, n.v.SliceCenter, n.v.SliceScale, n.v.TileSize].join(); if (p._key === key) return; p._key = key; G.EggGui.picture(p, im, n, o);
    }
    function draw() {
      var w = W(), h = H(), seen = {}, i = 0; if (!nodes.length && !Object.keys(els).length) return; drawn = {};
      var roots = nodes.filter(function (n) { return opt.root ? n.id === opt.root : n.p === 0 && n.c === 'ScreenGui' && n.v.Enabled !== false; }).map(function (n, k) { return [n, k]; }).sort(function (a, b) { return ((a[0].v.DisplayOrder || 0) - (b[0].v.DisplayOrder || 0)) || a[1] - b[1]; });
      nodes.forEach(function (n) { if (scrolls[n.id]) n.v.CanvasPosition = scrolls[n.id]; });
      roots.forEach(function (r) {
        var full = r[0].v.IgnoreGuiInset === true && !opt.size, top = full ? root.getBoundingClientRect().top : 0;
        L.layout(nodes, r[0].id, w, h + top).forEach(function (o) { o.y -= top; if (top) { o.turns = o.turns.map(function (t) { return [t[0], t[1] - top, t[2]]; }); if (o.clip) o.clip = [o.clip[0], o.clip[1] - top, o.clip[2], o.clip[3] - top]; } o.i = ++i; seen[o.n.id] = 1; drawn[o.n.id] = o; paint(o); });
      });
      Object.keys(els).forEach(function (id) { if (!seen[id]) { els[id].remove(); delete els[id]; } });
    }
    function paint(o) {
      var n = o.n, el = els[n.id]; if (!el || el._cls !== n.c || el.parentNode !== root) { if (el) el.remove(); el = els[n.id] = make(n); el._cls = n.c; root.appendChild(el); }
      var v = n.v, bt = val(n, 'BackgroundTransparency'), st = STYLE[v.Style], r = L.radius(o), G1 = o.look.UIGradient, bg = st ? rgba(st[0], .92) : bt >= 1 ? 'transparent' : G1 ? gradient(tinted(G1, val(n, 'BackgroundColor3')), 1 - bt) : rgba(val(n, 'BackgroundColor3'), 1 - bt), b = st ? 0 : val(n, 'BorderSizePixel'), sh = [], S = o.look.UIStroke, text = /^Text/.test(n.c);
      if (b > 0 && bt < 1 && !r) sh.push((v.BorderMode === 'Inset' ? 'inset ' : '') + '0 0 0 ' + Math.min(50, b * (v.BorderMode === 'Middle' ? .5 : 1)) + 'px ' + rgba(val(n, 'BorderColor3'), 1 - bt)); var onText = S && text && v_(S, 'ApplyStrokeMode') !== 'Border'; if (S && !onText) sh.push('0 0 0 ' + Math.min(50, val(S, 'Thickness')) * o.k + 'px ' + rgba(val(S, 'Color'), 1 - val(S, 'Transparency')));
      var css = 'position:absolute;box-sizing:border-box;margin:0;padding:0;border:0;outline:0;left:' + o.x.toFixed(1) + 'px;top:' + o.y.toFixed(1) + 'px;width:' + Math.max(0, o.w).toFixed(1) + 'px;height:' + Math.max(0, o.h).toFixed(1) + 'px;z-index:' + o.i + ';background:' + bg + ';' + (r || st ? 'border-radius:' + (r || 6).toFixed(1) + 'px;' : '') + (sh.length ? 'box-shadow:' + sh.join(',') + ';' : '') + (o.alpha < 1 ? 'opacity:' + o.alpha.toFixed(3) + ';' : '');
      if (o.turns.length) css += 'transform:' + o.turns.map(function (t) { var x = (t[0] - o.x).toFixed(1), y = (t[1] - o.y).toFixed(1); return 'translate(' + x + 'px,' + y + 'px) rotate(' + t[2] + 'deg) translate(' + -x + 'px,' + -y + 'px)'; }).join(' ') + ';transform-origin:0 0;';
      if (o.clip) { var c = o.clip, m = 60, a = [c[1] - o.y, o.x + o.w - c[2], o.y + o.h - c[3], c[0] - o.x].map(function (q) { return Math.max(-m, q); }); if (a.some(function (q) { return q > -m; })) css += 'clip-path:inset(' + a.map(function (q) { return q.toFixed(1) + 'px'; }).join(' ') + ');'; if (c[2] <= c[0] || c[3] <= c[1]) css += 'visibility:hidden;'; }
      css += 'pointer-events:' + (/Button$|^TextBox$|^ScrollingFrame$/.test(n.c) || v.Active ? 'auto' : 'none') + ';' + (/Button$/.test(n.c) ? 'cursor:pointer;' : '');
      if (o.text) {
        var t = o.text, al = (1 - val(n, 'TextTransparency')), col = st && v.TextColor3 === undefined ? st[1] : val(n, 'TextColor3'), ja = { Left: 'flex-start', Right: 'flex-end', Center: 'center', Top: 'flex-start', Bottom: 'flex-end' }, sk = 1 - val(n, 'TextStrokeTransparency'), sc = val(n, 'TextStrokeColor3'), sw = 1; if (onText) { sk = 1 - val(S, 'Transparency'); sc = val(S, 'Color'); sw = Math.min(8, val(S, 'Thickness')); }
        css += 'font:' + L.cssFont(t.font, t.size) + ';line-height:' + t.h.toFixed(2) + 'px;color:' + rgba(col, al) + ';text-align:' + val(n, 'TextXAlignment').toLowerCase() + ';white-space:pre;';
        if (sk > 0) { var q = []; for (var e = 0; e < 8; e++) q.push((Math.cos(e * Math.PI / 4) * sw).toFixed(1) + 'px ' + (Math.sin(e * Math.PI / 4) * sw).toFixed(1) + 'px 0 ' + rgba(sc, sk * al)); css += 'text-shadow:' + q.join(',') + ';'; } else css += 'text-shadow:none;';
        if (n.c === 'TextBox') { css += 'padding:' + [o.inner[1] - o.y, o.x + o.w - o.inner[0] - o.inner[2], 0, o.inner[0] - o.x].map(function (p) { return Math.max(0, p) + 'px'; }).join(' ') + ';resize:none;'; if (document.activeElement !== el && el.value !== String(v.Text || '')) el.value = v.Text || ''; el.placeholder = v.PlaceholderText || ''; }
        else {
          if (!el._txt) { el._txt = document.createElement('span'); el.appendChild(el._txt); }
          var ts = 'position:absolute;left:' + (o.inner[0] - o.x).toFixed(1) + 'px;top:' + (o.inner[1] - o.y).toFixed(1) + 'px;width:' + Math.max(0, o.inner[2]).toFixed(1) + 'px;height:' + Math.max(0, o.inner[3]).toFixed(1) + 'px;display:flex;pointer-events:none;align-items:' + ja[val(n, 'TextYAlignment')] + ';justify-content:' + ja[val(n, 'TextXAlignment')] + ';' + (v.TextTruncate === 'AtEnd' ? 'overflow:hidden;' : ''); if (el._ts !== ts) { el._ts = ts; el._txt.style.cssText = ts; }
          var words = v.RichText ? 'R' + v.Text + t.size : t.lines.join('\n'); if (el._words !== words) { el._words = words; el._txt.textContent = ''; var sp = document.createElement('span'); el._txt.appendChild(sp); if (v.RichText) { sp.style.whiteSpace = v.TextWrapped || v.TextScaled ? 'pre-wrap' : 'pre'; rich(sp, String(v.Text || '')); } else sp.textContent = words; }
        }
      }
      if (el._css !== css) { el._css = css; el.style.cssText = css; }
      if (/^Image/.test(n.c)) image(el, n, o, css);
      if (o.scroll) bar(el, n, o); if (n.c === 'ViewportFrame' && opt.viewport) opt.viewport(el, n, o);
    }
    function v_(n, k) { return n.v[k]; }
    function tinted(u, c) { var k = u.v.Color, l; if (typeof k === 'string') k = [0, k]; if (!k) k = [0, '#ffffff']; l = k.map(function (x, i) { return i % 2 ? mix(x, c) : x; }); return { v: { Color: l, Transparency: u.v.Transparency, Rotation: u.v.Rotation } }; }
    function bar(el, n, o) { var s = o.scroll, k = val(n, 'ScrollBarThickness'); if (!el._bar) { el._bar = document.createElement('i'); el.appendChild(el._bar); } var show = s.my > 0 && k > 0; el._bar.style.cssText = show ? 'position:absolute;right:0;width:' + k + 'px;border-radius:' + k / 2 + 'px;top:' + (s.y / s.ch * o.h) + 'px;height:' + (o.h / s.ch * o.h) + 'px;background:' + rgba(val(n, 'ScrollBarImageColor3'), .7 * (1 - val(n, 'ScrollBarImageTransparency'))) : 'display:none'; }
    function update(list) { nodes = list; byId = {}; list.forEach(function (n) { n.v = n.v && !Array.isArray(n.v) ? n.v : {}; var old = byId[n.id]; void old; byId[n.id] = n; }); Object.keys(scrolls).forEach(function (id) { var n = byId[id]; if (!n) delete scrolls[id]; else if (n.v.CanvasPosition && n.v.CanvasPosition.join() !== (scrolls[id].sent || '')) { if (scrolls[id].from !== n.v.CanvasPosition.join()) { var c = n.v.CanvasPosition.slice(); c.from = c.join(); scrolls[id] = c; } } }); draw(); }
    function focus(id, active, enter) { var el = els[id]; if (!el || el._cls !== 'TextBox') return; if (active) el.focus(); else { el._enter = enter; el.blur(); } }
    return { focus: focus, update: update, screen: screen, draw: draw, clear: function () { update([]); } };
  }
  // an image cut out of a sheet, sliced in nine, tiled or tinted, painted to fill a canvas (or a place of one)
  function picture(cv, im, n, o, place) {
    var c = cv.getContext('2d'), w = Math.max(1, Math.round(o.w)), h = Math.max(1, Math.round(o.h)), v = n.v, how = val(n, 'ScaleType'), off = v.ImageRectOffset || [0, 0], rs = v.ImageRectSize && v.ImageRectSize[0] && v.ImageRectSize[1] ? v.ImageRectSize : [im.naturalWidth - off[0], im.naturalHeight - off[1]], tint = val(n, 'ImageColor3'), t = place ? document.createElement('canvas') : cv; t.width = Math.min(2048, w); t.height = Math.min(2048, h); var x = t.getContext('2d'); if (v.ResampleMode === 'Pixelated') x.imageSmoothingEnabled = false;
    function put(sx, sy, sw, sh, dx, dy, dw, dh) { if (sw > 0 && sh > 0 && dw > 0 && dh > 0) x.drawImage(im, off[0] + sx, off[1] + sy, sw, sh, dx, dy, dw, dh); }
    if (how === 'Slice' && v.SliceCenter) { var s = v.SliceCenter, k = val(n, 'SliceScale'), L0 = s[0], T0 = s[1], R0 = rs[0] - s[2], B0 = rs[1] - s[3], f = Math.min(1, w / Math.max(1, (L0 + R0) * k), h / Math.max(1, (T0 + B0) * k)) * k, X = [0, L0 * f, w - R0 * f, w], Y = [0, T0 * f, h - B0 * f, h], U = [0, s[0], s[2], rs[0]], P = [0, s[1], s[3], rs[1]]; for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) put(U[i], P[j], U[i + 1] - U[i], P[j + 1] - P[j], X[i], Y[j], X[i + 1] - X[i], Y[j + 1] - Y[j]); }
    else if (how === 'Tile') { var z = v.TileSize || [1, 0, 1, 0], tw = Math.max(4, z[0] * w + z[1]), th = Math.max(4, z[2] * h + z[3]); for (var a = 0; a < w && a < tw * 200; a += tw) for (var b = 0; b < h && b < th * 200; b += th) put(0, 0, rs[0], rs[1], a, b, tw, th); }
    else if (how === 'Fit') { var q = Math.min(w / rs[0], h / rs[1]); put(0, 0, rs[0], rs[1], (w - rs[0] * q) / 2, (h - rs[1] * q) / 2, rs[0] * q, rs[1] * q); } else if (how === 'Crop') { var g = Math.max(w / rs[0], h / rs[1]), cw = w / g, ch = h / g; put((rs[0] - cw) / 2, (rs[1] - ch) / 2, cw, ch, 0, 0, w, h); } else put(0, 0, rs[0], rs[1], 0, 0, w, h);
    if (tint !== '#ffffff') { var m = document.createElement('canvas'); m.width = t.width; m.height = t.height; var y = m.getContext('2d'); y.drawImage(t, 0, 0); y.globalCompositeOperation = 'multiply'; y.fillStyle = tint; y.fillRect(0, 0, m.width, m.height); y.globalCompositeOperation = 'destination-in'; y.drawImage(t, 0, 0); x.clearRect(0, 0, w, h); x.drawImage(m, 0, 0); }
    if (place) c.drawImage(t, o.x, o.y, o.w, o.h);
  }
  G.EggGui = { create: create, picture: picture };
})(window);
