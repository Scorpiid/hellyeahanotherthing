import { useMemo } from 'react';
import { useStore } from './store';
import { majorityOf, seatCount, stability } from '../lib/gov';

export function useParliament() {
  const s = useStore();
  return useMemo(() => {
    const total = s.mps.length, need = majorityOf(total);
    const seats = new Map<string | null, number>(); s.mps.forEach(m => seats.set(m.partyId, (seats.get(m.partyId) ?? 0) + 1));
    const govParties = s.parties.filter(p => s.gov?.partyIds.includes(p.id));
    const govSeats = govParties.reduce((a, p) => a + (seats.get(p.id) ?? 0), 0);
    const P = new Map(s.parties.map(p => [p.id, p]));
    return { ...s, total, need, seats, P, govParties, govSeats, govStab: s.gov ? stability(govParties, govSeats, total) : 0,
      seatsOf: (id: string | null) => seats.get(id) ?? 0, lastElection: s.elections[s.elections.length - 1] };
  }, [s.mps, s.parties, s.gov, s.elections, s.settings, s.events, s.bills, s.polls, s.past, s.future]); // eslint-disable-line
}
export { seatCount };
