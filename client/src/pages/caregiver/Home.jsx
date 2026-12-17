import { useState } from 'react';
import { HeartHandshake, PhoneCall, Check, AlertTriangle, MessageCircleHeart, ShieldCheck } from 'lucide-react';
import { api, errMsg } from '../../api.js';
import { Button, Panel, PageHeader, StatusBadge, Spinner, ErrorNote, Empty, Modal, Badge, useLoad, useToast } from '../../components/ui.jsx';
import { AdherenceCurve } from '../../components/charts.jsx';
import { to12h, timeOf, ago } from '../../format.js';

export default function CaregiverHome() {
  const { data, loading, error, reload } = useLoad(() => api.get('/caregiver/dashboard').then((r) => r.data), [], { poll: 15000 });
  const [nudge, setNudge] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const toast = useToast();
  const run = async (key, fn, ok) => {
    setBusy(key);
    try { await fn(); toast(ok); reload(); } catch (e) { toast(errMsg(e), 'critical'); } finally { setBusy(''); }
  };

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  return (
    <div className="rise">
      <PageHeader title={`Hello, ${data.caregiver.name.split(' ')[0]}`} lead="You'll hear from PulseCare only when someone you care for has missed doses more than once. Most days, this page just says all is well." />
      {!data.people.length && <Panel><Empty title="No one has added you yet" icon={HeartHandshake}>Ask them to add your email in their PulseCare care circle.</Empty></Panel>}
      <div className="space-y-8">
        {data.people.map((p) => {
          const first = p.name.split(' ')[0];
          const familyAlert = p.alerts.find((a) => a.level === 2);
          const teamAlert = p.alerts.find((a) => a.level === 3);
          return (
            <section key={p.id}>
              <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-xl font-extrabold">{p.name} <span className="text-muted font-semibold text-base">(you're listed as {p.relation.toLowerCase()})</span></h2>
                  <p className="text-sm text-muted">{p.age ? `${p.age} years. ` : ''}{p.missesLast72h ? `${p.missesLast72h} missed dose(s) in the last 3 days.` : 'No missed doses in the last 3 days.'}</p>
                </div>
                <Button variant="indigo" onClick={() => { setNudge(p); setMsg(''); }}><MessageCircleHeart className="size-4" />Send {first} a nudge</Button>
              </div>

              {familyAlert ? (
                <div className="rounded-2xl bg-amber-soft border border-amber/30 p-5 mb-5 flex flex-col sm:flex-row gap-4 sm:items-center">
                  <AlertTriangle className="size-6 text-amber shrink-0" />
                  <div className="flex-1">
                    <div className="font-bold">{first} may need a check-in</div>
                    <p className="text-sm">{familyAlert.reason}, updated {ago(familyAlert.updatedAt)}. {teamAlert ? `${first}'s doctor has also been informed.` : 'A friendly call is often all it takes.'}</p>
                  </div>
                  <Button variant="secondary" loading={busy === familyAlert.id} onClick={() => run(familyAlert.id, () => api.patch(`/caregiver/alerts/${familyAlert.id}`, { status: 'contacted', note: 'Caregiver called the patient' }), 'Noted: you checked in.')}>
                    <PhoneCall className="size-4" />I checked in
                  </Button>
                </div>
              ) : (
                <div className="rounded-2xl bg-mint p-4 mb-5 flex items-center gap-3 font-semibold text-brand-deep"><ShieldCheck className="size-5" />All is well. Nothing needs your attention.</div>
              )}

              <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
                <Panel title="Today" subtitle={p.permissions.viewMedications ? undefined : `${first} shares times only, not medicine names.`}>
                  <ul className="divide-y divide-line">
                    {p.today.map((d) => (
                      <li key={d.id} className="py-3 flex flex-wrap items-center gap-3">
                        <span className="w-20 font-bold">{to12h(d.slotTime)}</span>
                        <span className="flex-1 min-w-[120px] font-semibold">{d.label}
                          {d.respondedAt && <span className="block text-xs text-muted font-normal">{d.responseSource === 'caregiver' ? 'Confirmed by you' : `Confirmed ${d.responseSource === 'whatsapp' ? 'on WhatsApp' : 'in the app'}`} at {timeOf(d.respondedAt)}</span>}
                        </span>
                        <StatusBadge status={d.status} />
                        {p.permissions.confirmDoses && ['sent', 'missed'].includes(d.status) && (
                          <Button size="sm" variant="secondary" loading={busy === d.id} onClick={() => run(d.id, () => api.post(`/caregiver/reminders/${d.id}/confirm`), `Confirmed for ${first}.`)}><Check className="size-4" />{first} took it</Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </Panel>
                <Panel title="Last 14 days" action={<Badge tone="brand">{p.last7 ?? '—'}% this week</Badge>}>
                  <AdherenceCurve data={p.dailyCurve} height={200} />
                </Panel>
              </div>
            </section>
          );
        })}
      </div>

      <Modal open={!!nudge} onClose={() => setNudge(null)} title={`Nudge ${nudge?.name.split(' ')[0]}`}>
        <p className="text-sm text-muted mb-3">Leave it empty to send a warm reminder in {nudge?.name.split(' ')[0]}'s language, or write your own.</p>
        <textarea className="field min-h-24" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Nanna, lunch tablet tiskunnara? 😊" />
        <Button className="w-full mt-3" loading={busy === 'nudge'} onClick={async () => { await run('nudge', () => api.post(`/caregiver/patients/${nudge.id}/nudge`, { message: msg }), 'Nudge sent on WhatsApp and in the app.'); setNudge(null); }}>Send nudge</Button>
      </Modal>
    </div>
  );
}
