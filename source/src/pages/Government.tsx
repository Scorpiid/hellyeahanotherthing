import { useMemo, useState } from 'react';
import { Sparkles, Shuffle, Gavel } from 'lucide-react';
import { useParliament } from '../store/hooks';
import { useStore } from '../store/store';
import { Card, PageHead, Btn, PartyTag, Badge, Stat, toast, confirmAction } from '../ui/kit';
import { ROLES, findCoalitions, majorityOf, spread, stability } from '../lib/gov';
import { leanLabel } from '../lib/util';

export default function Government() {
  const P = useParliament(); const st = useStore();
  const { parties, mps, gov, total, need, seatsOf } = P;
  const [pick, setPick] = useState<string[]>(gov?.partyIds ?? []);
  const live = parties.filter(p => seatsOf(p.id) > 0).sort((a, b) => seatsOf(b.id) - seatsOf(a.id));
  const seats = pick.reduce((a, id) => a + seatsOf(id), 0);
  const ps = parties.filter(p => pick.includes(p.id));
  const stab = stability(ps, seats, total);
  const sugg = useMemo(() => findCoalitions(parties, mps), [parties, mps]);
  const toggle = (id: string) => setPick(x => x.includes(id) ? x.filter(i => i !== id) : [...x, id]);
  const pm = mps.find(m => m.id === gov?.pmId);
  const form = () => { st.formGovernment(pick); toast('Government formed'); };
  return <>
    <PageHead title="Government" sub="Build a coalition, share out the cabinet, survive confidence votes">
      {gov && <Btn onClick={() => { st.reshuffle(); toast('Cabinet reshuffled'); }}><Shuffle size={14} />Reshuffle</Btn>}
      {gov && <Btn v="danger" onClick={() => confirmAction('Call a motion of no confidence against the government?', () => { const r = st.noConfidence(); toast(r.passed ? `Government falls ${r.yes}–${r.no}!` : `Survived ${r.no}–${r.yes}`, r.passed); }, 'Call motion')}><Gavel size={14} />No-confidence vote</Btn>}
    </PageHead>
    <div className="grid lg:grid-cols-2 gap-4">
      <Card title="Coalition builder">
        <div className="space-y-1.5">{live.map(p => <label key={p.id} className={`flex items-center gap-3 rounded-lg px-3 py-2 border cursor-pointer transition ${pick.includes(p.id) ? 'border-accent bg-accent/10' : 'border-line hover:border-mute/50'}`}>
          <input type="checkbox" checked={pick.includes(p.id)} onChange={() => toggle(p.id)} /><PartyTag party={p} /><span className="text-mute text-xs">{leanLabel(p.lean)}</span><b className="ml-auto tabular-nums">{seatsOf(p.id)}</b></label>)}</div>
        <div className="mt-4 h-3 rounded bg-panel2 relative overflow-hidden"><div className={`h-full ${seats >= need ? 'bg-good' : 'bg-warn'}`} style={{ width: `${Math.min(100, (seats / total) * 100)}%` }} /><div className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${(need / total) * 100}%` }} /></div>
        <div className="flex justify-between text-xs mt-1.5"><span><b>{seats}</b> seats {seats >= need ? <span className="text-good">· majority (+{seats - need + 1})</span> : <span className="text-warn">· {need - seats} short of {need}</span>}</span><span className="text-mute">ideological span {spread(ps).toFixed(0)} · stability <b className="text-ink">{pick.length ? stab : '—'}</b></span></div>
        <div className="flex gap-2 mt-4"><Btn v="primary" disabled={!pick.length} onClick={() => pick.length && (seats < need ? confirmAction('This coalition has no majority and may lose confidence votes. Form it anyway?', form, 'Form minority government') : form())}>Form government</Btn>
          {gov && <Btn v="ghost" onClick={() => confirmAction('Dissolve the current government?', () => { st.setGovernment(null); setPick([]); })}>Dissolve</Btn>}</div>
      </Card>
      <Card title={<span className="inline-flex items-center gap-2"><Sparkles size={14} className="text-accent" />Suggested coalitions</span>}>
        <p className="text-xs text-mute mb-3">Minimal winning coalitions (drop any party and the majority is lost), ranked by stability.</p>
        <div className="space-y-2">{sugg.map(c => <button key={c.ids.join()} onClick={() => setPick(c.ids)} className="w-full text-left rounded-lg border border-line hover:border-accent/60 px-3 py-2 flex items-center gap-3">
          <div className="flex flex-wrap gap-2 flex-1">{c.ids.map(i => <PartyTag key={i} party={P.P.get(i)} />)}</div>
          <div className="text-right text-xs"><div><b>{c.seats}</b> seats</div><div className="text-mute">stability {c.stab}</div></div></button>)}
          {!sugg.length && <div className="text-mute py-4 text-center">No combination reaches a majority.</div>}</div>
      </Card>
      {gov && <>
        <Card title="Current government" className="lg:col-span-2">
          <div className="grid sm:grid-cols-4 gap-3 mb-4"><Stat label="Prime Minister" value={<span className="text-lg">{pm?.name ?? 'vacant'}</span>} sub={P.P.get(pm?.partyId ?? '')?.abbr} />
            <Stat label="Seats" value={P.govSeats} sub={P.govSeats >= majorityOf(total) ? 'majority' : 'minority'} /><Stat label="Stability" value={P.govStab} sub="out of 100" /><Stat label="In office since" value={gov.since} sub={`${P.settings.year - gov.since} yr`} /></div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">{ROLES.map(r => { const m = mps.find(x => x.id === gov.cabinet[r]); return <div key={r} className="flex items-center gap-3 bg-panel2 rounded-lg px-3 py-2"><div className="min-w-0 flex-1"><div className="text-[11px] text-mute">Minister of {r}</div><div className="font-medium truncate">{m?.name ?? <span className="text-mute">vacant</span>}</div></div>{m && <PartyTag party={P.P.get(m.partyId ?? '')} />}</div>; })}</div>
          <div className="mt-3 flex flex-wrap gap-2">{gov.partyIds.map(i => <Badge key={i} color={P.P.get(i)?.color}>{P.P.get(i)?.name}</Badge>)}</div>
        </Card></>}
    </div>
  </>;
}
