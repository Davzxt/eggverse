/* Eggverse importer for place and model files (.rbxl/.rbxm binary, .rbxlx/.rbxmx XML) that you made yourself.
 * It reads the file on your device (nothing is uploaded) and turns it into an Eggverse Studio project:
 *  - parts and models in Workspace become Eggverse parts, with their shape (block, wedge, corner wedge, ball,
 *    cylinder) and rotation; meshes and unions become boxes of the same size; trusses can be climbed,
 *  - the whole object tree (models, folders, values, tools, scripts, sounds, animations...) is kept, so scripts
 *    find their objects with script.Parent, FindFirstChild and WaitForChild,
 *  - scripts run as they are: Script and LocalScript start like in Roblox, ModuleScripts run on require,
 *  - Tools (StarterPack, or a tool model file) become gear players can hold and use,
 *  - animations saved in the file (KeyframeSequence) are converted for the Eggo, here in the browser,
 *  - sounds keep their place and name; their audio is not in the file, so you link your own audio in Studio.
 * The converter only reads the file. Bringing the game's assets from Roblox is a separate step in Studio > Assets.
 * EggRbx.convert(arrayBuffer, name) -> { data: { parts, scripts, settings, tree, anims }, report: [lines] }
 */
(function (G) {
  'use strict';
  var MAX_PARTS = 50000, MAX_SCRIPTS = 1000, SCRIPT_MAX = 200000, SCRIPTS_TOTAL = 4000000, MAX_NODES = 100000, MAX_ANIMS = 40, COORD = 20000, SIZE = 2048, BOX = 4096;

  /* ---------- binary format ---------- */
  function lz4(src, outLen) {
    var out = new Uint8Array(outLen), i = 0, o = 0, n = src.length;
    while (i < n) {
      var tok = src[i++], lit = tok >> 4, b;
      if (lit === 15) do { b = src[i++]; lit += b; } while (b === 255 && i < n);
      if (i + lit > n || o + lit > outLen) throw new Error('broken compressed chunk');
      out.set(src.subarray(i, i + lit), o); i += lit; o += lit;
      if (i >= n) break;
      var off = src[i] | (src[i + 1] << 8); i += 2;
      var ml = tok & 15;
      if (ml === 15) do { b = src[i++]; ml += b; } while (b === 255 && i < n);
      ml += 4;
      var p = o - off; if (!off || i > n || p < 0 || o + ml > outLen) throw new Error('broken compressed chunk');
      for (var k = 0; k < ml; k++) out[o++] = out[p++];
    }
    if (o !== outLen) throw new Error('incomplete compressed chunk');
    return out;
  }
  function Reader(u8) { this.b = u8; this.o = 0; this.v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); }
  Reader.prototype = {
    u8: function () { return this.b[this.o++]; },
    u32: function () { var x = this.v.getUint32(this.o, true); this.o += 4; return x; },
    f32: function () { var x = this.v.getFloat32(this.o, true); this.o += 4; return x; },
    bytes: function (n) { if (this.o + n > this.b.length) throw new Error('file ends too early'); var x = this.b.subarray(this.o, this.o + n); this.o += n; return x; },
    str: function () { var n = this.u32(); return utf8(this.bytes(n)); },
    left: function () { return this.b.length - this.o; }
  };
  var dec = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
  function utf8(b) { if (dec) return dec.decode(b); var s = ''; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return s; }
  function inter(r, n) { var b = r.bytes(n * 4), out = new Uint32Array(n); for (var i = 0; i < n; i++) out[i] = ((b[i] << 24) | (b[i + n] << 16) | (b[i + 2 * n] << 8) | b[i + 3 * n]) >>> 0; return out; }
  function zz(v) { return (v >>> 1) ^ -(v & 1); }
  var fbuf = new DataView(new ArrayBuffer(4));
  function rf(v) { fbuf.setUint32(0, ((v >>> 1) | ((v & 1) << 31)) >>> 0); return fbuf.getFloat32(0); }
  function floats(r, n) { var a = inter(r, n), out = new Array(n); for (var i = 0; i < n; i++) out[i] = rf(a[i]); return out; }
  function refs(r, n) { var a = inter(r, n), out = new Array(n), acc = 0; for (var i = 0; i < n; i++) { acc += zz(a[i]); out[i] = acc; } return out; }
  var NORMALS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
  function rotFromId(id) {
    var xi = Math.floor((id - 1) / 6), yi = (id - 1) % 6, X = NORMALS[xi], Y = NORMALS[yi];
    if (!X || !Y) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
    var Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
    return [X[0], Y[0], Z[0], X[1], Y[1], Z[1], X[2], Y[2], Z[2]]; // row-major R00..R22
  }
  var WANT = { Face: 1, Texture: 1, TextureContent: 1, ColorMap: 1, ColorMapContent: 1, StudsPerTileU: 1, StudsPerTileV: 1, OffsetStudsU: 1, OffsetStudsV: 1, TextureID: 1, VertexColor: 1, ImageContent: 1, AudioContent: 1, Gravity:1, CharacterWalkSpeed:1, CharacterJumpPower:1, CharacterJumpHeight:1, CharacterUseJumpPower:1, PrimaryPart: 1, Part0: 1, Part1: 1, Attachment0: 1, Attachment1: 1, Adornee: 1, AttributesSerialize: 1, Tags: 1, TimeOfDay: 1, ClockTime: 1, Health: 1,  Name: 1, CFrame: 1, size: 1, Size: 1, Color3uint8: 1, BrickColor: 1, Color: 1, Color3: 1, Transparency: 1, CanCollide: 1, shape: 1, Shape: 1, Source: 1, Disabled: 1, Enabled: 1,
    TopSurface: 1, BottomSurface: 1, LeftSurface: 1, RightSurface: 1, FrontSurface: 1, BackSurface: 1, Material: 1, Neutral: 1, TeamColor: 1, AutoAssignable: 1,
    Value: 1, SoundId: 1, Volume: 1, Looped: 1, Playing: 1, PlaybackSpeed: 1, AnimationId: 1, Grip: 1, Time: 1, Loop: 1, CanBeDropped: 1, RequiresHandle: 1, ToolTip: 1, Anchored: 1, RunContext: 1, MaxHealth: 1, WalkSpeed: 1, JumpPower: 1, Text: 1, MaxActivationDistance: 1, KeyboardKeyCode: 1, ActionText: 1, ObjectText: 1, HoldDuration: 1,
    Position: 1, AnchorPoint: 1, BackgroundColor3: 1, BackgroundTransparency: 1, Visible: 1, ZIndex: 1, TextColor3: 1, TextSize: 1, TextScaled: 1, TextTransparency: 1, TextWrapped: 1,
    BorderSizePixel: 1, BorderColor3: 1, Rotation: 1, Image: 1, ImageTransparency: 1, ClipsDescendants: 1, PlaceholderText: 1, ClearTextOnFocus: 1, TextXAlignment: 1, TextYAlignment: 1,
    TextureId: 1, MeshId: 1, MeshContent: 1, MeshType: 1, Scale: 1, Offset: 1, SmoothGrid: 1, ClusterGridV2: 1, ClusterGridV3: 1,
    DisplayOrder: 1, ResetOnSpawn: 1, CornerRadius: 1, Padding: 1, FillDirection: 1, Thickness: 1, PaddingLeft: 1, PaddingRight: 1, PaddingTop: 1, PaddingBottom: 1, AutoButtonColor: 1 };
  // properties kept as they are, for js/lua-sync.js: joints, forces, effects and GUIs in the world
  var J2 = ['Part0', 'Part1', 'Attachment0', 'Attachment1', 'Enabled', 'CurrentCamera'], FORCE = ['Velocity', 'Position', 'Force', 'AngularVelocity', 'VectorVelocity', 'CFrame', 'MaxForce', 'MaxTorque', 'P', 'D', 'Responsiveness', 'Enabled'], LIGHT = ['Color', 'Brightness', 'Range', 'Angle', 'Face', 'Enabled'];
  var ACT = ['ActuatorType', 'AngularVelocity', 'Velocity', 'MotorMaxTorque', 'MotorMaxForce', 'ServoMaxTorque', 'ServoMaxForce', 'TargetAngle', 'TargetPosition', 'AngularSpeed', 'Speed', 'LimitsEnabled', 'LowerAngle', 'UpperAngle', 'LowerLimit', 'UpperLimit', 'Enabled'];
  var WORLDGUI = ['Enabled', 'AlwaysOnTop', 'Size', 'StudsOffset', 'StudsOffsetWorldSpace', 'MaxDistance', 'Face', 'CanvasSize', 'PixelsPerStud', 'SizingMode'];
  var PX = { Attachment: ['CFrame'], Weld: ['C0', 'C1', 'Enabled'], RigidConstraint: ['Enabled'], WeldConstraint: ['Enabled'], RotateV: ['C0', 'C1'], RotateP: ['C0', 'C1'], Rotate: ['C0', 'C1'], HingeConstraint: ACT, PrismaticConstraint: ACT, CylindricalConstraint: ACT, BallSocketConstraint: ['Enabled'],
    RodConstraint: ['Length', 'Enabled'], RopeConstraint: ['Length', 'Enabled'], SpringConstraint: ['FreeLength', 'Stiffness', 'Damping', 'Enabled'], PointLight: LIGHT, SpotLight: LIGHT, SurfaceLight: LIGHT,
    ParticleEmitter: ['Color', 'Transparency', 'Size', 'Rate', 'Lifetime', 'Speed', 'Rotation', 'RotSpeed', 'SpreadAngle', 'Acceleration', 'Drag', 'EmissionDirection', 'Texture', 'LightEmission', 'LockedToPart', 'Enabled'],
    Beam: ['Color', 'Transparency', 'Width0', 'Width1', 'CurveSize0', 'CurveSize1', 'Segments', 'Texture', 'LightEmission', 'Enabled'], Trail: ['Color', 'Transparency', 'Lifetime', 'Texture', 'LightEmission', 'Enabled'],
    Fire: ['Color', 'SecondaryColor', 'size_xml', 'heat_xml', 'Size', 'Heat', 'Enabled'], Smoke: ['Color', 'size_xml', 'opacity_xml', 'riseVelocity_xml', 'Size', 'Opacity', 'RiseVelocity', 'Enabled'], Sparkles: ['SparkleColor', 'Color', 'Enabled'], Shirt: ['ShirtTemplate'], Pants: ['PantsTemplate'], ShirtGraphic: ['Graphic'], Sky: ['SkyboxBk', 'SkyboxDn', 'SkyboxFt', 'SkyboxLf', 'SkyboxRt', 'SkyboxUp', 'CelestialBodiesShown'], BodyColors: ['HeadColor', 'TorsoColor', 'LeftArmColor', 'RightArmColor', 'LeftLegColor', 'RightLegColor', 'HeadColor3', 'TorsoColor3', 'LeftArmColor3', 'RightArmColor3', 'LeftLegColor3', 'RightLegColor3'],
    Humanoid: ['DisplayName', 'HipHeight', 'DisplayDistanceType', 'NameDisplayDistance', 'HealthDisplayDistance'], ColorCorrectionEffect: ['Brightness', 'Contrast', 'Saturation', 'TintColor', 'Enabled'], BlurEffect: ['Size', 'Enabled'], Atmosphere: ['Density', 'Color', 'Haze'], BloomEffect: ['Intensity', 'Size', 'Enabled'], ScreenGui: ['ZIndexBehavior'], UIGradient: ['Color', 'Transparency', 'Rotation', 'Enabled'], ViewportFrame: ['Ambient', 'LightColor'], Camera: ['CFrame', 'FieldOfView'], BillboardGui: WORLDGUI, SurfaceGui: WORLDGUI };
  ['ManualWeld', 'Snap', 'Glue', 'Motor6D', 'Motor'].forEach(function (c) { PX[c] = PX.Weld; });
  ['BodyVelocity', 'BodyPosition', 'BodyGyro', 'BodyForce', 'BodyThrust', 'BodyAngularVelocity', 'VectorForce', 'LinearVelocity', 'AngularVelocity', 'AlignPosition', 'AlignOrientation'].forEach(function (c) { PX[c] = FORCE; });
  var FACES6 = ['Right', 'Top', 'Back', 'Left', 'Bottom', 'Front'], NAMES = { DisplayDistanceType: ['Viewer', 'Subject', 'None'], ZIndexBehavior: ['Global', 'Sibling'], ActuatorType: ['None', 'Motor', 'Servo'], Face: FACES6, EmissionDirection: FACES6, SizingMode: ['FixedSize', 'PixelsPerStud'] }, XMLNAME = { size_xml: 'Size', heat_xml: 'Heat', opacity_xml: 'Opacity', riseVelocity_xml: 'RiseVelocity' };
  Object.keys(PX).forEach(function (c) { PX[c].forEach(function (k) { WANT[k] = 1; }); }); ['ChildData', 'ChildData2', 'InitialSize', 'UsePartColor'].concat(J2).forEach(function (k) { WANT[k] = 1; });
  var RAW = { SmoothGrid: 1, ClusterGridV2: 1, ClusterGridV3: 1, AttributesSerialize: 1, ChildData: 1, ChildData2: 1 };
  function n4(v) { return Math.round(v * 1e4) / 1e4; }
  function pxOf(cls, pr) {
    var o = {}, any = false;
    (PX[cls] || []).forEach(function (k) {
      var v = pr[k]; if (v === undefined || v === null) return; if (cls === 'BodyColors' && typeof v === 'number') { o[k + '3'] = ['c', brickHex(v)]; any = true; return; } var to = XMLNAME[k] || k;
      if (NAMES[k]) v = NAMES[k][v]; else if (typeof v === 'number') { if (!isFinite(v)) v = v > 0 ? 1e9 : v < 0 ? -1e9 : undefined; else v = n4(v); } else if (typeof v === 'string') v = v.trim().slice(0, 256) || undefined;
      else if (v.p && v.r) v = ['cf'].concat(v.p.map(n4), v.r.map(n4)); else if (v.seq) v = [v.seq].concat(v.k.map(n4)); else if (v.r !== undefined) v = ['c', '#' + h2(v.r * 255) + h2(v.g * 255) + h2(v.b * 255)]; else if (v.r8 !== undefined) v = ['c', '#' + h2(v.r8) + h2(v.g8) + h2(v.b8)];
      else if (Array.isArray(v)) v = [v.length === 2 ? 'v2' : v.length === 3 ? 'v' : 'u'].concat(v.map(function (x) { return isFinite(x) ? n4(x) : x > 0 ? 1e9 : -1e9; })); else if (typeof v !== 'boolean') return;
      if (v === undefined || (v === true && k === 'Enabled')) return; o[to] = v; any = true;
    });
    return any ? o : null;
  }
  // screen GUI properties kept for the game (see js/gui.js); enums as their names
var GUIP = { Size: 'u2', Position: 'u2', AnchorPoint: 'v2', BackgroundColor3: 'c', BackgroundTransparency: 'n', Visible: 'b', ZIndex: 'n', LayoutOrder: 'n', Rotation: 'n', BorderSizePixel: 'n', BorderColor3: 'c', BorderMode: ['Outline', 'Middle', 'Inset'], ClipsDescendants: 'b', Active: 'b', SizeConstraint: ['RelativeXY', 'RelativeXX', 'RelativeYY'], AutomaticSize: ['None', 'X', 'Y', 'XY'],
    Text: 's', TextColor3: 'c', TextSize: 'n', TextScaled: 'b', TextTransparency: 'n', TextWrapped: 'b', TextStrokeColor3: 'c', TextStrokeTransparency: 'n', RichText: 'b', LineHeight: 'n', MaxVisibleGraphemes: 'n', TextTruncate: ['None', 'AtEnd', 'SplitWord'], TextXAlignment: ['Left', 'Right', 'Center'], TextYAlignment: ['Top', 'Center', 'Bottom'], FontFace: 's', PlaceholderText: 's', PlaceholderColor3: 'c', ClearTextOnFocus: 'b', MultiLine: 'b',
    Font: ['Legacy', 'Arial', 'ArialBold', 'SourceSans', 'SourceSansBold', 'SourceSansLight', 'SourceSansItalic', 'Bodoni', 'Garamond', 'Cartoon', 'Code', 'Highway', 'SciFi', 'Arcade', 'Fantasy', 'Antique', 'SourceSansSemibold', 'Gotham', 'GothamMedium', 'GothamBold', 'GothamBlack', 'AmaticSC', 'Bangers', 'Creepster', 'DenkOne', 'Fondamento', 'FredokaOne', 'GrenzeGotisch', 'IndieFlower', 'JosefinSans', 'Jura', 'Kalam', 'LuckiestGuy', 'Merriweather', 'Michroma', 'Nunito', 'Oswald', 'PatrickHand', 'PermanentMarker', 'Roboto', 'RobotoCondensed', 'RobotoMono', 'Sarpanch', 'SpecialElite', 'TitilliumWeb', 'Ubuntu', 'BuilderSans', 'BuilderSansMedium', 'BuilderSansBold', 'BuilderSansExtraBold'],
    Image: 's', ImageTransparency: 'n', ImageColor3: 'c', ImageRectOffset: 'v2', ImageRectSize: 'v2', ScaleType: ['Stretch', 'Slice', 'Tile', 'Fit', 'Crop'], SliceCenter: 'u2', SliceScale: 'n', TileSize: 'u2', ResampleMode: ['Default', 'Pixelated'], CanvasSize: 'u2', CanvasPosition: 'v2', AutomaticCanvasSize: ['None', 'X', 'Y', 'XY'], ScrollBarThickness: 'n', ScrollBarImageColor3: 'c', ScrollBarImageTransparency: 'n', ScrollingEnabled: 'b', ScrollingDirection: { 1: 'X', 2: 'Y', 4: 'XY' },
    DisplayOrder: 'n', ResetOnSpawn: 'b', Enabled: 'b', IgnoreGuiInset: 'b', AutoButtonColor: 'b', GroupTransparency: 'n', CornerRadius: 'u', Padding: 'u', PaddingLeft: 'u', PaddingRight: 'u', PaddingTop: 'u', PaddingBottom: 'u', Thickness: 'n', Color: 'c', Transparency: 'n', ApplyStrokeMode: ['Contextual', 'Border'], CellSize: 'u2', CellPadding: 'u2', FillDirectionMaxCells: 'n', FillDirection: ['Horizontal', 'Vertical'], HorizontalAlignment: ['Center', 'Left', 'Right'], VerticalAlignment: ['Center', 'Top', 'Bottom'], SortOrder: ['Name', 'Custom', 'LayoutOrder'], StartCorner: ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'], Wraps: 'b',
    Scale: 'n', AspectRatio: 'n', AspectType: ['FitWithinMaxSize', 'ScaleWithParentSize'], DominantAxis: ['Width', 'Height'], MinSize: 'v2', MaxSize: 'v2', MinTextSize: 'n', MaxTextSize: 'n' };
  var STYLES = { Frame: ['Custom', 'ChatBlue', 'RobloxSquare', 'RobloxRound', 'ChatGreen', 'ChatRed', 'DropShadow'], Button: ['Custom', 'RobloxButtonDefault', 'RobloxButton', 'RobloxRoundButton', 'RobloxRoundDefaultButton', 'RobloxRoundDropdownButton'] }, FONTSIZE = [8, 9, 10, 11, 12, 14, 18, 24, 36, 48, 28, 32, 42, 60, 96];
  WANT.Style = WANT.FontSize = 1;
  Object.keys(GUIP).forEach(function (k) { WANT[k] = 1; });
  var GUIKEEP = /^(ScreenGui|Frame|ScrollingFrame|TextLabel|TextButton|TextBox|ImageLabel|ImageButton|CanvasGroup|ViewportFrame|UI(Corner|Stroke|ListLayout|Padding|GridLayout|Scale|AspectRatioConstraint|SizeConstraint|TextSizeConstraint|PageLayout|TableLayout|Gradient))$/;
  function guiProps(pr, cls) {
    var g = {}, any = false;
    if (pr.Style > 0) { var sn = STYLES[/Button$/.test(cls) ? 'Button' : 'Frame'][pr.Style]; if (sn) { g.Style = sn; any = true; } }
    if (pr.TextSize === undefined && FONTSIZE[pr.FontSize] && /^Text/.test(cls)) { g.TextSize = FONTSIZE[pr.FontSize]; any = true; }
    if (typeof pr.Color === 'object' && pr.Color && pr.Color.seq) pr = Object.assign({}, pr, { Color: undefined, Transparency: undefined }); // a UIGradient: kept with its sequences

    Object.keys(GUIP).forEach(function (k) {
      var v = pr[k], t = GUIP[k]; if (v === undefined || v === null) return;
      if (t === 'u2' && Array.isArray(v) && v.length === 4) v = v.map(function (x) { return Math.round(x * 1e4) / 1e4; });
      else if ((t === 'v2' || t === 'u') && Array.isArray(v) && v.length === 2) v = v.map(function (x) { return Math.round(x * 1e4) / 1e4; });
      else if (t === 'c' && v.r !== undefined) v = '#' + h2(v.r * 255) + h2(v.g * 255) + h2(v.b * 255);
      else if (t === 'c' && v.r8 !== undefined) v = '#' + h2(v.r8) + h2(v.g8) + h2(v.b8);
      else if (t === 'n' && typeof v === 'number' && isFinite(v)) v = Math.round(v * 1e4) / 1e4;
      else if (t === 'b' && typeof v === 'boolean') v = v;
      else if (t === 's' && typeof v === 'string') v = v.slice(0, 2000);
      else if (typeof t === 'object' && typeof v === 'number') { v = t[v]; if (!v) return; }
      else return;
      g[k] = v; any = true;
    });
    return any ? g : null;
  }
  function parseBinary(u8) {
    var r = new Reader(u8);
    r.o = 32;
    var classes = {}, inst = {}, shared = [], total = 0, objects = 0;
    Object.defineProperty(inst, '_unknown', {value:new Set()});
    while (r.left() >= 16) {
      var name = utf8(r.bytes(4)).replace(/\0/g, ''), clen = r.u32(), ulen = r.u32(); r.u32();
      total += ulen;
      if (ulen > 128 * 1024 * 1024 || total > 512 * 1024 * 1024) throw new Error('Place too large to unpack in this browser');
      var raw = r.bytes(clen || ulen), body;
      if (!clen) body = raw;
      else if (raw[0] === 0x28 && raw[1] === 0xb5 && raw[2] === 0x2f && raw[3] === 0xfd) {
        var decoder = G.fzstd || (typeof module === 'object' && module.exports && require('../vendor/fzstd.js'));
        if (!decoder) throw new Error('Zstandard decoder unavailable. Reload Studio.');
        body = decoder.decompress(raw, new Uint8Array(ulen));
      }
      else body = lz4(raw, ulen);
      var c = new Reader(body);
      if (name === 'SSTR') {
        if (c.u32() !== 0) throw new Error('Unknown shared string version');
        var count = c.u32();
        for (var si = 0; si < count; si++) { c.bytes(16); shared.push(c.bytes(c.u32())); }
      } else if (name === 'INST') {
        var cid = c.u32(), cname = c.str(); c.u8(); var n = c.u32();
        objects += n;
        if (objects > 1000000) throw new Error('Too many instances in this place');
        var ids = refs(c, n);
        classes[cid] = { name: cname, ids: ids };
        ids.forEach(function (id) { inst[id] = { cls: cname, props: {}, parent: -1 }; });
      } else if (name === 'PROP') {
        var pc = classes[c.u32()], pname = c.str(), type = c.u8();
        if (!pc || !WANT[pname]) continue;
        var cnt = pc.ids.length, vals = null;
        if (type === 0x1c) {
          vals = Array.from(inter(c, cnt), function (idx) {
            var bytes = shared[idx];
            return bytes && (RAW[pname] ? bytes : utf8(bytes));
          });
        } else if (RAW[pname] && type === 1) {
          vals = pc.ids.map(function () { return c.bytes(c.u32()); });
        } else vals = readValues(c, type, cnt);
        if (!vals) inst._unknown.add(pc.name + '.' + pname);
        if (vals) for (var i = 0; i < cnt; i++) inst[pc.ids[i]].props[pname] = vals[i];
      } else if (name === 'PRNT') {
        c.u8(); var pn = c.u32();
        if (pn > objects) throw new Error('Broken parent table');
        var ch = refs(c, pn), pa = refs(c, pn);
        for (var j = 0; j < pn; j++) if (inst[ch[j]]) inst[ch[j]].parent = pa[j];
      } else if (name === 'END') break;
    }
    return inst;
  }
  function readValues(c, type, n) {
    var out = new Array(n), i;
    switch (type) {
      case 0x22: { // Content stores a type per instance and a separate URI list.
        var kinds = inter(c, n), count = c.u32(), urls = [];
        if (count > n) return null;
        for (i = 0; i < count; ++i) urls.push(c.str());
        var cursor = 0;
        for (i = 0; i < n; ++i) out[i] = zz(kinds[i]) === 1 ? urls[cursor++] : '';
        return out;
      }
      case 0x01: for (i = 0; i < n; i++) out[i] = c.str(); return out;
      case 0x02: for (i = 0; i < n; i++) out[i] = c.u8() !== 0; return out;
      case 0x03: { var a = inter(c, n); for (i = 0; i < n; i++) out[i] = zz(a[i]); return out; }
      case 0x04: return floats(c, n);
      case 0x0B: case 0x12: { var u = inter(c, n); for (i = 0; i < n; i++) out[i] = u[i]; return out; }
      case 0x0C: { var R = floats(c, n), Gr = floats(c, n), B = floats(c, n); for (i = 0; i < n; i++) out[i] = { r: R[i], g: Gr[i], b: B[i] }; return out; }
      case 0x0E: { var X = floats(c, n), Y = floats(c, n), Z = floats(c, n); for (i = 0; i < n; i++) out[i] = [X[i], Y[i], Z[i]]; return out; }
      case 0x10: {
        var rots = new Array(n);
        for (i = 0; i < n; i++) { var id = c.u8(); if (id === 0) { var m = []; for (var k = 0; k < 9; k++) m.push(c.f32()); rots[i] = m; } else rots[i] = rotFromId(id); }
        var PX = floats(c, n), PY = floats(c, n), PZ = floats(c, n);
        for (i = 0; i < n; i++) out[i] = { p: [PX[i], PY[i], PZ[i]], r: rots[i] };
        return out;
      }
      case 0x15: for (i = 0; i < n; i++) { var nk = c.u32(), ns = []; for (var a1 = 0; a1 < nk; a1++) { ns.push(c.f32(), c.f32()); c.f32(); } out[i] = { seq: 'ns', k: ns }; } return out;
      case 0x16: for (i = 0; i < n; i++) { var ck = c.u32(), cs = []; for (var a2 = 0; a2 < ck; a2++) { cs.push(c.f32(), c.f32(), c.f32(), c.f32()); c.f32(); } out[i] = { seq: 'cs', k: cs }; } return out;
      case 0x17: for (i = 0; i < n; i++) out[i] = { seq: 'nr', k: [c.f32(), c.f32()] }; return out;
      case 0x18: { var q4 = [floats(c, n), floats(c, n), floats(c, n), floats(c, n)]; for (i = 0; i < n; i++) out[i] = [q4[0][i], q4[1][i], q4[2][i], q4[3][i]]; return out; }
      case 0x20: for (i = 0; i < n; i++) { var fam = c.str(), wt = c.u8() | c.u8() << 8, it = c.u8(); c.str(); out[i] = fam + '|' + wt + '|' + (it ? 'i' : ''); } return out;
      case 0x05: { var dv = new DataView(c.b.buffer, c.b.byteOffset + c.o, n * 8); for (i = 0; i < n; i++) out[i] = dv.getFloat64(i * 8, true); c.o += n * 8; return out; }
      case 0x13: return refs(c, n);
      case 0x06: { var us = floats(c, n), uo = inter(c, n); for (i = 0; i < n; i++) out[i] = [us[i], zz(uo[i])]; return out; }
      case 0x07: { var sx = floats(c, n), sy = floats(c, n), ox = inter(c, n), oy = inter(c, n); for (i = 0; i < n; i++) out[i] = [sx[i], zz(ox[i]), sy[i], zz(oy[i])]; return out; }
      case 0x0D: { var vx = floats(c, n), vy = floats(c, n); for (i = 0; i < n; i++) out[i] = [vx[i], vy[i]]; return out; }
      case 0x1B: { var bb = c.bytes(n * 8); for (i = 0; i < n; i++) { var hi = 0, lo = 0; for (var q = 0; q < 4; q++) { hi = hi * 256 + bb[i + q * n]; lo = lo * 256 + bb[i + (q + 4) * n]; } var u = hi * 4294967296 + lo, neg = lo & 1; out[i] = neg ? -Math.floor(u / 2) - 1 : Math.floor(u / 2); } return out; }
      case 0x1A: { var r8 = c.bytes(n), g8 = c.bytes(n), b8 = c.bytes(n); for (i = 0; i < n; i++) out[i] = { r8: r8[i], g8: g8[i], b8: b8[i] }; return out; }
      default: return null;
    }
  }

  /* ---------- XML format ---------- */
  var sharedXml = {};
  function parseXml(text) {
    if (typeof DOMParser === 'undefined') throw new Error('XML files need a browser');
    var doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('the XML in this file is broken');
    var inst = {}, items = doc.getElementsByTagName('Item'), auto = 1e9; sharedXml = {}; var ss = doc.getElementsByTagName('SharedString'); for (var q = 0; q < ss.length; q++) if (ss[q].getAttribute('md5')) sharedXml[ss[q].getAttribute('md5')] = ss[q].textContent.replace(/\s/g, '');
    for (var i = 0; i < items.length; i++) items[i]._id = items[i].getAttribute('referent') || ('auto' + (auto++));
    for (i = 0; i < items.length; i++) {
      var it = items[i], par = it.parentNode, o = { cls: it.getAttribute('class'), props: {}, parent: par && par.nodeName === 'Item' ? par._id : -1 };
      var pr = null; for (var k = 0; k < it.childNodes.length; k++) if (it.childNodes[k].nodeName === 'Properties') { pr = it.childNodes[k]; break; }
      if (pr) for (k = 0; k < pr.childNodes.length; k++) {
        var e = pr.childNodes[k]; if (e.nodeType !== 1) continue;
        var nm = e.getAttribute('name'); if (!WANT[nm]) continue;
        var v = xmlValue(e); if (v !== undefined) o.props[nm] = v;
      }
      inst[it._id] = o;
    }
    return inst;
  }
  function kid(e, n) { for (var i = 0; i < e.childNodes.length; i++) if (e.childNodes[i].nodeName === n) return parseFloat(e.childNodes[i].textContent); return 0; }
  function xmlValue(e) {
    var t = e.nodeName;
    if (t === 'BinaryString') {
      var bytes = Uint8Array.from(atob(e.textContent.replace(/\s/g, '')), function (ch) { return ch.charCodeAt(0); });
      return RAW[e.getAttribute('name')] ? bytes : utf8(bytes);
    }
    if (t === 'SharedString') { var sv = sharedXml[e.textContent.trim()]; return sv && Uint8Array.from(atob(sv), function (ch) { return ch.charCodeAt(0); }); }
    if (/^(Number|Color)Sequence$|^NumberRange$/.test(t)) { var ks = e.textContent.trim().split(/\s+/).map(Number), w = t === 'NumberSequence' ? 3 : 5; return t === 'NumberRange' ? { seq: 'nr', k: ks.slice(0, 2) } : { seq: w === 3 ? 'ns' : 'cs', k: ks.filter(function (_, i) { return i % w !== w - 1; }) }; }
    if (t === 'string' || t === 'ProtectedString') return e.textContent;
    if (t === 'bool') return e.textContent.trim() === 'true';
    if (t === 'float' || t === 'double' || t === 'int' || t === 'int64' || t === 'token') return parseFloat(e.textContent);
    if (t === 'Ref') { var rv = e.textContent.trim(); return rv && rv !== 'null' ? { ref: rv } : null; }
    if (t === 'Content' || t === 'ContentId') { var u0 = e.getElementsByTagName('url')[0]; return u0 ? u0.textContent : e.textContent.trim(); }
    if (t === 'BrickColor') return parseInt(e.textContent, 10);
    if (t === 'Vector3') return [kid(e, 'X'), kid(e, 'Y'), kid(e, 'Z')];
    if (t === 'CoordinateFrame') return { p: [kid(e, 'X'), kid(e, 'Y'), kid(e, 'Z')], r: ['R00', 'R01', 'R02', 'R10', 'R11', 'R12', 'R20', 'R21', 'R22'].map(function (n) { return kid(e, n); }) };
    if (t === 'Color3uint8') { var u = parseInt(e.textContent, 10) >>> 0; return { r8: (u >> 16) & 255, g8: (u >> 8) & 255, b8: u & 255 }; }
    if (t === 'Color3') return { r: kid(e, 'R'), g: kid(e, 'G'), b: kid(e, 'B') };
    if (t === 'UDim2') return [kid(e, 'XS'), kid(e, 'XO'), kid(e, 'YS'), kid(e, 'YO')];
    if (t === 'UDim') return [kid(e, 'S'), kid(e, 'O')];
    if (t === 'Rect2D') { var mn = e.getElementsByTagName('min')[0], mx = e.getElementsByTagName('max')[0]; return mn && mx ? [kid(mn, 'X'), kid(mn, 'Y'), kid(mx, 'X'), kid(mx, 'Y')] : undefined; }
    if (t === 'Font') { var fu = e.getElementsByTagName('url')[0], fw = e.getElementsByTagName('Weight')[0], fs = e.getElementsByTagName('Style')[0]; return fu ? fu.textContent + '|' + (fw ? parseInt(fw.textContent, 10) || 400 : 400) + '|' + (fs && fs.textContent === 'Italic' ? 'i' : '') : undefined; }
    if (t === 'Vector2') return [kid(e, 'X'), kid(e, 'Y')];
    return undefined;
  }

  /* ---------- conversion ---------- */
  var BRICK = { 1: 'f2f3f3', 2: 'a1a5a2', 5: 'd7c59a', 18: 'cc8e69', 21: 'c4281c', 23: '0d69ac', 24: 'f5cd30', 26: '1b2a35', 28: '287f47', 37: '4b974b', 38: 'a05f35', 45: 'b4d2e4', 101: 'da867a', 102: '6e99ca', 104: '6b327c', 105: 'e29b40', 106: 'da8541', 107: '008f9c', 119: 'a4bd47', 125: 'eab892', 135: '74869d', 141: '27462d', 151: '789082', 153: '957977', 192: '694028', 194: 'a3a2a5', 199: '635f62', 208: 'e5e4df', 217: '7c5c46', 226: 'fdea8d',
    1001: 'f8f8f8', 1002: 'cdcdcd', 1003: '111111', 1004: 'ff0000', 1005: 'ffb000', 1006: 'b480ff', 1007: 'a34b4b', 1008: 'c1be42', 1009: 'ffff00', 1010: '0000ff', 1011: '002060', 1012: '2154b9', 1013: '04afec', 1014: 'aa5500', 1015: 'aa00aa', 1016: 'ff66cc', 1017: 'ffaf00', 1018: '12eed4', 1019: '00ffff', 1020: '00ff00', 1021: '3a7d15', 1022: '7f8e64', 1023: '8c5b9f', 1024: 'afddff', 1025: 'ffc9c9', 1026: 'b1a7ff', 1027: '9ff3e9', 1028: 'ccffcc', 1029: 'ffffcc', 1030: 'ffcc99', 1031: '6225d1', 1032: 'ff00bf' };
  function h2(n) { n = Math.max(0, Math.min(255, Math.round(n))); return (n < 16 ? '0' : '') + n.toString(16); }
  function brickHex(n) { return '#' + (BRICK[n] || 'a3a2a5'); }
  // materials the engine draws (see the surface values in js/shell.js)
  var MATERIAL = { 512: 4, 528: 5, 848: 6, 784: 7, 788: 7, 800: 7, 804: 7, 816: 7, 820: 7, 828: 7, 832: 7, 836: 7, 864: 7, 880: 7, 912: 7, 1280: 8, 1284: 8, 1296: 8, 1312: 8, 1328: 8, 1344: 8, 1360: 8, 1376: 8, 1040: 7, 1056: 9, 288: 10 };
  function colorOf(p) {
    if (p.Color3uint8) return '#' + h2(p.Color3uint8.r8) + h2(p.Color3uint8.g8) + h2(p.Color3uint8.b8);
    if (p.Color && p.Color.r !== undefined) return '#' + h2(p.Color.r * 255) + h2(p.Color.g * 255) + h2(p.Color.b * 255);
    if (p.BrickColor && BRICK[p.BrickColor]) return '#' + BRICK[p.BrickColor];
    return '#a3a2a5';
  }
  var ASSETS = { Sound: 'sounds', Decal: 'decals', Texture: 'textures', SurfaceAppearance: 'surface looks', ParticleEmitter: 'particle effects', Animation: 'animations', Sky: 'skies', SpecialMesh: 'special meshes' };
  // kept as objects (scripts still find them), but the engine has nothing to show or do for them
var NODRAW = { VideoFrame: 'videos', SunRaysEffect: 'light effects', DepthOfFieldEffect: 'light effects', UniversalConstraint: 'joints of other kinds (UniversalConstraint, PlaneConstraint...)', PlaneConstraint: 'joints of other kinds (UniversalConstraint, PlaneConstraint...)', LineForce: 'joints of other kinds (UniversalConstraint, PlaneConstraint...)', Torque: 'joints of other kinds (UniversalConstraint, PlaneConstraint...)' };
  // services that need Roblox itself, or a server of the game's own
  var OFFLINE = { HttpService: 'web requests', MessagingService: 'messages between servers', BadgeService: 'Roblox badges', InsertService: 'loading models by id', PathfindingService: 'finding a way around walls (it goes straight)' };
  var SCRIPTS = { Script: 1, LocalScript: 1, ModuleScript: 1 };
  var GUI = /^(ScreenGui|SurfaceGui|BillboardGui|Frame|ScrollingFrame|TextLabel|TextButton|TextBox|ImageLabel|ImageButton|ViewportFrame|CanvasGroup|VideoFrame|UI[A-Z]\w*)$/;
  var DROP = { Camera: 1, Terrain: 1, TouchTransmitter: 1, NegateOperation: 1, Status: 1 };
  var SERVICES = { Workspace: 1, ReplicatedStorage: 1, ReplicatedFirst: 1, ServerScriptService: 1, ServerStorage: 1, StarterPack: 1, StarterPlayer: 1, StarterGui: 1, Lighting: 1, SoundService: 1 };
  var VALUES = { IntValue: 1, NumberValue: 1, StringValue: 1, BoolValue: 1, ObjectValue: 1, Vector3Value: 1, Color3Value: 1, BrickColorValue: 1, CFrameValue: 1 };
  function isPart(o) { var pr = o.props; return !!(pr.CFrame && (pr.size || pr.Size) && Array.isArray(pr.size || pr.Size)) && !DROP[o.cls]; }
  var r3 = function (v) { return Math.round(v * 1000) / 1000; };
  // a part's look and place (also used for parts that are not in the world yet: tools, ReplicatedStorage...)
  function partGeo(o, counts) {
    var pr = o.props, cf = pr.CFrame, sz = pr.size || pr.Size;
    var R = cf.r, P = cf.p, hx = Math.abs(sz[0]) / 2, hy = Math.abs(sz[1]) / 2, hz = Math.abs(sz[2]) / 2;
    var ex = Math.abs(R[0]) * hx + Math.abs(R[1]) * hy + Math.abs(R[2]) * hz,
      ey = Math.abs(R[3]) * hx + Math.abs(R[4]) * hy + Math.abs(R[5]) * hz,
      ez = Math.abs(R[6]) * hx + Math.abs(R[7]) * hy + Math.abs(R[8]) * hz;
    var isId = Math.abs(R[0] - 1) < 1e-4 && Math.abs(R[4] - 1) < 1e-4 && Math.abs(R[8] - 1) < 1e-4;
    var w = Math.max(.05, ex * 2), h = Math.max(.05, ey * 2), d = Math.max(.05, ez * 2);
    if (hx * 2 > SIZE || hy * 2 > SIZE || hz * 2 > SIZE) { if (counts) counts.clamped++; } w = Math.min(w, isId ? SIZE : BOX); h = Math.min(h, isId ? SIZE : BOX); d = Math.min(d, isId ? SIZE : BOX);
    var x = P[0] - w / 2, y = P[1] - h / 2, z = P[2] - d / 2;
    if (!isFinite(x + y + z) || Math.abs(x) > COORD || Math.abs(y) > COORD || Math.abs(z) > COORD) return null;
    var q = { name: String(pr.Name || o.cls).slice(0, 40), x: r3(x), y: r3(y), z: r3(z), w: r3(w), h: r3(h), d: r3(d), c: colorOf(pr) };
    var tr = +pr.Transparency || 0;
    if (tr >= .98) q.invisible = 1; else if (tr > .05) q.alpha = Math.round((1 - tr) * 100) / 100;
    if (pr.CanCollide === false) q.noCollide = 1;
    if (o.cls === 'WedgePart') q.shape = 'wedge';
    else if (o.cls === 'CornerWedgePart') q.shape = 'cwedge';
    var shp = pr.shape !== undefined ? pr.shape : pr.Shape;
    if (o.cls === 'Part' || o.cls === 'SpawnLocation') { if (shp === 0) q.shape = 'ball'; else if (shp === 2) q.shape = 'cyl'; else if (shp === 3) q.shape = 'wedge'; else if (shp === 4) q.shape = 'cwedge'; }
    if (!isId || q.shape) {
      if (!isId) q.r = R.map(function (v) { return Math.round(v * 1e4) / 1e4; });
      q.s = [r3(Math.max(.05, Math.min(SIZE, Math.abs(sz[0])))), r3(Math.max(.05, Math.min(SIZE, Math.abs(sz[1])))), r3(Math.max(.05, Math.min(SIZE, Math.abs(sz[2]))))];
    }
    if (pr.TopSurface !== 3) q.smooth = 1; // only studded tops get studs
    if (pr.Material === 1568 && !q.alpha && !q.invisible) q.alpha = .6; // glass
    if (pr.Material === 288) q.neon = 1;
    if (MATERIAL[pr.Material]) { q.mt = MATERIAL[pr.Material]; q.smooth = 1; }
    if (pr.Material === 1584 && !q.invisible) q.alpha = Math.min(q.alpha || 1, .4); // force field
    if (o.cls === 'TrussPart' || /ladder|truss|climb/i.test(q.name)) q.climb = 1;
    if (pr.Anchored === false) q.loose = 1;
    // surfaces that stick to what they touch (glue, weld, studs, inlet, universal; hinge and motors hold a wheel), in the order right, top, back, left, bottom, front
    var sf = ['Right', 'Top', 'Back', 'Left', 'Bottom', 'Front'].map(function (f) { var v = pr[f + 'Surface']; return v >= 1 && v <= 8 ? v : 0; }).join(''); if (sf !== '000000') q.sf = sf;
    if (!isId) counts && counts.tilted++;
    if (counts && (o.cls === 'MeshPart' || o.cls === 'UnionOperation')) counts.approx++;
    return q;
  }
  /* ---------- animations: KeyframeSequence -> Eggo joint tracks (quaternions, Eggo space) ---------- */
  function mul3(a, b) { var o = []; for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return o; }
  function tr3(a) { return [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]]; }
  function rx(t) { var c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, c, -s, 0, s, c]; }
  function ry(t) { var c = Math.cos(t), s = Math.sin(t); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
  function rz(t) { var c = Math.cos(t), s = Math.sin(t); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
  var NECK = mul3(rx(-Math.PI / 2), rz(Math.PI));
  // classic 6-part rig: the joints' own frames, so the saved rotations turn the right way on the Eggo
  var R6 = { 'Torso': ['torso', NECK], 'Head': ['head', NECK], 'Right Arm': ['rarm', ry(Math.PI / 2)], 'Left Arm': ['larm', ry(-Math.PI / 2)], 'Right Leg': ['rleg', ry(Math.PI / 2)], 'Left Leg': ['lleg', ry(-Math.PI / 2)] };
  var R15 = { UpperTorso: 'torso', Head: 'head', RightUpperArm: 'rarm', LeftUpperArm: 'larm', RightUpperLeg: 'rleg', LeftUpperLeg: 'lleg' };
  function quat(m) {
    var t = m[0] + m[4] + m[8], x, y, z, w;
    if (t > 0) { var s = Math.sqrt(t + 1) * 2; w = s / 4; x = (m[7] - m[5]) / s; y = (m[2] - m[6]) / s; z = (m[3] - m[1]) / s; }
    else if (m[0] > m[4] && m[0] > m[8]) { s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; w = (m[7] - m[5]) / s; x = s / 4; y = (m[1] + m[3]) / s; z = (m[2] + m[6]) / s; }
    else if (m[4] > m[8]) { s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; w = (m[2] - m[6]) / s; x = (m[1] + m[3]) / s; y = s / 4; z = (m[5] + m[7]) / s; }
    else { s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; w = (m[3] - m[1]) / s; x = (m[2] + m[6]) / s; y = (m[5] + m[7]) / s; z = s / 4; }
    var L = Math.hypot(x, y, z, w) || 1, k = function (v) { return Math.round(v / L * 1e4) / 1e4; };
    return [k(x), k(y), k(z), k(w)];
  }
  function animOf(inst, children, ksId) {
    var ks = inst[ksId], tracks = {}, len = 0, keys = 0;
    (children[String(ksId)] || []).forEach(function (kid) {
      var kf = inst[kid]; if (!kf || kf.cls !== 'Keyframe') return;
      var t = Math.max(0, +kf.props.Time || 0); len = Math.max(len, t);
      var stack = (children[String(kid)] || []).slice();
      while (stack.length) {
        var pid = stack.pop(), po = inst[pid]; if (!po || po.cls !== 'Pose') continue;
        (children[String(pid)] || []).forEach(function (c) { stack.push(c); });
        var nm = po.props.Name, cf = po.props.CFrame; if (!cf || keys > 2400) continue;
        var j, M;
        if (R6[nm]) { j = R6[nm][0]; var A = R6[nm][1]; M = mul3(mul3(A, cf.r), tr3(A)); }
        else if (R15[nm]) { j = R15[nm]; M = cf.r; }
        else continue;
        // Roblox characters look along -Z, the Eggo along +Z: turn the rotation half way round
        var E = [M[0], -M[1], M[2], -M[3], M[4], -M[5], M[6], -M[7], M[8]];
        (tracks[j] = tracks[j] || []).push([Math.round(t * 1000) / 1000].concat(quat(E))); keys++;
      }
    });
    Object.keys(tracks).forEach(function (j) { tracks[j].sort(function (a, b) { return a[0] - b[0]; }); });
    if (!keys) return null;
    return { name: String(ks.props.Name || 'Animation').slice(0, 40), len: Math.round(len * 1000) / 1000, loop: !!ks.props.Loop, tracks: tracks };
  }
  // AttributesSerialize uses little-endian values, unlike interleaved PROP data.
  function attributes(bytes, stats) {
    var result = [], c = new Reader(bytes);
    if (!bytes.length) return result;
    try {
      var count = c.u32();
      for (var i = 0; i < count; i++) {
        if (i >= 64) { stats.skipped += count - i; break; }
        var key = c.str(), type = c.u8(), v;
        if (type === 2) v = c.str().slice(0, 2000);
        else if (type === 3) v = c.u8() !== 0;
        else if (type === 5) v = c.f32();
        else if (type === 6) { v = c.v.getFloat64(c.o, true); c.o += 8; }
        else if (type === 16) v = [c.f32(), c.f32()];
        else if (type === 15 || type === 17) v = [c.f32(), c.f32(), c.f32()];
        else { stats.skipped += count - i; break; }
        if (key && key.length <= 100) result.push([key, type, v]);
      }
    } catch (_) { stats.skipped++; }
    stats.kept += result.length;
    return result;
  }
  /* ---------- unions: made again from the parts inside the file ---------- */
  var KINDOF = function (o) { var pr = o.props, sh = pr.shape !== undefined ? pr.shape : pr.Shape; if (o.cls === 'WedgePart') return 'wedge'; if (o.cls === 'CornerWedgePart') return 'cwedge'; return sh === 0 ? 'ball' : sh === 2 ? 'cyl' : 'block'; };
  function solid(o, m, depth) { // the polygons of a part or union, through m
    var pr = o.props, sz = pr.size || pr.Size, data = pr.ChildData && pr.ChildData.length ? pr.ChildData : pr.ChildData2, C = G.EggCsg;
    if (!data || !data.length || depth > 6) return /Operation$/.test(o.cls) && o.cls !== 'NegateOperation' ? null : C.shape(KINDOF(o), sz.map(Math.abs), m);
    var file = unshift(data); if (!file) return null; var inst = parseBinary(file), k = pr.InitialSize ? pr.InitialSize.map(function (v, i) { return v ? Math.abs(sz[i] / v) : 1; }) : [1, 1, 1], plus = [], minus = [], bad = false, big = [0, null];
    Object.keys(inst).forEach(function (id) {
      var c = inst[id]; if (c.parent !== -1 || !c.props.CFrame) return; var cf = c.props.CFrame, R = cf.r, P = cf.p;
      var l = solid(c, function (v) { return m([(R[0] * v[0] + R[1] * v[1] + R[2] * v[2] + P[0]) * k[0], (R[3] * v[0] + R[4] * v[1] + R[5] * v[2] + P[1]) * k[1], (R[6] * v[0] + R[7] * v[1] + R[8] * v[2] + P[2]) * k[2]]); }, depth + 1);
      if (!l) { bad = true; return; } if (c.cls === 'NegateOperation') minus.push(l); else { plus.push(l); var s = c.props.size || c.props.Size, vol = s[0] * s[1] * s[2]; if (vol > big[0]) big = [vol, l.color || colorOf(c.props)]; }
    });
    if (bad || !plus.length) return null; var out = [], left = 60000;
    plus.forEach(function (a) { minus.forEach(function (b) { if (a.length && a.length < 6000 && C.meets(a, b)) a = C.subtract(a, b); }); left -= a.length; if (left > 0) Array.prototype.push.apply(out, a); });
    out.color = big[1]; return out.length ? out : null;
  }
  function union(o) {
    if (!G.EggCsg) return null; var l; try { l = solid(o, function (v) { return v; }, 0); } catch (e) { return null; } if (!l) return null;
    var sz = (o.props.size || o.props.Size).map(function (v) { return Math.max(.05, Math.abs(v)); }), m = G.EggCsg.mesh(l, sz); if (m.p.length / 3 > MESH_V || m.i.length / 3 > MESH_F) return null;
    return { mesh: m, size: sz.map(r3), color: l.color };
  }
  function convert(buf, fileName) {
    var inst = parseAny(buf);
    var ids = Object.keys(inst), children = {};
    ids.forEach(function (id) { var pa = String(inst[id].parent && inst[id].parent.ref !== undefined ? inst[id].parent.ref : inst[id].parent); (children[pa] = children[pa] || []).push(id); });
    var ws = ids.filter(function (id) { return inst[id].cls === 'Workspace'; })[0];
    var model = !ws, attrStats = {kept:0, skipped:0}, links = [], hour;
    function metadata(node, o) {
      var pr = o.props, a = node.a || {};
      if (pr.AttributesSerialize instanceof Uint8Array) {
        var values = attributes(pr.AttributesSerialize, attrStats);
        if (values.length) a.attrs = values;
      }
      if (pr.Tags) a.tags = pr.Tags.split('\0').filter(Boolean).slice(0,64);
      if (o.cls === 'Workspace' || o.cls === 'StarterPlayer') {
        ['Gravity','CharacterWalkSpeed','CharacterJumpPower','CharacterJumpHeight'].forEach(function (k) {
          if (Number.isFinite(pr[k])) a[k] = Math.max(0,pr[k]);
        });
        if (typeof pr.CharacterUseJumpPower === 'boolean') a.CharacterUseJumpPower = pr.CharacterUseJumpPower;
      }
      if (o.cls === 'Lighting') {
        var match = /^(\d{1,2}):(\d{2})/.exec(pr.TimeOfDay || '');
        hour = Number.isFinite(pr.ClockTime) ? pr.ClockTime : match ? +match[1] + match[2] / 60 : undefined;
        if (Number.isFinite(hour)) a.hour = hour = (hour % 24 + 24) % 24;
      }
      ['PrimaryPart','Part0','Part1','Attachment0','Attachment1','Adornee','CurrentCamera'].forEach(function (key) {
        var ref = pr[key];
        if (ref != null) links.push([node, key, ref.ref != null ? ref.ref : ref]);
      });
      if (Object.keys(a).length) node.a = a;
    }
    var parts = [], scripts = [], tree = [], anims = [], nodeOf = {}, refsToFix = [];
    var counts = { seats: 0, meshed: 0, meshBad: 0, meshMissing: 0, tilted: 0, approx: 0, out: 0, clamped: 0, dropped: 0, scriptsSkipped: 0, terrain: 0, tools: 0, gui: 0, guiOther: 0, guiScripts: 0, nodesCut: 0, sounds: 0, anims: 0, store: 0 }, assets = {}, noDraw = {};
    var teams = [], toolNames = [], scriptTotal = 0, emptyScripts = 0, bytecodeComments = 0;
    ids.forEach(function (tid) { var t = inst[tid]; if (t.cls === 'Team' && teams.length < 8) teams.push({ name: String(t.props.Name || 'Team').slice(0, 24), color: brickHex(t.props.TeamColor), auto: t.props.AutoAssignable !== false }); if (t.cls === 'Terrain') counts.terrain = 1; });
    // terrain saved by the Eggverse terrain exporter (a Folder "EggverseTerrain" with an Info value and the voxel data in pieces)
    var terrain = null, terrainFolder = ids.filter(function (id) { return inst[id].cls === 'Folder' && inst[id].props.Name === 'EggverseTerrain'; })[0];
    if (terrainFolder) {
      var kids = (children[String(terrainFolder)] || []).map(function (k) { return inst[k]; }).filter(function (k) { return k && k.cls === 'StringValue'; });
      var info = kids.filter(function (k) { return k.props.Name === 'Info'; })[0], pieces = kids.filter(function (k) { return /^\d+$/.test(k.props.Name || ''); }).sort(function (a, b) { return +a.props.Name - +b.props.Name; });
      var hm = info && /^EGT1;(\d+);(-?[\d.]+);(-?[\d.]+);(-?[\d.]+);(\d+);(\d+);(\d+)$/.exec(String(info.props.Value || ''));
      if (hm) {
        var tt = { r: +hm[1], o: [+hm[2], +hm[3], +hm[4]], n: [+hm[5], +hm[6], +hm[7]], d: pieces.map(function (k) { return String(k.props.Value || ''); }).join('') };
        var ok = G.EggTerrain ? G.EggTerrain.validate(tt) : 'no terrain module';
        if (typeof ok === 'string') counts.terrainBad = ok; else terrain = ok;
      } else counts.terrainBad = 'the Info value is missing or broken';
    }
    if (!terrain) ids.forEach(function (tid) { var t = inst[tid]; if (t.cls !== 'Terrain' || terrain) return; try { terrain = groundFrom(t.props); } catch (e) { counts.terrainBad = e.message; } });
    // meshes saved by the Eggverse mesh exporter: Folder "EggverseMeshes" > Folder per mesh > "Id" + pieces "1", "2"...
    var meshes = {}, meshByAsset = {}, meshFolder = ids.filter(function (id) { return inst[id].cls === 'Folder' && inst[id].props.Name === 'EggverseMeshes'; })[0];
    if (meshFolder) (children[String(meshFolder)] || []).forEach(function (mf) {
      var ks = (children[String(mf)] || []).map(function (k) { return inst[k]; }).filter(function (k) { return k && k.cls === 'StringValue'; });
      var idv = ks.filter(function (k) { return k.props.Name === 'Id'; })[0], pcs = ks.filter(function (k) { return /^\d+$/.test(k.props.Name || ''); }).sort(function (a, b) { return +a.props.Name - +b.props.Name; });
      if (!idv || !pcs.length) return;
      var mm = readMesh(pcs.map(function (k) { return String(k.props.Value || ''); }).join(''));
      if (!mm) { counts.meshBad++; return; }
      var key = 'mesh_' + hashStr(String(idv.props.Value) + ':' + mm.p.length);
      meshes[key] = { p: mm.p, i: mm.i }; meshByAsset[assetNum(idv.props.Value)] = { key: key, size: mm.size };
    });
    var unions = {}, unionN = 0;
    function meshFor(o, id) { // the exported mesh of a MeshPart (what a SpecialMesh shows is kept in its node: it never changes the part itself)
      var pr = o.props, src = null;
      if (o.cls === 'MeshPart') src = pr.MeshId || pr.MeshContent;
      var got = src && meshByAsset[assetNum(src)]; if (!got) return src ? { missing: 1 } : null;
      return { shape: 'mesh', mesh: got.key };
    }
    function addNode(id, parentIdx, inWorld) {
      var o = inst[id]; if (!o || id === terrainFolder || id === meshFolder) return;
      var pc = inst[o.parent && o.parent.ref !== undefined ? o.parent.ref : o.parent];
      if ((DROP[o.cls] && !(o.cls === 'Camera' && pc && GUI.test(pc.cls))) || o.cls === 'Team' || o.cls === 'Teams') return;
      if (GUI.test(o.cls) && !GUIKEEP.test(o.cls) && !PX[o.cls]) { counts.guiOther++; }
      if (tree.length >= MAX_NODES) { counts.nodesCut++; return; }
      // the old surface joints (Snap, Glue) only matter when one of their parts can move
      if (o.cls === 'Snap' || o.cls === 'Glue') { var gp0 = ['Part0', 'Part1'].map(function (k) { var x = o.props[k]; return inst[x && x.ref !== undefined ? x.ref : x]; }); if (!gp0[0] || !gp0[1] || (gp0[0].props.Anchored !== false && gp0[1].props.Anchored !== false)) return; }
      if (o.cls === 'KeyframeSequence') { if (anims.length < MAX_ANIMS) { var an = animOf(inst, children, id); if (an) { anims.push(an); counts.anims++; } } return; }
      var pr = o.props, node = { c: o.cls, n: String(pr.Name || o.cls).slice(0, 60), p: parentIdx }, idx = tree.length;
      tree.push(node); nodeOf[id] = idx;
      if (NODRAW[o.cls]) noDraw[NODRAW[o.cls]] = (noDraw[NODRAW[o.cls]] || 0) + 1;
      if (ASSETS[o.cls]) assets[ASSETS[o.cls]] = (assets[ASSETS[o.cls]] || 0) + 1;
      if (o.cls === 'Tool' || o.cls === 'HopperBin') { counts.tools++; if (toolNames.length < 12) toolNames.push(node.n); }
      var a = {};
      if (/^(SpecialMesh|BlockMesh|CylinderMesh)$/.test(o.cls)) {
        if (o.cls === 'SpecialMesh') { a.mt = ['Head', 'Torso', 'Wedge', 'Sphere', 'Cylinder', 'FileMesh', 'Brick', 'Prism', 'Pyramid', 'ParallelRamp', 'RightAngleRamp', 'CornerWedge'][pr.MeshType === undefined ? (pr.MeshId ? 5 : 0) : pr.MeshType] || 'Brick'; var em = a.mt === 'FileMesh' && meshByAsset[assetNum(pr.MeshId || pr.MeshContent)]; if (em) { a.mk = em.key; a.ms = em.size.map(r3); counts.meshed++; } else if (a.mt === 'FileMesh') counts.meshMissing++; }
        if (Array.isArray(pr.Scale) && pr.Scale.some(function (v) { return v !== 1; })) a.sc = pr.Scale.map(r3); if (Array.isArray(pr.Offset) && pr.Offset.some(Boolean)) a.of = pr.Offset.map(r3);
      }
      if (o.cls === 'SpecialMesh' || o.cls === 'MeshPart') {
        var uri = String(pr.MeshId || pr.MeshContent || '').trim();
        if (uri) a.meshId = uri.slice(0, 256);
        var skin = String(pr.TextureID || pr.TextureId || pr.TextureContent || '').trim();
        if (!skin) (children[String(id)] || []).forEach(function (c) { var k = inst[c]; if (k && k.cls === 'SurfaceAppearance') skin = skin || String(k.props.ColorMap || k.props.ColorMapContent || '').trim(); });
        if (skin) a.tex = skin.slice(0, 256);
        if (Array.isArray(pr.VertexColor) && pr.VertexColor.some(function (v) { return v !== 1; })) a.c = '#' + pr.VertexColor.map(function (v) { return h2(v * 255); }).join('');
      }
      if (o.cls === 'Decal' || o.cls === 'Texture') {
        var pu = String(pr.Texture || pr.TextureContent || pr.ColorMap || pr.ColorMapContent || '').trim(); if (pu) a.pic = pu.slice(0, 256);
        a.face = pr.Face >= 0 && pr.Face <= 5 ? pr.Face : 5;
        if (pr.Transparency > 0) a.al = r3(Math.min(1, pr.Transparency));
        var tint = pr.Color3 || pr.Color; if (tint && tint.r !== undefined && tint.r + tint.g + tint.b < 2.99) a.c = '#' + h2(tint.r * 255) + h2(tint.g * 255) + h2(tint.b * 255);
        if (o.cls === 'Texture') a.tile = [pr.StudsPerTileU || 2, pr.StudsPerTileV || 2, pr.OffsetStudsU || 0, pr.OffsetStudsV || 0].map(r3);
      }
      if (pr.ImageContent && !pr.Image) pr.Image = pr.ImageContent;
      if (GUIKEEP.test(o.cls)) { var gp = guiProps(pr, o.cls); if (gp) a.gui = gp; counts.gui++; }
      if (isPart(o)) {
        var q = partGeo(o, inWorld ? counts : null);
        if (q) {
          var mf = o.cls === 'MeshPart' ? meshFor(o, id) : null;
          if (mf && mf.shape) { q.shape = mf.shape; if (mf.mesh) { q.mesh = mf.mesh; counts.meshed++; if (inWorld && o.cls === 'MeshPart') counts.approx--; } if (!q.s) q.s = [q.w, q.h, q.d]; }
          else if (mf && mf.missing) counts.meshMissing++;
          if (o.cls === 'UnionOperation' || o.cls === 'IntersectOperation') {
            var cd = pr.ChildData && pr.ChildData.length ? pr.ChildData : pr.ChildData2, uk = cd && cd.length ? cd.length + ':' + hashBytes(cd) + ':' + (pr.size || pr.Size).map(r3).join('x') : '', un = o.cls === 'UnionOperation' && uk ? (unions[uk] !== undefined ? unions[uk] : (unions[uk] = union(o))) : null;
            if (un) { if (!un.key) { un.key = 'mesh_u' + (unionN++) + hashStr(uk); meshes[un.key] = un.mesh; } q.shape = 'mesh'; q.mesh = un.key; q.s = un.size; if (pr.UsePartColor === false && un.color) q.c = un.color; counts.unions = (counts.unions || 0) + 1; if (inWorld) counts.approx--; }
          }
          if ((o.cls === 'Seat' || o.cls === 'VehicleSeat') && pr.Disabled !== true) { q.seat = o.cls === 'VehicleSeat' ? 2 : 1; var SR = pr.CFrame.r; q.yaw = r3(Math.atan2(-SR[2], -SR[8])); counts.seats++; }
          if (inWorld) { q.k = idx; if (o.cls === 'SpawnLocation' && pr.Enabled !== false) { q.spawn = 1; if (pr.Neutral === false && pr.TeamColor !== undefined) q.team = brickHex(pr.TeamColor); var R = pr.CFrame.r, lx = -R[2], lz = -R[8]; if (Math.hypot(lx, lz) > .1) q.yaw = r3(Math.atan2(lx, lz)); } parts.push(q); node.k = idx; }
          else { node.g = q; counts.store++; }
        } else if (inWorld) counts.out++;
      }
      if (VALUES[o.cls] && pr.Value !== undefined) {
        var v = pr.Value;
        if (o.cls === 'ObjectValue') { if (v !== null && v !== undefined) refsToFix.push([node, v && v.ref !== undefined ? v.ref : v]); }
        else if (Array.isArray(v)) a.v = v.map(r3);
        else if (v && v.p) { a.v = v.p.map(r3); a.rot = v.r; }
        else if (v && v.r !== undefined && v.g !== undefined) a.v = '#' + h2(v.r * 255) + h2(v.g * 255) + h2(v.b * 255);
        else if (typeof v === 'number' && o.cls === 'BrickColorValue') a.v = brickHex(v);
        else if (typeof v === 'string') a.v = v.slice(0, 2000);
        else if (typeof v === 'number' || typeof v === 'boolean') a.v = v;
      }
      if (pr.Disabled === true || (pr.Enabled === false && SCRIPTS[o.cls])) a.off = 1;
      if (o.cls === 'BodyPosition' && Array.isArray(pr.Position)) a.targetPosition = pr.Position;
      if (o.cls === 'Sound') { counts.sounds++; if (pr.SoundId || pr.AudioContent) a.sid = String(pr.SoundId || pr.AudioContent).slice(0, 120); if (pr.Volume !== undefined) a.vol = r3(+pr.Volume); if (pr.Looped) a.loop = 1; if (pr.Playing) a.play = 1; if (pr.PlaybackSpeed) a.spd = r3(+pr.PlaybackSpeed); }
      if (o.cls === 'Animation' && pr.AnimationId) a.aid = String(pr.AnimationId).slice(0, 120);
      if ((o.cls === 'Tool') && pr.Grip && pr.Grip.p) a.grip = pr.Grip.p.map(r3).concat(pr.Grip.r.map(function (x) { return Math.round(x * 1e4) / 1e4; }));
      if (o.cls === 'Tool' && pr.RequiresHandle === false) a.noHandle = 1;
      if (o.cls === 'Tool' && pr.ToolTip) a.tip = String(pr.ToolTip).slice(0, 60);
      if (o.cls === 'Tool' && pr.TextureId) a.tex = String(pr.TextureId).trim().slice(0, 256);
      if ((o.cls === 'Message' || o.cls === 'Hint') && pr.Text) a.v = String(pr.Text).slice(0, 200);
      if ((o.cls === 'ClickDetector' || o.cls === 'ProximityPrompt') && pr.MaxActivationDistance != null) a.dist = +pr.MaxActivationDistance;
      if (o.cls === 'ProximityPrompt') {
        if (pr.KeyboardKeyCode >= 97 && pr.KeyboardKeyCode <= 122) a.key = String.fromCharCode(pr.KeyboardKeyCode).toUpperCase();
        if (pr.Enabled === false) a.off = 1;
        if (pr.ActionText) a.act = String(pr.ActionText).slice(0, 40); if (pr.ObjectText) a.obj = String(pr.ObjectText).slice(0, 40); if (pr.HoldDuration) a.hold = +pr.HoldDuration; }
      if (SCRIPTS[o.cls]) {
        var src = String(pr.Source || '');
        // Some exports include redundant binary dumps as comments before the actual source.
        src = src.replace(/^-- Bytecode \(Base64\):\r?\n-- [A-Za-z0-9+/=]{80,}\r?$/gm, function () {
          bytecodeComments++;
          return '\n';
        });
        if (/Scripts are IMPOSSIBLE to save/i.test(src) && !src.replace(/^\s*--[^\n]*/gm, '').trim()) emptyScripts++;
        if (pr.RunContext === 1) a.rc = 'server'; else if (pr.RunContext === 2) a.rc = 'client';
        if (src.trim()) {
          if (scripts.length >= MAX_SCRIPTS || src.length > SCRIPT_MAX || scriptTotal + src.length > SCRIPTS_TOTAL) counts.scriptsSkipped++;
          else { scriptTotal += src.length; node.s = scripts.length; scripts.push({ name: node.n.replace(/[^\w .-]/g, '').slice(0, 40) || 'Script', cls: o.cls, node: idx, source: src }); }
        }
      }
      if (o.cls === 'Humanoid') {
        if (pr.MaxHealth != null) a.mh = pr.MaxHealth;
        if (pr.Health != null) a.health = pr.Health;
        if (pr.WalkSpeed != null) a.ws = pr.WalkSpeed;
        if (pr.JumpPower != null) a.jump = pr.JumpPower;
      }
      var px = pxOf(o.cls, pr); if (px) a.px = px;
      if (/^(Weld|ManualWeld|Snap|Glue|Motor|Motor6D)$/.test(o.cls) && ['Part0', 'Part1'].some(function (k) { var x = pr[k], y = inst[x && x.ref !== undefined ? x.ref : x]; return y && y.cls === 'Terrain'; })) (a.px = a.px || {}).Terrain = true; // welded to the ground
      if (Object.keys(a).length) node.a = a;
      metadata(node, o);
      (children[String(id)] || []).forEach(function (c) { addNode(c, idx, inWorld && o.cls !== 'Tool' && o.cls !== 'HopperBin'); });
    }
    if (!model) {
      // the services, Workspace first
      var roots = (children['-1'] || []).filter(function (id) { return SERVICES[inst[id].cls]; });
      roots.sort(function (a, b) { return (inst[b].cls === 'Workspace') - (inst[a].cls === 'Workspace'); });
      roots.forEach(function (id) {
        var o = inst[id], idx = tree.length; tree.push({ c: o.cls, n: o.cls, p: -1 }); nodeOf[id] = idx; metadata(tree[idx], o);
        if (o.cls === 'StarterGui') { (children[String(id)] || []).forEach(function (c) { if (SCRIPTS[inst[c].cls]) addNode(c, idx, false); else addNode(c, idx, false); }); return; }
        (children[String(id)] || []).forEach(function (c) { addNode(c, idx, o.cls === 'Workspace'); });
      });
    } else {
      // a model file: tools go to the StarterPack (everyone gets them), everything else into Workspace
      var wsI = 0; tree.push({ c: 'Workspace', n: 'Workspace', p: -1 });
      var spI = -1;
      (children['-1'] || []).forEach(function (id) {
        if (inst[id].cls === 'StarterPack') {
          if (spI < 0) { spI = tree.length; tree.push({ c: 'StarterPack', n: 'StarterPack', p: -1 }); }
          (children[String(id)] || []).forEach(function (child) { addNode(child, spI, false); });
        } else if (inst[id].cls === 'Tool' || inst[id].cls === 'HopperBin') { if (spI < 0) { spI = tree.length; tree.push({ c: 'StarterPack', n: 'StarterPack', p: -1 }); } addNode(id, spI, false); }
        else addNode(id, wsI, true);
      });
    }
    links.forEach(function (link) {
      var n = link[0], target = nodeOf[link[2]];
      if (!Number.isInteger(target)) return;
      n.a = n.a || {}; n.a.links = n.a.links || {}; n.a.links[link[1]] = target;
    });
    refsToFix.forEach(function (rf) { var t = nodeOf[rf[1]]; if (t !== undefined) { rf[0].a = rf[0].a || {}; rf[0].a.ref = t; } });
    if (parts.length > MAX_PARTS) {
      parts.sort(function (a, b) { return b.w * b.h * b.d - a.w * a.h * a.d; }); counts.dropped = parts.length - MAX_PARTS; parts.length = MAX_PARTS;
      var kept = {}; parts.forEach(function (p) { kept[p.k] = 1; }); tree.forEach(function (n) { if (n.k !== undefined && !kept[n.k]) delete n.k; });
    }
    if (model && parts.length) { // models keep their place in the original world: move them to the middle, standing on y = 0
      var mnx = Infinity, mxx = -Infinity, mny = Infinity, mnz = Infinity, mxz = -Infinity;
      parts.forEach(function (p) { mnx = Math.min(mnx, p.x); mxx = Math.max(mxx, p.x + p.w); mny = Math.min(mny, p.y); mnz = Math.min(mnz, p.z); mxz = Math.max(mxz, p.z + p.d); });
      var dx = (mnx + mxx) / 2, dz = (mnz + mxz) / 2;
      parts.forEach(function (p) { p.x = r3(p.x - dx); p.y = r3(p.y - mny); p.z = r3(p.z - dz); });
    }
    var gear = tree.filter(function (n, i) { return (n.c === 'Tool' || n.c === 'HopperBin') && tree[n.p] && tree[n.p].c === 'StarterPack'; }).length;
    var report = [];
    report.push('Imported ' + parts.length + ' parts, ' + scripts.length + ' scripts and ' + tree.length + ' objects from ' + fileName + '.');
    if (attrStats.kept) report.push(attrStats.kept + ' attributes imported.');
    if (attrStats.skipped) report.push(attrStats.skipped + ' attributes could not be read. Check scripts that use GetAttribute.');
    if (inst._unknown && inst._unknown.size) report.push('Unsupported binary properties: ' + Array.from(inst._unknown).slice(0, 20).join(', '));
    if (model) report.push('This is a model file: it was moved to the middle (or next to where your camera looks, when added to an open project).' + (gear ? ' Its tools were put in the StarterPack, so every player gets them.' : ''));
    if (!model && !parts.some(function (p) { return p.spawn; })) report.push('No SpawnLocation was found: Eggos start in the middle. Tick "Spawn" on a part.');
    if (counts.tilted) report.push(counts.tilted + ' parts kept their rotation.');
    if (counts.seats) report.push(counts.seats + ' seats: touch one to sit, jump to get up.');
    if (counts.meshed) report.push(counts.meshed + ' parts show the meshes saved by the mesh exporter.');
    if (counts.unions) report.push(counts.unions + ' unions were made again from the parts inside them.');
    if (counts.meshMissing) report.push(counts.meshMissing + ' meshes are boxes: their shape is not inside the file. Bring them in Assets, or save them inside the place with the Eggverse mesh exporter (Docs → Meshes).');
    if (counts.meshBad) report.push(counts.meshBad + ' exported meshes could not be read. Export them again.');
    if (counts.approx > 0) report.push(counts.approx + ' meshes or unions became boxes of the same size.');
    var spN = parts.filter(function (p) { return p.spawn; }).length; if (spN) report.push(spN + ' spawn point' + (spN > 1 ? 's' : '') + ' kept, facing the same way.');
    if (teams.length) report.push(teams.length + ' teams: ' + teams.map(function (t) { return t.name; }).join(', ') + '.');
    if (counts.tools) report.push(counts.tools + ' tools (' + toolNames.join(', ') + ')' + (gear ? ': ' + gear + ' in the StarterPack, players hold them and click to use them.' : '.'));
    if (scripts.length) report.push('Scripts run as they are (Roblox-style Lua). If one stops with an error, open Output in the game menu to see why.');
    if (counts.anims) report.push(counts.anims + ' animations saved in the file were converted for the Eggo.');
    if (counts.sounds) report.push(counts.sounds + ' sounds kept. Their audio is not inside the file: link your own audio files to them in Assets.');
    if (counts.clamped) report.push(counts.clamped + ' parts were bigger than 2048 studs and were cut down.');
    if (counts.out) report.push(counts.out + ' parts were too far away (more than 4000 studs) and are preserved in the tree but not rendered.');
    if (counts.dropped) report.push(counts.dropped + ' smaller parts were left out: a Nest can have 50,000 parts.');
    if (terrain) report.push('Terrain imported: ' + terrain.n.join(' × ') + ' voxels of ' + terrain.r + ' studs.');
    else if (counts.terrainBad) report.push('The terrain could not be read (' + counts.terrainBad + '). Open the place in Roblox Studio, run the Eggverse terrain exporter (Docs → Terrain), save, and convert it again.');
    
    if (counts.gui) report.push(counts.gui + ' GUI objects kept (ScreenGui, frames, text, buttons, text boxes, images): they show on the player\'s screen and their scripts run.');
    if (counts.guiOther) report.push(counts.guiOther + ' GUI objects of other kinds (VideoFrame...) were left out.');
    if (emptyScripts) report.push(emptyScripts + ' scripts contain only an export notice. Their server code is missing from the file.');
    if (bytecodeComments) report.push('Removed ' + bytecodeComments + ' redundant bytecode comments to make room for Lua source.');
    if (counts.scriptsSkipped) report.push(counts.scriptsSkipped + ' scripts did not fit (1,000 scripts, 200,000 characters each, 4 million in all).');
    if (counts.nodesCut) report.push(counts.nodesCut + ' objects did not fit (100,000 max).');
    var pics = (assets.decals || 0) + (assets.textures || 0); if (pics) report.push(pics + ' decals and textures kept on their faces. Link your own pictures to them in Assets.');
    var issues = Object.keys(noDraw).map(function (k) { return noDraw[k] + ' ' + k + ': kept as objects, not shown.'; });
    if (counts.approx > 0) issues.push(counts.approx + ' meshes or unions whose shape is not in the file: boxes of the same size until you add their mesh.');
    var svcUse = {}; scripts.forEach(function (s) { Object.keys(OFFLINE).forEach(function (k) { if (s.source.indexOf(k) >= 0) (svcUse[k] = svcUse[k] || []).push(s.name); }); });
    Object.keys(svcUse).forEach(function (k) { issues.push(k + ' (' + OFFLINE[k] + ') works in a limited way or not at all. Used by: ' + svcUse[k].slice(0, 4).join(', ') + (svcUse[k].length > 4 ? '…' : '') + '.'); });
    if (scripts.some(function (s) { return s.cls === 'Script'; })) issues.push('Server scripts run once per room, on the Eggverse server. If it is full, they run on the device of one player, and the round starts again when that player leaves (saved data stays).');
    if (issues.length) report.push('Not the same as in Roblox: ' + issues.length + ' things. See the list in the converter.');
    var st = { sky: 'day', maxPlayers: 12, tools: [] }; if (teams.length) st.teams = teams; if (gear) st.gear = gear; if (terrain) st.terrain = terrain;
    if (hour != null) st.sky = hour < 6 || hour > 18.5 ? 'night' : hour < 8 || hour > 17 ? 'warm' : 'day';
    var data = { parts: parts, scripts: scripts, settings: st, tree: tree, anims: anims };
    // only the meshes that some part uses
    var usedM = {}; parts.forEach(function (p) { if (p.mesh) usedM[p.mesh] = 1; }); tree.forEach(function (n) { if (n.g && n.g.mesh) usedM[n.g.mesh] = 1; });
    if (Object.keys(usedM).length) { data.meshes = {}; Object.keys(usedM).forEach(function (k) { if (meshes[k]) data.meshes[k] = meshes[k]; }); }
    return { data: data, report: report, issues: issues, stats: { parts: parts.length, scripts: scripts.length, objects: tree.length, gui: counts.gui, sounds: counts.sounds, pictures: pics, anims: counts.anims, tools: counts.tools } };
  }
  /* ---------- terrain, as saved by Roblox ----------
     SmoothGrid: version 1, chunks of 32 x 32 x 32 cells of 4 studs (layout described in rbx-dom pull request 444, MIT).
     ClusterGridV2 (the old blocky terrain): 16 x 4 x 16 chunks of 32 x 16 x 32 cells, each as two run-length lists, blocks and
     materials. Its order was worked out from places saved by Roblox: chunks x, y, z and cells y, z, x (the last one fastest). */
  var SMOOTH = ['Air', 'Water', 'Grass', 'Slate', 'Concrete', 'Brick', 'Sand', 'WoodPlanks', 'Rock', 'Glacier', 'Snow', 'Sandstone', 'Mud', 'Basalt', 'Ground', 'CrackedLava', 'Asphalt', 'Cobblestone', 'Ice', 'LeafyGrass', 'Salt', 'Limestone', 'Pavement'];
  var CLUSTER = ['Grass', 'Grass', 'Sand', 'Brick', 'Rock', 'Asphalt', 'Slate', 'Concrete', 'Sandstone', 'WoodPlanks', 'WoodPlanks', 'Cobblestone', 'Concrete', 'Cobblestone', 'Concrete', 'Brick', 'Ice', 'Water'];
  function groundFrom(pr) {
    var T = G.EggTerrain, chunks = []; if (!T) return null; var g = pr.SmoothGrid;
    if (g && g.length > 20) {
      if (g[0] !== 1 || g[1] !== 5) throw new Error('unknown version'); var at = 2, c = [0, 0, 0], code = SMOOTH.map(T.codeOf);
      while (at < g.length) {
        for (var k = 0; k < 3; k++) c[k] = (c[k] + (g[at + k] << 24 | g[at + k + 3] << 16 | g[at + k + 6] << 8 | g[at + k + 9])) | 0; at += 12;
        var v = new Uint8Array(32768), i = 0, any = false;
        while (i < 32768) { if (at >= g.length) throw new Error('it is cut short'); var f = g[at++], m = f & 63, full = 255, run = 1, wet = 0; if (f & 64) full = g[at++]; if (f & 128) { var n = g[at++]; if (n) run += n; else wet = g[at++]; }
          var q = m && full >= 127 ? code[m] || 2 : wet >= 127 ? code[1] : 0; if (q) { v.fill(q, i, i + run); any = true; } i += run; }
        if (i !== 32768) throw new Error('it is broken'); if (any) chunks.push([c[0] * 32, c[1] * 32, c[2] * 32, 32, v]);
      }
    } else {
      g = pr.ClusterGridV3 && pr.ClusterGridV3.length ? pr.ClusterGridV3 : pr.ClusterGridV2; if (!g || g.length < 2000) return null;
      var got = old(g); if (!got) { try { var s = new TextDecoder('utf-8', { fatal: true }).decode(g), u = new Uint8Array(s.length); for (k = 0; k < s.length; k++) u[k] = s.charCodeAt(k); got = old(u); } catch (e) { /* not text either */ } } // some tools saved the bytes as text
      if (!got) throw new Error('unknown format'); chunks = got;
    }
    if (!chunks.length) return null;
    var lo = [1 / 0, 1 / 0, 1 / 0], hi = [-1 / 0, -1 / 0, -1 / 0];
    chunks.forEach(function (c) { for (var y = 0, j = 0; y < c[3]; y++) for (var z = 0; z < 32; z++) for (var x = 0; x < 32; x++, j++) if (c[4][j]) { var p = [c[0] + x, c[1] + y, c[2] + z]; for (var k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } } });
    var step = 1, n; do { n = [0, 1, 2].map(function (k) { return Math.floor(hi[k] / step) - Math.floor(lo[k] / step) + 1; }); if (n[0] * n[1] * n[2] <= 16e6 && Math.max(n[0], n[1], n[2]) <= 2048) break; step *= 2; } while (step <= 2); if (step > 2) throw new Error('it is too big');
    var L = lo.map(function (v) { return Math.floor(v / step); }), V = new Uint8Array(n[0] * n[1] * n[2]);
    chunks.forEach(function (c) { for (var y = 0, j = 0; y < c[3]; y++) for (var z = 0; z < 32; z++) for (var x = 0; x < 32; x++, j++) if (c[4][j]) V[((Math.floor((c[1] + y) / step) - L[1]) * n[2] + Math.floor((c[2] + z) / step) - L[2]) * n[0] + Math.floor((c[0] + x) / step) - L[0]] = c[4][j]; });
    var t = T.validate({ r: 4 * step, o: L.map(function (v) { return v * 4 * step; }), n: n, d: T.encode(V) }); if (typeof t === 'string') throw new Error(t); return t;
    function old(b) {
      var at = 0, out = [], code = CLUSTER.map(T.codeOf); function runs() { var o = new Uint8Array(16384), i = 0; while (i < 16384) { if (at + 1 >= b.length) return null; var v = b[at++], c = b[at++]; if (c === 255) { c = b[at] << 8 | b[at + 1]; at += 2; } if (!c || i + c > 16384) return null; o.fill(v, i, i + c); i += c; } return o; }
      for (var k = 0; k < 1024; k++) { var s = runs(), m = s && runs(); if (!m) return null; var v = new Uint8Array(16384), any = false; for (var i = 0; i < 16384; i++) if (((s[i] >> 3) & 7) !== 5) { v[i] = code[m[i]] || 2; any = true; } if (any) out.push([(k >> 6) * 32 - 256, ((k >> 4) & 3) * 16, (k & 15) * 32 - 256, 16, v]); }
      return at === b.length ? out : null;
    }
  }
  function hashBytes(b) { var h = 2166136261; for (var i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function assetNum(v) { var m = /(\d{3,})/.exec(String(v || '')); return m ? m[1] : String(v || ''); }
  // "EGM1;nv;nf;x,y,z,...;a,b,c,..." -> positions in a unit box around the middle, its size, triangles
  var MESH_V = 20000, MESH_F = 40000;
  function readMesh(t) {
    var m = /^EGM1;(\d+);(\d+);([-\d.,e]*);([\d,]*)$/.exec(t); if (!m) return null;
    var nv = +m[1], nf = +m[2]; if (!nv || !nf || nv > MESH_V || nf > MESH_F) return null;
    var P = m[3].split(',').map(Number), I = m[4].split(',').map(Number);
    if (P.length !== nv * 3 || I.length !== nf * 3 || !P.every(isFinite) || !I.every(function (v) { return v >= 0 && v < nv && v % 1 === 0; })) return null;
    var lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (var i = 0; i < nv; i++) for (var k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i * 3 + k]); hi[k] = Math.max(hi[k], P[i * 3 + k]); }
    var size = [0, 1, 2].map(function (k) { return Math.max(1e-3, hi[k] - lo[k]); });
    var out = P.map(function (v, j) { var k = j % 3; return Math.round(((v - lo[k]) / size[k] - .5) * 1e4) / 1e4; });
    return { p: out, i: I, size: size };
  }
  // the parts a union was made from: a small model file that starts in the middle of a byte (0 to 7 bits in)
  function unshift(b) {
    var want = [0x3c, 0x72, 0x6f, 0x62, 0x6c, 0x6f, 0x78, 0x21];
    for (var sh = 0; sh < 8; sh++) for (var at = 0; at < 40 && at + 9 < b.length; at++) {
      for (var k = 0; k < 8; k++) if ((((b[at + k] << 8 | b[at + k + 1]) >> (8 - sh)) & 255) !== want[k]) break;
      if (k < 8) continue;
      var out = new Uint8Array(b.length - at); for (k = 0; k < out.length; k++) out[k] = ((b[at + k] << 8 | (b[at + k + 1] || 0)) >> (8 - sh)) & 255;
      return out;
    }
    return null;
  }
  function parseAny(buf) {
    var u8 = new Uint8Array(buf), head = utf8(u8.subarray(0, 8));
    if (head === '<roblox!') return parseBinary(u8);
    if (/^\s*(<\?xml[^>]*>\s*)?<roblox/.test(utf8(u8.subarray(0, 200)))) return parseXml(utf8(u8));
    throw new Error('this is not a .rbxl, .rbxlx, .rbxm or .rbxmx file');
  }
  // the scripts in a file you made, as plain code (for the Executor and the asset library)
  function extractScripts(buf) {
    var inst = parseAny(buf);
    return Object.keys(inst).filter(function (id) { return SCRIPTS[inst[id].cls] && String(inst[id].props.Source || '').trim(); }).map(function (id) {
      return { name: String(inst[id].props.Name || inst[id].cls).replace(/[^\w .-]/g, '').slice(0, 40) || 'Script', cls: inst[id].cls, source: String(inst[id].props.Source).slice(0, 60000) };
    });
  }
  G.EggRbx = { _parse: parseAny, _unshift: unshift, convert: convert, extractScripts: extractScripts, _lz4: lz4 };
  if (typeof module === 'object' && module.exports) module.exports = G.EggRbx;
})(typeof window !== 'undefined' ? window : this);
