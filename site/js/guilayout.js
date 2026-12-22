/* Where every object of a Roblox GUI goes and how its text looks, worked out in pixels the way Roblox does it.
 * js/gui.js shows the result as page elements (screen and billboard GUIs), js/gui3.js paints it on parts (SurfaceGui).
 * A node is { id, p: parent id, c: class, n: name, v: { property: value } }: only what differs from the defaults. */
(function (G) {
  'use strict';
  var D = { Size: [0, 100, 0, 100], Position: [0, 0, 0, 0], AnchorPoint: [0, 0], BackgroundColor3: '#a3a2a5', BackgroundTransparency: 0, Visible: true, ZIndex: 1, LayoutOrder: 0, TextColor3: '#1b2a35', TextSize: 14, TextTransparency: 0, TextStrokeTransparency: 1, TextStrokeColor3: '#000000',
    TextXAlignment: 'Center', TextYAlignment: 'Center', BorderSizePixel: 1, BorderColor3: '#1b2a35', Rotation: 0, ImageTransparency: 0, ImageColor3: '#ffffff', ScaleType: 'Stretch', SliceScale: 1, Text: '', Font: 'SourceSans', LineHeight: 1, CanvasSize: [0, 0, 2, 0], CanvasPosition: [0, 0], ScrollBarThickness: 12, ScrollBarImageColor3: '#1b1b1b', ScrollBarImageTransparency: 0,
    CornerRadius: [0, 8], Padding: [0, 0], CellSize: [0, 100, 0, 100], CellPadding: [0, 5, 0, 5], Thickness: 1, Color: '#000000', Transparency: 0, Scale: 1, AspectRatio: 1, AspectType: 'FitWithinMaxSize', DominantAxis: 'Width', FillDirection: null, HorizontalAlignment: 'Left', VerticalAlignment: 'Top', SortOrder: 'LayoutOrder', GroupTransparency: 0, GroupColor3: '#ffffff', AutomaticSize: 'None', SizeConstraint: 'RelativeXY' };
  function val(n, k) { var v = n.v[k]; return v === undefined || v === null ? D[k] : v; }
  /* ---- fonts: the ones with an open licence are in /fonts; the others get the closest one ---- */
  var SANS = '"Source Sans Pro",Arial,sans-serif', MONT = 'Montserrat,"Source Sans Pro",Arial,sans-serif', FONTS = {
    Legacy: ['Arial,Helvetica,sans-serif', 400], Arial: ['Arial,Helvetica,sans-serif', 400], ArialBold: ['Arial,Helvetica,sans-serif', 700], SourceSans: [SANS, 400], SourceSansBold: [SANS, 700], SourceSansLight: [SANS, 400], SourceSansItalic: [SANS, 400, 1], SourceSansSemibold: [SANS, 600],
    Bodoni: ['"Bodoni MT",Didot,Georgia,serif', 400], Garamond: ['Garamond,"EB Garamond",Georgia,serif', 400], Cartoon: ['"Comic Neue","Comic Sans MS",cursive', 700], Code: ['"Roboto Mono",Consolas,monospace', 500], RobotoMono: ['"Roboto Mono",Consolas,monospace', 500], Highway: ['"Titillium Web",' + SANS, 600], SciFi: ['"Titillium Web",' + SANS, 600], Arcade: ['"Press Start 2P",monospace', 400], Fantasy: ['"Luckiest Guy",fantasy', 400], Antique: ['Georgia,"Times New Roman",serif', 400],
    Gotham: [MONT, 500], GothamMedium: [MONT, 500], GothamSemibold: [MONT, 700], GothamBold: [MONT, 700], GothamBlack: [MONT, 900], Bangers: ['Bangers,fantasy', 400], FredokaOne: ['"Fredoka One",fantasy', 400], LuckiestGuy: ['"Luckiest Guy",fantasy', 400], Creepster: ['Bangers,fantasy', 400], PermanentMarker: ['"Comic Neue",cursive', 700], IndieFlower: ['"Comic Neue",cursive', 700], PatrickHand: ['"Comic Neue",cursive', 700], Kalam: ['"Comic Neue",cursive', 700], AmaticSC: ['Oswald,sans-serif', 500],
    Oswald: ['Oswald,' + SANS, 500], Roboto: ['Roboto,Arial,sans-serif', 400], RobotoCondensed: ['Oswald,Roboto,sans-serif', 500], TitilliumWeb: ['"Titillium Web",' + SANS, 600], Jura: ['"Titillium Web",' + SANS, 600], Michroma: [MONT, 700], Nunito: [MONT, 500], Ubuntu: ['Roboto,Arial,sans-serif', 400], JosefinSans: [MONT, 500], BuilderSans: [MONT, 500], BuilderSansMedium: [MONT, 500], BuilderSansBold: [MONT, 700], BuilderSansExtraBold: [MONT, 900], Merriweather: ['Georgia,serif', 400], SpecialElite: ['"Courier New",monospace', 400] };
  var FAMILY = { GothamSSm: 'Gotham', Montserrat: 'Gotham', SourceSansPro: 'SourceSans', ComicNeueAngular: 'Cartoon', Inconsolata: 'Code', HighwayGothic: 'Highway', Zekton: 'SciFi', PressStart2P: 'Arcade', Balthazar: 'Fantasy', RomanAntique: 'Antique', AccanthisADFStd: 'Bodoni', Guru: 'Garamond', LegacyArial: 'Legacy', LegacyArimo: 'Arial', Arimo: 'Arial', BuilderSans: 'BuilderSans' };
  function fontOf(n) { // { f: css family, w: weight, i: italic }
    var ff = n.v.FontFace; if (typeof ff === 'string') { var m = /([A-Za-z0-9 ]+?)(?:\.json)?\|(\d+)\|(i?)$/.exec(ff.replace(/^.*\//, '')); if (m) { var nm = m[1].replace(/ /g, ''), b = FONTS[FAMILY[nm] || nm] || FONTS.SourceSans; return { f: b[0], w: Math.max(100, Math.min(900, +m[2])), i: !!m[3] || !!b[2] }; } }
    var q = FONTS[val(n, 'Font')] || FONTS.SourceSans; return { f: q[0], w: q[1], i: !!q[2] };
  }
  var pen = null; function ctx() { return pen || (pen = document.createElement('canvas').getContext('2d')); }
  function cssFont(o, size) { return (o.i ? 'italic ' : '') + o.w + ' ' + size + 'px ' + o.f; }
  function plain(t) { return t.replace(/<br\s*\/?>/gi, '\n').replace(/<[^<>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'); }
  function lines(text, font, size, width) { // width: null when the text does not wrap
    var c = ctx(), out = []; c.font = cssFont(font, size);
    text.split('\n').forEach(function (para) {
      if (width == null) { out.push(para); return; } var line = '';
      para.split(/(\s+)/).forEach(function (w) { // a word longer than the line is broken too
        if (!w) return; if (c.measureText(line + w).width <= width || (!line && c.measureText(w).width <= width) || /^\s+$/.test(w)) { line += w; return; }
        if (line.trim()) out.push(line.replace(/\s+$/, '')); line = ''; while (c.measureText(w).width > width && w.length > 1) { var k = w.length - 1; while (k > 1 && c.measureText(w.slice(0, k)).width > width) k--; out.push(w.slice(0, k)); w = w.slice(k); } line = w;
      });
      out.push(line.replace(/\s+$/, ''));
    });
    return { l: out, w: out.reduce(function (m, x) { return Math.max(m, c.measureText(x).width); }, 0) };
  }
  function textOf(n, w, h, limit) { // { size, lines, h: height of a line, font }
    var t = String(val(n, 'Text')), font = fontOf(n), lh = 1.15 * val(n, 'LineHeight'); if (n.v.RichText) t = plain(t);
    if (n.c === 'TextBox' && !t) t = String(n.v.PlaceholderText || '');
    if (n.v.MaxVisibleGraphemes >= 0) t = t.slice(0, n.v.MaxVisibleGraphemes);
    function at(s) { var r = lines(t, font, s, n.v.TextScaled || n.v.TextWrapped ? Math.max(1, w) : null); return { size: s, lines: r.l, w: r.w, h: s * lh, font: font }; }
    if (!n.v.TextScaled) return at(Math.max(1, Math.min(100, val(n, 'TextSize')) * (limit.k || 1)));
    var lo = Math.max(1, limit.min || 1), hi = Math.max(lo, Math.min(limit.max || 100, 100, Math.floor(h / lh) || 1)), best = null;
    while (lo <= hi) { var mid = (lo + hi) >> 1, r = at(mid); if (r.lines.length * r.h <= h + .5 && r.w <= w + .5 && !broken(t, r.lines)) { best = r; lo = mid + 1; } else hi = mid - 1; }
    return best || at(Math.max(1, limit.min || 1));
  }
  function broken(t, l) { return l.length > 1 && l.join('').replace(/\s/g, '').length !== 0 && l.some(function (x, i) { return i < l.length - 1 && x && !/\s/.test(x) && t.indexOf(x + l[i + 1]) >= 0; }); } // scaled text shrinks before it splits a word

  /* ---- layout ---- */
  function layout(nodes, root, W, H) { // -> list, back to front: { n, x, y, w, h, clip, turns: [[cx, cy, degrees]], alpha, k, look, text, scroll }
    var by = {}, at = {}, out = [], seq = 0, sibling = false; nodes.forEach(function (n) { (by[n.p] = by[n.p] || []).push(n); at[n.id] = n; }); if (at[root]) sibling = at[root].v.ZIndexBehavior === 'Sibling';
    function looks(id) { var o = {}; (by[id] || []).forEach(function (k) { if (/^UI/.test(k.c) && k.v.Enabled !== false && (k.c !== 'UIStroke' || !o.UIStroke)) o[k.c] = k; }); return o; }
    function sizeOf(n, look, w, h, k) {
      var s = val(n, 'Size'), sc = val(n, 'SizeConstraint'), bw = sc === 'RelativeYY' ? h : w, bh = sc === 'RelativeXX' ? w : h, a = s[0] * bw + s[1] * k, b = s[2] * bh + s[3] * k, U = look.UIScale; if (U) { var u = val(U, 'Scale'); a *= u; b *= u; }
      return limits(look, a, b, w, h, k);
    }
    function limits(look, a, b, w, h, k) {
      var q = look.UISizeConstraint; if (q) { var mn = q.v.MinSize || [0, 0], mx = q.v.MaxSize || [1e9, 1e9]; a = Math.max(mn[0] * k, Math.min(mx[0] * k, a)); b = Math.max(mn[1] * k, Math.min(mx[1] * k, b)); }
      var r = look.UIAspectRatioConstraint; if (r) { var R = Math.max(.001, val(r, 'AspectRatio')); if (val(r, 'AspectType') === 'ScaleWithParentSize') { if (val(r, 'DominantAxis') === 'Height') { b = h; a = b * R; } else { a = w; b = a / R; } } else if (a / Math.max(1e-6, b) > R) a = b * R; else b = a / R; }
      return [a, b];
    }
    function pads(look, w, h, k) { var p = look.UIPadding, f = function (q, s) { var u = p && p.v[q]; return u ? u[0] * s + u[1] * k : 0; }; return [f('PaddingLeft', w), f('PaddingTop', h), f('PaddingRight', w), f('PaddingBottom', h)]; }
    function limitOf(look, k) { var c = look.UITextSizeConstraint; return { k: k, min: c ? (c.v.MinTextSize || 1) : 1, max: c ? (c.v.MaxTextSize || 100) : 100 }; }
    // the size its contents ask for, for AutomaticSize
    function grow(n, look, s, k) {
      var auto = val(n, 'AutomaticSize'); if (auto === 'None') return s; var p = pads(look, s[0], s[1], k), cw = 0, ch = 0;
      if (/^Text/.test(n.c) && !n.v.TextScaled) { var t = textOf(n, /X/.test(auto) ? 1e6 : s[0] - p[0] - p[2], 1e6, limitOf(look, k)); cw = t.w + 1; ch = t.lines.length * t.h; }
      var kids = arrange(n.id, look, 0, 0, s[0] - p[0] - p[2], s[1] - p[1] - p[3], k); kids.forEach(function (e) { cw = Math.max(cw, e.x + e.w); ch = Math.max(ch, e.y + e.h); });
      return limits(look, /X/.test(auto) ? Math.max(s[0], cw + p[0] + p[2]) : s[0], /Y/.test(auto) ? Math.max(s[1], ch + p[1] + p[3]) : s[1], s[0], s[1], k);
    }
    var AL = { Left: 0, Top: 0, Center: .5, Right: 1, Bottom: 1 };
    function arrange(id, look, x, y, w, h, k) { // the children of an object: where each one goes
      var kids = (by[id] || []).filter(function (n) { return !/^UI/.test(n.c) && val(n, 'Visible'); }), list = look.UIListLayout, grid = look.UIGridLayout, page = look.UIPageLayout, res = [];
      kids.forEach(function (n) { var l = looks(n.id), kk = l.UIScale ? k * val(l.UIScale, 'Scale') : k; res.push({ n: n, look: l, k: kk, s: grid ? null : grow(n, l, sizeOf(n, l, w, h, k), kk) }); });
      var flow = list || grid || page; if (flow) { var name = val(flow, 'SortOrder') === 'Name'; res.forEach(function (e, i) { e.i = i; }); res.sort(function (a, b) { return (name ? (a.n.n < b.n.n ? -1 : a.n.n > b.n.n ? 1 : 0) : val(a.n, 'LayoutOrder') - val(b.n, 'LayoutOrder')) || a.i - b.i; }); }
      if (grid) {
        var cs = val(grid, 'CellSize'), cp = val(grid, 'CellPadding'), gw = cs[0] * w + cs[1] * k, gh = cs[2] * h + cs[3] * k, px = cp[0] * w + cp[1] * k, py = cp[2] * h + cp[3] * k, down = grid.v.FillDirection === 'Vertical', room = down ? h : w, one = down ? gh : gw, gap = down ? py : px;
        if (look.UIAspectRatioConstraint) { /* belongs to the parent */ } var per = Math.max(1, Math.floor((room + gap + .01) / Math.max(1, one + gap))); if (grid.v.FillDirectionMaxCells > 0) per = Math.min(per, grid.v.FillDirectionMaxCells);
        var rows = Math.ceil(res.length / per), cols = Math.min(per, res.length), tw = (down ? rows : cols) * (gw + px) - px, th = (down ? cols : rows) * (gh + py) - py, ox = (w - tw) * AL[val(grid, 'HorizontalAlignment')], oy = (h - th) * AL[val(grid, 'VerticalAlignment')], sc = grid.v.StartCorner || 'TopLeft';
        res.forEach(function (e, i) { var a = i % per, b = Math.floor(i / per), cx = down ? b : a, cy = down ? a : b; if (/Right/.test(sc)) cx = (down ? rows : cols) - 1 - cx; if (/Bottom/.test(sc)) cy = (down ? cols : rows) - 1 - cy; var z = limits(e.look, gw, gh, gw, gh, e.k); e.w = z[0]; e.h = z[1]; e.x = x + ox + cx * (gw + px) + (gw - z[0]) / 2; e.y = y + oy + cy * (gh + py) + (gh - z[1]) / 2; });
      } else if (page) { var pp = val(page, 'Padding'), cur = page.v.CurrentPage || 0; res.forEach(function (e, i) { var v = page.v.FillDirection === 'Vertical', st = v ? h + pp[0] * h + pp[1] * k : w + pp[0] * w + pp[1] * k; e.w = e.s[0]; e.h = e.s[1]; e.x = x + (v ? 0 : (i - cur) * st) + (w - e.w) * AL[page.v.HorizontalAlignment || 'Center']; e.y = y + (v ? (i - cur) * st : 0) + (h - e.h) * AL[page.v.VerticalAlignment || 'Center']; }); }
      else if (list) {
        var side = list.v.FillDirection === 'Horizontal', lp = val(list, 'Padding'), g = lp[0] * (side ? w : h) + lp[1] * k, M = side ? 0 : 1, C = 1 - M, rowsL = [[]], used = 0, size = side ? w : h;
        res.forEach(function (e) { var r = rowsL[rowsL.length - 1]; if (list.v.Wraps && r.length && used + g + e.s[M] > size + .5) { rowsL.push(r = []); used = 0; } used += (r.length ? g : 0) + e.s[M]; r.push(e); });
        var cross = rowsL.map(function (r) { return r.reduce(function (m, e) { return Math.max(m, e.s[C]); }, 0); }), total = cross.reduce(function (a, b) { return a + b + g; }, -g), am = AL[val(list, side ? 'HorizontalAlignment' : 'VerticalAlignment')], ac = AL[val(list, side ? 'VerticalAlignment' : 'HorizontalAlignment')], from = ((side ? h : w) - total) * ac;
        rowsL.forEach(function (r, ri) {
          var len = r.reduce(function (a, e) { return a + e.s[M] + g; }, -g), p = (size - len) * am, single = rowsL.length === 1; r.forEach(function (e) { var q = single ? ((side ? h : w) - e.s[C]) * ac : from + (cross[ri] - e.s[C]) * ac; e.w = e.s[0]; e.h = e.s[1]; e.x = x + (side ? p : q); e.y = y + (side ? q : p); p += e.s[M] + g; }); from += cross[ri] + g; });
      } else res.forEach(function (e) { var p = val(e.n, 'Position'), a = val(e.n, 'AnchorPoint'); e.w = e.s[0]; e.h = e.s[1]; e.x = x + p[0] * w + p[1] * k - a[0] * e.w; e.y = y + p[2] * h + p[3] * k - a[1] * e.h; });
      if (flow) flow.content = res.reduce(function (m, e) { return [Math.max(m[0], e.x + e.w - x), Math.max(m[1], e.y + e.h - y)]; }, [0, 0]);
      return res;
    }
    function inter(a, b) { return !a ? b : [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]; }
    function walk(id, look, x, y, w, h, k, clip, turns, alpha, z, group) {
      arrange(id, look, x, y, w, h, k).forEach(function (e) {
        var n = e.n, r = val(n, 'Rotation'), T = r ? turns.concat([[e.x + e.w / 2, e.y + e.h / 2, r]]) : turns, a = n.c === 'CanvasGroup' ? alpha * (1 - val(n, 'GroupTransparency')) : alpha, o = { n: n, x: e.x, y: e.y, w: e.w, h: e.h, clip: clip, turns: T, alpha: alpha, k: e.k, look: e.look, order: sibling ? z.concat([val(n, 'ZIndex'), ++seq]) : [val(n, 'ZIndex'), ++seq] };
        if (n.c === 'CanvasGroup') o.alpha = a; var p = pads(e.look, e.w, e.h, e.k), ix = e.x + p[0], iy = e.y + p[1], iw = e.w - p[0] - p[2], ih = e.h - p[1] - p[3];
        o.inner = [ix, iy, iw, ih]; if (/^Text/.test(n.c)) o.text = textOf(n, iw, ih, limitOf(e.look, e.k)); out.push(o);
        var c = clip; if (n.c === 'ScrollingFrame' || n.c === 'CanvasGroup' || n.v.ClipsDescendants) c = r ? clip : inter(clip, [e.x, e.y, e.x + e.w, e.y + e.h]);
        if (n.c === 'ScrollingFrame') {
          var cs = val(n, 'CanvasSize'), cw = cs[0] * e.w + cs[1] * e.k, ch = cs[2] * e.h + cs[3] * e.k, auto = n.v.AutomaticCanvasSize || 'None';
          if (auto !== 'None') { var m = arrange(n.id, e.look, 0, 0, Math.max(cw, iw), Math.max(ch, ih), e.k).reduce(function (q, f) { return [Math.max(q[0], f.x + f.w), Math.max(q[1], f.y + f.h)]; }, [0, 0]); if (/X/.test(auto)) cw = Math.max(cw, m[0] + p[0] + p[2]); if (/Y/.test(auto)) ch = Math.max(ch, m[1] + p[1] + p[3]); }
          var cp = val(n, 'CanvasPosition'), dir = n.v.ScrollingDirection || 'XY', mx = dir === 'Y' ? 0 : Math.max(0, cw - e.w), my = dir === 'X' ? 0 : Math.max(0, ch - e.h), sx = Math.max(0, Math.min(mx, cp[0])), sy = Math.max(0, Math.min(my, cp[1])); o.scroll = { x: sx, y: sy, mx: mx, my: my, cw: cw, ch: ch };
          ix -= sx; iy -= sy; iw = Math.max(cw, e.w) - p[0] - p[2]; ih = Math.max(ch, e.h) - p[1] - p[3];
        }
        walk(n.id, e.look, ix, iy, iw, ih, e.k, c, T, a, o.order, group);
      });
    }
    var rl = looks(root), rk = rl.UIScale ? val(rl.UIScale, 'Scale') : 1; walk(root, rl, 0, 0, W, H, rk, null, [], 1, [], null);
    out.sort(function (a, b) { var x = a.order, y = b.order, l = Math.min(x.length, y.length); for (var i = 0; i < l; i++) if (x[i] !== y[i]) return x[i] - y[i]; return x.length - y.length; });
    return out;
  }
  function radius(o) { var c = o.look.UICorner; if (!c) return 0; var r = val(c, 'CornerRadius'); return Math.min(Math.min(o.w, o.h) / 2, r[0] * Math.min(o.w, o.h) + r[1] * o.k); }
  function rgba(h, a) { var n = parseInt(String(h || '#000000').slice(1), 16) || 0; return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')'; }
  G.EggGuiLayout = { layout: layout, val: val, radius: radius, rgba: rgba, cssFont: cssFont, lines: lines, D: D };
  if (typeof module === 'object' && module.exports) module.exports = G.EggGuiLayout;
})(typeof window !== 'undefined' ? window : globalThis);
