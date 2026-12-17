import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Sparkles, FileText, ShieldCheck, Lock, Wand2, Plus, CalendarPlus, FlaskConical } from 'lucide-react';
import { api, errMsg } from '../../api.js';
import { Button, Panel, PageHeader, Tabs, Spinner, ErrorNote, Empty, Badge, StatusBadge, RiskBadge, Stat, Modal, useLoad, useToast, cx } from '../../components/ui.jsx';
import { AdherenceCurve, TimeOfDayBars, VitalsChart } from '../../components/charts.jsx';
import AlertCard from '../../components/AlertCard.jsx';
import { to12h, dateTimeOf, dateOf, MEAL, LANG } from '../../format.js';

export default function DoctorPatient() {
  const { id } = useParams();
  const { data, loading, error, reload } = useLoad(() => api.get(`/doctor/patients/${id}`).then((r) => r.data), [id]);
  const [tab, setTab] = useState('overview');
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  const { user, profile, stats, sharing } = data;
  const unverified = data.medications.filter((m) => !m.verifiedByDoctor).length;
  return (
    <div className="rise">
      <Link to="/doctor" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink mb-3"><ArrowLeft className="size-4" />All patients</Link>
      <PageHeader title={user.name} lead={`${profile.age} years, ${profile.gender}. ${profile.conditions?.join(', ')}. Prefers ${LANG[profile.preferredLanguage]?.split(' ').pop()}.`}>
        {stats && <RiskBadge level={stats.riskLevel} score={stats.riskScore} />}
        {!sharing && <Badge tone="amber" icon={Lock}>Adherence not shared</Badge>}
      </PageHeader>
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' },
        { id: 'meds', label: `Medicines${unverified ? ` (${unverified} to verify)` : ''}` },
        { id: 'engine', label: 'Adaptive engine' },
        { id: 'visits', label: 'Alerts, visits and tasks' },
      ]} />
      {tab === 'overview' && <Overview data={data} id={id} reload={reload} />}
      {tab === 'meds' && <Meds data={data} id={id} reload={reload} />}
      {tab === 'engine' && <Engine data={data} />}
      {tab === 'visits' && <Visits data={data} id={id} reload={reload} />}
    </div>
  );
}

function Overview({ data, id, reload }) {
  const { stats, vitals, previsit, today, perMedication, sharing } = data;
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const gen = async () => {
    setBusy(true);
    try { await api.post(`/doctor/patients/${id}/previsit`); await reload(); toast('Pre-visit summary ready.'); } catch (e) { toast(errMsg(e), 'critical'); } finally { setBusy(false); }
  };
  if (!sharing) return <Panel><Empty title="This patient has not shared adherence data" icon={Lock}>They can turn sharing on in their privacy settings. Medicines and visits are still available.</Empty></Panel>;
  return (
    <div className="space-y-6">
      <Panel tone="mint" title="Pre-visit summary" subtitle={previsit ? `Prepared ${dateTimeOf(previsit.createdAt)}` : 'One page on what happened since the last visit.'}
        action={<Button size="sm" loading={busy} onClick={gen}><FileText className="size-4" />{previsit ? 'Refresh' : 'Prepare summary'}</Button>}>
        {previsit ? (
          <>
            <Badge tone={previsit.aiGenerated ? 'indigo' : 'muted'} icon={Sparkles}>{previsit.aiGenerated ? 'Written by AI from de-identified data' : 'Built-in summary'}</Badge>
            <p className="mt-3 whitespace-pre-line leading-relaxed max-w-3xl">{previsit.content}</p>
          </>
        ) : <p className="text-sm">Prepare a summary to see adherence, patterns, reported barriers, vitals and suggested discussion points.</p>}
      </Panel>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Panel><Stat label="14-day adherence" value={stats.last14} suffix="%" /></Panel>
        <Panel><Stat label="7-day adherence" value={stats.last7} suffix="%" /></Panel>
        <Panel><Stat label="Missed, 72 h" value={stats.missesLast72h} tone={stats.missesLast72h >= 3 ? 'critical' : stats.missesLast72h ? 'amber' : undefined} /></Panel>
        <Panel><Stat label="Lifetime" value={stats.lifetime} suffix="%" hint={`${stats.totals.taken} taken, ${stats.totals.missed} missed, ${stats.totals.skipped} skipped`} /></Panel>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="14-day adherence"><AdherenceCurve data={stats.dailyCurve} /></Panel>
        <Panel title="By time of day" subtitle="Recency-weighted. Orange = vulnerable window (under 60% or median delay over 45 min)."><TimeOfDayBars windows={stats.windows.byTimeOfDay} /></Panel>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Panel title="Fasting sugar vs missed doses" subtitle="Red diamonds are mornings after a day with a missed dose.">
          {vitals?.series?.length ? (<><VitalsChart series={vitals.series} /><p className="text-sm font-semibold mt-2">{vitals.note}</p></>) : <Empty title={vitals ? 'No readings logged' : 'Patient has not shared vitals'} />}
        </Panel>
        <div className="space-y-6">
          <Panel title="Per medicine, 14 days">
            <ul className="space-y-3">
              {perMedication.map((m) => (
                <li key={m.medicationId}>
                  <div className="flex justify-between text-sm"><span className="font-semibold">{m.name} {m.dosage}</span><span className="font-bold">{m.rate ?? '—'}%</span></div>
                  <div className="h-2 rounded-full bg-canvas mt-1 overflow-hidden"><div className={cx('h-full rounded-full', (m.rate ?? 100) < 75 ? 'bg-amber' : 'bg-brand')} style={{ width: `${m.rate ?? 0}%` }} /></div>
                  <div className="text-xs text-muted mt-0.5">{m.missed} missed, {m.skipped} skipped</div>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Today">
            <ul className="divide-y divide-line">{today.map((t) => <li key={t.id} className="py-2 flex items-center justify-between gap-2"><span className="text-sm"><b>{to12h(t.slotTime)}</b> {t.name} {t.dosage}</span><StatusBadge status={t.status} /></li>)}</ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}

const EMPTY_RX = { name: '', dosage: '', times: '08:00', mealRelation: 'after_food', before: 30, after: 60, criticalTiming: false, instructions: '', simplifiedInstructions: '', quantity: 30 };

function Meds({ data, id, reload }) {
  const [open, setOpen] = useState(false);
  const [rx, setRx] = useState(EMPTY_RX);
  const [busy, setBusy] = useState('');
  const toast = useToast();
  const set = (k) => (e) => setRx((r) => ({ ...r, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const simplify = async () => {
    setBusy('simplify');
    try { const { data: r } = await api.post('/doctor/simplify', { text: rx.instructions, language: 'en' }); setRx((x) => ({ ...x, simplifiedInstructions: r.text })); } catch (e) { toast(errMsg(e), 'critical'); } finally { setBusy(''); }
  };
  const save = async () => {
    setBusy('save');
    try {
      await api.post(`/doctor/patients/${id}/medications`, { ...rx, scheduledTimes: rx.times.split(/[,\s]+/).filter(Boolean), allowedWindow: { beforeMins: rx.before, afterMins: rx.after } });
      toast(`${rx.name} prescribed. Reminders start today.`); setOpen(false); setRx(EMPTY_RX); reload();
    } catch (e) { toast(errMsg(e), 'critical'); } finally { setBusy(''); }
  };
  const verify = async (m) => { try { await api.patch(`/doctor/medications/${m._id}`, { verify: true }); toast(`${m.name} verified.`); reload(); } catch (e) { toast(errMsg(e), 'critical'); } };
  const stop = async (m) => { try { await api.patch(`/doctor/medications/${m._id}`, { status: 'completed' }); toast(`${m.name} stopped.`); reload(); } catch (e) { toast(errMsg(e), 'critical'); } };

  return (
    <div>
      <div className="flex justify-end mb-4"><Button onClick={() => setOpen(true)}><Plus className="size-4" />Prescribe medicine</Button></div>
      <div className="grid gap-4 lg:grid-cols-2">
        {data.medications.map((m) => (
          <Panel key={m._id} tone={m.verifiedByDoctor ? 'plain' : 'mint'}>
            <div className="flex flex-wrap justify-between gap-2">
              <div><h3 className="font-extrabold text-lg">{m.name} {m.dosage}</h3><p className="text-sm text-muted">{m.scheduledTimes.map(to12h).join(', ')}; {MEAL[m.mealRelation].toLowerCase()}</p></div>
              {m.verifiedByDoctor ? <Badge tone="brand" icon={ShieldCheck}>Verified</Badge> : <Badge tone="amber">Added by patient from a prescription</Badge>}
            </div>
            <p className="text-sm mt-2"><b>Allowed window:</b> {m.criticalTiming ? 'exact time only' : `${m.allowedWindow.beforeMins} min before to ${m.allowedWindow.afterMins} min after`}. <b>Stock:</b> ~{m.daysLeft} days.</p>
            {m.instructions && <p className="text-sm text-muted mt-2">{m.instructions}</p>}
            <div className="flex gap-2 mt-3">
              {!m.verifiedByDoctor && <Button size="sm" onClick={() => verify(m)}><ShieldCheck className="size-4" />Verify</Button>}
              <Button size="sm" variant="ghost" onClick={() => stop(m)}>Stop medicine</Button>
            </div>
          </Panel>
        ))}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Prescribe medicine">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label" htmlFor="rn">Medicine</label><input id="rn" className="field" value={rx.name} onChange={set('name')} /></div>
            <div><label className="label" htmlFor="rd">Dose</label><input id="rd" className="field" value={rx.dosage} onChange={set('dosage')} placeholder="500 mg" /></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label" htmlFor="rt">Times (24 h)</label><input id="rt" className="field" value={rx.times} onChange={set('times')} placeholder="08:00, 20:00" /></div>
            <div><label className="label" htmlFor="rm">Food</label><select id="rm" className="field" value={rx.mealRelation} onChange={set('mealRelation')}>{Object.entries(MEAL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          </div>
          <fieldset className="rounded-xl border border-line p-3">
            <legend className="text-sm font-bold px-1">Allowed reminder window</legend>
            <p className="text-xs text-muted mb-2">The adaptive engine may move the reminder only inside this window.</p>
            <div className="grid grid-cols-3 gap-2 items-end">
              <div><label className="label" htmlFor="wb">Min early</label><input id="wb" type="number" className="field" value={rx.before} onChange={set('before')} disabled={rx.criticalTiming} /></div>
              <div><label className="label" htmlFor="wa">Min late</label><input id="wa" type="number" className="field" value={rx.after} onChange={set('after')} disabled={rx.criticalTiming} /></div>
              <label className="flex gap-2 text-sm pb-2.5"><input type="checkbox" checked={rx.criticalTiming} onChange={set('criticalTiming')} />Exact time</label>
            </div>
          </fieldset>
          <div><label className="label" htmlFor="ri">Clinical instruction</label><textarea id="ri" className="field min-h-20" value={rx.instructions} onChange={set('instructions')} placeholder="1 tab PO BID with meals. Do not chew or crush. Monitor for GI distress." /></div>
          <Button variant="secondary" size="sm" loading={busy === 'simplify'} disabled={!rx.instructions.trim()} onClick={simplify}><Wand2 className="size-4" />Simplify for the patient</Button>
          {rx.simplifiedInstructions && <div><label className="label" htmlFor="rs">What the patient will read</label><textarea id="rs" className="field min-h-28" value={rx.simplifiedInstructions} onChange={set('simplifiedInstructions')} /></div>}
          <Button className="w-full" loading={busy === 'save'} disabled={!rx.name || !rx.times} onClick={save}>Prescribe</Button>
        </div>
      </Modal>
    </div>
  );
}

function Engine({ data }) {
  const vuln = new Set((data.stats?.windows.bySlot || []).filter((w) => w.vulnerable).map((w) => `${w.medicationId}|${w.slotTime}`));
  if (!data.strategies.length) return <Panel><Empty title="Not enough reminder history yet" /></Panel>;
  return (
    <div className="space-y-4">
      <Panel tone="mint">
        <p className="leading-relaxed max-w-3xl">For every dose slot, PulseCare tries four reminder strategies and keeps score of which ones actually lead to the dose being taken within 30 minutes (Thompson sampling over Beta distributions). Strategies that work get used more; timing never leaves the window you prescribed.</p>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        {data.strategies.map((s) => (
          <Panel key={`${s.medicationId}${s.slotTime}`} title={`${s.medication}, ${s.slot}`} subtitle={`${s.pulls} reminders observed`}
            action={vuln.has(`${s.medicationId}|${s.slotTime}`) ? <Badge tone="amber">Vulnerable slot</Badge> : <Badge tone="brand">Stable</Badge>}>
            <ul className="space-y-2.5">
              {s.arms.map((a, i) => (
                <li key={a.armId}>
                  <div className="flex justify-between text-sm"><span className={cx(i === 0 && s.pulls >= 3 && 'font-bold')}>{a.label}{i === 0 && s.pulls >= 3 ? ' — current best' : ''}</span><span className="text-muted">{a.successRate}% ({a.pulls})</span></div>
                  <div className="h-2 rounded-full bg-canvas mt-1 overflow-hidden"><div className={cx('h-full rounded-full', i === 0 && s.pulls >= 3 ? 'bg-brand' : 'bg-line')} style={{ width: `${a.successRate}%` }} /></div>
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      </div>
    </div>
  );
}

function Visits({ data, id, reload }) {
  const [appt, setAppt] = useState({ date: '', purpose: 'Follow-up', type: 'follow_up', fastingHours: 0, documents: 'Previous prescription, Latest lab reports', instructions: '' });
  const [task, setTask] = useState({ title: '', type: 'lab_test', dueDate: '' });
  const [busy, setBusy] = useState('');
  const toast = useToast();
  const adh = data.appointmentAdherence;
  const applyPreset = (pid) => {
    const p = data.presets.find((x) => x.id === pid);
    if (p) setAppt((a) => ({ ...a, purpose: p.label, type: p.type, fastingHours: p.fastingHours, documents: p.documents.join(', '), instructions: p.instructions }));
  };
  const addAppt = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/doctor/patients/${id}/appointments`, { date: appt.date, purpose: appt.purpose, type: appt.type, preparation: { fastingHours: appt.fastingHours, documents: appt.documents, instructions: appt.instructions } });
      toast('Appointment booked. Reminders with preparation steps will go out automatically.'); setAppt((a) => ({ ...a, date: '' })); reload();
    } catch (err) { toast(errMsg(err), 'critical'); }
  };
  const addTask = async (e) => { e.preventDefault(); try { await api.post(`/doctor/patients/${id}/tasks`, task); toast('Task assigned.'); setTask({ title: '', type: 'lab_test', dueDate: '' }); reload(); } catch (err) { toast(errMsg(err), 'critical'); } };
  const remind = async (a) => {
    setBusy(a._id);
    try { await api.post(`/doctor/appointments/${a._id}/extra-reminder`, {}); toast('Extra reminder sent to the patient.'); reload(); } catch (err) { toast(errMsg(err), 'critical'); } finally { setBusy(''); }
  };
  const setStatus = async (a, status) => { try { await api.patch(`/doctor/appointments/${a._id}`, { status }); toast(status === 'completed' ? 'Marked as attended.' : 'Marked as no-show.'); reload(); } catch (err) { toast(errMsg(err), 'critical'); } };
  const STATUS_TONE = { scheduled: 'indigo', completed: 'brand', missed: 'critical', cancelled: 'muted' };
  const STATUS_LABEL = { scheduled: 'Upcoming', completed: 'Attended', missed: 'No-show', cancelled: 'Cancelled' };
  return (
    <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
      <div className="space-y-3">
        <h2 className="font-bold">Care alerts</h2>
        {!data.alerts.length && <Panel><Empty title="No alerts for this patient" /></Panel>}
        {data.alerts.map((a) => <AlertCard key={a._id} alert={{ ...a, patientId: { _id: id, name: data.user.name } }} onChange={reload} />)}
      </div>
      <div className="space-y-6">
        <Panel title="Appointments" action={adh.total > 0 && <Badge tone={adh.level === 'low' ? 'critical' : adh.level === 'fair' ? 'amber' : 'brand'}>{`Attended ${adh.attended} of ${adh.total}`}</Badge>}
          subtitle={adh.level === 'low' ? 'Often misses visits: an extra reminder goes out 3 days before each one.' : undefined}>
          <ul className="space-y-3 mb-5">
            {data.appointments.map((a) => (
              <li key={a._id} className="text-sm">
                <div className="flex justify-between gap-2"><span><b>{a.purpose}</b><span className="block text-muted">{dateTimeOf(a.date)}{a.preparation?.fastingHours ? `, ${a.preparation.fastingHours} h fasting` : ''}{a.status === 'scheduled' ? `, ${a.remindersSent?.filter((r) => r.channels?.length).length || 0} reminder(s) sent${a.confirmedAt ? ', confirmed' : ''}` : ''}</span></span><Badge tone={STATUS_TONE[a.status]}>{STATUS_LABEL[a.status]}</Badge></div>
                {a.status === 'scheduled' && (
                  <div className="flex gap-1.5 mt-1.5">
                    <Button size="sm" variant="ghost" loading={busy === a._id} onClick={() => remind(a)}>Send extra reminder</Button>
                    {new Date(a.date) < new Date() && <><Button size="sm" variant="ghost" onClick={() => setStatus(a, 'completed')}>Attended</Button><Button size="sm" variant="ghost" onClick={() => setStatus(a, 'missed')}>No-show</Button></>}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <form onSubmit={addAppt} className="space-y-2 border-t border-line pt-4">
            <div className="grid grid-cols-2 gap-2">
              <div><label className="label" htmlFor="apre">Template</label><select id="apre" className="field" defaultValue="" onChange={(e) => applyPreset(e.target.value)}><option value="" disabled>Choose…</option>{data.presets.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></div>
              <div><label className="label" htmlFor="ad">Date and time</label><input id="ad" type="datetime-local" className="field" value={appt.date} onChange={(e) => setAppt({ ...appt, date: e.target.value })} required /></div>
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <div><label className="label" htmlFor="ap">Purpose</label><input id="ap" className="field" value={appt.purpose} onChange={(e) => setAppt({ ...appt, purpose: e.target.value })} /></div>
              <div><label className="label" htmlFor="af">Fasting (h)</label><input id="af" type="number" min="0" max="16" className="field w-24" value={appt.fastingHours} onChange={(e) => setAppt({ ...appt, fastingHours: e.target.value })} /></div>
            </div>
            <div><label className="label" htmlFor="adoc">Documents to bring (comma-separated)</label><input id="adoc" className="field" value={appt.documents} onChange={(e) => setAppt({ ...appt, documents: e.target.value })} /></div>
            <div><label className="label" htmlFor="ains">Other instructions</label><input id="ains" className="field" value={appt.instructions} onChange={(e) => setAppt({ ...appt, instructions: e.target.value })} /></div>
            <Button className="w-full"><CalendarPlus className="size-4" />Book appointment</Button>
          </form>
        </Panel>
        <Panel title="Tasks">
          <ul className="space-y-2 mb-4">{data.tasks.map((t) => <li key={t._id} className="flex justify-between gap-2 text-sm"><span><b>{t.title}</b><span className="block text-muted">Due {dateOf(t.dueDate)}</span></span><Badge tone={t.status === 'done' ? 'brand' : 'muted'}>{t.status === 'done' ? 'Done' : 'Pending'}</Badge></li>)}</ul>
          <form onSubmit={addTask} className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <input className="field" placeholder="e.g. Lipid profile" value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} required aria-label="Task title" />
              <input type="date" className="field" value={task.dueDate} onChange={(e) => setTask({ ...task, dueDate: e.target.value })} aria-label="Due date" />
            </div>
            <Button variant="secondary" size="sm"><FlaskConical className="size-4" />Assign task</Button>
          </form>
        </Panel>
      </div>
    </div>
  );
}
