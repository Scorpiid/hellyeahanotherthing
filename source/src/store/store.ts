import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { Bill, Data, Election, Gender, GameEvent, MP, Party, Settings, System } from '../types';
import { clamp, gauss, nameMaker, pick, rint, shuffle, sum, uid } from '../lib/util';
import { allocate, apportionInt, enp, gallagher, simulate, type Region } from '../lib/electoral';
import { buildGovernment, assignCabinet, findCoalitions, seatCount } from '../lib/gov';
import { castVotes } from '../lib/voting';
import { DEFAULT_ZONES } from './mapStore';

// ── seeds ─────────────────────────────────────────────────────
const SEED_PARTIES: Omit<Party, 'leaderId' | 'founded'>[] = [
  { id: 'sdp', name: 'Social Democratic Party', abbr: 'SDP', color: '#e11d48', emoji: '🌹', lean: -45, discipline: 78, popularity: 24 },
  { id: 'grn', name: 'Green Alliance', abbr: 'GRN', color: '#16a34a', emoji: '🌱', lean: -30, discipline: 62, popularity: 13 },
  { id: 'lbf', name: 'Liberal Forum', abbr: 'LBF', color: '#f59e0b', emoji: '🕊️', lean: 5, discipline: 55, popularity: 11 },
  { id: 'nlp', name: 'National Liberal Party', abbr: 'NLP', color: '#2563eb', emoji: '⚖️', lean: 28, discipline: 70, popularity: 25 },
  { id: 'ncu', name: 'National Conservative Union', abbr: 'NCU', color: '#312e81', emoji: '🏛️', lean: 50, discipline: 80, popularity: 17 },
  { id: 'pvp', name: "People's Voice Party", abbr: 'PVP', color: '#c026d3', emoji: '📣', lean: 78, discipline: 48, popularity: 10 },
];
export const DEFAULT_SETTINGS: Settings = {
  name: 'The National Assembly', year: 2025, layout: 'hemicycle', colorBy: 'party', theme: 'dark',
  system: 'sainte-lague', threshold: 4, term: 4, seatLabels: false,
};

function makeMPs(regional: Record<string, Record<string, number>>, old: MP[], parties: Party[], year: number, retain: number) {
  const P = new Map(parties.map(p => [p.id, p]));
  const keepNames = old.map(m => m.name);
  const name = nameMaker(keepNames);
  const used = new Set<string>(); const out: MP[] = []; let retained = 0;
  for (const pid of Object.keys(regional)) {
    const p = P.get(pid);
    for (const [region, n] of Object.entries(regional[pid])) {
      const pool = shuffle(old.filter(m => m.partyId === pid && m.region === region && !used.has(m.id)));
      let need = n;
      for (const m of pool) {
        if (need <= 0) break;
        if (Math.random() < retain) { out.push({ ...m }); used.add(m.id); need--; retained++; }
      }
      for (; need > 0; need--) {
        const g: Gender = Math.random() < 0.46 ? 'f' : 'm';
        out.push({
          id: uid(), name: name(g), partyId: pid, region, gender: g, age: rint(30, 70), since: year,
          lean: clamp((p?.lean ?? 0) + gauss() * 12, -100, 100), loyalty: clamp((p?.discipline ?? 60) + gauss() * 14, 5, 100),
        });
      }
    }
  }
  return { mps: out, retained };
}

function seedData(): Data {
  const year = DEFAULT_SETTINGS.year;
  const regions: Region[] = DEFAULT_ZONES.map(z => ({ id: z.id, name: z.name, pop: z.pop }));
  const pct = Object.fromEntries(SEED_PARTIES.map(p => [p.id, p.popularity]));
  const sim = simulate({ system: 'sainte-lague', pct, seats: 150, threshold: 4, regions });
  const base: Party[] = SEED_PARTIES.map(p => ({ ...p, leaderId: null, founded: year - rint(20, 90) }));
  const { mps } = makeMPs(sim.regional, [], base, year, 0);
  const parties = base.map(p => ({ ...p, leaderId: mps.filter(m => m.partyId === p.id).sort((a, b) => b.loyalty - a.loyalty)[0]?.id ?? null }));
  const best = findCoalitions(parties, mps, 1)[0];
  const gov2 = buildGovernment(best ? best.ids : ['nlp', 'ncu'], parties, mps, year);
  const election: Election = {
    id: uid(), year, system: 'sainte-lague', threshold: 4, turnout: 68,
    results: parties.map(p => ({ partyId: p.id, pct: pct[p.id], seats: seatCount(mps, p.id) })),
    regional: sim.regional, gallagher: gallagher(pct, sim.seats), enp: enp(Object.values(pct)), retained: 0, notes: [],
  };
  return {
    parties, mps, elections: [election], gov: gov2, bills: [], settings: DEFAULT_SETTINGS,
    events: [{ id: uid(), year, kind: 'election', text: `Founding election held — ${mps.length} seats.` }],
    polls: [{ year, shares: pct }],
  };
}

const DATA_KEYS: (keyof Data)[] = ['parties', 'mps', 'elections', 'gov', 'bills', 'events', 'settings', 'polls'];
const snap = (s: Data): Data => Object.fromEntries(DATA_KEYS.map(k => [k, s[k]])) as unknown as Data;

interface Actions {
  past: Data[]; future: Data[];
  undo: () => void; redo: () => void;
  patchSettings: (p: Partial<Settings>) => void;
  addParty: (p: Partial<Party>) => string;
  updateParty: (id: string, p: Partial<Party>) => void;
  removeParty: (id: string) => void;
  mergeParties: (from: string, into: string) => void;
  addMP: (m: Partial<MP>) => void;
  updateMP: (id: string, p: Partial<MP>) => void;
  removeMP: (id: string, replace?: boolean) => void;
  generateMPs: (partyId: string | null, n: number, region?: string) => void;
  defect: (mpId: string, to: string | null) => void;
  renameRegion: (from: string, to: string) => void;
  redistributeRegions: (regions: { name: string; pop: number }[]) => void;
  holdElection: (o: { system: System; threshold: number; turnout: number; pct: Record<string, number>; seats: number; regions: Region[]; shares?: Record<number, Record<string, number>>; retain: number; place: boolean }) => Election;
  setGovernment: (g: Data['gov']) => void;
  formGovernment: (ids: string[]) => void;
  reshuffle: () => void;
  noConfidence: () => { passed: boolean; yes: number; no: number };
  addBill: (b: Partial<Bill>) => string;
  removeBill: (id: string) => void;
  voteBill: (id: string) => void;
  advanceYear: () => GameEvent[];
  log: (kind: string, text: string) => void;
  importData: (d: Data) => void;
  reset: (blank?: boolean) => void;
}
type S = Data & Actions;

export const useStore = create<S>()(persist((set, get) => {
  const mutate = (fn: (d: Data) => Partial<Data>) => set(s => ({ past: [...s.past, snap(s)].slice(-60), future: [], ...fn(snap(s)) }));
  const ev = (d: Data, kind: string, text: string): GameEvent[] => [{ id: uid(), year: d.settings.year, kind, text }, ...d.events].slice(0, 400);
  return {
    ...seedData(), past: [], future: [],
    undo: () => set(s => { const p = s.past[s.past.length - 1]; return p ? { ...p, past: s.past.slice(0, -1), future: [snap(s), ...s.future] } : s; }),
    redo: () => set(s => { const n = s.future[0]; return n ? { ...n, future: s.future.slice(1), past: [...s.past, snap(s)] } : s; }),
    patchSettings: p => set(s => ({ settings: { ...s.settings, ...p } })), // view prefs: not undoable
    log: (kind, text) => mutate(d => ({ events: ev(d, kind, text) })),

    addParty: p => {
      const id = uid();
      mutate(d => ({
        parties: [...d.parties, { name: 'New Party', abbr: 'NEW', color: pick(['#0ea5e9', '#f97316', '#14b8a6', '#a855f7', '#84cc16', '#ec4899']), emoji: '⭐', lean: 0, discipline: 60, popularity: 5, leaderId: null, founded: d.settings.year, ...p, id }],
        events: ev(d, 'party', `New party founded: ${p.name ?? 'New Party'}.`),
      }));
      return id;
    },
    updateParty: (id, p) => mutate(d => ({ parties: d.parties.map(x => x.id === id ? { ...x, ...p } : x) })),
    removeParty: id => mutate(d => {
      const p = d.parties.find(x => x.id === id);
      return {
        parties: d.parties.filter(x => x.id !== id), mps: d.mps.map(m => m.partyId === id ? { ...m, partyId: null } : m),
        gov: d.gov ? { ...d.gov, partyIds: d.gov.partyIds.filter(x => x !== id) } : null,
        events: ev(d, 'party', `${p?.name ?? 'A party'} dissolved; its MPs sit as independents.`),
      };
    }),
    mergeParties: (from, into) => mutate(d => {
      const a = d.parties.find(x => x.id === from), b = d.parties.find(x => x.id === into);
      if (!a || !b || from === into) return {};
      return {
        parties: d.parties.filter(x => x.id !== from).map(x => x.id === into ? { ...x, popularity: x.popularity + a.popularity } : x),
        mps: d.mps.map(m => m.partyId === from ? { ...m, partyId: into } : m),
        gov: d.gov ? { ...d.gov, partyIds: [...new Set(d.gov.partyIds.map(x => x === from ? into : x))] } : null,
        events: ev(d, 'party', `${a.name} merged into ${b.name}.`),
      };
    }),

    addMP: m => mutate(d => {
      const g = m.gender ?? (Math.random() < 0.5 ? 'm' : 'f'); const p = d.parties.find(x => x.id === m.partyId);
      return { mps: [...d.mps, { id: uid(), name: nameMaker(d.mps.map(x => x.name))(g), partyId: null, region: '—', gender: g, age: rint(30, 65), lean: p?.lean ?? 0, loyalty: 60, since: d.settings.year, ...m }] };
    }),
    updateMP: (id, p) => mutate(d => ({ mps: d.mps.map(m => m.id === id ? { ...m, ...p } : m) })),
    removeMP: (id, replace) => mutate(d => {
      const m = d.mps.find(x => x.id === id); if (!m) return {};
      const wasPM = d.gov?.pmId === id;
      let mps = d.mps.filter(x => x.id !== id);
      if (replace) { const g = m.gender; mps = [...mps, { ...m, id: uid(), name: nameMaker(mps.map(x => x.name))(g), age: rint(30, 60), since: d.settings.year }]; }
      const cab = d.gov ? Object.fromEntries(Object.entries(d.gov.cabinet).map(([k, v]) => [k, v === id ? null : v])) : {};
      return { mps, gov: d.gov ? { ...d.gov, pmId: wasPM ? null : d.gov.pmId, cabinet: cab } : null,
        parties: d.parties.map(p => p.leaderId === id ? { ...p, leaderId: null } : p) };
    }),
    generateMPs: (partyId, n, region) => mutate(d => {
      const p = d.parties.find(x => x.id === partyId); const name = nameMaker(d.mps.map(x => x.name));
      const regions = [...new Set(d.mps.map(m => m.region))]; const add: MP[] = [];
      for (let i = 0; i < n; i++) { const g: Gender = Math.random() < 0.47 ? 'f' : 'm';
        add.push({ id: uid(), name: name(g), partyId, region: region ?? pick(regions.length ? regions : ['—']), gender: g, age: rint(28, 70), since: d.settings.year, lean: clamp((p?.lean ?? 0) + gauss() * 14, -100, 100), loyalty: clamp((p?.discipline ?? 50) + gauss() * 14, 5, 100) }); }
      return { mps: [...d.mps, ...add], events: ev(d, 'mp', `${n} new MP${n > 1 ? 's' : ''} joined ${p?.abbr ?? 'the independents'}.`) };
    }),
    defect: (mpId, to) => mutate(d => {
      const m = d.mps.find(x => x.id === mpId); if (!m) return {};
      const a = d.parties.find(x => x.id === m.partyId), b = d.parties.find(x => x.id === to);
      return { mps: d.mps.map(x => x.id === mpId ? { ...x, partyId: to } : x),
        parties: d.parties.map(p => p.leaderId === mpId ? { ...p, leaderId: null } : p),
        events: ev(d, 'defection', `${m.name} left ${a?.abbr ?? 'the independents'} and joined ${b?.abbr ?? 'the independents'}.`) };
    }),
    redistributeRegions: regions => mutate(d => {
      if (!regions.length || !d.mps.length) return {};
      // seats follow population (never land area): each region gets its proportional quota; MPs already there stay while the quota allows
      const quota = apportionInt(regions.map(r => r.pop), d.mps.length); const left = new Map(regions.map((r, i) => [r.name, quota[i]]));
      const kept = new Set<string>(); const order = shuffle(d.mps);
      for (const m of order) { const q = left.get(m.region); if (q && q > 0) { left.set(m.region, q - 1); kept.add(m.id); } }
      const slots = shuffle([...left.entries()].flatMap(([n, q]) => Array(q).fill(n) as string[]));
      const moved = new Map<string, string>(); order.filter(m => !kept.has(m.id)).forEach((m, i) => moved.set(m.id, slots[i] ?? regions[0].name));
      return { mps: d.mps.map(m => moved.has(m.id) ? { ...m, region: moved.get(m.id)! } : m), events: ev(d, 'map', `Map imported: ${regions.length} regions. Seats were shared out by population.`) };
    }),
    renameRegion: (from, to) => mutate(d => ({ mps: d.mps.map(m => m.region === from ? { ...m, region: to } : m) })),

    holdElection: o => {
      const d = snap(get());
      const sim = simulate({ system: o.system, pct: o.pct, seats: o.seats, threshold: o.threshold, regions: o.regions, shares: o.shares });
      const regional = o.place ? sim.regional : Object.fromEntries(Object.entries(sim.seats).filter(([, n]) => n > 0).map(([p, n]) => [p, { '—': n }]));
      const year = d.settings.year;
      const { mps, retained } = makeMPs(regional, d.mps, d.parties, year, o.retain);
      const results = d.parties.map(p => ({ partyId: p.id, pct: o.pct[p.id] ?? 0, seats: sim.seats[p.id] ?? 0 }));
      const el: Election = { id: uid(), year, system: o.system, threshold: o.threshold, turnout: o.turnout, results, regional, gallagher: gallagher(o.pct, sim.seats), enp: enp(Object.values(o.pct)), retained, notes: sim.notes };
      const top = [...results].sort((a, b) => b.seats - a.seats)[0];
      const keepLeaders = d.parties.map(p => p.leaderId && mps.some(m => m.id === p.leaderId) ? p : { ...p, leaderId: mps.filter(m => m.partyId === p.id).sort((a, b) => b.loyalty - a.loyalty)[0]?.id ?? null });
      mutate(x => ({
        mps, parties: keepLeaders.map(p => ({ ...p, popularity: o.pct[p.id] ?? p.popularity })), elections: [...x.elections, el], gov: null,
        polls: [...x.polls, { year, shares: { ...o.pct } }],
        events: ev(x, 'election', `Election: ${d.parties.find(p => p.id === top.partyId)?.abbr} won ${top.seats} of ${mps.length} seats (${o.turnout.toFixed(0)}% turnout, ${retained} re-elected). No government yet.`),
      }));
      return el;
    },

    setGovernment: g => mutate(() => ({ gov: g })),
    formGovernment: ids => mutate(d => {
      const g = buildGovernment(ids, d.parties, d.mps, d.settings.year);
      const names = ids.map(i => d.parties.find(p => p.id === i)?.abbr).join(' + ');
      const pm = d.mps.find(m => m.id === g.pmId);
      return { gov: g, events: ev(d, 'government', `New government (${names}) with ${pm?.name ?? 'no one'} as Prime Minister.`) };
    }),
    reshuffle: () => mutate(d => d.gov ? { gov: { ...d.gov, cabinet: assignCabinet(d.gov.partyIds, d.mps, {}, d.gov.pmId) }, events: ev(d, 'government', 'Cabinet reshuffle.') } : {}),
    noConfidence: () => {
      const d = snap(get()); const g = d.gov;
      if (!g) return { passed: false, yes: 0, no: 0 };
      let yes = 0, no = 0;
      for (const m of d.mps) {
        const inGov = !!m.partyId && g.partyIds.includes(m.partyId);
        const p = d.parties.find(x => x.id === m.partyId);
        const follow = Math.random() < clamp(((p?.discipline ?? 40) * 0.7 + m.loyalty * 0.3) / 100 + 0.05, 0, 0.99);
        const votesAgainst = inGov ? !follow : follow;
        if (Math.random() > 0.95) continue;
        if (votesAgainst) yes++; else no++;
      }
      const passed = yes > d.mps.length / 2;
      mutate(x => ({ gov: passed ? null : x.gov, events: ev(x, 'no-confidence', passed ? `Motion of no confidence PASSED (${yes}–${no}); the government has fallen.` : `Motion of no confidence failed (${yes}–${no}).`) }));
      return { passed, yes, no };
    },

    addBill: b => { const id = uid(); mutate(d => ({ bills: [{ id, title: 'Untitled bill', summary: '', lean: 0, sponsorId: null, rule: 'simple', year: d.settings.year, status: 'proposed', ...b }, ...d.bills] })); return id; },
    removeBill: id => mutate(d => ({ bills: d.bills.filter(b => b.id !== id) })),
    voteBill: id => mutate(d => {
      const b = d.bills.find(x => x.id === id); if (!b) return {};
      const r = castVotes(b, d.mps, d.parties, d.gov);
      return { bills: d.bills.map(x => x.id === id ? { ...x, votes: r.votes, tally: r.tally, status: r.passed ? 'passed' : 'failed' } : x),
        events: ev(d, 'bill', `“${b.title}” ${r.passed ? 'passed' : 'was defeated'} (${r.tally.y}–${r.tally.n}, ${r.tally.a} abstained).`) };
    }),

    advanceYear: () => {
      const created: GameEvent[] = [];
      mutate(d => {
        const year = d.settings.year + 1;
        let events = d.events; let mps = d.mps.map(m => ({ ...m, age: m.age + 1 })); let parties = d.parties;
        const push = (kind: string, text: string) => { const e = { id: uid(), year, kind, text }; created.push(e); events = [e, ...events].slice(0, 400); };
        // polls drift: governing parties wear down, everyone random-walks
        let pop = parties.map(p => ({ ...p, popularity: Math.max(0.5, p.popularity + gauss() * 1.4 - (d.gov?.partyIds.includes(p.id) ? 0.5 : 0)) }));
        const t = sum(pop.map(p => p.popularity)); parties = pop.map(p => ({ ...p, popularity: (p.popularity / t) * 100 }));
        const name = nameMaker(mps.map(m => m.name));
        const byElection = (m: MP, why: string) => {
          const g: Gender = Math.random() < 0.47 ? 'f' : 'm'; const p = parties.find(x => x.id === m.partyId);
          const nm: MP = { id: uid(), name: name(g), partyId: m.partyId, region: m.region, gender: g, age: rint(30, 60), since: year, lean: clamp((p?.lean ?? 0) + gauss() * 12, -100, 100), loyalty: clamp((p?.discipline ?? 60) + gauss() * 14, 5, 100) };
          mps = mps.filter(x => x.id !== m.id).concat(nm);
          push('by-election', `${why} By-election in ${m.region}: ${p?.abbr ?? 'independent'} holds the seat (${nm.name}).`);
          return nm;
        };
        // retirements / deaths
        for (const m of [...mps]) {
          if (m.age >= 66 && Math.random() < 0.07) byElection(m, `${m.name} (${m.partyId ? parties.find(p => p.id === m.partyId)?.abbr : 'IND'}) retired.`);
          else if (Math.random() < 0.0015 * (m.age / 40)) byElection(m, `${m.name} died in office.`);
        }
        // defection
        if (Math.random() < 0.35) {
          const cand = mps.filter(m => m.partyId && m.loyalty < 45);
          if (cand.length) {
            const m = pick(cand); const from = parties.find(p => p.id === m.partyId)!;
            const near = parties.filter(p => p.id !== from.id).sort((a, b) => Math.abs(a.lean - m.lean) - Math.abs(b.lean - m.lean))[0];
            const to = near && Math.random() < 0.6 ? near.id : null;
            mps = mps.map(x => x.id === m.id ? { ...x, partyId: to } : x);
            push('defection', `${m.name} defected from ${from.abbr} to ${to ? near.abbr : 'sit as an independent'}.`);
          }
        }
        // scandal
        if (Math.random() < 0.3) {
          const m = pick(mps.filter(x => x.partyId)); const p = parties.find(x => x.id === m?.partyId);
          if (m && p) { parties = parties.map(x => x.id === p.id ? { ...x, popularity: Math.max(0.5, x.popularity - 1.5) } : x);
            push('scandal', `${m.name} (${p.abbr}) is engulfed in a scandal; ${p.abbr} slips in the polls.`);
            if (Math.random() < 0.4) byElection(m, `${m.name} resigned.`); }
        }
        const last = d.elections[d.elections.length - 1];
        if (last && year - last.year >= d.settings.term) push('election', `An election is now due (term of ${d.settings.term} years reached).`);
        const tt = sum(parties.map(p => p.popularity));
        const shares = Object.fromEntries(parties.map(p => [p.id, (p.popularity / tt) * 100]));
        const gov = d.gov ? { ...d.gov, cabinet: Object.fromEntries(Object.entries(d.gov.cabinet).map(([k, v]) => [k, v && mps.some(m => m.id === v) ? v : null])), pmId: d.gov.pmId && mps.some(m => m.id === d.gov!.pmId) ? d.gov.pmId : null } : null;
        return { mps, parties, events, gov, settings: { ...d.settings, year }, polls: [...d.polls, { year, shares }] };
      });
      return created;
    },

    importData: dd => set(s => ({ ...snap(s), ...dd, settings: { ...DEFAULT_SETTINGS, ...dd.settings }, past: [...s.past, snap(s)].slice(-60), future: [] })),
    reset: blank => set(s => {
      const d = seedData();
      return { ...(blank ? { ...d, parties: [], mps: [], elections: [], gov: null, bills: [], events: [], polls: [] } : d), settings: { ...d.settings, theme: s.settings.theme }, past: [...s.past, snap(s)].slice(-60), future: [] };
    }),
  };
}, {
  name: 'parliamentsim-v2',
  storage: createJSONStorage(() => ({
    getItem: k => { try { return localStorage.getItem(k); } catch { return null; } },
    setItem: (k, v) => { try { localStorage.setItem(k, v); } catch { /* quota */ } },
    removeItem: k => { try { localStorage.removeItem(k); } catch { /* */ } },
  })),
  partialize: s => snap(s) as unknown as S,
  merge: (p, cur) => { const x = p as Partial<Data> | undefined; return x && x.parties ? { ...cur, ...x, settings: { ...DEFAULT_SETTINGS, ...x.settings } } : cur; },
}));

export const partyOf = (parties: Party[], id: string | null | undefined) => parties.find(p => p.id === id);
export const IND = { id: 'ind', name: 'Independent', abbr: 'IND', color: '#94a3b8', emoji: '◌' };
export { allocate };
