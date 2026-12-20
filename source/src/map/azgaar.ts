import type { MapZone } from '../store/mapStore';
import { ZONE_COLORS } from '../store/mapStore';

/** Importer for Azgaar's Fantasy Map Generator exports (JSON and SVG). Native .map saves are not supported. */
export type Level = 'states' | 'provinces';
export interface AzInfo { kind: 'json' | 'svg'; name: string; states: number; provinces: number; hasPop: boolean }
export interface AzResult { image: { dataUrl: string; w: number; h: number }; labels: Uint8Array; zones: MapZone[] }

const MAXDIM = 1000;
const JMAX = 1400; // resolution of generated relief maps
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const cssColor = (c: unknown, fb: string) => (typeof c === 'string' && /^(#|rgb|hsl)/i.test(c) ? c : fb);

function boxBlur(src: Float32Array, W: number, H: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length), w = 2 * r + 1;
  for (let y = 0; y < H; y++) { let acc = 0; const row = y * W;
    for (let x = -r; x <= r; x++) acc += src[row + Math.min(W - 1, Math.max(0, x))];
    for (let x = 0; x < W; x++) { tmp[row + x] = acc / w; acc += src[row + Math.min(W - 1, x + r + 1)] - src[row + Math.max(0, x - r)]; } }
  for (let x = 0; x < W; x++) { let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(H - 1, Math.max(0, y)) * W + x];
    for (let y = 0; y < H; y++) { out[y * W + x] = acc / w; acc += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x]; } }
  return out;
}

// ───────── JSON ─────────
type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const col = <T,>(src: any, key: string, i: number): T | undefined => (Array.isArray(src) ? src[i]?.[key] : src?.[key]?.[i]); // eslint-disable-line @typescript-eslint/no-explicit-any
const len = (src: any) => (Array.isArray(src) ? src.length : (src?.i?.length ?? src?.v?.length ?? src?.state?.length ?? 0)); // eslint-disable-line @typescript-eslint/no-explicit-any

function jsonParts(j: Obj) {
  const pk: Obj = j.pack ?? j;
  const cells = pk.cells, verts = pk.vertices;
  if (!cells || !verts) throw new Error('This JSON has no cell geometry. In Azgaar use Export → JSON (the full export), not a partial one.');
  return { pk, cells, verts, states: (pk.states ?? []) as Obj[], provinces: (pk.provinces ?? []) as Obj[] };
}
export function inspectJson(j: Obj): AzInfo {
  const { pk, states, provinces } = jsonParts(j);
  const ok = (a: Obj[]) => a.filter((s, i) => i > 0 && s && !s.removed && s.name).length;
  return { kind: 'json', name: j.info?.mapName ?? 'Azgaar map', states: ok(states), provinces: ok(provinces), hasPop: !!pk.cells };
}

function fillPoly(labels: Uint8Array | Float32Array, W: number, H: number, pts: [number, number][], id: number) {
  let y0 = Infinity, y1 = -Infinity; for (const p of pts) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  for (let y = Math.max(0, Math.ceil(y0 - 0.5)); y <= Math.min(H - 1, Math.floor(y1 - 0.5)); y++) {
    const yc = y + 0.5, xs: number[] = [];
    for (let k = 0; k < pts.length; k++) { const a = pts[k], b = pts[(k + 1) % pts.length]; if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) xs.push(a[0] + ((yc - a[1]) / (b[1] - a[1])) * (b[0] - a[0])); }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x <= Math.min(W - 1, Math.floor(xs[k + 1] - 0.5)); x++) labels[y * W + x] = id;
  }
}

export function importJson(j: Obj, level: Level, usePop: boolean): AzResult {
  const { pk, cells, verts, states, provinces } = jsonParts(j);
  const n = len(cells); if (!n) throw new Error('No cells found in this file.');
  const vp = (i: number): [number, number] => (Array.isArray(verts) ? verts[i]?.p : verts.p?.[i]) ?? [0, 0];
  const nv = len(verts) || (Array.isArray(verts) ? verts.length : verts.p?.length ?? 0);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < nv; i++) { const [x, y] = vp(i); if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; }
  if (!isFinite(minX)) throw new Error('Vertex data is missing from this file.');
  const k = JMAX / Math.max(maxX - minX, maxY - minY); const W = Math.max(2, Math.round((maxX - minX) * k)), H = Math.max(2, Math.round((maxY - minY) * k));
  const tr = ([x, y]: [number, number]): [number, number] => [(x - minX) * k, (y - minY) * k];
  const owner = (i: number) => (col<number>(cells, level === 'states' ? 'state' : 'province', i) ?? 0);
  const list = level === 'states' ? states : provinces;
  // zone ids: sequential 1..255 over valid entries
  const idMap = new Map<number, number>(); const zones: MapZone[] = [];
  list.forEach((s, i) => { if (i === 0 || !s || s.removed || !s.name || zones.length >= 255) return; const id = zones.length + 1; idMap.set(i, id);
    zones.push({ id, name: String(s.name), color: cssColor(s.color, ZONE_COLORS[(id - 1) % ZONE_COLORS.length]), pop: 0 }); });
  if (!zones.length) throw new Error(`No ${level} in this map. Generate or add some in Azgaar first.`);
  const rate = Number(j.settings?.populationRate ?? pk.populationRate ?? 1000) || 1000;
  const labels = new Uint8Array(W * H);
  const N = W * H; const hf = new Float32Array(N), lm = new Float32Array(N), dp = new Float32Array(N), wm = new Float32Array(N);
  const feats: Obj[] = pk.features ?? [];
  const polyOf = (c: number) => { const v: number[] | undefined = col<number[]>(cells, 'v', c); return v?.map(i => tr(vp(i))); };
  const popSum = new Map<number, number>();
  for (let c = 0; c < n; c++) {
    const poly = polyOf(c); if (!poly || poly.length < 3) continue;
    const h = col<number>(cells, 'h', c) ?? 30; const own = owner(c); const zid = idMap.get(own) ?? 0;
    const f = col<number>(cells, 'f', c); const lake = f !== undefined && feats[f]?.type === 'lake';
    const land = h >= 20 && !lake;
    if (land) { fillPoly(hf, W, H, poly, clamp((h - 20) / 70, 0, 1.15)); fillPoly(lm, W, H, poly, 1);
      if (zid) { fillPoly(labels, W, H, poly, zid); popSum.set(zid, (popSum.get(zid) ?? 0) + (col<number>(cells, 'pop', c) ?? 0)); } }
    else { fillPoly(dp, W, H, poly, lake ? 0.12 : clamp((20 - h) / 20, 0.02, 1)); fillPoly(wm, W, H, poly, 1); }
  }
  // water pixels the polygons missed count as water
  for (let i = 0; i < N; i++) if (!lm[i] && !wm[i]) { wm[i] = 1; dp[i] = 0.5; }
  const spacing = Math.sqrt(N / Math.max(1, n));
  const r1 = Math.max(2, Math.round(spacing * 0.55)), r2 = Math.max(4, Math.round(spacing * 2.4));
  const bl = (a: Float32Array, r: number) => boxBlur(boxBlur(boxBlur(a, W, H, r), W, H, r), W, H, r);
  const bH = bl(hf, r1), bL = bl(lm, r1), bD = bl(dp, r2), bW = bl(wm, r2), cp = bl(lm, r2);
  const isLand = new Uint8Array(N); for (let i = 0; i < N; i++) isLand[i] = bL[i] > 0.5 ? 1 : 0;
  const elev = new Float32Array(N); for (let i = 0; i < N; i++) elev[i] = isLand[i] ? bH[i] / Math.max(0.2, bL[i]) : 0;
  // keep regions on the smoothed coastline: drop labels in water, grow labels into coastal land
  for (let i = 0; i < N; i++) if (!isLand[i]) labels[i] = 0;
  for (let pass = 0; pass < 4; pass++) { const nx = labels.slice(); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (isLand[i] && !labels[i]) nx[i] = labels[i - 1] || labels[i + 1] || labels[i - W] || labels[i + W]; } labels.set(nx); }
  const base = document.createElement('canvas'); base.width = W; base.height = H; const g = base.getContext('2d')!;
  const im = g.createImageData(W, H), d = im.data;
  // fractal detail: Azgaar's cells are coarse, so add ridged/fbm texture that grows with altitude
  const lat = (ix: number, iy: number) => { let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vn = (x: number, y: number) => { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = lat(ix, iy), b = lat(ix + 1, iy), c = lat(ix, iy + 1), e = lat(ix + 1, iy + 1); return a + (b - a) * ux + (c - a) * uy + (a - b - c + e) * ux * uy; };
  const L0 = Math.max(10, spacing * 3.2);
  const fbm = new Float32Array(N), ridge = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let f = 0, r = 0, amp = 0.5, fr = 1 / L0;
    for (let o = 0; o < 6; o++) { const n = vn(x * fr + o * 17.3, y * fr + o * 9.1); f += (n - 0.5) * 2 * amp; r += (1 - Math.abs(n * 2 - 1)) * amp; amp *= 0.52; fr *= 2.03; }
    fbm[y * W + x] = f; ridge[y * W + x] = r; }
  const sstep = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const ed = new Float32Array(N);
  for (let i = 0; i < N; i++) if (isLand[i]) { const e = elev[i]; const a = 0.012 + 0.2 * sstep(0.08, 0.55, e); ed[i] = e + a * (0.55 * fbm[i] + 0.9 * (ridge[i] - 0.5) * sstep(0.12, 0.5, e)); }
  const mix = (a: number[], b: number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const RAMP: [number, number[]][] = [[0, [168, 200, 134]], [0.09, [194, 214, 150]], [0.24, [232, 224, 174]], [0.42, [224, 204, 146]], [0.62, [196, 166, 114]], [0.8, [166, 144, 116]], [1.05, [236, 233, 226]]];
  const ramp = (e: number) => { for (let kk = 1; kk < RAMP.length; kk++) if (e <= RAMP[kk][0]) { const [e0, c0] = RAMP[kk - 1], [e1, c1] = RAMP[kk]; return mix(c0, c1, (e - e0) / (e1 - e0)); } return RAMP[RAMP.length - 1][1]; };
  const zf = 55;
  const at = (arr: Float32Array, x: number, y: number) => arr[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
  // sea floor relief (subtle) from depth + noise
  const sea = new Float32Array(N); for (let i = 0; i < N; i++) sea[i] = (bW[i] > 0.05 ? bD[i] / bW[i] : 0.5) * 0.6 + fbm[i] * 0.12 + ridge[i] * 0.08;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; let c: number[];
    if (isLand[i]) {
      c = ramp(elev[i]);
      const dx = (at(ed, x + 1, y) - at(ed, x - 1, y)) * zf, dy = (at(ed, x, y + 1) - at(ed, x, y - 1)) * zf;
      const sh = (dx * 0.62 + dy * 0.62 + 0.5) / Math.hypot(dx, dy, 1) ; // north-west light
      const k = 0.80 + 0.55 * clamp(sh, -0.2, 1) * 0.9 + (lat(x, y) - 0.5) * 0.025;
      const cool = clamp(0.3 - elev[i], 0, 0.3) / 0.3; // a touch greener near sea level
      c = [c[0] * k * (1 - 0.03 * cool), c[1] * k, c[2] * k * (1 - 0.05 * cool)];
    } else {
      const depth = bW[i] > 0.05 ? bD[i] / bW[i] : 0.5; const shelf = clamp(cp[i] * 2.4 - depth * 0.5, 0, 1);
      const t = clamp(0.1 + shelf * 1.1 - depth * 0.25, 0, 1);
      c = mix(mix([70, 128, 186], [112, 170, 214], clamp(1 - depth, 0, 1)), [208, 238, 248], t * t);
      const dx = (at(sea, x + 1, y) - at(sea, x - 1, y)) * 40, dy = (at(sea, x, y + 1) - at(sea, x, y - 1)) * 40;
      const k = 0.93 + 0.14 * clamp((dx * 0.6 + dy * 0.6) / Math.hypot(dx, dy, 1) * (1 - t) + 0.5 * (1 - t), -1, 1);
      c = [c[0] * k, c[1] * k, c[2] * k];
    }
    const o = i * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
  }
  // region borders (only between two regions, not along coasts)
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const a = labels[y * W + x], r = labels[y * W + x + 1], b2 = labels[(y + 1) * W + x];
    if ((a && r && a !== r) || (a && b2 && a !== b2)) { const o = (y * W + x) * 4; d[o] = d[o] * 0.3 + 78 * 0.7; d[o + 1] = d[o + 1] * 0.3 + 66 * 0.7; d[o + 2] = d[o + 2] * 0.3 + 70 * 0.7; }
  }
  g.putImageData(im, 0, 0);
  // rivers, if the export has them
  try {
    const rivers: Obj[] = pk.rivers ?? []; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const rv of rivers) { const ids: number[] = rv.cells ?? []; if (ids.length < 4) continue;
      const pts = ids.map(c => (c >= 0 ? col<[number, number]>(cells, 'p', c) : undefined)).filter(Boolean).map(p => tr(p as [number, number]));
      if (pts.length < 4) continue;
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let q = 1; q < pts.length - 1; q++) { const mx = (pts[q][0] + pts[q + 1][0]) / 2, my = (pts[q][1] + pts[q + 1][1]) / 2; g.quadraticCurveTo(pts[q][0], pts[q][1], mx, my); }
      g.strokeStyle = 'rgba(86,150,200,.85)'; g.lineWidth = clamp(0.7 + pts.length / 60, 0.7, 2.4); g.stroke(); }
  } catch { /* rivers are optional */ }
  // populations
  const stateObj = (id: number) => list[[...idMap.entries()].find(([, v]) => v === id)![0]];
  for (const z of zones) {
    const s = stateObj(z.id); let p = 0;
    if (usePop) { const fromState = (Number(s.rural) || 0) + (Number(s.urban) || 0); p = fromState > 0 ? fromState * rate : (popSum.get(z.id) ?? 0) * rate; }
    z.pop = Math.round(p) || 1_000_000;
  }
  return { image: { dataUrl: base.toDataURL('image/jpeg', 0.9), w: W, h: H }, labels, zones };
}

// ───────── SVG ─────────
function parseSvg(text: string) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  if (doc.querySelector('parsererror') || !doc.documentElement || doc.documentElement.nodeName.toLowerCase() !== 'svg') throw new Error('That file is not a valid SVG.');
  return doc;
}
const svgPaths = (doc: Document, level: Level) => Array.from(doc.querySelectorAll(level === 'states' ? '#statesBody path, g[id="statesBody"] path' : '#provincesBody path, g[id="provincesBody"] path')) as SVGPathElement[];
const nameFor = (doc: Document, level: Level, id: string) => {
  const n = id.replace(/\D/g, ''); const sel = level === 'states' ? [`#stateLabel${n}`, `#textPath_stateLabel${n}`] : [`#provinceLabel${n}`];
  for (const s of sel) { const t = doc.querySelector(s)?.textContent?.trim(); if (t) return t; }
  return '';
};
export function inspectSvg(text: string): AzInfo {
  const doc = parseSvg(text); const s = svgPaths(doc, 'states').length, p = svgPaths(doc, 'provinces').length;
  if (!s && !p) throw new Error('No states found in this SVG. In Azgaar, make sure the States layer is visible before using Export → SVG.');
  return { kind: 'svg', name: 'Azgaar SVG', states: s, provinces: p, hasPop: false };
}
export async function importSvg(text: string, level: Level): Promise<AzResult> {
  const doc = parseSvg(text); const root = doc.documentElement as unknown as SVGSVGElement;
  const vb = (root.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  const sw = vb.length === 4 && vb[2] > 0 ? vb[2] : parseFloat(root.getAttribute('width') ?? '1000') || 1000;
  const sh = vb.length === 4 && vb[3] > 0 ? vb[3] : parseFloat(root.getAttribute('height') ?? '700') || 700;
  const k = MAXDIM / Math.max(sw, sh); const W = Math.round(sw * k), H = Math.round(sh * k);
  const ox = vb.length === 4 ? vb[0] : 0, oy = vb.length === 4 ? vb[1] : 0;
  // base picture: the SVG itself
  if (!root.getAttribute('xmlns')) root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  root.setAttribute('width', String(W)); root.setAttribute('height', String(H)); if (vb.length !== 4) root.setAttribute('viewBox', `0 0 ${sw} ${sh}`);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }));
  const base = document.createElement('canvas'); base.width = W; base.height = H; const g = base.getContext('2d')!;
  await new Promise<void>((res, rej) => { const i = new Image(); i.onload = () => { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(i, 0, 0, W, H); res(); }; i.onerror = () => rej(new Error('The browser could not draw this SVG.')); i.src = url; });
  URL.revokeObjectURL(url);
  let dataUrl: string; try { dataUrl = base.toDataURL('image/png'); } catch { throw new Error('The SVG contains content the browser will not let us copy. Export a PNG from Azgaar instead and attach it as a plain image.'); }
  // zones: rasterise each path as a mask
  const paths = svgPaths(doc, level); const labels = new Uint8Array(W * H); const zones: MapZone[] = [];
  const m = document.createElement('canvas'); m.width = W; m.height = H; const mg = m.getContext('2d', { willReadFrequently: true })!;
  const seen = new Map<string, number>();
  for (const el of paths) {
    const dAttr = el.getAttribute('d'); if (!dAttr) continue;
    const key = el.getAttribute('id') ?? `p${zones.length}`; let zid = seen.get(key);
    if (!zid) { if (zones.length >= 255) break; zid = zones.length + 1; seen.set(key, zid);
      zones.push({ id: zid, name: nameFor(doc, level, key) || `${level === 'states' ? 'State' : 'Province'} ${zid}`, color: cssColor(el.getAttribute('fill'), ZONE_COLORS[(zid - 1) % ZONE_COLORS.length]), pop: 1_000_000 }); }
    mg.clearRect(0, 0, W, H); mg.setTransform(k, 0, 0, k, -ox * k, -oy * k); mg.fillStyle = '#000'; mg.fill(new Path2D(dAttr)); mg.setTransform(1, 0, 0, 1, 0, 0);
    const a = mg.getImageData(0, 0, W, H).data; for (let i = 0; i < W * H; i++) if (a[i * 4 + 3] > 127 && !labels[i]) labels[i] = zid;
  }
  if (!zones.length) throw new Error('No regions could be read from this SVG.');
  return { image: { dataUrl, w: W, h: H }, labels, zones };
}
