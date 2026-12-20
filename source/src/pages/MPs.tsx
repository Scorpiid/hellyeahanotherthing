import { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Download } from 'lucide-react';
import { useParliament } from '../store/hooks';
import { useStore } from '../store/store';
import { Card, PageHead, Btn, Field, Modal, PartyTag, Badge, toast, confirmAction } from '../ui/kit';
import { useMapStore } from '../store/mapStore';
import type { MP } from '../types';
import { download, leanLabel } from '../lib/util';

const PER = 40;
export default function MPs() {
  const P = useParliament(); const st = useStore(); const zones = useMapStore(s => s.zones);
  const [q, setQ] = useState(''); const [party, setParty] = useState(''); const [region, setRegion] = useState(''); const [gender, setGender] = useState('');
  const [sort, setSort] = useState<{ k: keyof MP | 'party'; d: 1 | -1 }>({ k: 'name', d: 1 }); const [page, setPage] = useState(0);
  const [edit, setEdit] = useState<string | null>(null);
  useEffect(() => { const s = sessionStorage.getItem('mp-search'); if (s) { sessionStorage.removeItem('mp-search'); setQ(s); } }, []);
  const regions = useMemo(() => [...new Set([...zones.map(z => z.name), ...P.mps.map(m => m.region)])].sort(), [zones, P.mps]);
  const rows = useMemo(() => {
    const f = P.mps.filter(m => (!q || m.name.toLowerCase().includes(q.toLowerCase())) && (!party || (party === 'ind' ? !m.partyId : m.partyId === party)) && (!region || m.region === region) && (!gender || m.gender === gender));
    const key = (m: MP) => sort.k === 'party' ? (P.P.get(m.partyId ?? '')?.abbr ?? 'zz') : (m[sort.k] as string | number);
    return f.sort((a, b) => (key(a) > key(b) ? 1 : key(a) < key(b) ? -1 : 0) * sort.d);
  }, [P.mps, q, party, region, gender, sort, P.P]);
  const pages = Math.max(1, Math.ceil(rows.length / PER)); const pg = Math.min(page, pages - 1);
  const th = (k: keyof MP | 'party', l: string, cls = '') => <th className={`cursor-pointer select-none ${cls}`} onClick={() => setSort(s => ({ k, d: s.k === k ? (-s.d as 1 | -1) : 1 }))}>{l}{sort.k === k ? (sort.d > 0 ? ' ▲' : ' ▼') : ''}</th>;
  const csv = () => download('members.csv', 'name,party,region,gender,age,lean,loyalty,since\n' + P.mps.map(m => [m.name, P.P.get(m.partyId ?? '')?.abbr ?? 'IND', m.region, m.gender, m.age, m.lean.toFixed(0), m.loyalty.toFixed(0), m.since].map(v => `"${v}"`).join(',')).join('\n'), 'text/csv');
  const em = P.mps.find(m => m.id === edit);
  return <>
    <PageHead title="Members" sub={`${rows.length} of ${P.mps.length} members`}>
      <Btn onClick={csv}><Download size={14} />CSV</Btn>
      <Btn v="primary" onClick={() => { st.addMP({ partyId: P.parties[0]?.id ?? null, region: regions[0] ?? '—' }); toast('Member added'); }}><Plus size={15} />Add member</Btn></PageHead>
    <Card pad={false}>
      <div className="flex flex-wrap gap-2 p-3 border-b border-line">
        <div className="relative flex-1 min-w-[180px]"><Search size={14} className="absolute left-2.5 top-2.5 text-mute" /><input aria-label="Search" className="w-full !pl-8" placeholder="Search by name…" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} /></div>
        <select aria-label="Party filter" value={party} onChange={e => { setParty(e.target.value); setPage(0); }}><option value="">All parties</option>{P.parties.map(p => <option key={p.id} value={p.id}>{p.abbr}</option>)}<option value="ind">Independent</option></select>
        <select aria-label="Region filter" value={region} onChange={e => { setRegion(e.target.value); setPage(0); }}><option value="">All regions</option>{regions.map(r => <option key={r}>{r}</option>)}</select>
        <select aria-label="Gender filter" value={gender} onChange={e => { setGender(e.target.value); setPage(0); }}><option value="">Any gender</option><option value="f">Women</option><option value="m">Men</option><option value="x">Other</option></select>
      </div>
      <div className="overflow-x-auto"><table><thead><tr>{th('name', 'Name')}{th('party', 'Party')}{th('region', 'Region')}{th('age', 'Age', 'text-right')}{th('lean', 'Ideology')}{th('loyalty', 'Loyalty', 'text-right')}<th /></tr></thead><tbody>
        {rows.slice(pg * PER, pg * PER + PER).map(m => { const role = P.gov?.pmId === m.id ? 'PM' : Object.entries(P.gov?.cabinet ?? {}).find(([, v]) => v === m.id)?.[0];
          return <tr key={m.id} className="cursor-pointer" onClick={() => setEdit(m.id)}><td className="font-medium">{m.name} {role && <Badge color="#6366f1">{role}</Badge>}</td><td><PartyTag party={P.P.get(m.partyId ?? '')} /></td><td>{m.region}</td><td className="text-right tabular-nums">{m.age}</td><td className="text-mute">{leanLabel(m.lean)}</td><td className="text-right tabular-nums">{m.loyalty.toFixed(0)}</td><td className="text-right text-mute text-xs">edit</td></tr>; })}
        {!rows.length && <tr><td colSpan={7} className="text-center text-mute py-8">No members match.</td></tr>}
      </tbody></table></div>
      {pages > 1 && <div className="flex items-center justify-between p-3 text-xs text-mute"><span>Page {pg + 1} of {pages}</span><div className="flex gap-2"><Btn sm disabled={pg === 0} onClick={() => setPage(pg - 1)}>Prev</Btn><Btn sm disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>Next</Btn></div></div>}
    </Card>
    {em && <Edit key={em.id} mp={em} regions={regions} close={() => setEdit(null)} />}
  </>;
}
function Edit({ mp, regions, close }: { mp: MP; regions: string[]; close: () => void }) {
  const { parties } = useParliament(); const st = useStore(); const [m, setM] = useState(mp); const up = (x: Partial<MP>) => setM(o => ({ ...o, ...x }));
  return <Modal open onClose={close} title={mp.name} footer={<>
    <Btn v="danger" className="mr-auto" onClick={() => confirmAction(`Remove ${mp.name}? Their seat becomes empty.`, () => { st.removeMP(mp.id); close(); }, 'Remove')}>Remove</Btn>
    <Btn onClick={() => { st.removeMP(mp.id, true); close(); toast('Replaced by a new member'); }}>Replace with new MP</Btn><Btn v="primary" onClick={() => { st.updateMP(mp.id, m); close(); }}>Save</Btn></>}>
    <div className="grid grid-cols-2 gap-4">
      <Field label="Name" className="col-span-2"><input className="w-full" value={m.name} onChange={e => up({ name: e.target.value })} /></Field>
      <Field label="Party"><select className="w-full" value={m.partyId ?? ''} onChange={e => up({ partyId: e.target.value || null })}><option value="">Independent</option>{parties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label="Region"><select className="w-full" value={m.region} onChange={e => up({ region: e.target.value })}>{[...new Set([...regions, m.region])].map(r => <option key={r}>{r}</option>)}</select></Field>
      <Field label="Gender"><select className="w-full" value={m.gender} onChange={e => up({ gender: e.target.value as MP['gender'] })}><option value="f">Woman</option><option value="m">Man</option><option value="x">Other</option></select></Field>
      <Field label="Age"><input type="number" min={18} max={100} className="w-full" value={m.age} onChange={e => up({ age: +e.target.value })} /></Field>
      <Field label={`Ideology: ${leanLabel(m.lean)}`}><input type="range" min={-100} max={100} className="w-full" value={m.lean} onChange={e => up({ lean: +e.target.value })} /></Field>
      <Field label={`Loyalty to party: ${m.loyalty.toFixed(0)}`}><input type="range" min={0} max={100} className="w-full" value={m.loyalty} onChange={e => up({ loyalty: +e.target.value })} /></Field>
    </div></Modal>;
}
