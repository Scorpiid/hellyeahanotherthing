import { useState } from 'react';
import { useParliament } from '../store/hooks';
import { Card, PageHead, Badge, Tabs } from '../ui/kit';

const COL: Record<string, string> = { election: '#6366f1', government: '#3b82f6', defection: '#f59e0b', scandal: '#ef4444', 'by-election': '#14b8a6', bill: '#22c55e', 'no-confidence': '#ef4444', party: '#a855f7', mp: '#64748b' };
export default function HistoryPage() {
  const { events } = useParliament(); const [f, setF] = useState('all');
  const kinds = ['all', ...new Set(events.map(e => e.kind))];
  const rows = events.filter(e => f === 'all' || e.kind === f);
  return <>
    <PageHead title="History" sub={`${events.length} recorded events`}><Tabs value={f} set={setF} items={kinds.slice(0, 7).map(k => ({ id: k, label: k }))} /></PageHead>
    <Card pad={false}><ul>{rows.map(e => <li key={e.id} className="flex gap-3 items-start px-4 py-3 border-b border-line/60"><span className="w-12 tabular-nums font-semibold text-mute">{e.year}</span><Badge color={COL[e.kind] ?? '#64748b'}>{e.kind}</Badge><span>{e.text}</span></li>)}
      {!rows.length && <li className="p-8 text-center text-mute">Nothing here yet. Advance a year or hold an election.</li>}</ul></Card>
  </>;
}
