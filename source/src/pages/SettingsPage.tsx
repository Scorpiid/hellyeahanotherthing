import { useRef } from 'react';
import { Download, Upload, RotateCcw } from 'lucide-react';
import { useParliament } from '../store/hooks';
import { useStore } from '../store/store';
import { useMapStore } from '../store/mapStore';
import { Card, PageHead, Btn, Field, toast, confirmAction } from '../ui/kit';
import { SYSTEMS } from '../lib/electoral';
import { download, readText } from '../lib/util';
import type { Data, System } from '../types';

export default function SettingsPage() {
  const P = useParliament(); const st = useStore(); const file = useRef<HTMLInputElement>(null);
  const s = P.settings; const set = st.patchSettings;
  const exportAll = () => { const d = useStore.getState(); const map = useMapStore.getState(); download(`parliamentsim-${s.year}.json`, JSON.stringify({ v: 2, data: { parties: d.parties, mps: d.mps, elections: d.elections, gov: d.gov, bills: d.bills, events: d.events, settings: d.settings, polls: d.polls }, map: { image: map.image, paint: map.paint, zones: map.zones, model: map.model } })); };
  const importAll = async (f: File) => {
    try { const j = JSON.parse(await readText(f)); const d: Data | undefined = j.data ?? (j.parties && j.mps ? j : undefined);
      if (!d?.parties || !d?.mps) throw new Error('This is not a ParliamentSim v2 save file.');
      st.importData(d); if (j.map) useMapStore.getState().loadFile({ v: 2, ...j.map }); toast('Save loaded');
    } catch (e) { toast((e as Error).message, true); }
  };
  return <>
    <PageHead title="Settings & data" />
    <div className="grid lg:grid-cols-2 gap-4">
      <Card title="Parliament">
        <div className="space-y-4">
          <Field label="Name"><input className="w-full" value={s.name} onChange={e => set({ name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Current year"><input type="number" className="w-full" value={s.year} onChange={e => set({ year: +e.target.value })} /></Field>
            <Field label="Term length (years)"><input type="number" min={1} max={10} className="w-full" value={s.term} onChange={e => set({ term: +e.target.value })} /></Field></div>
          <Field label="Default electoral system"><select className="w-full" value={s.system} onChange={e => set({ system: e.target.value as System })}>{Object.entries(SYSTEMS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></Field>
          <Field label={`Default threshold: ${s.threshold}%`}><input type="range" min={0} max={10} step={0.5} className="w-full" value={s.threshold} onChange={e => set({ threshold: +e.target.value })} /></Field>
          <Field label="Theme"><select className="w-full" value={s.theme} onChange={e => set({ theme: e.target.value as 'dark' | 'light' })}><option value="dark">Dark</option><option value="light">Light</option></select></Field>
        </div></Card>
      <div className="space-y-4">
        <Card title="Save & load">
          <p className="text-mute text-xs mb-3">Everything — parties, members, elections, bills, history and the regional map — in one JSON file. The simulator also auto-saves in this browser.</p>
          <div className="flex flex-wrap gap-2"><Btn v="primary" onClick={exportAll}><Download size={14} />Download save</Btn><Btn onClick={() => file.current?.click()}><Upload size={14} />Load save…</Btn></div>
          <input ref={file} type="file" accept=".json,application/json" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importAll(f); }} />
        </Card>
        <Card title="Reset">
          <div className="flex flex-wrap gap-2"><Btn onClick={() => confirmAction('Replace everything with the demo parliament? (You can undo this.)', () => st.reset(false), 'Reset to demo')}><RotateCcw size={14} />Demo parliament</Btn>
            <Btn v="danger" onClick={() => confirmAction('Delete all parties, members and history? (You can undo this.)', () => st.reset(true), 'Start blank')}>Start blank</Btn></div>
        </Card>
        <Card title="Shortcuts"><ul className="text-[13px] space-y-1 text-mute"><li><kbd>Ctrl</kbd>+<kbd>K</kbd> command palette</li><li><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> undo / redo</li><li>Map: <kbd>B</kbd> brush · <kbd>F</kbd> fill · <kbd>E</kbd> erase · <kbd>[</kbd> <kbd>]</kbd> size</li></ul></Card>
      </div>
    </div>
  </>;
}
