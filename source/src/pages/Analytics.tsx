import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend, LineChart, Line, AreaChart, Area } from 'recharts';
import { useParliament } from '../store/hooks';
import { Card, PageHead, Stat } from '../ui/kit';
import { enp } from '../lib/electoral';

const TT = { contentStyle: { background: '#111827', border: '1px solid #374151', borderRadius: 8 }, labelStyle: { color: '#fff' }, itemStyle: { color: '#fff' }, cursor: { fill: 'rgb(128 128 128 / .12)' } };
const leg = { formatter: (v: string) => <span style={{ color: 'rgb(var(--ink))' }}>{v}</span>, wrapperStyle: { fontSize: 12 } };
const H = 'h-64';

export default function Analytics() {
  const P = useParliament(); const { mps, parties, elections, seatsOf, total } = P;
  const women = mps.filter(m => m.gender === 'f').length; const avgAge = mps.reduce((a, m) => a + m.age, 0) / Math.max(1, total);
  const mean = mps.reduce((a, m) => a + m.lean, 0) / Math.max(1, total);
  const live = parties.filter(p => seatsOf(p.id));
  const hist = Array.from({ length: 10 }, (_, i) => { const lo = -100 + i * 20; const row: Record<string, number | string> = { bin: `${lo}…${lo + 20}` };
    parties.forEach(p => { row[p.id] = mps.filter(m => m.partyId === p.id && m.lean >= lo && m.lean < lo + 20 + (i === 9 ? 1 : 0)).length; }); row.ind = mps.filter(m => !m.partyId && m.lean >= lo && m.lean < lo + 20 + (i === 9 ? 1 : 0)).length; return row; });
  const gender = live.map(p => ({ name: p.abbr, Women: mps.filter(m => m.partyId === p.id && m.gender === 'f').length, Men: mps.filter(m => m.partyId === p.id && m.gender === 'm').length, Other: mps.filter(m => m.partyId === p.id && m.gender === 'x').length }));
  const ages = Array.from({ length: 8 }, (_, i) => ({ age: `${25 + i * 6}–${30 + i * 6}`, n: mps.filter(m => m.age >= 25 + i * 6 && m.age < 31 + i * 6).length }));
  const hist2 = elections.map(e => ({ year: e.year, ...Object.fromEntries(e.results.map(r => [r.partyId, r.seats])) }));
  const last = P.lastElection;
  const vs = last ? live.map(p => ({ name: p.abbr, Votes: +(last.results.find(r => r.partyId === p.id)?.pct ?? 0).toFixed(1), Seats: +((seatsOf(p.id) / Math.max(1, total)) * 100).toFixed(1), color: p.color })) : [];
  const disp = elections.map(e => ({ year: e.year, Gallagher: +e.gallagher.toFixed(2), ENP: +e.enp.toFixed(2) }));
  const regions = [...new Set(mps.map(m => m.region))].sort().map(r => ({ region: r, ...Object.fromEntries(parties.map(p => [p.id, mps.filter(m => m.region === r && m.partyId === p.id).length])) }));
  const stack = (data: unknown[], key: string, area = false) => <ResponsiveContainer>{area ?
    <AreaChart data={data as object[]}><CartesianGrid stroke="rgb(var(--line))" strokeDasharray="3 3" /><XAxis dataKey={key} fontSize={11} /><YAxis fontSize={11} width={30} /><Tooltip {...TT} /><Legend {...leg} />{parties.map(p => <Area key={p.id} stackId="a" type="monotone" dataKey={p.id} name={p.abbr} stroke={p.color} fill={p.color} fillOpacity={0.85} />)}</AreaChart> :
    <BarChart data={data as object[]}><CartesianGrid stroke="rgb(var(--line))" strokeDasharray="3 3" /><XAxis dataKey={key} fontSize={11} /><YAxis fontSize={11} width={30} /><Tooltip {...TT} /><Legend {...leg} />{parties.map(p => <Bar key={p.id} stackId="a" dataKey={p.id} name={p.abbr} fill={p.color} />)}<Bar stackId="a" dataKey="ind" name="IND" fill="#94a3b8" /></BarChart>}</ResponsiveContainer>;
  return <>
    <PageHead title="Analytics" sub="How the chamber is made up and how it has changed" />
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
      <Stat label="Women" value={`${((women / Math.max(1, total)) * 100).toFixed(0)}%`} sub={`${women} of ${total}`} /><Stat label="Average age" value={avgAge.toFixed(1)} />
      <Stat label="Chamber centre" value={mean.toFixed(0)} sub={mean < -5 ? 'leans left' : mean > 5 ? 'leans right' : 'centred'} /><Stat label="Effective parties" value={enp(live.map(p => seatsOf(p.id))).toFixed(2)} sub="by seats" />
    </div>
    <div className="grid lg:grid-cols-2 gap-4">
      <Card title="Left–right spectrum (members per band)"><div className={H}>{stack(hist, 'bin')}</div></Card>
      <Card title="Seats at each election"><div className={H}>{hist2.length > 1 ? stack(hist2, 'year', true) : <div className="h-full grid place-items-center text-mute">Hold more elections to see a trend.</div>}</div></Card>
      <Card title="Votes vs seats (last election, %)"><div className={H}><ResponsiveContainer><BarChart data={vs}><CartesianGrid stroke="rgb(var(--line))" strokeDasharray="3 3" /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} width={30} /><Tooltip {...TT} /><Legend {...leg} /><Bar dataKey="Votes" fill="#64748b" radius={[4, 4, 0, 0]} /><Bar dataKey="Seats" fill="#6366f1" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
      <Card title="Proportionality over time"><div className={H}>{disp.length > 1 ? <ResponsiveContainer><LineChart data={disp}><CartesianGrid stroke="rgb(var(--line))" strokeDasharray="3 3" /><XAxis dataKey="year" fontSize={11} /><YAxis fontSize={11} width={30} /><Tooltip {...TT} /><Legend {...leg} /><Line dataKey="Gallagher" stroke="#f59e0b" strokeWidth={2} /><Line dataKey="ENP" stroke="#22d3ee" strokeWidth={2} /></LineChart></ResponsiveContainer> : <div className="h-full grid place-items-center text-mute">Needs two or more elections.</div>}</div></Card>
      <Card title="Gender by party"><div className={H}><ResponsiveContainer><BarChart data={gender}><CartesianGrid stroke="rgb(var(--line))" strokeDasharray="3 3" /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} width={30} /><Tooltip {...TT} /><Legend {...leg} /><Bar stackId="g" dataKey="Women" fill="#ec4899" /><Bar stackId="g" dataKey="Men" fill="#3b82f6" /><Bar stackId="g" dataKey="Other" fill="#a855f7" /></BarChart></ResponsiveContainer></div></Card>
      <Card title="Age distribution"><div className={H}><ResponsiveContainer><BarChart data={ages}><CartesianGrid stroke="rgb(var(--line))" strokeDasharray="3 3" /><XAxis dataKey="age" fontSize={11} /><YAxis fontSize={11} width={30} /><Tooltip {...TT} /><Bar dataKey="n" name="Members" fill="#14b8a6" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
      <Card title="Seats by region" className="lg:col-span-2"><div className={H}>{stack(regions, 'region')}</div></Card>
    </div>
  </>;
}
