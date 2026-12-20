import { useEffect, useState, type ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';
import { LayoutDashboard, Landmark, Flag, Users, Vote, Building2, ScrollText, Map as MapIcon, BarChart3, History, Settings as Cog, Undo2, Redo2, Search, Sun, Moon, FastForward, PanelLeftClose, PanelLeft } from 'lucide-react';
import { useStore } from './store/store';
import { Overlays, toast } from './ui/kit';
import { useModelSync } from './store/modelSync';
import Overview from './pages/Overview';
import ChamberPage from './pages/ChamberPage';
import Parties from './pages/Parties';
import MPs from './pages/MPs';
import Elections from './pages/Elections';
import Government from './pages/Government';
import Bills from './pages/Bills';
import MapPage from './pages/MapPage';
import Analytics from './pages/Analytics';
import HistoryPage from './pages/HistoryPage';
import SettingsPage from './pages/SettingsPage';

export const PAGES: { id: string; label: string; icon: LucideIcon; C: ComponentType }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, C: Overview },
  { id: 'chamber', label: 'Chamber', icon: Landmark, C: ChamberPage },
  { id: 'parties', label: 'Parties', icon: Flag, C: Parties },
  { id: 'mps', label: 'Members', icon: Users, C: MPs },
  { id: 'elections', label: 'Elections', icon: Vote, C: Elections },
  { id: 'government', label: 'Government', icon: Building2, C: Government },
  { id: 'bills', label: 'Bills & votes', icon: ScrollText, C: Bills },
  { id: 'map', label: 'Regional map', icon: MapIcon, C: MapPage },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, C: Analytics },
  { id: 'history', label: 'History', icon: History, C: HistoryPage },
  { id: 'settings', label: 'Settings & data', icon: Cog, C: SettingsPage },
];
const pageFromHash = () => { const h = location.hash.replace(/^#\/?/, ''); return PAGES.some(p => p.id === h) ? h : 'overview'; };
export const go = (id: string) => { location.hash = '/' + id; };

export default function App() {
  const [page, setPage] = useState(pageFromHash());
  const [narrow, setNarrow] = useState(() => window.innerWidth < 1000);
  const [pal, setPal] = useState(false);
  useModelSync();
  const { settings, patchSettings, undo, redo, past, future, advanceYear } = useStore();
  useEffect(() => { const h = () => setPage(pageFromHash()); window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h); }, []);
  useEffect(() => { document.documentElement.dataset.theme = settings.theme; }, [settings.theme]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; const typing = /INPUT|TEXTAREA|SELECT/.test(t.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPal(p => !p); }
      else if ((e.ctrlKey || e.metaKey) && !typing && page !== 'map' && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if ((e.ctrlKey || e.metaKey) && !typing && page !== 'map' && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [page, undo, redo]);
  const Page = (PAGES.find(p => p.id === page) ?? PAGES[0]).C;
  const adv = () => { const ev = advanceYear(); toast(ev.length ? `Year ${useStore.getState().settings.year}: ${ev[0].text}` : `Year ${useStore.getState().settings.year} passed quietly.`); };
  return (
    <div className="flex h-full">
      <aside className={`${narrow ? 'w-[60px]' : 'w-60'} flex-none bg-panel border-r border-line flex flex-col transition-all`}>
        <div className="h-14 flex items-center gap-2 px-3.5 border-b border-line">
          <div className="w-8 h-8 rounded-lg bg-accent flex items-center justify-center text-white flex-none"><Landmark size={17} /></div>
          {!narrow && <div className="min-w-0 flex-1"><div className="font-bold leading-tight">ParliamentSim</div><div className="text-[11px] text-mute truncate">{settings.name}</div></div>}
        </div>
        <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {PAGES.map(p => <a key={p.id} href={`#/${p.id}`} title={p.label} className={`flex items-center gap-3 rounded-lg px-2.5 py-2 transition ${page === p.id ? 'bg-accent/15 text-ink font-semibold' : 'text-mute hover:text-ink hover:bg-panel2'}`}>
            <span className={page === p.id ? 'text-accent' : ''}><p.icon size={18} /></span>{!narrow && p.label}</a>)}
        </nav>
        <div className="p-2 border-t border-line space-y-1">
          <button onClick={adv} title="Advance one year" className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 bg-accent/10 text-accent hover:bg-accent/20 font-medium"><FastForward size={16} />{!narrow && <>Next year <span className="ml-auto text-xs opacity-70">{settings.year}</span></>}</button>
          <div className={`flex ${narrow ? 'flex-col' : ''} gap-1`}>
            <button title="Undo (Ctrl+Z)" disabled={!past.length} onClick={undo} className="flex-1 p-2 rounded-lg text-mute hover:text-ink hover:bg-panel2 disabled:opacity-30 flex justify-center"><Undo2 size={16} /></button>
            <button title="Redo" disabled={!future.length} onClick={redo} className="flex-1 p-2 rounded-lg text-mute hover:text-ink hover:bg-panel2 disabled:opacity-30 flex justify-center"><Redo2 size={16} /></button>
            <button title="Search / commands (Ctrl+K)" onClick={() => setPal(true)} className="flex-1 p-2 rounded-lg text-mute hover:text-ink hover:bg-panel2 flex justify-center"><Search size={16} /></button>
            <button title="Toggle theme" onClick={() => patchSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })} className="flex-1 p-2 rounded-lg text-mute hover:text-ink hover:bg-panel2 flex justify-center">{settings.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</button>
            <button title="Collapse sidebar" onClick={() => setNarrow(n => !n)} className="flex-1 p-2 rounded-lg text-mute hover:text-ink hover:bg-panel2 flex justify-center">{narrow ? <PanelLeft size={16} /> : <PanelLeftClose size={16} />}</button>
          </div>
        </div>
      </aside>
      <main className="flex-1 min-w-0 overflow-y-auto"><div key={page} className="page p-5 md:p-7 max-w-[1500px] mx-auto"><Page /></div></main>
      {pal && <Palette close={() => setPal(false)} adv={adv} />}
      <Overlays />
    </div>
  );
}

function Palette({ close, adv }: { close: () => void; adv: () => void }) {
  const [q, setQ] = useState(''); const [i, setI] = useState(0);
  const { settings, patchSettings, undo, redo, mps, parties } = useStore();
  const items: { label: string; hint: string; run: () => void }[] = [
    ...PAGES.map(p => ({ label: `Go to ${p.label}`, hint: 'page', run: () => go(p.id) })),
    { label: 'Advance one year', hint: 'action', run: adv },
    { label: 'Undo', hint: 'action', run: undo }, { label: 'Redo', hint: 'action', run: redo },
    { label: `Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} theme`, hint: 'action', run: () => patchSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' }) },
    ...parties.map(p => ({ label: `Party: ${p.name}`, hint: 'party', run: () => { sessionStorage.setItem('party-focus', p.id); go('parties'); } })),
    ...mps.map(m => ({ label: `MP: ${m.name}`, hint: 'member', run: () => { sessionStorage.setItem('mp-search', m.name); go('mps'); } })),
  ];
  const res = items.filter(x => x.label.toLowerCase().includes(q.toLowerCase())).slice(0, 9);
  const run = (k: number) => { res[k]?.run(); close(); };
  return <div className="fixed inset-0 z-[70] bg-black/50 flex items-start justify-center pt-[15vh]" onMouseDown={e => e.target === e.currentTarget && close()}>
    <div className="bg-panel border border-line rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
      <input autoFocus value={q} onChange={e => { setQ(e.target.value); setI(0); }} placeholder="Type a page, party, member or action…" className="w-full !rounded-none !border-0 !border-b !border-line !py-3.5 !px-4 !ring-0"
        onKeyDown={e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(i + 1, res.length - 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(0, i - 1)); } else if (e.key === 'Enter') run(i); }} />
      <div className="max-h-80 overflow-y-auto p-1.5">{res.map((r, k) => <button key={r.label} onMouseEnter={() => setI(k)} onClick={() => run(k)} className={`w-full flex justify-between px-3 py-2 rounded-lg text-left ${k === i ? 'bg-accent/15' : ''}`}>{r.label}<span className="text-xs text-mute">{r.hint}</span></button>)}{!res.length && <div className="p-4 text-mute text-center">No matches</div>}</div>
    </div></div>;
}
