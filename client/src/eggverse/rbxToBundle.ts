// @ts-nocheck -- byte-level decoder: indexes are bounds-checked by the format logic, which noUncheckedIndexedAccess cannot see. Covered by the converter checks instead.
/**
 * Eggverse: reads a place or model file (.rbxl / .rbxm binary, .rbxlx / .rbxmx XML) in the
 * browser and turns it into a playtest bundle (the format the Eggverse client plays).
 *
 * Written for Eggverse. Nothing is downloaded: content ids in the file (images, meshes,
 * sounds, animations) become placeholders unless the game's own Asset Delivery map
 * (assets the creator uploaded to Eggverse) has a copy of them.
 */
import { decompress as zstd } from 'fzstd';
import type { BundleAsset, BundleInstance, BundleScript, PlaytestBundle } from '../bundle/validateBundle.ts';

type Val = unknown;
interface RawInst { cls: string; props: Record<string, Val>; parent: number; ref: number; order: number }
export interface ConvertOptions {
  fileName?: string;
  /** content id (e.g. "rbxassetid://123") -> same-origin URL in Eggverse Asset Delivery */
  assetMap?: Record<string, string>;
}
/** A KeyframeSequence found inside the file, ready to upload as an Animation asset (parseAnimationClip format). */
export interface ExtractedClip { instanceId: string; name: string; clip: Record<string, unknown> }
export interface ConvertResult { bundle: PlaytestBundle; clips: ExtractedClip[]; stats: { instances: number; scripts: number; assets: number; placeholders: number; skippedProps: string[] } }

/* ---------------- enums (value -> name), by property name ---------------- */
const E = (enumName: string, names: Record<number, string>) => ({ enumName, names });
const SURFACE = E('SurfaceType', { 0: 'Smooth', 1: 'Glue', 2: 'Weld', 3: 'Studs', 4: 'Inlet', 5: 'Universal', 6: 'Hinge', 7: 'Motor', 8: 'SteppingMotor', 10: 'SmoothNoOutlines' });
const AUTOSIZE = E('AutomaticSize', { 0: 'None', 1: 'X', 2: 'Y', 3: 'XY' });
const SCROLLINSET = E('ScrollBarInset', { 0: 'None', 1: 'ScrollBar', 2: 'Always' });
const ENUMS: Record<string, { enumName: string; names: Record<number, string> }> = {
  Material: E('Material', { 256: 'Plastic', 272: 'SmoothPlastic', 288: 'Neon', 512: 'Wood', 528: 'WoodPlanks', 784: 'Marble', 788: 'Basalt', 800: 'Slate', 804: 'CrackedLava', 816: 'Concrete', 820: 'Limestone', 832: 'Granite', 836: 'Pavement', 848: 'Brick', 864: 'Pebble', 880: 'Cobblestone', 896: 'Rock', 912: 'Sandstone', 1040: 'CorrodedMetal', 1056: 'DiamondPlate', 1072: 'Foil', 1088: 'Metal', 1280: 'Grass', 1284: 'LeafyGrass', 1296: 'Sand', 1312: 'Fabric', 1328: 'Snow', 1344: 'Mud', 1360: 'Ground', 1376: 'Asphalt', 1392: 'Salt', 1536: 'Ice', 1552: 'Glacier', 1568: 'Glass', 1584: 'ForceField', 1792: 'Air', 2048: 'Water' }),
  Shape: E('PartType', { 0: 'Ball', 1: 'Block', 2: 'Cylinder', 3: 'Wedge', 4: 'CornerWedge' }),
  TopSurface: SURFACE, BottomSurface: SURFACE, LeftSurface: SURFACE, RightSurface: SURFACE, FrontSurface: SURFACE, BackSurface: SURFACE,
  Face: E('NormalId', { 0: 'Right', 1: 'Top', 2: 'Back', 3: 'Left', 4: 'Bottom', 5: 'Front' }),
  MeshType: E('MeshType', { 0: 'Head', 1: 'Torso', 2: 'Wedge', 3: 'Sphere', 4: 'Cylinder', 5: 'FileMesh', 6: 'Brick', 7: 'Prism', 8: 'Pyramid', 9: 'ParallelRamp', 10: 'RightAngleRamp', 11: 'CornerWedge' }),
  RigType: E('HumanoidRigType', { 0: 'R6', 1: 'R15' }),
  TextXAlignment: E('TextXAlignment', { 0: 'Left', 1: 'Right', 2: 'Center' }),
  TextYAlignment: E('TextYAlignment', { 0: 'Top', 1: 'Center', 2: 'Bottom' }),
  FillDirection: E('FillDirection', { 0: 'Horizontal', 1: 'Vertical' }),
  HorizontalAlignment: E('HorizontalAlignment', { 0: 'Center', 1: 'Left', 2: 'Right' }),
  VerticalAlignment: E('VerticalAlignment', { 0: 'Center', 1: 'Top', 2: 'Bottom' }),
  SortOrder: E('SortOrder', { 0: 'Name', 1: 'Custom', 2: 'LayoutOrder' }),
  SizeConstraint: E('SizeConstraint', { 0: 'RelativeXY', 1: 'RelativeXX', 2: 'RelativeYY' }),
  ScaleType: E('ScaleType', { 0: 'Stretch', 1: 'Slice', 2: 'Tile', 3: 'Fit', 4: 'Crop' }),
  ZIndexBehavior: E('ZIndexBehavior', { 0: 'Global', 1: 'Sibling' }),
  BorderMode: E('BorderMode', { 0: 'Outline', 1: 'Middle', 2: 'Inset' }),
  AutomaticSize: AUTOSIZE, AutomaticCanvasSize: AUTOSIZE,
  ScrollingDirection: E('ScrollingDirection', { 1: 'X', 2: 'Y', 4: 'XY' }),
  VerticalScrollBarPosition: E('VerticalScrollBarPosition', { 0: 'Right', 1: 'Left' }),
  VerticalScrollBarInset: SCROLLINSET, HorizontalScrollBarInset: SCROLLINSET,
  ElasticBehavior: E('ElasticBehavior', { 0: 'WhenScrollable', 1: 'Always', 2: 'Never' }),
  ApplyStrokeMode: E('ApplyStrokeMode', { 0: 'Contextual', 1: 'Border' }),
  TextTruncate: E('TextTruncate', { 0: 'None', 1: 'AtEnd', 2: 'SplitWord' }),
  TextDirection: E('TextDirection', { 0: 'Auto', 1: 'LeftToRight', 2: 'RightToLeft' }),
  ResampleMode: E('ResamplerMode', { 0: 'Default', 1: 'Pixelated' }),
  StartCorner: E('StartCorner', { 0: 'TopLeft', 1: 'TopRight', 2: 'BottomLeft', 3: 'BottomRight' }),
  AspectType: E('AspectType', { 0: 'FitWithinMaxSize', 1: 'ScaleWithParentSize' }),
  DominantAxis: E('DominantAxis', { 0: 'Width', 1: 'Height' }),
  EasingStyle: E('EasingStyle', { 0: 'Linear', 1: 'Sine', 2: 'Back', 3: 'Quad', 4: 'Quart', 5: 'Quint', 6: 'Bounce', 7: 'Elastic', 8: 'Exponential', 9: 'Circular', 10: 'Cubic' }),
  EasingDirection: E('EasingDirection', { 0: 'In', 1: 'Out', 2: 'InOut' }),
  Priority: E('AnimationPriority', { 0: 'Idle', 1: 'Movement', 2: 'Action', 3: 'Action2', 4: 'Action3', 5: 'Action4', 1000: 'Core' }),
  RollOffMode: E('RollOffMode', { 0: 'Inverse', 1: 'Linear', 2: 'LinearSquare', 3: 'InverseTapered' }),
  AccessoryType: E('AccessoryType', { 0: 'Unknown', 1: 'Hat', 2: 'Hair', 3: 'Face', 4: 'Neck', 5: 'Shoulder', 6: 'Front', 7: 'Back', 8: 'Waist' }),
  RunContext: E('RunContext', { 0: 'Legacy', 1: 'Server', 2: 'Client', 3: 'Plugin' }),
  Style: E('Style', { 0: 'Custom' }),
  Font: E('Font', { 0: 'Legacy', 1: 'Arial', 2: 'ArialBold', 3: 'SourceSans', 4: 'SourceSansBold', 5: 'SourceSansLight', 6: 'SourceSansItalic', 7: 'Bodoni', 8: 'Garamond', 9: 'Cartoon', 10: 'Code', 11: 'Highway', 12: 'SciFi', 13: 'Arcade', 14: 'Fantasy', 15: 'Antique', 16: 'SourceSansSemibold', 17: 'Gotham', 18: 'GothamSemibold', 19: 'GothamBold', 20: 'GothamBlack', 21: 'AmaticSC', 22: 'Bangers', 23: 'Creepster', 24: 'DenkOne', 25: 'Fondamento', 26: 'FredokaOne', 27: 'GrenzeGotisch', 28: 'IndieFlower', 29: 'JosefinSans', 30: 'Jura', 31: 'Kalam', 32: 'LuckiestGuy', 33: 'Merriweather', 34: 'Michroma', 35: 'Nunito', 36: 'Oswald', 37: 'PatrickHand', 38: 'PermanentMarker', 39: 'Roboto', 40: 'RobotoCondensed', 41: 'RobotoMono', 42: 'Sarpanch', 43: 'SpecialElite', 44: 'TitilliumWeb', 45: 'Ubuntu', 46: 'BuilderSans', 47: 'BuilderSansMedium', 48: 'BuilderSansBold', 49: 'BuilderSansExtraBold', 50: 'Arimo', 51: 'ArimoBold' }),
};
const POSE_EASE = E('PoseEasingStyle', { 0: 'Linear', 1: 'Constant', 2: 'Elastic', 3: 'Cubic', 4: 'Bounce', 5: 'CubicV2' });
const POSE_DIR = E('PoseEasingDirection', { 0: 'In', 1: 'Out', 2: 'InOut' });
const WEIGHTS: Record<number, string> = { 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Heavy' };

/* Content properties and the kind of asset they hold */
const ASSET_PROPS: Record<string, string> = {
  ShirtTemplate: 'image', PantsTemplate: 'image', Graphic: 'image', MeshId: 'mesh', TextureID: 'image', TextureId: 'image', Texture: 'image',
  Image: 'image', HoverImage: 'image', PressedImage: 'image', TopImage: 'image', MidImage: 'image', BottomImage: 'image', SoundId: 'sound', AnimationId: 'animation',
  SkyboxBk: 'image', SkyboxDn: 'image', SkyboxFt: 'image', SkyboxLf: 'image', SkyboxRt: 'image', SkyboxUp: 'image', SunTextureId: 'image', MoonTextureId: 'image', ColorMap: 'image',
};
/* stored names -> public names */
const RENAME: Record<string, string> = { size: 'Size', shape: 'Shape', Color3uint8: 'Color', Health_XML: 'Health', MeshContent: 'MeshId', TextureContent: 'TextureID', WorldPivotData: 'WorldPivot', ImageContent: 'Image', xmlRead_MaxDistance_3: 'RollOffMaxDistance', archivable: 'Archivable' };
/* engine-only blobs nobody plays with */
const DROP = new Set(['PhysicsData', 'MeshData', 'ChildData', 'ModelMeshData', 'PhysicalConfigData', 'InitialSize', 'PhysicsGrid', 'SmoothGrid', 'MaterialColors', 'ScriptGuid', 'LinkedSource', 'SourceAssetId', 'UniqueId', 'HistoryId', 'Capabilities', 'DefinesCapabilities', 'formFactorRaw', 'Velocity', 'RotVelocity', 'AssemblyLinearVelocity', 'AssemblyAngularVelocity', 'CollisionGroupId', 'NeedsPivotMigration', 'Source', 'AttributesSerialize', 'Tags', 'Name', 'ModelStreamingMode', 'LevelOfDetail', 'ScaleFactor', 'CachedFaceId', 'AeroMeshData', 'FluidFidelityInternal']);

/* ---------------- binary format ---------------- */
class Reader {
  o = 0; v: DataView; b: Uint8Array;
  constructor(b: Uint8Array) { this.b = b; this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  u8() { return this.b[this.o++]; }
  u16() { const x = this.v.getUint16(this.o, true); this.o += 2; return x; }
  u32() { const x = this.v.getUint32(this.o, true); this.o += 4; return x; }
  f32() { const x = this.v.getFloat32(this.o, true); this.o += 4; return x; }
  f64() { const x = this.v.getFloat64(this.o, true); this.o += 8; return x; }
  bytes(n: number) { if (this.o + n > this.b.length) throw new Error('The file ends too early'); const x = this.b.subarray(this.o, this.o + n); this.o += n; return x; }
  str() { return utf8(this.bytes(this.u32())); }
  left() { return this.b.length - this.o; }
}
const dec = new TextDecoder('utf-8');
const utf8 = (b: Uint8Array) => dec.decode(b);
function lz4(src: Uint8Array, outLen: number): Uint8Array {
  const out = new Uint8Array(outLen); let i = 0, o = 0; const n = src.length;
  while (i < n) {
    const tok = src[i++]; let lit = tok >> 4, b: number;
    if (lit === 15) do { b = src[i++]; lit += b; } while (b === 255 && i < n);
    if (i + lit > n || o + lit > outLen) throw new Error('Broken compressed chunk');
    out.set(src.subarray(i, i + lit), o); i += lit; o += lit;
    if (i >= n) break;
    const off = src[i] | (src[i + 1] << 8); i += 2;
    let ml = tok & 15;
    if (ml === 15) do { b = src[i++]; ml += b; } while (b === 255 && i < n);
    ml += 4;
    let p = o - off; if (!off || p < 0 || o + ml > outLen) throw new Error('Broken compressed chunk');
    for (let k = 0; k < ml; k++) out[o++] = out[p++];
  }
  return out;
}
function inter(r: Reader, n: number, w = 4): Uint32Array {
  const b = r.bytes(n * w), out = new Uint32Array(n);
  for (let i = 0; i < n; i++) { let x = 0; for (let k = 0; k < w; k++) x = x * 256 + b[i + k * n]; out[i] = x >>> 0; }
  return out;
}
const zz = (v: number) => (v >>> 1) ^ -(v & 1);
const fb = new DataView(new ArrayBuffer(4));
const rf = (v: number) => { fb.setUint32(0, ((v >>> 1) | ((v & 1) << 31)) >>> 0); return fb.getFloat32(0); };
const floats = (r: Reader, n: number) => Array.from(inter(r, n), rf);
function refs(r: Reader, n: number) { const a = inter(r, n), out = new Array<number>(n); let acc = 0; for (let i = 0; i < n; i++) { acc += zz(a[i]); out[i] = acc; } return out; }
const NORMALS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
function rotFromId(id: number): number[] {
  const X = NORMALS[Math.floor((id - 1) / 6)], Y = NORMALS[(id - 1) % 6];
  if (!X || !Y) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
  return [X[0], Y[0], Z[0], X[1], Y[1], Z[1], X[2], Y[2], Z[2]];
}
const v3 = (x: number, y: number, z: number) => ({ $type: 'Vector3', value: [x, y, z] });
const c3 = (r: number, g: number, b: number) => ({ $type: 'Color3', value: [r, g, b] });
const cf = (p: number[], rot: number[]) => ({ $type: 'CFrame', value: { position: p, rotation: rot } });
const REF = Symbol('ref');

function readValues(c: Reader, type: number, n: number, shared: Uint8Array[]): Val[] | null {
  const out = new Array<Val>(n);
  switch (type) {
    case 0x01: for (let i = 0; i < n; i++) out[i] = c.bytes(c.u32()); return out; // string or binary; decided later
    case 0x02: for (let i = 0; i < n; i++) out[i] = c.u8() !== 0; return out;
    case 0x03: { const a = inter(c, n); for (let i = 0; i < n; i++) out[i] = zz(a[i]); return out; }
    case 0x04: return floats(c, n);
    case 0x05: for (let i = 0; i < n; i++) out[i] = c.f64(); return out;
    case 0x06: { const s = floats(c, n), o = inter(c, n); for (let i = 0; i < n; i++) out[i] = { $type: 'UDim', value: [s[i], zz(o[i])] }; return out; }
    case 0x07: { const sx = floats(c, n), sy = floats(c, n), ox = inter(c, n), oy = inter(c, n); for (let i = 0; i < n; i++) out[i] = { $type: 'UDim2', value: [sx[i], zz(ox[i]), sy[i], zz(oy[i])] }; return out; }
    case 0x0B: { const u = inter(c, n); for (let i = 0; i < n; i++) out[i] = { $type: 'BrickColor', value: u[i] }; return out; }
    case 0x0C: { const R = floats(c, n), G = floats(c, n), B = floats(c, n); for (let i = 0; i < n; i++) out[i] = c3(R[i], G[i], B[i]); return out; }
    case 0x0D: { const x = floats(c, n), y = floats(c, n); for (let i = 0; i < n; i++) out[i] = { $type: 'Vector2', value: [x[i], y[i]] }; return out; }
    case 0x0E: { const x = floats(c, n), y = floats(c, n), z = floats(c, n); for (let i = 0; i < n; i++) out[i] = v3(x[i], y[i], z[i]); return out; }
    case 0x10: case 0x1E: {
      const rots = new Array<number[]>(n);
      for (let i = 0; i < n; i++) { const id = c.u8(); if (id === 0) { const m: number[] = []; for (let k = 0; k < 9; k++) m.push(c.f32()); rots[i] = m; } else rots[i] = rotFromId(id); }
      const x = floats(c, n), y = floats(c, n), z = floats(c, n);
      if (type === 0x1E) { // OptionalCFrame: then a bool array (0x02) saying which ones exist
        const t = c.u8(); if (t !== 0x02) return null; const has: boolean[] = []; for (let i = 0; i < n; i++) has.push(c.u8() !== 0);
        for (let i = 0; i < n; i++) out[i] = has[i] ? cf([x[i], y[i], z[i]], rots[i]) : undefined; return out;
      }
      for (let i = 0; i < n; i++) out[i] = cf([x[i], y[i], z[i]], rots[i]); return out;
    }
    case 0x12: { const u = inter(c, n); for (let i = 0; i < n; i++) out[i] = { $enum: u[i] }; return out; }
    case 0x13: return refs(c, n).map((r) => ({ [REF]: r }));
    case 0x14: for (let i = 0; i < n; i++) out[i] = v3(c.v.getInt16(c.o, true), c.v.getInt16(c.o + 2, true), c.v.getInt16(c.o + 4, true)), c.o += 6; return out;
    case 0x15: for (let i = 0; i < n; i++) { const k = c.u32(), kp: number[][] = []; for (let j = 0; j < k; j++) kp.push([c.f32(), c.f32(), c.f32()]); out[i] = { $type: 'NumberSequence', value: kp }; } return out;
    case 0x16: for (let i = 0; i < n; i++) { const k = c.u32(), kp: unknown[] = []; for (let j = 0; j < k; j++) { const t = c.f32(), r = c.f32(), g = c.f32(), b = c.f32(); c.f32(); kp.push([t, [r, g, b]]); } out[i] = { $type: 'ColorSequence', value: kp }; } return out;
    case 0x17: for (let i = 0; i < n; i++) out[i] = { $type: 'NumberRange', value: { min: c.f32(), max: c.f32() } }; return out;
    case 0x18: { const a = floats(c, n), b = floats(c, n), d = floats(c, n), e = floats(c, n); for (let i = 0; i < n; i++) out[i] = { $type: 'Rect', value: { min: [a[i], b[i]], max: [d[i], e[i]] } }; return out; }
    case 0x19: for (let i = 0; i < n; i++) { const custom = c.u8(); if (custom) { const v = [c.f32(), c.f32(), c.f32(), c.f32(), c.f32()]; if (custom >= 2) c.f32(); void v; out[i] = undefined; } else out[i] = undefined; } return out; // physical properties: not played with yet
    case 0x1A: { const r = c.bytes(n), g = c.bytes(n), b = c.bytes(n); for (let i = 0; i < n; i++) out[i] = c3(r[i] / 255, g[i] / 255, b[i] / 255); return out; }
    case 0x1B: { const b = c.bytes(n * 8); for (let i = 0; i < n; i++) { let hi = 0, lo = 0; for (let q = 0; q < 4; q++) { hi = hi * 256 + b[i + q * n]; lo = lo * 256 + b[i + (q + 4) * n]; } const u = hi * 4294967296 + lo; out[i] = (lo & 1) ? -Math.floor(u / 2) - 1 : Math.floor(u / 2); } return out; }
    case 0x1C: { const idx = inter(c, n); for (let i = 0; i < n; i++) out[i] = shared[idx[i]] ?? new Uint8Array(0); return out; }
    case 0x20: for (let i = 0; i < n; i++) { const family = c.str(), w = c.u16(), st = c.u8(); c.str(); out[i] = { $type: 'Font', value: { family, weight: WEIGHTS[w] ?? 'Regular', style: st ? 'Italic' : 'Normal' } }; } return out;
    case 0x22: { // Content: a kind per value, then the URIs
      const kinds = inter(c, n), count = c.u32(), urls: string[] = [];
      if (count > n) return null;
      for (let i = 0; i < count; i++) urls.push(c.str());
      let k = 0; for (let i = 0; i < n; i++) out[i] = zz(kinds[i]) === 1 ? urls[k++] : '';
      return out;
    }
    default: return null;
  }
}

function parseBinary(u8: Uint8Array, skipped: Set<string>): Map<number, RawInst> {
  const r = new Reader(u8); r.o = 32;
  const classes = new Map<number, { name: string; ids: number[] }>(), inst = new Map<number, RawInst>(), shared: Uint8Array[] = [];
  let total = 0, order = 0;
  while (r.left() >= 16) {
    const name = utf8(r.bytes(4)).replace(/\0/g, ''), clen = r.u32(), ulen = r.u32(); r.u32();
    total += ulen;
    if (ulen > 256 * 1024 * 1024 || total > 1024 * 1024 * 1024) throw new Error('This place is too large to open in the browser');
    const raw = r.bytes(clen || ulen);
    const body = !clen ? raw : (raw[0] === 0x28 && raw[1] === 0xb5 && raw[2] === 0x2f && raw[3] === 0xfd) ? zstd(raw, new Uint8Array(ulen)) : lz4(raw, ulen);
    const c = new Reader(body);
    if (name === 'SSTR') { c.u32(); const count = c.u32(); for (let i = 0; i < count; i++) { c.bytes(16); shared.push(c.bytes(c.u32())); } }
    else if (name === 'INST') {
      const cid = c.u32(), cname = c.str(); c.u8(); const n = c.u32();
      const ids = refs(c, n); classes.set(cid, { name: cname, ids });
      for (const id of ids) inst.set(id, { cls: cname, props: {}, parent: -1, ref: id, order: order++ });
      if (inst.size > 2_000_000) throw new Error('Too many objects in this place');
    } else if (name === 'PROP') {
      const pc = classes.get(c.u32()), pname = c.str(), type = c.u8();
      if (!pc) continue;
      let vals: Val[] | null = null;
      try { vals = readValues(c, type, pc.ids.length, shared); } catch { vals = null; }
      if (!vals) { skipped.add(pc.name + '.' + pname); continue; }
      for (let i = 0; i < pc.ids.length; i++) inst.get(pc.ids[i])!.props[pname] = vals[i];
    } else if (name === 'PRNT') {
      c.u8(); const n = c.u32(); const ch = refs(c, n), pa = refs(c, n);
      for (let j = 0; j < n; j++) { const x = inst.get(ch[j]); if (x) x.parent = pa[j]; }
    } else if (name === 'END') break;
  }
  return inst;
}

/* ---------------- XML format ---------------- */
function parseXml(text: string, skipped: Set<string>): Map<number, RawInst> {
  const doc = new DOMParser().parseFromString(text.replace(/^\uFEFF/, ''), 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('This XML file is broken');
  const inst = new Map<number, RawInst>(), refIds = new Map<string, number>(); let next = 1, order = 0;
  const sharedStrings = new Map<string, Uint8Array>();
  doc.querySelectorAll('SharedStrings > SharedString').forEach((s) => sharedStrings.set(s.getAttribute('md5') ?? '', b64(s.textContent ?? '')));
  const refOf = (k: string) => { if (!refIds.has(k)) refIds.set(k, next++); return refIds.get(k)!; };
  const kid = (e: Element, n: string) => { for (const x of Array.from(e.children)) if (x.tagName === n) return x; return null; };
  const num = (e: Element, n: string) => parseFloat(kid(e, n)?.textContent ?? '0');
  const walk = (el: Element, parent: number) => {
    for (const item of Array.from(el.children)) {
      if (item.tagName !== 'Item') continue;
      const id = refOf(item.getAttribute('referent') ?? 'x' + next);
      const raw: RawInst = { cls: item.getAttribute('class') ?? 'Folder', props: {}, parent, ref: id, order: order++ };
      inst.set(id, raw);
      const props = kid(item, 'Properties');
      if (props) for (const p of Array.from(props.children)) {
        const pname = p.getAttribute('name') ?? '', t = p.tagName, txt = p.textContent ?? '';
        let v: Val;
        switch (t) {
          case 'string': case 'ProtectedString': v = new TextEncoder().encode(txt); break;
          case 'BinaryString': v = b64(txt); break;
          case 'bool': v = txt.trim() === 'true'; break;
          case 'int': case 'int64': case 'float': case 'double': v = parseFloat(txt); if (pname === 'BrickColor') v = { $type: 'BrickColor', value: v }; break;
          case 'token': v = { $enum: parseInt(txt, 10) }; break;
          case 'Vector3': v = v3(num(p, 'X'), num(p, 'Y'), num(p, 'Z')); break;
          case 'Vector2': v = { $type: 'Vector2', value: [num(p, 'X'), num(p, 'Y')] }; break;
          case 'CoordinateFrame': case 'OptionalCoordinateFrame': {
            const e = t === 'OptionalCoordinateFrame' ? kid(p, 'CFrame') : p; if (!e) { v = undefined; break; }
            v = cf([num(e, 'X'), num(e, 'Y'), num(e, 'Z')], ['R00', 'R01', 'R02', 'R10', 'R11', 'R12', 'R20', 'R21', 'R22'].map((k) => num(e, k))); break;
          }
          case 'Color3': v = kid(p, 'R') ? c3(num(p, 'R'), num(p, 'G'), num(p, 'B')) : (() => { const u = parseInt(txt, 10) >>> 0; return c3(((u >> 16) & 255) / 255, ((u >> 8) & 255) / 255, (u & 255) / 255); })(); break;
          case 'Color3uint8': { const u = parseInt(txt, 10) >>> 0; v = c3(((u >> 16) & 255) / 255, ((u >> 8) & 255) / 255, (u & 255) / 255); break; }
          case 'UDim': v = { $type: 'UDim', value: [num(p, 'S'), num(p, 'O')] }; break;
          case 'UDim2': v = { $type: 'UDim2', value: [num(p, 'XS'), num(p, 'XO'), num(p, 'YS'), num(p, 'YO')] }; break;
          case 'Ref': v = txt.trim() && txt.trim() !== 'null' ? { [REF]: refOf(txt.trim()) } : { [REF]: -1 }; break;
          case 'Content': { const u = kid(p, 'url'); v = u ? (u.textContent ?? '') : ''; break; }
          case 'NumberSequence': { const a = txt.trim().split(/\s+/).map(Number), kp: number[][] = []; for (let i = 0; i + 2 < a.length; i += 3) kp.push([a[i], a[i + 1], a[i + 2]]); v = { $type: 'NumberSequence', value: kp }; break; }
          case 'ColorSequence': { const a = txt.trim().split(/\s+/).map(Number), kp: unknown[] = []; for (let i = 0; i + 4 < a.length; i += 5) kp.push([a[i], [a[i + 1], a[i + 2], a[i + 3]]]); v = { $type: 'ColorSequence', value: kp }; break; }
          case 'NumberRange': { const a = txt.trim().split(/\s+/).map(Number); v = { $type: 'NumberRange', value: { min: a[0] ?? 0, max: a[1] ?? 0 } }; break; }
          case 'Rect2D': { const mn = kid(p, 'min'), mx = kid(p, 'max'); v = { $type: 'Rect', value: { min: [mn ? num(mn, 'X') : 0, mn ? num(mn, 'Y') : 0], max: [mx ? num(mx, 'X') : 0, mx ? num(mx, 'Y') : 0] } }; break; }
          case 'Font': { const fam = kid(p, 'Family'); const w = parseInt(kid(p, 'Weight')?.textContent ?? '400', 10); v = { $type: 'Font', value: { family: (fam && kid(fam, 'url')?.textContent) || '', weight: WEIGHTS[w] ?? 'Regular', style: (kid(p, 'Style')?.textContent ?? 'Normal').trim() } }; break; }
          case 'SharedString': v = sharedStrings.get(txt.trim()) ?? new Uint8Array(0); break;
          default: skipped.add(raw.cls + '.' + pname); continue;
        }
        raw.props[pname] = v;
      }
      walk(item, id);
    }
  };
  walk(doc.documentElement, -1);
  return inst;
}
function b64(s: string): Uint8Array { try { return Uint8Array.from(atob(s.replace(/\s/g, '')), (ch) => ch.charCodeAt(0)); } catch { return new Uint8Array(0); } }

/* ---------------- attributes & tags ---------------- */
function attributesOf(bytes: Uint8Array): Record<string, unknown> | undefined {
  if (!bytes || !bytes.length) return undefined;
  const c = new Reader(bytes), out: Record<string, unknown> = {};
  try {
    const n = c.u32();
    for (let i = 0; i < n && i < 512; i++) {
      const key = c.str(), t = c.u8(); let v: unknown;
      if (t === 0x02) v = c.str(); else if (t === 0x03) v = c.u8() !== 0; else if (t === 0x05) v = c.f32(); else if (t === 0x06) v = c.f64();
      else if (t === 0x09) v = { $type: 'UDim', value: [c.f32(), c.u32() | 0] };
      else if (t === 0x0A) { const a = c.f32(), b = c.u32() | 0, d = c.f32(), e = c.u32() | 0; v = { $type: 'UDim2', value: [a, b, d, e] }; }
      else if (t === 0x0E) v = { $type: 'BrickColor', value: c.u32() };
      else if (t === 0x0F) v = c3(c.f32(), c.f32(), c.f32());
      else if (t === 0x10) v = { $type: 'Vector2', value: [c.f32(), c.f32()] };
      else if (t === 0x11) v = v3(c.f32(), c.f32(), c.f32());
      else if (t === 0x1B) v = { $type: 'NumberRange', value: { min: c.f32(), max: c.f32() } };
      else break; // a type we don't read: stop here, the rest can't be found
      out[key] = v;
    }
  } catch { /* keep what was read */ }
  return Object.keys(out).length ? out : undefined;
}

/* ---------------- tree -> bundle ---------------- */
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'instance';
const isText = (b: Uint8Array) => { try { new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(0, 4096)); return true; } catch { return false; } };

export function rbxToBundle(data: ArrayBuffer | Uint8Array, opts: ConvertOptions = {}): ConvertResult {
  const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
  const skipped = new Set<string>();
  const head = utf8(u8.subarray(0, 16));
  let raw: Map<number, RawInst>;
  if (head.startsWith('<roblox!')) raw = parseBinary(u8, skipped);
  else if (/^\s*(<\?xml|<roblox)/.test(utf8(u8.subarray(0, 64)).replace(/^\uFEFF/, ''))) raw = parseXml(utf8(u8), skipped);
  else throw new Error('This is not a place or model file (.rbxl, .rbxlx, .rbxm, .rbxmx)');

  const kids = new Map<number, RawInst[]>();
  for (const r of raw.values()) { const k = kids.get(r.parent) ?? []; k.push(r); kids.set(r.parent, k); }
  const nameOf = (r: RawInst) => { const n = r.props.Name; return n instanceof Uint8Array ? utf8(n) : typeof n === 'string' ? n : r.cls; };
  const idOf = new Map<number, string>(), ordered: { r: RawInst; id: string; parent: string }[] = [];
  const assign = (parentRef: number, parentId: string) => {
    const list = (kids.get(parentRef) ?? []).slice().sort((a, b) => nameOf(a) < nameOf(b) ? -1 : nameOf(a) > nameOf(b) ? 1 : a.cls < b.cls ? -1 : a.cls > b.cls ? 1 : a.order - b.order);
    const used = new Set<string>();
    for (const r of list) {
      const base = parentId + '/' + slug(nameOf(r)); let id = base, n = 2;
      while (used.has(id)) id = base + '-' + n++;
      used.add(id); idOf.set(r.ref, id); ordered.push({ r, id, parent: parentId }); assign(r.ref, id);
    }
  };
  // a model file has no services: put its objects in the Workspace
  const top = kids.get(-1) ?? [];
  const isPlace = top.some((r) => r.cls === 'Workspace');
  const instances: BundleInstance[] = [{ id: 'game', className: 'DataModel', name: opts.fileName?.replace(/\.[^.]+$/, '') || 'Game', parentId: null }];
  if (isPlace) assign(-1, 'game');
  else { instances.push({ id: 'game/workspace', className: 'Workspace', name: 'Workspace', parentId: 'game' }); assign(-1, 'game/workspace'); }

  const assets = new Map<string, BundleAsset>(), scripts: BundleScript[] = [];
  const map = opts.assetMap ?? {};
  const asset = (uri: string, kind: string) => {
    if (!uri || assets.has(uri)) return;
    const local = map[uri] ?? map[uri.replace(/^rbxassetid:\/\//, '').replace(/^.*[?&]id=(\d+).*$/, '$1')];
    assets.set(uri, local ? { assetId: uri, kind, placeholder: false, localPath: local } : { assetId: uri, kind, placeholder: true });
  };
  for (const { r, id, parent } of ordered) {
    const props: Record<string, unknown> = {};
    for (const [k0, v0] of Object.entries(r.props)) {
      if (DROP.has(k0)) continue;
      const k = RENAME[k0] ?? k0;
      let v: unknown = v0;
      if (v instanceof Uint8Array) { if (v.length > 200_000 || !isText(v)) continue; v = utf8(v); }
      if (v && typeof v === 'object' && REF in (v as object)) { const t = (v as Record<symbol, number>)[REF]; v = { $type: 'Ref', value: t >= 0 && idOf.has(t) ? idOf.get(t)! : null }; }
      else if (v && typeof v === 'object' && '$enum' in (v as object)) {
        const n = (v as { $enum: number }).$enum;
        const tbl = r.cls === 'Pose' && k === 'EasingStyle' ? POSE_EASE : r.cls === 'Pose' && k === 'EasingDirection' ? POSE_DIR : ENUMS[k];
        v = { $type: 'Enum', value: { enum: tbl?.enumName ?? k, name: tbl?.names[n] ?? String(n) } };
      }
      if (v === undefined) continue;
      if (typeof v === 'number' && !Number.isFinite(v)) continue;
      if (ASSET_PROPS[k] && typeof v === 'string') asset(v, ASSET_PROPS[k]);
      props[k] = v;
    }
    if (r.cls === 'Lighting' && typeof props.TimeOfDay === 'string' && props.ClockTime === undefined) {
      const [h, m, s] = (props.TimeOfDay as string).split(':').map(Number); props.ClockTime = (h || 0) + (m || 0) / 60 + (s || 0) / 3600;
    }
    const out: BundleInstance = { id, className: r.cls, name: nameOf(r), parentId: parent };
    if (Object.keys(props).length) out.properties = props;
    const at = r.props.AttributesSerialize; if (at instanceof Uint8Array) { const a = attributesOf(at); if (a) out.attributes = a; }
    const tg = r.props.Tags; if (tg instanceof Uint8Array && tg.length) out.tags = utf8(tg).split('\0').filter(Boolean).sort();
    instances.push(out);
    if (r.cls === 'Script' || r.cls === 'LocalScript' || r.cls === 'ModuleScript') {
      const src = r.props.Source; const rc = r.props.RunContext as { $enum?: number } | undefined;
      scripts.push({ instanceId: id, runContext: r.cls === 'LocalScript' ? 'client' : r.cls === 'ModuleScript' ? 'module' : rc && rc.$enum === 2 ? 'client' : 'server', source: src instanceof Uint8Array ? utf8(src) : typeof src === 'string' ? src : '' });
    }
  }
  const list = [...assets.values()];
  const clips = extractClips(instances);
  return {
    clips,
    bundle: { schemaVersion: 1, meta: { gameName: instances[0].name, exportedAt: new Date().toISOString(), exporterVersion: 'eggverse-rbx-1', sourceRbxl: opts.fileName }, instances, scripts, assets: list, warnings: [] },
    stats: { instances: instances.length, scripts: scripts.length, assets: list.length, placeholders: list.filter((a) => a.placeholder).length, skippedProps: [...skipped].slice(0, 50) },
  };
}

/* ---------------- animations embedded in the file ----------------
 * Games often keep their animations as KeyframeSequences (e.g. AnimSaves). These become JSON clips that the
 * creator uploads to the Eggverse Asset Delivery as Animation assets. Nothing is ever fetched from elsewhere. */
type Inst = PlaytestBundle['instances'][number];
function typed(v: unknown): Record<string, unknown> | undefined {
  return v && typeof v === 'object' && 'value' in (v as object) ? (v as { value: Record<string, unknown> }).value : undefined;
}
export function extractClips(instances: Inst[]): ExtractedClip[] {
  const kids = new Map<string, Inst[]>();
  for (const i of instances) if (i.parentId) { const l = kids.get(i.parentId) ?? []; l.push(i); kids.set(i.parentId, l); }
  const out: ExtractedClip[] = [];
  const pose = (p: Inst): Record<string, unknown> => {
    const pr = (p.properties ?? {}) as Record<string, unknown>;
    const cfv = typed(pr.CFrame);
    const style = typed(pr.EasingStyle), dir = typed(pr.EasingDirection);
    const o: Record<string, unknown> = { name: p.name };
    if (cfv && Array.isArray(cfv.position) && Array.isArray(cfv.rotation)) o.cframe = { position: cfv.position, rotation: cfv.rotation };
    if (typeof pr.Weight === 'number') o.weight = pr.Weight;
    if (style && typeof style.name === 'string') o.easingStyle = style.name;
    if (dir && typeof dir.name === 'string') o.easingDirection = dir.name;
    const ch = (kids.get(p.id) ?? []).filter((c) => c.className === 'Pose').map(pose);
    if (ch.length) o.children = ch;
    return o;
  };
  for (const ks of instances) {
    if (ks.className !== 'KeyframeSequence') continue;
    const pr = (ks.properties ?? {}) as Record<string, unknown>;
    const keyframes = (kids.get(ks.id) ?? []).filter((k) => k.className === 'Keyframe').map((k) => {
      const kp = (k.properties ?? {}) as Record<string, unknown>;
      const ch = kids.get(k.id) ?? [];
      const markers = ch.filter((c) => c.className === 'KeyframeMarker').map((m) => ({ name: m.name, value: String(((m.properties ?? {}) as Record<string, unknown>).Value ?? '') }));
      return { time: typeof kp.Time === 'number' ? kp.Time : 0, name: k.name, poses: ch.filter((c) => c.className === 'Pose').map(pose), ...(markers.length ? { markers } : {}) };
    });
    if (!keyframes.length) continue;
    const pri = typed(pr.Priority);
    out.push({ instanceId: ks.id, name: ks.name, clip: { name: ks.name, loop: pr.Loop === true, ...(pri && typeof pri.name === 'string' ? { priority: pri.name } : {}), keyframes } });
  }
  return out;
}
