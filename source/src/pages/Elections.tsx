import { useMemo, useState } from 'react';
import { Vote, Dice5 } from 'lucide-react';
import { useParliament } from '../store/hooks';
import { useStore } from '../store/store';
import { useMapStore } from '../store/mapStore';
import { Card, PageHead, Btn, Field, Modal, PartyTag, Badge, Stat, toast } from '../ui/kit';
import { SYSTEMS, allocate, pollShares } from '../lib/electoral';
import { fitToBands, randomWithinBands, nationalFromModel } from '../lib/regional';
import type { Election, System } from '../types';
import { go } from '../App';
import { rnd, clamp } from '../lib/util';
import LiveCount from './LiveCount';
import { useLocal } from '../ui/kit';

export default function Elections() {
  const P = useParliament(); const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<string | null>(null); const [liveEl, setLiveEl] = useState<{ el: Election; secs: number } | null>(null);
  const els = [...P.elections].reverse(); const cur = els.find(e => e.id === sel) ?? els[0];
  return <>
    <PageHead title="Elections" sub={`${P.elections.length} held · term ${P.settings.term} years`}>
      <Btn v="primary" onClick={() => setOpen(true)}><Vote size={15} />Hold election</Btn></PageHead>
    {cur ? <div className="grid xl:grid-cols-[260px_1fr] gap-4">
      <Card title="History" pad={false}><ul>{els.map(e => <li key={e.id}><button onClick={() => setSel(e.id)} className={`w-full text-left px-4 py-3 border-b border-line/60 hover:bg-panel2 ${e.id === cur.id ? 'bg-accent/10' : ''}`}>
        <div className="font-semibold">{e.year}</div><div className="text-xs text-mute">{SYSTEMS[e.system].name.split(' (')[0]} · {e.turnout.toFixed(0)}% turnout</div></button></li>)}</ul></Card>
      <Detail el={cur} />
    </div> : <Card><div className="text-center text-mute py-10">No elections yet.</div></Card>}
    {open && <NewElection close={() => setOpen(false)} onLive={(el, secs) => { setOpen(false); setLiveEl({ el, secs }); }} />}
    {liveEl && <LiveCount el={liveEl.el} seconds={liveEl.secs} onDone={() => { setLiveEl(null); go('government'); }} />}
  </>;
}

function Detail({ el }: { el: Election }) {
  const { P, parties } = useParliament();
  const rows = [...el.results].sort((a, b) => b.seats - a.seats || b.pct - a.pct);
  const total = rows.reduce((a, r) => a + r.seats, 0);
  const regions = el.regional ? [...new Set(Object.values(el.regional).flatMap(r => Object.keys(r)))] : [];
  return <div className="space-y-4">
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3"><Stat label="Year" value={el.year} /><Stat label="Seats" value={total} sub={SYSTEMS[el.system].name.split(' (')[0]} /><Stat label="Disproportionality" value={el.gallagher.toFixed(1)} sub="Gallagher index (lower = fairer)" /><Stat label="Effective parties" value={el.enp.toFixed(2)} sub={`${el.retained} MPs re-elected`} /></div>
    <Card title="Result" pad={false}>
      <table><thead><tr><th>Party</th><th className="text-right">Votes</th><th className="w-1/4" /><th className="text-right">Seats</th><th className="text-right">Seat %</th><th className="text-right">±</th></tr></thead><tbody>
        {rows.map(r => { const p = P.get(r.partyId); const sp = (r.seats / Math.max(1, total)) * 100; return <tr key={r.partyId}><td><PartyTag party={p ?? parties[0]} /></td><td className="text-right tabular-nums">{r.pct.toFixed(1)}%</td>
          <td><div className="h-2 rounded bg-panel2"><div className="h-full rounded" style={{ width: `${r.pct}%`, background: p?.color }} /></div></td><td className="text-right font-bold tabular-nums">{r.seats}</td><td className="text-right tabular-nums text-mute">{sp.toFixed(1)}%</td>
          <td className={`text-right tabular-nums ${sp - r.pct > 0.5 ? 'text-good' : sp - r.pct < -0.5 ? 'text-bad' : 'text-mute'}`}>{(sp - r.pct >= 0 ? '+' : '') + (sp - r.pct).toFixed(1)}</td></tr>; })}
      </tbody></table>
      {el.notes.length > 0 && <div className="px-4 py-3 text-xs text-mute border-t border-line">{el.notes.join(' ')}</div>}
    </Card>
    {el.regional && regions.length > 1 && <Card title="Seats by region" pad={false}><div className="overflow-x-auto"><table><thead><tr><th>Region</th>{rows.filter(r => r.seats).map(r => <th key={r.partyId} className="text-right">{P.get(r.partyId)?.abbr}</th>)}<th className="text-right">Total</th></tr></thead><tbody>
      {regions.map(rg => { const t = rows.reduce((a, r) => a + (el.regional![r.partyId]?.[rg] ?? 0), 0); const top = Math.max(...rows.map(r => el.regional![r.partyId]?.[rg] ?? 0));
        return <tr key={rg}><td className="font-medium">{rg}</td>{rows.filter(r => r.seats).map(r => { const n = el.regional![r.partyId]?.[rg] ?? 0; return <td key={r.partyId} className={`text-right tabular-nums ${n === top && n > 0 ? 'font-bold' : 'text-mute'}`}>{n || '·'}</td>; })}<td className="text-right tabular-nums">{t}</td></tr>; })}
    </tbody></table></div></Card>}
  </div>;
}

function NewElection({ close, onLive }: { close: () => void; onLive: (e: Election, secs: number) => void }) {
  const P = useParliament(); const st = useStore(); const { zones, model } = useMapStore();
  const { parties, settings } = P;
  const popZones = zones.filter(z => z.pop > 0);
  const modelReady = model.enabled && popZones.length > 0 && popZones.every(z => model.shares[z.id]);
  const [system, setSystem] = useState<System>(settings.system); const [threshold, setThreshold] = useState(settings.threshold);
  const [seats, setSeats] = useState(P.total || 150); const [retain, setRetain] = useState(75); const [place, setPlace] = useState(true);
  const [liveOn, setLiveOn] = useLocal('live-count', false); const [secs, setSecs] = useLocal('live-secs', 25); const [margins, setMargins] = useState(false); const [useModel, setUseModel] = useState(true); const [turnoutIn, setTurnout] = useState(Math.round(rnd(58, 82)));
  const [raw, setRaw] = useState<Record<string, number>>(() => Object.fromEntries(parties.map(p => [p.id, p.popularity])));
  const bands = useMemo(() => Object.fromEntries(parties.filter(p => p.band).map(p => [p.id, p.band!])) as Record<string, { lo: number; hi: number }>, [parties]);
  const regional = modelReady && useModel;
  const pct = useMemo(() => {
    if (regional) return nationalFromModel(popZones, model.shares);
    const t = Object.values(raw).reduce((a, b) => a + b, 0) || 1;
    return fitToBands(Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, (v / t) * 100])), Object.fromEntries(Object.entries(bands).map(([k, b]) => [k, { lo: b.lo, hi: b.hi }]))).values;
  }, [raw, regional, bands, popZones, model.shares]);
  const turnout = regional ? model.turnout : turnoutIn;
  const proj = system === 'fptp' || system === 'parallel' || system === 'mmp' ? null : allocate(system, pct, seats, threshold);
  const run = () => {
    const el = st.holdElection({ system, threshold, turnout, pct, seats, regions: popZones.map(z => ({ id: z.id, name: z.name, pop: z.pop })), shares: regional ? model.shares : undefined, retain: retain / 100, place });
    st.patchSettings({ system, threshold });
    if (liveOn) { onLive(el, secs); return; }
    toast('Election held — now form a government'); close(); go('government');
  };
  return <Modal open onClose={close} title="Hold a general election" wide footer={<><Btn onClick={close}>Cancel</Btn><Btn v="primary" onClick={run} disabled={!parties.length}><Vote size={15} />Run election</Btn></>}>
    <div className="grid md:grid-cols-2 gap-x-8 gap-y-4">
      <div className="space-y-4">
        <Field label="Electoral system" hint={SYSTEMS[system].blurb}><select className="w-full" value={system} onChange={e => setSystem(e.target.value as System)}>{Object.entries(SYSTEMS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></Field>
        {SYSTEMS[system].threshold && <Field label={`Threshold: ${threshold}%`} hint="Parties below this national share win no list seats."><input type="range" min={0} max={10} step={0.5} className="w-full" value={threshold} onChange={e => setThreshold(+e.target.value)} /></Field>}
        <div className="grid grid-cols-2 gap-3"><Field label="Seats"><input type="number" min={10} max={600} className="w-full" value={seats} onChange={e => setSeats(Math.max(10, Math.min(600, +e.target.value)))} /></Field>
          <Field label={`Turnout: ${turnout.toFixed(0)}%`}><input type="range" disabled={regional} min={30} max={95} className="w-full" value={turnout} onChange={e => setTurnout(+e.target.value)} /></Field></div>
        <Field label={`Sitting MPs who keep their seat if their party wins one there: ${retain}%`}><input type="range" min={0} max={100} className="w-full" value={retain} onChange={e => setRetain(+e.target.value)} /></Field>
        <div className="bg-panel2 rounded-xl p-3 space-y-2.5 text-[13px]">
          {modelReady ? <label className="flex gap-2"><input type="checkbox" checked={useModel} onChange={e => setUseModel(e.target.checked)} /><span><b>Use the regional vote model from the map.</b> National shares and turnout come from the regional totals.</span></label>
            : <div className="text-mute">Tip: turn on the <button className="underline text-accent" onClick={() => { close(); go('map'); }}>regional vote model</button> on the map so national results are built up from the regions.</div>}
          <label className="flex gap-2"><input type="checkbox" checked={place} onChange={e => setPlace(e.target.checked)} /><span><b>Place new MPs in regions.</b> Seats are shared by population; inside each region they follow the votes{system === 'fptp' || system === 'parallel' || system === 'mmp' ? ' (constituency winners are decided region by region)' : ''}.</span></label>
        </div>
        <label className="flex gap-2 items-start text-[13px] bg-panel2 rounded-xl p-3"><input type="checkbox" checked={liveOn} onChange={e => setLiveOn(e.target.checked)} /><span><b>Live count.</b> Reveal the result slowly, with random bursts of counted ballots, regions declaring and seats projected.</span></label>
        {liveOn && <Field label={`Count duration: ${secs} seconds`} hint="Pacing stays random; the total time is what you set."><input type="range" min={5} max={180} step={5} className="w-full" aria-label="Count duration in seconds" value={secs} onChange={e => setSecs(+e.target.value)} /></Field>}
      </div>
      <div>
        <div className="flex items-center justify-between mb-2"><span className="text-xs font-medium text-mute">Vote share by party</span>
          <div className="flex gap-1.5"><Btn sm onClick={() => setMargins(m => !m)}>{margins ? 'Hide margins' : 'Set margins'}</Btn>{!regional && <><Btn sm onClick={() => setRaw(pollShares(parties, 0))}>Polls</Btn><Btn sm onClick={() => setRaw(randomWithinBands(parties.map(p => p.id), bands, Object.fromEntries(parties.map(p => [p.id, p.popularity]))))}><Dice5 size={13} />Random</Btn></>}</div></div>
        <div className="space-y-2.5">{parties.map(p => <div key={p.id}><div className="grid grid-cols-[84px_1fr_96px] items-center gap-2">
          <PartyTag party={p} />
          <input type="range" min={p.band && !regional ? p.band.lo : 0} max={p.band && !regional ? Math.max(p.band.hi, p.band.lo + 0.1) : 60} step={0.1} disabled={regional} className="w-full" value={regional ? pct[p.id] ?? 0 : clamp(raw[p.id] ?? 0, p.band?.lo ?? 0, p.band?.hi ?? 60)} onChange={e => setRaw(r => ({ ...r, [p.id]: +e.target.value }))} />
          <div className="text-right tabular-nums text-xs"><b>{(pct[p.id] ?? 0).toFixed(1)}%</b>{proj && <span className="text-mute"> → {proj[p.id] ?? 0}</span>}</div></div>
          {margins && <div className="flex items-center gap-2 text-xs mt-1 ml-[92px]"><label className="flex items-center gap-1.5"><input type="checkbox" checked={!!p.band} onChange={e => st.updateParty(p.id, { band: e.target.checked ? { lo: Math.max(0, Math.round(p.popularity - 5)), hi: Math.round(p.popularity + 5) } : undefined })} />margin</label>
            {p.band && <><input type="number" min={0} max={100} className="w-16 !py-0.5" aria-label={`${p.abbr} minimum %`} value={p.band.lo} onChange={e => st.updateParty(p.id, { band: { lo: Math.max(0, Math.min(+e.target.value, p.band!.hi)), hi: p.band!.hi } })} />–<input type="number" min={0} max={100} className="w-16 !py-0.5" aria-label={`${p.abbr} maximum %`} value={p.band.hi} onChange={e => st.updateParty(p.id, { band: { lo: p.band!.lo, hi: Math.min(100, Math.max(+e.target.value, p.band!.lo)) } })} />%</>}</div>}
          {!margins && p.band && <div className="text-[11px] text-mute text-right">margin {p.band.lo}–{p.band.hi}%</div>}</div>)}</div>
        {!proj && <p className="text-xs text-mute mt-3">Seat totals for constituency systems depend on how votes fall region by region, so they are only known after the vote.</p>}
        {Object.keys(bands).length > 0 && !regional && <p className="text-xs text-mute mt-3"><Badge color="#6366f1">bands</Badge> Shares are automatically kept inside each party’s allowed band.</p>}
      </div>
    </div>
  </Modal>;
}
