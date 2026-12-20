import { useState } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { useParliament } from '../store/hooks';
import { Card, Stat, PageHead, Btn, PartyTag, Badge, PartyLogo } from '../ui/kit';
import Chamber, { buildKey } from '../ui/Chamber';
import { enp } from '../lib/electoral';
import { go } from '../App';
import { legible } from '../lib/util';

export default function Overview() {
  const P = useParliament();
  const { mps, parties, gov, settings, total, need, govSeats, seatsOf, lastElection, events, polls } = P;
  const { colorOf } = buildKey('party', mps, parties, gov);
  const [sel, setSel] = useState<string | null>(null);
  const eff = enp(parties.map(p => seatsOf(p.id)).filter(Boolean));
  const dueIn = lastElection ? lastElection.year + settings.term - settings.year : null;
  const pm = mps.find(m => m.id === gov?.pmId);
  const rows = [...parties].sort((a, b) => seatsOf(b.id) - seatsOf(a.id));
  const ind = seatsOf(null);
  const pollRows = polls.slice(-15).map(p => ({ year: p.year, ...Object.fromEntries(parties.map(x => [x.id, +(p.shares[x.id] ?? 0).toFixed(1)])) }));
  return <>
    <PageHead title={settings.name} sub={`Year ${settings.year} · ${total} seats · ${parties.filter(p => seatsOf(p.id)).length} parties in parliament`}>
      <Btn onClick={() => go('elections')} v="primary">Hold election</Btn>
    </PageHead>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
      <Stat label="Seats" value={total} sub={`${need} needed for a majority`} />
      <Stat label="Government" value={gov ? <span style={{ color: govSeats >= need ? 'rgb(var(--good))' : 'rgb(var(--warn))' }}>{govSeats}</span> : '—'}
        sub={gov ? (govSeats >= need ? `Majority of ${govSeats - need + 1} over the line` : `Minority — ${need - govSeats} short`) : 'No government formed'} />
      <Stat label="Effective parties" value={eff.toFixed(2)} sub="Laakso–Taagepera index" />
      <Stat label="Next election" value={dueIn === null ? '—' : dueIn <= 0 ? 'Due now' : `${dueIn} yr`} sub={lastElection ? `Last held ${lastElection.year}` : 'No election yet'} />
    </div>
    <div className="grid lg:grid-cols-3 gap-4">
      <Card title="Parliament" className="lg:col-span-2" actions={<Btn sm v="ghost" onClick={() => go('chamber')}>Open chamber →</Btn>}>
        <Chamber mps={mps} parties={parties} layout={settings.layout} colorOf={colorOf} dim={m => !!sel && m.partyId !== sel}
          center={<><div className="text-3xl font-bold tabular-nums">{total}</div><div className="text-xs text-mute">seats</div></>} />
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 justify-center mt-3 text-xs">
          {rows.filter(p => seatsOf(p.id)).map(p => <button key={p.id} onMouseEnter={() => setSel(p.id)} onMouseLeave={() => setSel(null)} className="inline-flex items-center gap-1.5">
            <PartyLogo party={p} size={26} /><span style={{ color: legible(p.color) }} className="font-semibold">{p.abbr}</span> {seatsOf(p.id)}</button>)}
          {ind > 0 && <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-slate-400" />IND {ind}</span>}
        </div>
      </Card>
      <div className="space-y-4">
        <Card title="Government" actions={<Btn sm v="ghost" onClick={() => go('government')}>Manage →</Btn>}>
          {gov ? <div className="space-y-2.5">
            <div className="flex flex-wrap gap-2">{P.govParties.map(p => <PartyTag key={p.id} party={p} />)}</div>
            <div className="text-sm">PM <b>{pm?.name ?? 'vacant'}</b></div>
            <div className="h-2 rounded bg-panel2 overflow-hidden relative"><div className="h-full bg-accent" style={{ width: `${(govSeats / total) * 100}%` }} /><div className="absolute top-0 bottom-0 w-0.5 bg-ink/70" style={{ left: '50%' }} /></div>
            <div className="flex justify-between text-xs text-mute"><span>{govSeats} seats</span><span>Stability <b className="text-ink">{P.govStab}</b>/100</span></div>
          </div> : <div className="text-mute">No government. <button className="text-accent underline" onClick={() => go('government')}>Form one</button> to pass bills.</div>}
        </Card>
        <Card title="Recent events" actions={<Btn sm v="ghost" onClick={() => go('history')}>All →</Btn>}>
          <ul className="space-y-2">{events.slice(0, 5).map(e => <li key={e.id} className="text-[13px] flex gap-2"><Badge>{e.year}</Badge><span>{e.text}</span></li>)}</ul>
        </Card>
      </div>
      <Card title="Parties" pad={false} className="lg:col-span-2">
        <table><thead><tr><th>Party</th><th className="text-right">Seats</th><th className="w-1/3">Share of chamber</th><th className="text-right">Poll</th></tr></thead><tbody>
          {rows.map(p => <tr key={p.id}><td><PartyTag party={p} /> <span className="text-mute text-xs ml-1">{p.name}</span></td><td className="text-right tabular-nums font-semibold">{seatsOf(p.id)}</td>
            <td><div className="h-2 rounded bg-panel2"><div className="h-full rounded" style={{ width: `${(seatsOf(p.id) / Math.max(1, total)) * 100}%`, background: p.color }} /></div></td><td className="text-right tabular-nums text-mute">{p.popularity.toFixed(1)}%</td></tr>)}
        </tbody></table>
      </Card>
      <Card title="Polling trend">
        <div className="h-48"><ResponsiveContainer><LineChart data={pollRows}><CartesianGrid stroke="rgb(var(--line))" strokeDasharray="3 3" /><XAxis dataKey="year" fontSize={11} /><YAxis fontSize={11} width={28} /><Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8 }} labelStyle={{ color: '#fff' }} itemStyle={{ color: '#fff' }} />
          {parties.map(p => <Line key={p.id} type="monotone" dataKey={p.id} name={p.abbr} stroke={p.color} strokeWidth={2} dot={false} />)}</LineChart></ResponsiveContainer></div>
      </Card>
    </div>
  </>;
}
