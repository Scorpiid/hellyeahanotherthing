/** Pixel-level helpers for the regional map: loading, painting, flood-fill, rendering. */

export const MAX_DIM = 1000; // longest side of the working image, in pixels

// ── Loading ───────────────────────────────────────────────────

/** Reads an image file, scales it down to MAX_DIM and returns a compact JPEG data URL. */
export function loadMapImage(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Please choose an image file.'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.onload = () => {
            const img = new Image();
      img.onerror = () => reject(new Error('That image could not be opened.'));
      img.onload = () => {
                // SVGs without intrinsic size report 0 — fall back to something sensible.
        const w0 = img.naturalWidth || 1000, h0 = img.naturalHeight || 700;
        const k = Math.min(1, MAX_DIM / Math.max(w0, h0)) || 1;
        const width = Math.max(1, Math.round(w0 * k)), height = Math.max(1, Math.round(h0 * k));
        const c = document.createElement('canvas');
        c.width = width; c.height = height;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#ffffff';           // transparent PNGs/SVGs sit on white
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
                resolve({ dataUrl: c.toDataURL('image/jpeg', 0.88), width, height });
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('image failed to load'));
    i.src = src;
  });
}

/** Raw RGBA pixels of the base map (used by the paint-bucket to find border lines). */
export async function readPixels(dataUrl: string, w: number, h: number): Promise<Uint8ClampedArray> {
  const img = await loadImg(dataUrl);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

// ── Painted-zone (label) map  ───────────────────────────────────
// One byte per pixel = zone id. Persisted as a greyscale PNG (flat colours compress very well).

export function encodeLabels(labels: Uint8Array, w: number, h: number): string {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  const im = ctx.createImageData(w, h);
  const d = im.data;
  for (let i = 0, j = 0; i < labels.length; i++, j += 4) {
    const v = labels[i];
    d[j] = v; d[j + 1] = v; d[j + 2] = v; d[j + 3] = 255; // opaque, so nothing is premultiplied away
  }
  ctx.putImageData(im, 0, 0);
  return c.toDataURL('image/png');
}

export async function decodeLabels(dataUrl: string, w: number, h: number): Promise<Uint8Array> {
  const img = await loadImg(dataUrl);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = d[j];
  return out;
}

// ── Painting ──────────────────────────────────────────────────

export function stamp(labels: Uint8Array, w: number, h: number, cx: number, cy: number, r: number, id: number) {
  const r2 = r * r;
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(h - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    const dx = Math.sqrt(Math.max(0, r2 - dy * dy));
    const x0 = Math.max(0, Math.ceil(cx - dx)), x1 = Math.min(w - 1, Math.floor(cx + dx));
    const row = y * w;
    for (let x = x0; x <= x1; x++) labels[row + x] = id;
  }
}

export function strokeLine(
  labels: Uint8Array, w: number, h: number,
  x0: number, y0: number, x1: number, y1: number, r: number, id: number,
) {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const step = Math.max(1, r / 2.5);
  const n = Math.max(1, Math.ceil(dist / step));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    stamp(labels, w, h, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, id);
  }
}

/**
 * Paint-bucket: fills the connected area whose colour is within `tol` of the clicked
 * pixel, so the fill stops at the map's own border lines. Returns pixels filled.
 */
export function floodFill(
  labels: Uint8Array, px: Uint8ClampedArray, w: number, h: number,
  sx: number, sy: number, id: number, tol: number,
): number {
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return 0;
  const seed = sy * w + sx;
  const r0 = px[seed * 4], g0 = px[seed * 4 + 1], b0 = px[seed * 4 + 2];
  const visited = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let sp = 0, filled = 0;
  const ok = (p: number) => {
    const j = p * 4;
    return Math.abs(px[j] - r0) <= tol && Math.abs(px[j + 1] - g0) <= tol && Math.abs(px[j + 2] - b0) <= tol;
  };
  stack[sp++] = seed; visited[seed] = 1;
  while (sp > 0) {
    const p = stack[--sp];
    labels[p] = id; filled++;
    const x = p % w;
    if (x > 0)         { const n = p - 1; if (!visited[n] && ok(n)) { visited[n] = 1; stack[sp++] = n; } }
    if (x < w - 1)     { const n = p + 1; if (!visited[n] && ok(n)) { visited[n] = 1; stack[sp++] = n; } }
    if (p >= w)        { const n = p - w; if (!visited[n] && ok(n)) { visited[n] = 1; stack[sp++] = n; } }
    if (p < w * h - w) { const n = p + w; if (!visited[n] && ok(n)) { visited[n] = 1; stack[sp++] = n; } }
  }
  return filled;
}

// ── Geometry ──────────────────────────────────────────────────

export interface ZoneGeom { id: number; area: number; cx: number; cy: number }

/** Area and a label anchor for every painted zone (centroid, snapped onto the zone itself). */
export function computeGeometry(labels: Uint8Array, w: number, h: number): Map<number, ZoneGeom> {
  const sum = new Map<number, { n: number; sx: number; sy: number }>();
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const id = labels[i];
      if (!id) continue;
      let s = sum.get(id);
      if (!s) { s = { n: 0, sx: 0, sy: 0 }; sum.set(id, s); }
      s.n++; s.sx += x; s.sy += y;
    }
  }
  const out = new Map<number, ZoneGeom>();
  sum.forEach((s, id) => out.set(id, { id, area: s.n, cx: s.sx / s.n, cy: s.sy / s.n }));
  // Snap each anchor to the zone pixel nearest its centroid (matters for C-shaped / island zones).
  const best = new Map<number, { d: number; x: number; y: number }>();
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const id = labels[i];
      if (!id) continue;
      const g = out.get(id)!;
      const d = (x - g.cx) ** 2 + (y - g.cy) ** 2;
      const b = best.get(id);
      if (!b || d < b.d) best.set(id, { d, x, y });
    }
  }
  best.forEach((b, id) => { const g = out.get(id)!; g.cx = b.x; g.cy = b.y; });
  return out;
}

// ── Rendering ─────────────────────────────────────────────────

export const pack = (r: number, g: number, b: number, a: number) =>
  ((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255); // little-endian RGBA

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [148, 163, 184];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Draws the label map to a canvas through a colour look-up table (index = zone id). */
export function paintOverlay(
  ctx: CanvasRenderingContext2D, buf: { im: ImageData | null },
  labels: Uint8Array, w: number, h: number,
  lut: Uint32Array, borderColor: number | null,
) {
  if (!buf.im || buf.im.width !== w || buf.im.height !== h) buf.im = ctx.createImageData(w, h);
  const out = new Uint32Array(buf.im.data.buffer);
  const n = w * h;
  for (let i = 0; i < n; i++) out[i] = lut[labels[i]];
  if (borderColor !== null) {
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const id = labels[i];
        if (!id) continue;
        if ((x > 0 && labels[i - 1] !== id) || (x < w - 1 && labels[i + 1] !== id) ||
            (y > 0 && labels[i - w] !== id) || (y < h - 1 && labels[i + w] !== id)) {
          out[i] = borderColor;
        }
      }
    }
  }
  ctx.putImageData(buf.im, 0, 0);
}

// ── SVG helpers ───────────────────────────────────────────────

/** Path for a donut slice between angles a0..a1 (radians, 0 = 12 o'clock, clockwise). */
export function donutSlice(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  const full = a1 - a0 >= Math.PI * 2 - 1e-4;
  if (full) {
    return [
      `M ${cx - r1} ${cy} a ${r1} ${r1} 0 1 0 ${2 * r1} 0 a ${r1} ${r1} 0 1 0 ${-2 * r1} 0`,
      `M ${cx - r0} ${cy} a ${r0} ${r0} 0 1 1 ${2 * r0} 0 a ${r0} ${r0} 0 1 1 ${-2 * r0} 0 Z`,
    ].join(' ');
  }
  const p = (r: number, a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const [x0, y0] = p(r1, a0), [x1, y1] = p(r1, a1), [x2, y2] = p(r0, a1), [x3, y3] = p(r0, a0);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${x0} ${y0} A ${r1} ${r1} 0 ${large} 1 ${x1} ${y1} L ${x2} ${y2} A ${r0} ${r0} 0 ${large} 0 ${x3} ${y3} Z`;
}

export function fmtNum(n: number): string {
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'K';
  return String(Math.round(n));
}
