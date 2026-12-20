import type { System } from '../types';
import { allocateSeatsByRegion, generateRegionalShares, type ModelParty } from './regional';
import { clamp, gauss, sum } from './util';

export const SYSTEMS: Record<System, { name: string; blurb: string; threshold: boolean }> = {
  dhondt: { name: "D'Hondt (list PR)", blurb: 'Proportional; slightly favours larger parties.', threshold: true },
  'sainte-lague': { name: 'Sainte-Laguë (list PR)', blurb: 'Proportional; more even towards small parties.', threshold: true },
  hare: { name: 'Hare quota (largest remainder)', blurb: 'Proportional; very close to exact vote shares.', threshold: true },
  fptp: { name: 'First past the post', blurb: 'One winner per constituency; big parties are over-rewarded.', threshold: false },
  parallel: { name: 'Parallel (half FPTP, half list)', blurb: 'Half the seats by constituency, half by D\'Hondt list, not compensated.', threshold: true },
  mmp: { name: 'Mixed-member proportional', blurb: 'Constituency winners + list seats top up to a proportional total (may add overhang seats).', threshold: true },
};

/** Divisor / quota methods. `votes` are shares or counts; parties under the threshold % are excluded. */
export function allocate(method: 'dhondt' | 'sainte-lague' | 'hare', pct: Record<string, number>, seats: number, threshold: number): Record<string, number> {
  const tot = sum(Object.values(pct));
  const live = Object.entries(pct).filter(([, v]) => tot > 0 && (v / tot) * 100 >= threshold && v > 0);
  const out: Record<string, number> = {};
  Object.keys(pct).forEach(k => { out[k] = 0; });
  if (!live.length || seats <= 0) return out;
  if (method === 'hare') {
    const lt = sum(live.map(([, v]) => v)), quota = lt / seats;
    let left = seats;
    const rem: [string, number][] = [];
    for (const [id, v] of live) { const q = Math.floor(v / quota); out[id] = q; left -= q; rem.push([id, v / quota - q]); }
    rem.sort((a, b) => b[1] - a[1]);
    for (let i = 0; left > 0; i = (i + 1) % rem.length, left--) out[rem[i][0]]++;
    return out;
  }
  const div = (n: number) => method === 'dhondt' ? n + 1 : 2 * n + 1;
  for (let s = 0; s < seats; s++) {
    let best = live[0][0], bv = -1;
    for (const [id, v] of live) { const q = v / div(out[id]); if (q > bv) { bv = q; best = id; } }
    out[best]++;
  }
  return out;
}

export interface Region { id: number; name: string; pop: number }

export function apportionInt(weights: number[], total: number): number[] {
  const s = sum(weights);
  const exact = weights.map(w => (s > 0 ? (w / s) * total : total / weights.length));
  const base = exact.map(Math.floor);
  let left = total - sum(base);
  const order = exact.map((e, i) => ({ i, f: e - Math.floor(e) })).sort((a, b) => b.f - a.f);
  for (let k = 0; left > 0 && order.length; k = (k + 1) % order.length, left--) base[order[k].i]++;
  return base;
}

/** Regional shares with random variation around the national numbers (used when no regional model is on). */
export function noisyShares(regions: Region[], national: Record<string, number>, spread = 0.45): Record<number, Record<string, number>> {
  const out: Record<number, Record<string, number>> = {};
  for (const r of regions) {
    const row: Record<string, number> = {}; let t = 0;
    for (const [id, v] of Object.entries(national)) { row[id] = Math.max(0.01, v) * Math.exp(gauss() * spread); t += row[id]; }
    for (const id in row) row[id] = (row[id] / t) * 100;
    out[r.id] = row;
  }
  return out;
}

export interface SimInput {
  system: System; pct: Record<string, number>; seats: number; threshold: number;
  regions: Region[]; shares?: Record<number, Record<string, number>>; // regional shares if a model exists
}
export interface SimOutput { seats: Record<string, number>; regional: Record<string, Record<string, number>>; notes: string[]; total: number }

const addCell = (m: Record<string, Record<string, number>>, p: string, r: string, n = 1) => { (m[p] ??= {})[r] = (m[p][r] ?? 0) + n; };

/** Elects a chamber. Works with or without regions; returns seats per party and per (party, region). */
export function simulate(inp: SimInput): SimOutput {
  const { system, pct, threshold } = inp;
  const regions = inp.regions.length ? inp.regions : [{ id: 0, name: '—', pop: 1 }];
  const notes: string[] = [];
  const shares = inp.shares ?? noisyShares(regions, pct);
  const ids = Object.keys(pct);
  const regional: Record<string, Record<string, number>> = {};
  const seatsOf = (t: Record<string, number>) => t;

  const constituencies = (n: number) => {
    const per = apportionInt(regions.map(r => r.pop), n);
    const won: Record<string, number> = {}; ids.forEach(i => { won[i] = 0; });
    regions.forEach((r, ri) => {
      for (let c = 0; c < per[ri]; c++) {
        let best = '', bv = -1;
        for (const id of ids) {
          const v = Math.max(0.01, shares[r.id]?.[id] ?? pct[id]) * Math.exp(gauss() * 0.32);
          if (v > bv) { bv = v; best = id; }
        }
        won[best]++; addCell(regional, best, r.name);
      }
    });
    return won;
  };
  const place = (byParty: Record<string, number>) => {
    const zs = regions.map(r => ({ id: r.id, name: r.name, pop: r.pop }));
    const al = allocateSeatsByRegion(byParty, zs, shares);
    for (const p in al) for (const r in al[p]) addCell(regional, p, r, al[p][r]);
  };

  let seats: Record<string, number> = {};
  if (system === 'dhondt' || system === 'sainte-lague' || system === 'hare') {
    seats = allocate(system, pct, inp.seats, threshold); place(seats);
  } else if (system === 'fptp') {
    seats = constituencies(inp.seats);
  } else if (system === 'parallel') {
    const half = Math.floor(inp.seats / 2);
    const c = constituencies(half), l = allocate('dhondt', pct, inp.seats - half, threshold);
    place(l); ids.forEach(i => { seats[i] = (c[i] ?? 0) + (l[i] ?? 0); });
  } else { // mmp
    const half = Math.floor(inp.seats / 2);
    const c = constituencies(half), target = allocate('dhondt', pct, inp.seats, threshold);
    let over = 0; const list: Record<string, number> = {};
    ids.forEach(i => { list[i] = Math.max(0, (target[i] ?? 0) - (c[i] ?? 0)); if ((c[i] ?? 0) > (target[i] ?? 0)) over += c[i] - (target[i] ?? 0); });
    place(list); ids.forEach(i => { seats[i] = (c[i] ?? 0) + list[i]; });
    if (over) notes.push(`${over} overhang seat${over > 1 ? 's' : ''} added — the chamber grew to ${sum(Object.values(seats))}.`);
  }
  const under = ids.filter(i => pct[i] < threshold && system !== 'fptp' && (seats[i] ?? 0) === 0 && pct[i] > 0);
  if (under.length && SYSTEMS[system].threshold) notes.push(`Below the ${threshold}% threshold: ${under.length} part${under.length > 1 ? 'ies' : 'y'}.`);
  return { seats: seatsOf(seats), regional, notes, total: sum(Object.values(seats)) };
}

/** Gallagher least-squares disproportionality index. */
export function gallagher(pct: Record<string, number>, seats: Record<string, number>) {
  const T = sum(Object.values(seats)) || 1, V = sum(Object.values(pct)) || 1;
  let s = 0; for (const id of new Set([...Object.keys(pct), ...Object.keys(seats)])) s += ((pct[id] ?? 0) / V * 100 - (seats[id] ?? 0) / T * 100) ** 2;
  return Math.sqrt(s / 2);
}
/** Effective number of parties (Laakso–Taagepera). */
export function enp(shares: number[]) { const t = sum(shares) || 1; const q = sum(shares.map(s => (s / t) ** 2)); return q ? 1 / q : 0; }

/** Poll-based starting shares with some noise, kept inside any bands. */
export function pollShares(parties: { id: string; popularity: number; band?: { lo: number; hi: number } }[], noise = 0.12) {
  const raw: Record<string, number> = {};
  parties.forEach(p => { raw[p.id] = Math.max(0.2, p.popularity * (1 + gauss() * noise)); });
  const t = sum(Object.values(raw)); Object.keys(raw).forEach(k => { raw[k] = (raw[k] / t) * 100; });
  return raw;
}

export { generateRegionalShares, clamp };
export type { ModelParty };
