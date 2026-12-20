import { useEffect, useState } from 'react';
import { Plus, Upload, Trash2, Merge } from 'lucide-react';
import { useParliament } from '../store/hooks';
import { useStore } from '../store/store';
import { Card, PageHead, Btn, Field, Modal, PartyLogo, Badge, toast, confirmAction } from '../ui/kit';
import type { Party } from '../types';
import { fileToLogo, leanLabel, legible } from '../lib/util';

const EMOJIS = ['🌹', '🌱', '🕊️', '⚖️', '🏛️', '📣', '⭐', '🔥', '🌊', '🦅', '🦁', '🐺', '🌾', '⚙️', '📚', '🛡️', '☀️', '🌙'];

export default function Parties() {
  const P = useParliament(); const st = useStore();
  const [edit, setEdit] = useState<string | null>(null);
  useEffect(() => { const f = sessionStorage.getItem('party-focus'); if (f) { sessionStorage.removeItem('party-focus'); setEdit(f); } }, []);
  const party = P.parties.find(p => p.id === edit);
  const total = P.parties.reduce((a, p) => a + p.popularity, 0);
  return <>
    <PageHead title="Parties" sub="Logos, ideology, discipline and allowed vote bands">
      <Btn v="primary" onClick={() => setEdit(st.addParty({}))}><Plus size={15} />New party</Btn></PageHead>
    <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
      {P.parties.map(p => {
        const leader = P.mps.find(m => m.id === p.leaderId);
        return <button key={p.id} onClick={() => setEdit(p.id)} className="text-left bg-panel border border-line hover:border-accent/60 rounded-xl p-4 transition group" style={{ borderTop: `3px solid ${p.color}` }}>
          <div className="flex items-center gap-3"><PartyLogo party={p} size={68} />
            <div className="min-w-0"><div className="font-bold truncate">{p.name}</div><div className="text-xs text-mute"><span style={{ color: legible(p.color) }} className="font-semibold">{p.abbr}</span> · {leanLabel(p.lean)}</div></div>
            <div className="ml-auto text-right"><div className="text-2xl font-bold tabular-nums">{P.seatsOf(p.id)}</div><div className="text-[11px] text-mute">seats</div></div></div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
            <div><div className="text-mute">Poll</div><b>{p.popularity.toFixed(1)}%</b></div><div><div className="text-mute">Discipline</div><b>{p.discipline}</b></div><div><div className="text-mute">Band</div><b>{p.band ? `${p.band.lo}–${p.band.hi}%` : 'free'}</b></div></div>
          <div className="mt-2 text-xs text-mute truncate">Leader: {leader?.name ?? '—'}{P.gov?.partyIds.includes(p.id) && <span className="ml-2"><Badge color="#6366f1">in government</Badge></span>}</div>
        </button>;
      })}
    </div>
    {!P.parties.length && <Card><div className="text-center text-mute py-8">No parties yet.</div></Card>}
    <div className="text-xs text-mute mt-3">Polls add up to {total.toFixed(0)}%.</div>
    {party && <Editor key={party.id} party={party} close={() => setEdit(null)} />}
  </>;
}

function Editor({ party, close }: { party: Party; close: () => void }) {
  const { mps, parties, seatsOf } = useParliament(); const st = useStore();
  const [p, setP] = useState(party); const up = (x: Partial<Party>) => setP(o => ({ ...o, ...x }));
  const [merge, setMerge] = useState(''); const [gen, setGen] = useState(5);
  const mine = mps.filter(m => m.partyId === p.id);
  const save = () => { st.updateParty(p.id, p); close(); toast('Party saved'); };
  return <Modal open onClose={close} title={`Edit ${party.name}`} wide footer={<>
    <Btn v="danger" className="mr-auto" onClick={() => confirmAction(`Dissolve ${party.name}? Its ${seatsOf(party.id)} MPs become independents.`, () => { st.removeParty(party.id); close(); }, 'Dissolve')}><Trash2 size={14} />Dissolve</Btn>
    <Btn onClick={close}>Cancel</Btn><Btn v="primary" onClick={save}>Save</Btn></>}>
    <div className="grid md:grid-cols-2 gap-x-6 gap-y-4">
      <Field label="Name"><input className="w-full" value={p.name} onChange={e => up({ name: e.target.value })} /></Field>
      <div className="grid grid-cols-[1fr_auto] gap-3"><Field label="Abbreviation"><input className="w-full" maxLength={5} value={p.abbr} onChange={e => up({ abbr: e.target.value.toUpperCase() })} /></Field>
        <Field label="Colour"><input type="color" value={p.color} onChange={e => up({ color: e.target.value })} /></Field></div>
      <div className="md:col-span-2"><Field label="Logo" hint="Upload an image, or pick an emoji. Images are shrunk to 256 px.">
        <div className="flex flex-wrap items-center gap-3"><PartyLogo party={p} size={72} />
          <label className="cursor-pointer"><span className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 bg-panel2 border border-line hover:border-mute/50"><Upload size={14} />Upload image</span>
            <input type="file" accept="image/*" className="hidden" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { up({ logo: await fileToLogo(f) }); } catch (er) { toast((er as Error).message, true); } }} /></label>
          {p.logo && <Btn sm v="ghost" onClick={() => up({ logo: undefined })}>Remove image</Btn>}
          <div className="flex flex-wrap gap-1">{EMOJIS.map(e => <button key={e} onClick={() => up({ emoji: e, logo: undefined })} className={`w-8 h-8 rounded-md text-lg hover:bg-panel2 ${p.emoji === e && !p.logo ? 'bg-accent/20' : ''}`}>{e}</button>)}</div>
        </div></Field></div>
      <Field label={`Ideology: ${leanLabel(p.lean)} (${p.lean})`}><input type="range" min={-100} max={100} className="w-full" value={p.lean} onChange={e => up({ lean: +e.target.value })} />
        <div className="flex justify-between text-[10px] text-mute"><span>Left</span><span>Right</span></div></Field>
      <Field label={`Party discipline: ${p.discipline}`} hint="How reliably MPs follow the whip in votes."><input type="range" min={0} max={100} className="w-full" value={p.discipline} onChange={e => up({ discipline: +e.target.value })} /></Field>
      <Field label={`Current poll: ${p.popularity.toFixed(1)}%`}><input type="range" min={0} max={60} step={0.5} className="w-full" value={p.popularity} onChange={e => up({ popularity: +e.target.value })} /></Field>
      <Field label="Party leader"><select className="w-full" value={p.leaderId ?? ''} onChange={e => up({ leaderId: e.target.value || null })}><option value="">— none —</option>{mine.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
      <div className="md:col-span-2 bg-panel2 rounded-xl p-3">
        <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={!!p.band} onChange={e => up({ band: e.target.checked ? { lo: Math.max(0, Math.round(p.popularity - 5)), hi: Math.round(p.popularity + 5) } : undefined })} />Keep this party’s national vote inside a band</label>
        <p className="text-xs text-mute mt-1">Elections and the regional vote model never push the party outside it (e.g. always 20–30%).</p>
        {p.band && <div className="flex items-center gap-2 mt-2">From <input type="number" min={0} max={100} className="w-20" value={p.band.lo} onChange={e => up({ band: { lo: Math.min(+e.target.value, p.band!.hi), hi: p.band!.hi } })} /> % to <input type="number" min={0} max={100} className="w-20" value={p.band.hi} onChange={e => up({ band: { lo: p.band!.lo, hi: Math.max(+e.target.value, p.band!.lo) } })} /> %</div>}
      </div>
      <div className="flex items-end gap-2"><Field label="Add MPs" className="flex-1"><input type="number" min={1} max={50} className="w-full" value={gen} onChange={e => setGen(+e.target.value)} /></Field>
        <Btn onClick={() => { st.generateMPs(p.id, gen); toast(`${gen} MPs added`); }}><Plus size={14} />Generate</Btn></div>
      <div className="flex items-end gap-2"><Field label="Merge into…" className="flex-1"><select className="w-full" value={merge} onChange={e => setMerge(e.target.value)}><option value="">choose party</option>{parties.filter(x => x.id !== p.id).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <Btn disabled={!merge} onClick={() => confirmAction(`Merge ${party.name} into the chosen party?`, () => { st.mergeParties(p.id, merge); close(); }, 'Merge')}><Merge size={14} />Merge</Btn></div>
    </div>
  </Modal>;
}
