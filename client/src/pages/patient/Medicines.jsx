import { useState } from 'react';
import { Languages, PackagePlus, ShieldCheck, Clock3, Sparkles } from 'lucide-react';
import { api, errMsg } from '../../api.js';
import { Button, Panel, PageHeader, Badge, Spinner, ErrorNote, useLoad, useToast } from '../../components/ui.jsx';
import { to12h, MEAL, LANG } from '../../format.js';

const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function Medicines() {
  const { data, loading, error, reload } = useLoad(() => api.get('/patient/medications').then((r) => r.data.items), []);
  const toast = useToast();
  if (loading) return <Spinner />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  const refill = async (m) => {
    try { await api.post(`/patient/medications/${m._id}/refill`, { quantity: 30 }); toast(`${m.name}: 30 tablets added.`); reload(); } catch (e) { toast(errMsg(e), 'critical'); }
  };
  return (
    <div className="rise">
      <PageHeader title="Your medicines" lead="Prescribed by your doctor or added from a prescription you uploaded. Timing changes always stay inside your doctor's window." />
      <div className="grid gap-4 lg:grid-cols-2">
        {data.map((m) => (
          <Panel key={m._id}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-xl font-extrabold">{m.name} <span className="text-muted font-bold">{m.dosage}</span></h2>
                <p className="text-sm text-muted">{m.frequency}{m.daysOfWeek?.length ? ` on ${DAY[m.daysOfWeek[0]]}s` : ''}, {MEAL[m.mealRelation].toLowerCase()}</p>
              </div>
              {m.verifiedByDoctor ? <Badge tone="brand" icon={ShieldCheck}>{m.source === 'doctor' ? `From ${m.doctorId?.name || 'your doctor'}` : 'Verified by doctor'}</Badge> : <Badge tone="amber">Waiting for doctor to verify</Badge>}
            </div>
            <div className="flex flex-wrap gap-2 mt-3">
              {m.scheduledTimes.map((t) => <Badge key={t} icon={Clock3}>{to12h(t)}</Badge>)}
              <Badge tone="muted">{m.criticalTiming ? 'Exact time only' : `Window ${m.allowedWindow.beforeMins} min early to ${m.allowedWindow.afterMins} min late`}</Badge>
            </div>
            {(m.simplifiedInstructions || m.instructions) && <p className="mt-4 text-[0.95rem] leading-relaxed whitespace-pre-line">{m.simplifiedInstructions || m.instructions}</p>}
            <div className="mt-4 pt-4 border-t border-line flex flex-wrap items-center justify-between gap-2">
              <span className={m.daysLeft <= 5 ? 'text-amber font-bold' : 'text-muted text-sm'}>
                {m.daysLeft <= 5 ? `Only ${m.daysLeft} days of tablets left — time to refill` : `About ${m.daysLeft} days of tablets left`}
              </span>
              <Button size="sm" variant="secondary" onClick={() => refill(m)}><PackagePlus className="size-4" />I refilled</Button>
            </div>
          </Panel>
        ))}
      </div>
      <Studio meds={data} />
    </div>
  );
}

function Studio({ meds }) {
  const [form, setForm] = useState({ medicationId: meds[0]?._id, language: 'te', tone: 'gentle', vulnerable: false });
  const [out, setOut] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const go = async () => {
    setBusy(true);
    try { setOut((await api.post('/ai/reminder-preview', form)).data); } catch (e) { toast(errMsg(e), 'critical'); } finally { setBusy(false); }
  };
  if (!meds.length) return null;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  return (
    <Panel className="mt-8" title="Preview a reminder" subtitle="See how a reminder reads in each language and tone. Nothing is sent.">
      <div className="grid gap-3 sm:grid-cols-4">
        <div><label className="label" htmlFor="sm">Medicine</label><select id="sm" className="field" value={form.medicationId} onChange={set('medicationId')}>{meds.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}</select></div>
        <div><label className="label" htmlFor="sl">Language</label><select id="sl" className="field" value={form.language} onChange={set('language')}>{Object.entries(LANG).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className="label" htmlFor="st">Tone</label><select id="st" className="field" value={form.tone} onChange={set('tone')}><option value="gentle">Gentle and caring</option><option value="motivational">Motivational</option><option value="direct">Short and direct</option></select></div>
        <div className="flex items-end"><Button className="w-full" loading={busy} onClick={go}><Languages className="size-4" />Preview</Button></div>
      </div>
      <label className="flex items-center gap-2 mt-3 text-sm"><input type="checkbox" checked={form.vulnerable} onChange={set('vulnerable')} />Write it for a time of day I often miss</label>
      {out && (
        <div className="mt-4 rounded-xl bg-[#DCF8C6]/60 border border-line p-4">
          <div className="flex justify-between mb-2"><span className="text-xs font-semibold text-muted">WhatsApp preview</span><Badge tone={out.aiGenerated ? 'indigo' : 'muted'} icon={Sparkles}>{out.aiGenerated ? 'Written by AI' : 'Built-in template'}</Badge></div>
          <p className="whitespace-pre-line text-[15px] leading-relaxed">{out.text}</p>
        </div>
      )}
    </Panel>
  );
}
