import { useEffect, useState } from 'react';
import { ChevronDown, ShieldCheck, Sparkles } from 'lucide-react';
import { api, errMsg } from '../../api.js';
import { Button, Panel, PageHeader, Toggle, Badge, Spinner, useLoad, useToast, cx } from '../../components/ui.jsx';
import { LANG, dateTimeOf } from '../../format.js';

const ROUTINE = [['wake', 'Wake up'], ['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['sleep', 'Sleep']];

export default function PatientSettings() {
  const { data, loading } = useLoad(() => api.get('/patient/settings').then((r) => r.data), []);
  const [p, setP] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { if (data) setP(data.profile); }, [data]);
  if (loading || !p) return <Spinner />;

  const set = (path, val) => setP((x) => {
    const [a, b] = path.split('.');
    return b ? { ...x, [a]: { ...x[a], [b]: val } } : { ...x, [a]: val };
  });
  const save = async () => {
    setBusy(true);
    try {
      const { data: r } = await api.put('/patient/settings', { preferredLanguage: p.preferredLanguage, reminderStyle: p.reminderStyle, routine: p.routine, channels: p.channels, consent: p.consent, whatsappPhone: p.whatsappPhone });
      toast(r.retimed ? `Saved. ${r.retimed} reminder(s) for today were re-timed around your new routine.` : 'Settings saved.');
    } catch (e) { toast(errMsg(e), 'critical'); } finally { setBusy(false); }
  };

  return (
    <div className="rise max-w-5xl">
      <PageHeader title="Settings and privacy" lead="Your routine shapes when reminders go out. Your consent decides who sees what.">
        <Button loading={busy} onClick={save}>Save changes</Button>
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Your daily routine" subtitle="Reminders are anchored to these times when that works better for you.">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {ROUTINE.map(([k, l]) => (
              <div key={k}><label className="label" htmlFor={`r-${k}`}>{l}</label><input id={`r-${k}`} type="time" className="field" value={p.routine[k]} onChange={(e) => set(`routine.${k}`, e.target.value)} /></div>
            ))}
          </div>
        </Panel>
        <Panel title="How reminders reach you">
          <div className="grid grid-cols-2 gap-3 mb-2">
            <div><label className="label" htmlFor="lang">Language</label><select id="lang" className="field" value={p.preferredLanguage} onChange={(e) => set('preferredLanguage', e.target.value)}>{Object.entries(LANG).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div><label className="label" htmlFor="tone">Tone</label><select id="tone" className="field" value={p.reminderStyle} onChange={(e) => set('reminderStyle', e.target.value)}><option value="gentle">Gentle and caring</option><option value="motivational">Motivational</option><option value="direct">Short and direct</option></select></div>
          </div>
          <div className="divide-y divide-line">
            <Toggle label="WhatsApp" hint="Reply 1, 2 or 3 to record a dose" checked={p.channels.whatsapp} onChange={(v) => set('channels.whatsapp', v)} />
            <Toggle label="SMS" hint="For phones without WhatsApp" checked={p.channels.sms} onChange={(v) => set('channels.sms', v)} />
          </div>
          <label className="label mt-3" htmlFor="wa">WhatsApp / mobile number</label>
          <input id="wa" className="field" value={p.whatsappPhone || ''} onChange={(e) => set('whatsappPhone', e.target.value)} placeholder="+91 98765 43210" />
        </Panel>
        <Panel title="Consent" subtitle="You can change these at any time." className="lg:col-span-2">
          <div className="grid lg:grid-cols-2 gap-x-10 divide-y lg:divide-y-0 divide-line">
            <div className="divide-y divide-line">
              <Toggle label="Share my adherence with my doctor" hint="Needed for care-team alerts and pre-visit summaries" checked={p.consent.shareAdherenceWithDoctor} onChange={(v) => set('consent.shareAdherenceWithDoctor', v)} />
              <Toggle label="Share my health readings with my doctor" checked={p.consent.shareVitalsWithDoctor} onChange={(v) => set('consent.shareVitalsWithDoctor', v)} />
            </div>
            <div className="divide-y divide-line">
              <Toggle label="Let AI personalise my messages" hint="Off uses fixed templates only" checked={p.consent.allowAIPersonalization} onChange={(v) => set('consent.allowAIPersonalization', v)} />
              <Toggle label="Include my conditions in AI context" hint="Off by default. Names are never sent either way." checked={p.consent.includeConditionsInAI} onChange={(v) => set('consent.includeConditionsInAI', v)} />
            </div>
          </div>
        </Panel>
      </div>
      <PrivacyInspector />
    </div>
  );
}

function PrivacyInspector() {
  const { data } = useLoad(() => api.get('/patient/privacy/ai-log').then((r) => r.data), []);
  const [open, setOpen] = useState(null);
  return (
    <Panel className="mt-6" title="What the AI saw" subtitle="Every request made on your behalf, exactly as sent. Names, phone numbers and IDs are replaced before anything leaves the server."
      action={<Badge tone="brand" icon={ShieldCheck}>{data?.items?.length || 0} recent</Badge>}>
      {!data?.items?.length && <p className="text-sm text-muted">No AI requests yet.</p>}
      <ul className="divide-y divide-line">
        {data?.items?.map((l) => (
          <li key={l._id}>
            <button className="w-full flex items-center gap-3 py-3 text-left" onClick={() => setOpen(open === l._id ? null : l._id)} aria-expanded={open === l._id}>
              <span className="flex-1 min-w-0">
                <span className="font-semibold">{l.feature.replace(/_/g, ' ').replace(':', ': ')}</span>
                <span className="block text-xs text-muted">{dateTimeOf(l.createdAt)}, {l.provider === 'gemini' ? `sent to ${l.model}` : 'answered on the server (no AI key)'}{l.redactions && Object.keys(l.redactions).length ? `, ${Object.values(l.redactions).reduce((a, b) => a + b, 0)} detail(s) masked` : ''}</span>
              </span>
              {l.usedFallback ? <Badge>Built-in</Badge> : <Badge tone="indigo" icon={Sparkles}>AI</Badge>}
              <ChevronDown className={cx('size-4 transition-transform', open === l._id && 'rotate-180')} />
            </button>
            {open === l._id && (
              <pre className="mb-3 text-xs leading-relaxed bg-canvas rounded-xl p-3 overflow-x-auto whitespace-pre-wrap max-h-80">
                {l.redactedPrompt.split(/(\[[A-Z_]+\])/g).map((part, i) => (/^\[[A-Z_]+\]$/.test(part) ? <mark key={i} className="bg-indigo-soft text-indigo font-bold rounded px-0.5">{part}</mark> : part))}
              </pre>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
