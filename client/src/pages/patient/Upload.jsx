import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ScanLine, Lock, Cloud, ImageUp, FileImage, Trash2, Plus, EyeOff } from 'lucide-react';
import { api, errMsg } from '../../api.js';
import { Button, Panel, PageHeader, Badge, ErrorNote, useToast, cx } from '../../components/ui.jsx';
import { MEAL } from '../../format.js';

export default function Upload() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [mode, setMode] = useState('local');
  const [consent, setConsent] = useState(false);
  const [result, setResult] = useState(null);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const input = useRef(null);
  const toast = useToast();
  const navigate = useNavigate();

  const pick = (f) => { setFile(f); setPreview(URL.createObjectURL(f)); setResult(null); setRows([]); setError(''); };
  const useSample = async () => {
    const blob = await (await fetch('/sample-prescription.png')).blob();
    pick(new File([blob], 'sample-prescription.png', { type: 'image/png' }));
  };
  const scan = async () => {
    setBusy('scan'); setError('');
    try {
      const fd = new FormData();
      fd.append('image', file);
      fd.append('mode', mode);
      const { data } = await api.post('/patient/prescriptions/scan', fd);
      setResult(data);
      setRows(data.meds.map((m) => ({ ...m, include: true, timesText: m.scheduledTimes.join(', ') })));
      if (!data.meds.length) setError('No medicines were recognised. Try a sharper photo, or add them by hand below.');
    } catch (e) { setError(errMsg(e)); } finally { setBusy(''); }
  };
  const update = (i, k, v) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const save = async () => {
    const meds = rows.filter((r) => r.include).map((r) => ({ ...r, scheduledTimes: r.timesText.split(/[,\s]+/).filter((t) => /^\d{1,2}:\d{2}$/.test(t)).map((t) => t.padStart(5, '0')) }));
    if (meds.some((m) => !m.scheduledTimes.length)) { setError('Each medicine needs at least one time like 08:00.'); return; }
    setBusy('save');
    try {
      const { data } = await api.post('/patient/prescriptions/confirm', { meds });
      toast(`${data.created.length} medicine(s) added. Your doctor has been asked to verify them.`);
      navigate('/patient/medicines');
    } catch (e) { setError(errMsg(e)); } finally { setBusy(''); }
  };

  return (
    <div className="rise">
      <PageHeader title="Add a prescription" lead="Take a photo of your prescription or pharmacy bill. PulseCare reads the medicines, plans times around your meals, and asks your doctor to confirm." />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
        <Panel title="1. Choose a photo">
          <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files[0] && pick(e.target.files[0])} />
          {preview ? (
            <img src={preview} alt="Prescription to scan" className="w-full max-h-80 object-contain rounded-xl border border-line bg-canvas" />
          ) : (
            <button onClick={() => input.current.click()} className="w-full rounded-xl border-2 border-dashed border-line py-12 text-muted hover:border-brand hover:text-brand-deep">
              <ImageUp className="size-8 mx-auto" /><span className="block font-semibold mt-2">Upload or take a photo</span><span className="text-sm">JPG or PNG, up to 8 MB</span>
            </button>
          )}
          <div className="flex flex-wrap gap-2 mt-3">
            <Button variant="secondary" size="sm" onClick={() => input.current.click()}><ImageUp className="size-4" />{preview ? 'Choose another' : 'Choose photo'}</Button>
            <Button variant="ghost" size="sm" onClick={useSample}><FileImage className="size-4" />Use sample prescription</Button>
          </div>

          <h3 className="font-bold mt-6 mb-2">2. How should it be read?</h3>
          <div className="grid gap-2">
            {[
              { id: 'local', icon: Lock, t: 'Private: read on the hospital server', d: 'The photo never leaves the server. Only the text, with your name, phone and IDs removed, may go to the AI to tidy it up.' },
              { id: 'vision', icon: Cloud, t: 'Best accuracy: send the photo to Gemini', d: 'Better for handwriting. The image itself goes to Google\'s AI, so it needs your permission.' },
            ].map((o) => (
              <button key={o.id} onClick={() => setMode(o.id)} aria-pressed={mode === o.id} className={cx('text-left rounded-xl border px-4 py-3 flex gap-3', mode === o.id ? 'border-brand bg-mint' : 'border-line bg-white')}>
                <o.icon className="size-5 mt-0.5 text-brand-deep shrink-0" /><span><span className="font-semibold block">{o.t}</span><span className="text-sm text-muted">{o.d}</span></span>
              </button>
            ))}
          </div>
          {mode === 'vision' && <label className="flex gap-2 items-start text-sm mt-3"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />I agree to send this prescription image to Google Gemini for reading.</label>}
          <Button className="w-full mt-4" size="lg" disabled={!file || (mode === 'vision' && !consent)} loading={busy === 'scan'} onClick={scan}><ScanLine className="size-5" />Read prescription</Button>
          {busy === 'scan' && <p className="text-xs text-muted mt-2 text-center">Reading text on the server. The first scan takes a few seconds longer.</p>}
        </Panel>

        <div className="space-y-6">
          <ErrorNote>{error}</ErrorNote>
          {result && (
            <Panel title="3. Check and save" action={<Badge tone={result.aiGenerated ? 'indigo' : 'muted'}>{result.aiGenerated ? `Structured by AI (${result.mode})` : 'Built-in parser'}</Badge>}
              subtitle="Times are planned around your meal routine. Edit anything that looks wrong.">
              <div className="space-y-3">
                {rows.map((r, i) => (
                  <div key={i} className={cx('rounded-xl border p-3', r.include ? 'border-line bg-white' : 'border-dashed border-line opacity-60')}>
                    <div className="flex gap-2 items-center">
                      <input type="checkbox" aria-label={`Include ${r.name}`} checked={r.include} onChange={(e) => update(i, 'include', e.target.checked)} />
                      <input className="field font-semibold" value={r.name} onChange={(e) => update(i, 'name', e.target.value)} aria-label="Medicine name" />
                      <input className="field w-28" value={r.dosage} onChange={(e) => update(i, 'dosage', e.target.value)} aria-label="Dose" />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                      <div><label className="label">Times</label><input className="field" value={r.timesText} onChange={(e) => update(i, 'timesText', e.target.value)} /></div>
                      <div><label className="label">Food</label><select className="field" value={r.mealRelation} onChange={(e) => update(i, 'mealRelation', e.target.value)}>{Object.entries(MEAL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
                      <div className="col-span-2 sm:col-span-1 flex items-end gap-2 pb-2"><label className="flex gap-2 text-sm"><input type="checkbox" checked={r.weekly} onChange={(e) => update(i, 'weekly', e.target.checked)} />Once a week</label></div>
                    </div>
                    {r.durationDays && <p className="text-xs text-muted mt-1">For {r.durationDays} days. Pattern {r.pattern}.</p>}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 mt-4">
                <Button variant="ghost" size="sm" onClick={() => setRows((rs) => [...rs, { name: '', dosage: '', timesText: '08:00', mealRelation: 'any', include: true, weekly: false }])}><Plus className="size-4" />Add a medicine</Button>
                <Button className="ml-auto" loading={busy === 'save'} onClick={save} disabled={!rows.some((r) => r.include)}>Save to my medicines</Button>
              </div>
            </Panel>
          )}
          {result?.redactedText && (
            <Panel title={result.aiGenerated ? "What left the server" : "What the AI would see"} subtitle={result.aiGenerated ? "This is the text the AI could see. Personal details were replaced before sending." : "No AI key is set, so nothing left the server. This is exactly what would be sent once Gemini is switched on."} action={<EyeOff className="size-5 text-muted" />}>
              <pre className="text-xs leading-relaxed bg-canvas rounded-xl p-3 overflow-x-auto whitespace-pre-wrap">{highlight(result.redactedText)}</pre>
            </Panel>
          )}
          {!result && (
            <Panel tone="mint" title="Why this matters">
              <p className="text-sm leading-relaxed">Your doctor doesn&apos;t have to enter anything for reminders to start. You already hold your prescription; this turns it into a reminder plan. Anything you add stays marked &quot;waiting for doctor&quot; until your doctor confirms it.</p>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

const highlight = (text) => text.split(/(\[[A-Z_]+\])/g).map((part, i) => (/^\[[A-Z_]+\]$/.test(part) ? <mark key={i} className="bg-indigo-soft text-indigo font-bold rounded px-0.5">{part}</mark> : part));
