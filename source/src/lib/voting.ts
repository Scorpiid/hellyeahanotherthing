import type { Bill, Government, MP, Party, VoteCh } from '../types';
import { clamp } from './util';

export type Line = 'y' | 'n' | 'a';
export function partyLine(p: Party, bill: Bill, gov: Government | null): Line {
  const d = Math.abs(p.lean - bill.lean);
  const inGov = !!gov?.partyIds.includes(p.id);
  const sponsorInGov = !!bill.sponsorId && !!gov?.partyIds.includes(bill.sponsorId);
  if (bill.sponsorId === p.id) return 'y';
  if (sponsorInGov && inGov) return d > 75 ? 'a' : 'y';
  if (sponsorInGov && !inGov) return d < 22 ? 'y' : d < 40 ? 'a' : 'n';
  return d < 35 ? 'y' : d > 60 ? 'n' : 'a';
}

export function castVotes(bill: Bill, mps: MP[], parties: Party[], gov: Government | null) {
  const votes: Record<string, VoteCh> = {};
  const tally = { y: 0, n: 0, a: 0, x: 0 };
  const P = new Map(parties.map(p => [p.id, p]));
  for (const m of mps) {
    let v: VoteCh;
    if (Math.random() > 0.93) v = 'x';
    else {
      const d = Math.abs(m.lean - bill.lean);
      const own: Line = d < 30 ? 'y' : d > 55 ? 'n' : 'a';
      const p = m.partyId ? P.get(m.partyId) : undefined;
      if (!p) v = own;
      else {
        const follow = clamp((p.discipline * 0.7 + m.loyalty * 0.3) / 100 + 0.08, 0, 0.99);
        v = Math.random() < follow ? partyLine(p, bill, gov) : own;
      }
    }
    votes[m.id] = v; tally[v]++;
  }
  const total = mps.length;
  const passed = bill.rule === 'simple' ? tally.y > tally.n
    : bill.rule === 'absolute' ? tally.y > total / 2
    : tally.y >= (2 / 3) * (tally.y + tally.n) && tally.y > tally.n;
  return { votes, tally, passed };
}
export const RULES = { simple: 'Simple majority of votes cast', absolute: 'Absolute majority of all seats', twothirds: 'Two-thirds of votes cast' } as const;
