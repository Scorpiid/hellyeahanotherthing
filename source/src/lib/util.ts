import { FIRST_MALE, FIRST_FEMALE, LAST } from './namelist';
import type { Gender } from '../types';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
export const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export const rint = (a: number, b: number) => Math.floor(rnd(a, b + 1));
export const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, Math.random()))) * Math.cos(2 * Math.PI * Math.random());
export const shuffle = <T,>(a: T[]) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** Unique-ish random names. Pass names already in use to avoid duplicates. */
export function nameMaker(taken: Iterable<string> = []) {
  const used = new Set(taken);
  return (g: Gender = Math.random() < 0.5 ? 'm' : 'f') => {
    for (let i = 0; i < 40; i++) {
      const first = g === 'f' ? pick(FIRST_FEMALE) : g === 'm' ? pick(FIRST_MALE) : pick([...FIRST_MALE, ...FIRST_FEMALE]);
      const n = `${first} ${pick(LAST)}`;
      if (!used.has(n)) { used.add(n); return n; }
    }
    const n = `${pick(FIRST_MALE)} ${pick(LAST)}-${pick(LAST)}`; used.add(n); return n;
  };
}

export const leanLabel = (v: number) =>
  v < -66 ? 'Far left' : v < -33 ? 'Left' : v < -10 ? 'Centre-left' : v <= 10 ? 'Centre' : v <= 33 ? 'Centre-right' : v <= 66 ? 'Right' : 'Far right';

/** Left (red) → centre (grey-violet) → right (blue). */
export function leanColor(v: number) {
  const t = clamp((v + 100) / 200, 0, 1);
  const h = 8 + t * 222;            // 8 (red) … 230 (blue)
  return `hsl(${h} ${60 + 15 * (1 - Math.abs(t - 0.5) * 2)}% ${50}%)`;
}
/** Text colour that stays readable against both themes. */
export const legible = (c: string) => `color-mix(in srgb, ${c} 62%, rgb(var(--ink)))`;
export const fmtPct = (n: number, d = 1) => `${n.toFixed(d)}%`;
export const ordinal = (n: number) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

export function download(name: string, data: string | Blob, type = 'application/json') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export const readText = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error('Could not read file')); r.readAsText(f); });

/** Resizes an uploaded image to a square-ish 256px PNG data URL (for party logos). */
export function fileToLogo(file: File): Promise<string> {
  return new Promise((res, rej) => {
    if (!file.type.startsWith('image/')) return rej(new Error('Please choose an image file'));
    const r = new FileReader();
    r.onerror = () => rej(new Error('Could not read file'));
    r.onload = () => {
      const img = new Image();
      img.onerror = () => rej(new Error('Image could not be opened'));
      img.onload = () => {
        const k = Math.min(1, 256 / Math.max(img.naturalWidth || 256, img.naturalHeight || 256));
        const w = Math.max(1, Math.round((img.naturalWidth || 256) * k)), h = Math.max(1, Math.round((img.naturalHeight || 256) * k));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d')!.drawImage(img, 0, 0, w, h);
        res(c.toDataURL('image/png'));
      };
      img.src = String(r.result);
    };
    r.readAsDataURL(file);
  });
}
