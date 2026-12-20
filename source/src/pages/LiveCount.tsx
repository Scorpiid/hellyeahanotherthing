import { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Check } from 'lucide-react';
import { useParliament } from '../store/hooks';
import { useMapStore } from '../store/mapStore';
import { Btn, PartyLogo } from '../ui/kit';
import { allocate } from '../lib/electoral';
import type { Election } from '../types';
import { gauss, legible, rnd } from '../lib/util';

const N = 28;
/** A dramatic, randomly paced vote count lasting the configured number of seconds. The election is already decided; this only reveals it. */
export default function LiveCount({ el, seconds, onDone }: { el: Election; seconds: number; onDone: () => void }) {
  const { parties, P } = useParliament(); const zones = useMapStore(s => s.zones);
  const plan = useMemo(() => {
    const D = Math.max(3, seconds) * 1000;
    const reg = zones.reduce((a, z) => a + z.pop, 0) || 1_000_000;
    const totalVotes = Math.round(reg * 0.78 * (el.turnout / 100));
    const final: Record<string, number> = Object.fromEntries(el.results.map(r => [r.partyId, (r.pct / 100) * totalVotes]));
    const w = Array.from({ length: N }, () => rnd(0.35, 1.7)); const ws = w.reduce((a, b) => a + b, 0);
    let c = 0; const F = w.map(x => (c += x / ws));
    // uneven timing: some quiet stretches, some bursts
    const gaps = Array.from({ length: N }, () => rnd(0.4, 1.8)); const gs = gaps.reduce((a, b) => a + b, 0);
    let t = 0; const T = gaps.map(g => (t += (g / gs) * D));
    const bias = Object.fromEntries(Object.keys(final).map(k => [k, gauss() * 0.35]));
    const cum: Record<string, number>[] = []; let prev: Record<string, number> = Object.fromEntries(Object.keys(final).map(k => [k, 0]));
    F.forEach((f, i) => {
      const row: Record<string, number> = {};
      for (const k of Object.keys(final)) row[i === N - 1 ? k : k] = i === N - 1 ? final[k] : Math.min(final[k], Math.max(prev[k], final[k] * f * Math.exp((bias[k] + 0.25 * gauss()) * (1 - f))));
      cum.push(row); prev = row;
    });
    const regions = Object.keys(el.regional ? Object.values(el.regional).reduce((a, r) => ({ ...a, ...r }), {}) : {});
    const decl = regions.map((r, i) => {
      const lead = Object.entries(el.regional ?? {}).sort((a, b) => (b[1][r] ?? 0) - (a[1][r] ?? 0))[0];
      return { r, at: Math.min(0.97, ((i + 1) / (regions.length + 1)) * 0.95 + rnd(-0.04, 0.04)), lead: lead?.[0], n: lead?.[1][r] ?? 0 };
    }).sort((a, b) => a.at - b.at);
    return { D, F, T, cum, final, totalVotes, decl };
  }, [el, zones, seconds]);
  const [now, setNow] = useState(0); const t0 = useRef(performance.now());
  useEffect(() => { const i = setInterval(() => setNow(Math.min(plan.D, performance.now() - t0.current)), 100); return () => clearInterval(i); }, [plan]);
  const skip = () => { t0.current = performance.now() - plan.D; setNow(plan.D); };
  const done = now >= plan.D;
  // interpolate between batches
  let i = plan.T.findIndex(t => t > now); if (i < 0) i = N - 1;
  const t1 = plan.T[i], t0b = i ? plan.T[i - 1] : 0; const u = t1 > t0b ? Math.min(1, (now - t0b) / (t1 - t0b)) : 1;
  const f = (i ? plan.F[i - 1] : 0) + (plan.F[i] - (i ? plan.F[i - 1] : 0)) * u;
  const cnt = (k: string) => (i ? plan.cum[i - 1][k] : 0) + (plan.cum[i][k] - (i ? plan.cum[i - 1][k] : 0)) * u;
  const counted = Object.keys(plan.final).map(k => ({ k, v: done ? plan.final[k] : cnt(k) }));
  const tot = counted.reduce((a, c) => a + c.v, 0) || 1;
  const live = Object.fromEntries(counted.map(c => [c.k, (c.v / tot) * 100]));
  const sys = el.system === 'sainte-lague' || el.system === 'hare' ? el.system : 'dhondt';
  const totalSeats = el.results.reduce((a, r) => a + r.seats, 0);
  const proj = allocate(sys, live, totalSeats, el.threshold);
  const rows = [...counted].sort((a, b) => b.v - a.v);
  const shown = plan.decl.filter(d => d.at <= f || done);
  const lead = rows[0];
  return <div className="fixed inset-0 z-[55] bg-bg/95 backdrop-blur flex items-center justify-center p-4 overflow-y-auto">
    <div className="w-full max-w-5xl">
      <div className="flex items-end justify-between mb-4"><div><div className="text-xs font-semibold tracking-widest text-bad flex items-center gap-2"><span className={`w-2 h-2 rounded-full bg-bad ${done ? '' : 'animate-pulse'}`} />{done ? 'FINAL RESULT' : 'LIVE COUNT'}</div>
        <h2 className="text-3xl font-bold">General election {el.year}</h2></div>
        <div className="flex gap-2">{!done && <Btn onClick={skip}><FastForward size={14} />Skip to result</Btn>}{done && <Btn v="primary" onClick={onDone}><Check size={15} />Continue to government</Btn>}</div></div>
      <div className="mb-5"><div className="flex justify-between text-sm mb-1"><span><b className="tabular-nums">{(done ? 100 : f * 100).toFixed(1)}%</b> of votes counted</span><span className="text-mute tabular-nums">{Math.round(counted.reduce((a, c) => a + c.v, 0)).toLocaleString()} / {plan.totalVotes.toLocaleString()} ballots</span></div>
        <div className="h-3 rounded-full bg-panel2 overflow-hidden"><div className="h-full bg-accent transition-[width] duration-100" style={{ width: `${done ? 100 : f * 100}%` }} /></div></div>
      <div className="grid lg:grid-cols-[1fr_280px] gap-4">
        <div className="bg-panel border border-line rounded-2xl p-4 space-y-3">
          {rows.map((r, idx) => { const p = P.get(r.k) ?? parties[0]; const seats = done ? el.results.find(x => x.partyId === r.k)?.seats ?? 0 : proj[r.k] ?? 0;
            return <div key={r.k} className="grid grid-cols-[44px_52px_1fr_92px_70px] items-center gap-3 transition-all">
              <PartyLogo party={p} size={44} /><span className="font-bold text-base" style={{ color: legible(p.color) }}>{p.abbr}</span>
              <div className="h-5 rounded bg-panel2 overflow-hidden"><div className="h-full" style={{ width: `${Math.min(100, (live[r.k] ?? 0) * 2.2)}%`, background: p.color, transition: 'width .25s' }} /></div>
              <div className="text-right tabular-nums"><div className="font-semibold">{(live[r.k] ?? 0).toFixed(1)}%</div><div className="text-[11px] text-mute">{Math.round(r.v).toLocaleString()}</div></div>
              <div className="text-right"><div className="text-2xl font-bold tabular-nums leading-none">{f < 0.04 && !done ? '–' : seats}</div><div className="text-[10px] text-mute">{done ? 'seats' : idx === 0 ? 'projected' : ''}</div></div></div>; })}
          <div className="text-xs text-mute pt-1">{done ? `${lead ? P.get(lead.k)?.name : ''} finishes first. ${el.notes.join(' ')}` : f < 0.1 ? 'Early returns coming in — early leads can be misleading…' : 'Counting continues. Seat numbers are a live projection until the count finishes.'}</div>
        </div>
        <div className="bg-panel border border-line rounded-2xl p-4"><div className="text-xs font-semibold text-mute uppercase tracking-wider mb-2">Regions declared</div>
          <ul className="space-y-2">{shown.map(d => { const p = P.get(d.lead ?? ''); return <li key={d.r} className="flex items-center gap-2 text-sm"><PartyLogo party={p} size={22} /><span className="font-medium">{d.r}</span><span className="ml-auto text-mute text-xs">{p?.abbr} leads</span></li>; })}
            {!shown.length && <li className="text-mute text-sm">Waiting for the first region…</li>}</ul></div>
      </div>
    </div></div>;
}
