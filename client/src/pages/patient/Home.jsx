import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, CalendarClock, FlaskConical, Zap, Play, Send, Flame, Info } from 'lucide-react';
import { api, errMsg } from '../../api.js';
import { Button, Panel, PageHeader, StatusBadge, Spinner, ErrorNote, useLoad, useToast, Badge, Modal, cx } from '../../components/ui.jsx';
import DayRibbon from '../../components/DayRibbon.jsx';
import { AdherenceCurve, TimeOfDayBars } from '../../components/charts.jsx';
import { to12h, timeOf, dateTimeOf, dateOf, greeting, MEAL } from '../../format.js';

const SKIP_REASONS = ['Not at home / no tablets with me', 'Felt unwell or side effects', 'Ran out of medicine', 'Doctor told me to pause', 'Other'];

export default function PatientHome() {
  const { data, loading, error, reload } = useLoad(() => api.get('/patient/dashboard').then((r) => r.data), [], { poll: 20000 });
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const [skipFor, setSkipFor] = useState(null);
  const [ladder, setLadder] = useState(null);

  const act = async (key, fn, ok) => {
    setBusy(key);
    try { const r = await fn(); if (ok) toast(typeof ok === 'function' ? ok(r) : ok); await reload(); return r; } catch (e) { toast(errMsg(e), 'critical'); } finally { setBusy(''); }
    return null;
  };
  const respond = (id, status, skipReason) => act(id + status, () => api.post(`/patient/reminders/${id}/respond`, { status, skipReason }), status === 'taken' ? 'Marked as taken. Nice work.' : 'Marked as skipped.');

  if (loading && !data) return <Spinner />;
  if (error && !data) return <ErrorNote>{error}</ErrorNote>;
  const { stats, today, insight, appointment, tasks, profile, ai } = data;
  const first = data.user.name.split(' ')[0];
  const due = today.filter((d) => d.status === 'sent');
  const done = today.filter((d) => ['taken', 'skipped'].includes(d.status)).length;

  return (
    <div className="rise">
      <PageHeader title={`${greeting()}, ${first}`} lead={`${done} of ${today.length} doses done today. Reminders reach you in ${profile.preferredLanguage === 'te' ? 'Telugu' : profile.preferredLanguage === 'hi' ? 'Hindi' : 'English'}${profile.channels?.whatsapp ? ' on WhatsApp and here' : ' here in the app'}.`} />

      {due.length > 0 && (
        <div className="mb-6 space-y-3">
          {due.map((d) => (
            <div key={d.id} className="rounded-2xl bg-indigo text-white p-5 flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex-1 min-w-0">
                <div className="text-sm text-white/75 font-semibold">Due now, {to12h(d.slotTime)}</div>
                <div className="text-xl font-extrabold">{d.medication.name} {d.medication.dosage} <span className="font-semibold text-white/80 text-base">{MEAL[d.medication.mealRelation]}</span></div>
                {d.messageText && <p className="mt-2 text-white/85 text-sm whitespace-pre-line line-clamp-3">{d.messageText.split('\n\n')[0]}</p>}
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" loading={busy === d.id + 'taken'} onClick={() => respond(d.id, 'taken')}>I took it</Button>
                <Button variant="ghost" className="text-white hover:bg-white/10" onClick={() => setSkipFor(d)}>Skip</Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Panel title="Your day" subtitle="Each bell is when your reminder goes out. It can move to fit your routine, but only inside the window your doctor set." className="mb-6">
        <DayRibbon items={today} />
        <ul className="mt-5 divide-y divide-line">
          {today.map((d) => (
            <li key={d.id} className="py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="w-20 font-bold">{to12h(d.slotTime)}</span>
              <span className="flex-1 min-w-[180px]">
                <span className="font-semibold">{d.medication.name} {d.medication.dosage}</span>
                <span className="block text-xs text-muted">Reminder {timeOf(d.sendAt)} — {d.timingNote}{d.medication.verified ? '' : ' (waiting for your doctor to verify)'}</span>
              </span>
              <StatusBadge status={d.status} />
              {['pending', 'sent', 'missed'].includes(d.status) && (
                <span className="flex gap-1.5">
                  <Button size="sm" variant="secondary" loading={busy === d.id + 'taken'} onClick={() => respond(d.id, 'taken')}>{d.status === 'missed' ? 'Took it late' : 'Taken'}</Button>
                  {d.status !== 'missed' && <Button size="sm" variant="ghost" onClick={() => setSkipFor(d)}>Skip</Button>}
                  {d.status === 'pending' && (
                    <Button size="sm" variant="ghost" title="Demo: send this reminder now" loading={busy === d.id + 'send'} onClick={() => act(d.id + 'send', () => api.post(`/demo/send-now/${d.id}`), 'Reminder sent. Check the WhatsApp tab too.')}>
                      <Send className="size-3.5" />Send now
                    </Button>
                  )}
                </span>
              )}
            </li>
          ))}
        </ul>
      </Panel>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Panel title="How you're doing" action={stats.streakDays > 0 && <Badge tone="brand" icon={Flame}>{stats.streakDays}-day streak</Badge>}>
            <div className="flex flex-wrap gap-x-10 gap-y-4 mb-4">
              <div><div className="text-sm text-muted font-medium">Last 14 days</div><div className="text-5xl font-extrabold tracking-tight text-brand-deep">{stats.last14 ?? '—'}<span className="text-2xl">%</span></div></div>
              <div><div className="text-sm text-muted font-medium">Last 7 days</div><div className="text-3xl font-extrabold mt-2">{stats.last7 ?? '—'}%</div></div>
              <div><div className="text-sm text-muted font-medium">All time</div><div className="text-3xl font-extrabold mt-2">{stats.lifetime ?? '—'}%</div></div>
            </div>
            <AdherenceCurve data={stats.dailyCurve} />
          </Panel>
          <Panel title="Time of day" subtitle="Recent doses count more. Orange marks a time that keeps slipping.">
            <TimeOfDayBars windows={stats.windows.byTimeOfDay} />
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel tone="mint" title="What PulseCare noticed" action={<Badge tone={insight.aiGenerated ? 'indigo' : 'muted'} icon={Sparkles}>{insight.aiGenerated ? 'AI' : 'Built-in'}</Badge>}>
            <p className="leading-relaxed">{insight.content}</p>
          </Panel>
          <Panel title="Coming up">
            {appointment ? (
              <div className="flex gap-3"><CalendarClock className="size-5 text-brand mt-0.5" /><div><div className="font-semibold">{appointment.purpose}</div><div className="text-sm text-muted">{dateTimeOf(appointment.date)} with {appointment.doctorId?.name}</div></div></div>
            ) : <p className="text-sm text-muted">No appointments booked.</p>}
            {tasks.map((t) => (
              <div key={t._id} className="flex gap-3 mt-4"><FlaskConical className="size-5 text-indigo mt-0.5" /><div><div className="font-semibold">{t.title}</div><div className="text-sm text-muted">Due {dateOf(t.dueDate)}{t.description ? ` — ${t.description}` : ''}</div></div></div>
            ))}
            <Link to="/patient/health" className="inline-block mt-4 text-sm font-semibold text-brand-deep">Open health log</Link>
          </Panel>
          <Panel tone="indigo" title="Demo controls" subtitle="Run the real engine without waiting for the clock.">
            <div className="flex flex-col gap-2">
              <Button variant="indigo" loading={busy === 'miss'} onClick={async () => { const r = await act('miss', () => api.post('/demo/simulate-miss')); if (r) setLadder(r.data); }}>
                <Zap className="size-4" />Simulate a missed 2 PM dose
              </Button>
              <Button variant="secondary" loading={busy === 'engine'} onClick={() => act('engine', () => api.post('/demo/run-engine'), 'Engine ran: due reminders sent, overdue doses checked.')}>
                <Play className="size-4" />Run reminder engine now
              </Button>
            </div>
            <p className="text-xs text-muted mt-3 flex gap-1.5"><Info className="size-3.5 mt-0.5 shrink-0" />Click the miss button up to three times to walk the escalation ladder, then switch to Priya and Dr. Ananya above. AI: {ai.enabled ? `Gemini (${ai.model})` : 'built-in templates'}.</p>
          </Panel>
        </div>
      </div>

      <Modal open={!!skipFor} onClose={() => setSkipFor(null)} title={`Skip ${skipFor?.medication.name}?`}>
        <p className="text-sm text-muted mb-3">Telling us why helps your doctor fix the real problem. Your doctor sees these reasons before your next visit.</p>
        <div className="space-y-2">
          {SKIP_REASONS.map((r) => (
            <button key={r} onClick={async () => { await respond(skipFor.id, 'skipped', r); setSkipFor(null); }} className="w-full text-left rounded-xl border border-line px-4 py-3 font-semibold hover:border-brand">{r}</button>
          ))}
        </div>
      </Modal>

      <Modal open={!!ladder} onClose={() => setLadder(null)} title="Escalation ladder">
        {ladder && (
          <div>
            <p className="text-sm text-muted">{ladder.medication} at {to12h(ladder.slot)} recorded as missed. {ladder.missCount} missed in the last 72 hours, risk {ladder.riskScore}/100.</p>
            <ol className="mt-4 space-y-2">
              {[{ l: 1, t: 'Supportive check-in sent to Ramesh', s: 'Patient' }, { l: 2, t: 'Priya alerted on WhatsApp and in her app', s: 'Caregiver' }, { l: 3, t: 'Care alert with AI brief to Dr. Ananya and the hospital', s: 'Care team' }].map((x) => (
                <li key={x.l} className={cx('rounded-xl border px-4 py-3 flex gap-3 items-start', ladder.level >= x.l ? 'border-brand bg-mint' : 'border-line opacity-60')}>
                  <span className={cx('size-6 rounded-full grid place-items-center text-xs font-bold shrink-0', ladder.level >= x.l ? 'bg-brand text-white' : 'bg-line')}>{x.l}</span>
                  <span><span className="font-semibold block">{x.s}</span><span className="text-sm text-muted">{x.t}{ladder.level >= x.l ? '' : ' — not yet'}</span></span>
                </li>
              ))}
            </ol>
            <p className="text-xs text-muted mt-3">Level 2 needs 2 misses in 72 hours; level 3 needs 3, and only if you allow your doctor to see your adherence.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
