import type { MP, Party, Government } from '../types';
import { apportionInt } from './electoral';
import { clamp, shuffle } from './util';

export const majorityOf = (n: number) => Math.floor(n / 2) + 1;
export const ROLES = ['Finance', 'Foreign Affairs', 'Defence', 'Interior', 'Justice', 'Health', 'Education', 'Environment', 'Economy', 'Infrastructure'];

export const seatCount = (mps: MP[], partyId: string | null) => mps.reduce((a, m) => a + (m.partyId === partyId ? 1 : 0), 0);
export const spread = (ps: Party[]) => ps.length ? Math.max(...ps.map(p => p.lean)) - Math.min(...ps.map(p => p.lean)) : 0;

/** 0-100 estimate of how stable a coalition is: bigger margin, narrower ideology, firmer discipline. */
export function stability(ps: Party[], seats: number, total: number) {
  if (!ps.length) return 0;
  const margin = clamp((seats - majorityOf(total)) / (total * 0.12), -1, 1);
  const ideo = 1 - clamp(spread(ps) / 120, 0, 1);
  const disc = ps.reduce((a, p) => a + p.discipline, 0) / ps.length / 100;
  const count = 1 - clamp((ps.length - 1) / 6, 0, 1);
  return Math.round(clamp(35 * ideo + 25 * count + 20 * disc + 20 * (0.5 + margin / 2), 0, 100));
}

/** All minimal winning coalitions, tightest ideology first. */
export function findCoalitions(parties: Party[], mps: MP[], limit = 8) {
  const total = mps.length, need = majorityOf(total);
  const live = parties.map(p => ({ p, s: seatCount(mps, p.id) })).filter(x => x.s > 0).slice(0, 12);
  const out: { ids: string[]; seats: number; range: number; stab: number }[] = [];
  for (let mask = 1; mask < 1 << live.length; mask++) {
    const sel = live.filter((_, i) => mask & (1 << i));
    const seats = sel.reduce((a, x) => a + x.s, 0);
    if (seats < need) continue;
    if (sel.some(x => seats - x.s >= need)) continue; // not minimal
    const ps = sel.map(x => x.p);
    out.push({ ids: ps.map(p => p.id), seats, range: spread(ps), stab: stability(ps, seats, total) });
  }
  return out.sort((a, b) => b.stab - a.stab).slice(0, limit);
}

/** Gamson's law: ministries are shared out in proportion to seats. */
export function assignCabinet(partyIds: string[], mps: MP[], keep: Record<string, string | null> = {}, pmId: string | null = null) {
  const cab: Record<string, string | null> = {};
  const used = new Set<string>(pmId ? [pmId] : []);
  const seats = partyIds.map(id => seatCount(mps, id));
  const per = apportionInt(seats, ROLES.length);
  const pool = partyIds.map((id, i) => ({ id, n: per[i], mps: shuffle(mps.filter(m => m.partyId === id && !used.has(m.id))).sort((a, b) => b.loyalty - a.loyalty) }));
  let ri = 0;
  for (const g of pool) for (let k = 0; k < g.n && ri < ROLES.length; k++, ri++) {
    const kept = keep[ROLES[ri]];
    const m = (kept && g.mps.find(x => x.id === kept)) || g.mps.shift();
    if (m) { used.add(m.id); cab[ROLES[ri]] = m.id; g.mps = g.mps.filter(x => x.id !== m.id); } else cab[ROLES[ri]] = null;
  }
  for (; ri < ROLES.length; ri++) cab[ROLES[ri]] = null;
  return cab;
}

export function buildGovernment(partyIds: string[], parties: Party[], mps: MP[], year: number): Government {
  const lead = [...partyIds].sort((a, b) => seatCount(mps, b) - seatCount(mps, a))[0];
  const lp = parties.find(p => p.id === lead);
  const pm = (lp?.leaderId && mps.find(m => m.id === lp.leaderId)) || mps.filter(m => m.partyId === lead).sort((a, b) => b.loyalty - a.loyalty)[0];
  const pmId = pm?.id ?? null;
  return { partyIds, pmId, cabinet: assignCabinet(partyIds, mps, {}, pmId), since: year };
}
