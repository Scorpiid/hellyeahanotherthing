import { useEffect, useMemo } from 'react';
import { useMapStore } from './mapStore';
import { useStore } from './store';
import { generateRegionalShares } from '../lib/regional';

/** Keeps the regional vote model's shares up to date whenever populations, party bands/polls, forced winners, seed or spread change — on any page. */
export function useModelSync() {
  const { zones, model, setModel } = useMapStore();
  const parties = useStore(s => s.parties);
  const mparties = useMemo(() => parties.map(p => ({ id: p.id, abbr: p.abbr, center: Math.max(0.5, p.popularity), lo: p.band?.lo ?? 0, hi: p.band?.hi ?? 100 })), [parties]);
  const sig = useMemo(() => JSON.stringify([zones.map(z => [z.id, z.pop]), mparties, model.winners, model.seed, model.spread]), [zones, mparties, model.winners, model.seed, model.spread]);
  useEffect(() => {
    if (!model.enabled || model.sig === sig || !zones.length || !mparties.length) return;
    const t = setTimeout(() => {
      const o = generateRegionalShares({ zones: zones.map(z => ({ id: z.id, name: z.name, pop: z.pop })), parties: mparties, winners: model.winners, seed: model.seed, spread: model.spread });
      setModel({ shares: o.shares, warnings: o.warnings, sig });
    }, 200);
    return () => clearTimeout(t);
  }, [sig, model.enabled, model.sig]); // eslint-disable-line
}
