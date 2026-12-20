import { useState } from 'react';
import { Plus, Gavel, Trash2 } from 'lucide-react';
import { useParliament } from '../store/hooks';
import { useStore } from '../store/store';
import { Card, PageHead, Btn, Field, Modal, PartyTag, Badge, toast, confirmAction } from '../ui/kit';
import Chamber from '../ui/Chamber';
import { RULES, partyLine } from '../lib/voting';
import type { Bill, VoteCh } from '../types';
import { leanLabel } from '../lib/util';

const VC: Record<VoteCh, string> = { y: '#22c55e', n: '#ef4444', a: '#f59e0b', x: '#64748b' };
const VL: Record<VoteCh, string> = { y: 'Yes', n: 'No', a: 'Abstain', x: 'Absent' };

export default function Bills() {
  const P = useParliament(); const st = useStore();
  const [open, setOpen] = useState(false); const [sel, setSel] = useState<string | null>(null);
  const bill = P.bills.find(b => b.id === sel) ?? P.bills[0];
  return <>
    <PageHead title="Bills & votes" sub="Propose legislation and watch each party and member vote"><Btn v="primary" onClick={() => setOpen(true)}><Plus size={15} />Propose bill</Btn></PageHead>
    <div className="grid xl:grid-cols-[320px_1fr] gap-4">
      <Card title="Bills" pad={false}><ul className="max-h-[70vh] overflow-y-auto">{P.bills.map(b => <li key={b.id}><button onClick={() => setSel(b.id)} className={`w-full text-left px-4 py-3 border-b border-line/60 hover:bg-panel2 ${bill?.id === b.id ? 'bg-accent/10' : ''}`}>
        <div className="flex items-center justify-between gap-2"><span className="font-semibold truncate">{b.title}</span><Badge color={b.status === 'passed' ? '#22c55e' : b.status === 'failed' ? '#ef4444' : '#64748b'}>{b.status}</Badge></div>
        <div className="text-xs text-mute mt-0.5">{leanLabel(b.lean)} · {b.year}</div></button></li>)}
        {!P.bills.length && <li className="text-center text-mute py-8">No bills yet.</li>}</ul></Card>
      {bill ? <BillView bill={bill} /> : <Card><div className="text-center text-mute py-12">Propose a bill to begin.</div></Card>}
    </div>
    {open && <NewBill close={id => { setOpen(false); if (id) setSel(id); }} />}
    <span className="hidden">{st.bills.length}</span>
  </>;
}

function BillView({ bill }: { bill: Bill }) {
  const P = useParliament(); const st = useStore();
  const { mps, parties, gov } = P; const sponsor = P.P.get(bill.sponsorId ?? '');
  const byParty = parties.map(p => { const t = { y: 0, n: 0, a: 0, x: 0 }; mps.filter(m => m.partyId === p.id).forEach(m => { const v = bill.votes?.[m.id]; if (v) t[v]++; }); return { p, t, n: mps.filter(m => m.partyId === p.id).length }; }).filter(r => r.n);
  const ind = { y: 0, n: 0, a: 0, x: 0 }; mps.filter(m => !m.partyId).forEach(m => { const v = bill.votes?.[m.id]; if (v) ind[v]++; });
  const t = bill.tally;
  return <div className="space-y-4">
    <Card title={bill.title} actions={<><Btn v="primary" onClick={() => { st.voteBill(bill.id); }}><Gavel size={14} />{bill.votes ? 'Vote again' : 'Hold vote'}</Btn><Btn v="ghost" onClick={() => confirmAction('Delete this bill?', () => st.removeBill(bill.id))}><Trash2 size={14} /></Btn></>}>
      <p className="text-mute mb-3">{bill.summary || 'No description.'}</p>
      <div className="flex flex-wrap gap-4 text-xs"><span>Position: <b>{leanLabel(bill.lean)}</b></span><span>Sponsor: {sponsor ? <PartyTag party={sponsor} /> : <b>Private member</b>}</span><span>Rule: <b>{RULES[bill.rule]}</b></span></div>
      {t && <div className="mt-4"><div className="flex h-7 rounded-lg overflow-hidden text-xs font-bold text-white">{(['y', 'n', 'a', 'x'] as const).map(k => t[k] > 0 && <div key={k} className="flex items-center justify-center" style={{ width: `${(t[k] / mps.length) * 100}%`, background: VC[k] }}>{t[k]}</div>)}</div>
        <div className="flex gap-4 mt-2 text-xs">{(['y', 'n', 'a', 'x'] as const).map(k => <span key={k} className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: VC[k] }} />{VL[k]} {t[k]}</span>)}</div></div>}
    </Card>
    {bill.votes ? <div className="grid lg:grid-cols-2 gap-4">
      <Card title="Voting map"><Chamber mps={mps} parties={parties} layout={P.settings.layout} colorOf={m => VC[bill.votes![m.id] ?? 'x']} showMedian={false} /></Card>
      <Card title="By party" pad={false}><table><thead><tr><th>Party</th><th>Line</th><th className="text-right">Yes</th><th className="text-right">No</th><th className="text-right">Abs.</th><th className="text-right">Rebels</th></tr></thead><tbody>
        {byParty.map(({ p, t: x }) => { const line = partyLine(p, bill, gov); const reb = line === 'y' ? x.n + x.a : line === 'n' ? x.y + x.a : x.y + x.n; return <tr key={p.id}><td><PartyTag party={p} /></td><td><Badge color={VC[line]}>{VL[line]}</Badge></td><td className="text-right tabular-nums">{x.y}</td><td className="text-right tabular-nums">{x.n}</td><td className="text-right tabular-nums">{x.a}</td><td className="text-right tabular-nums text-warn">{reb}</td></tr>; })}
        {(ind.y + ind.n + ind.a + ind.x) > 0 && <tr><td>IND</td><td>—</td><td className="text-right">{ind.y}</td><td className="text-right">{ind.n}</td><td className="text-right">{ind.a}</td><td /></tr>}
      </tbody></table></Card></div> : <Card><div className="text-center text-mute py-8">No vote held yet. Press “Hold vote”.</div></Card>}
  </div>;
}

function NewBill({ close }: { close: (id?: string) => void }) {
  const { parties, gov } = useParliament(); const st = useStore();
  const [b, setB] = useState<Partial<Bill>>({ title: '', summary: '', lean: 0, rule: 'simple', sponsorId: gov?.partyIds[0] ?? null });
  const up = (x: Partial<Bill>) => setB(o => ({ ...o, ...x }));
  return <Modal open onClose={() => close()} title="Propose a bill" footer={<><Btn onClick={() => close()}>Cancel</Btn><Btn v="primary" disabled={!b.title?.trim()} onClick={() => { const id = st.addBill({ ...b, title: b.title!.trim() }); toast('Bill proposed'); close(id); }}>Propose</Btn></>}>
    <div className="space-y-4">
      <Field label="Title"><input autoFocus className="w-full" value={b.title} onChange={e => up({ title: e.target.value })} placeholder="e.g. Rail Investment Act" /></Field>
      <Field label="Summary"><textarea className="w-full" rows={2} value={b.summary} onChange={e => up({ summary: e.target.value })} /></Field>
      <Field label={`Where it sits: ${leanLabel(b.lean ?? 0)}`} hint="Parties and MPs closer to this position are likelier to back it."><input type="range" min={-100} max={100} className="w-full" value={b.lean} onChange={e => up({ lean: +e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Sponsor"><select className="w-full" value={b.sponsorId ?? ''} onChange={e => up({ sponsorId: e.target.value || null })}><option value="">Private member</option>{parties.map(p => <option key={p.id} value={p.id}>{p.name}{gov?.partyIds.includes(p.id) ? ' (gov)' : ''}</option>)}</select></Field>
        <Field label="Passes with"><select className="w-full" value={b.rule} onChange={e => up({ rule: e.target.value as Bill['rule'] })}>{Object.entries(RULES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field></div>
    </div></Modal>;
}
