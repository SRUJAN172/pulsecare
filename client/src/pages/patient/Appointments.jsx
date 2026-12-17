import { useEffect, useState } from 'react';
import { CalendarPlus, Utensils, FileCheck2, BellRing, CheckCircle2, CalendarX2, CalendarClock } from 'lucide-react';
import { api, errMsg } from '../../api.js';
import { Button, Panel, PageHeader, Badge, Spinner, ErrorNote, Empty, Modal, Stat, useLoad, useToast, cx } from '../../components/ui.jsx';
import { dateTimeOf, timeOf } from '../../format.js';

const TYPE = { consultation: 'Consultation', follow_up: 'Follow-up', lab_test: 'Lab test', procedure: 'Procedure' };
const KIND = { three_days: '3 days before', day_before: 'Day before', fasting_start: 'Start fasting', two_hours: '2 hours before', doctor_extra: 'From your doctor' };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function SlotPicker({ doctorId, date, value, onChange }) {
  const { data, loading } = useLoad(() => (doctorId && date ? api.get('/patient/appointments/slots', { params: { doctorId, date } }).then((r) => r.data.slots) : Promise.resolve([])), [doctorId, date]);
  if (loading) return <p className="text-sm text-muted">Checking free times…</p>;
  if (!data?.length) return <p className="text-sm text-muted">No free times that day. Try another date.</p>;
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Time">
      {data.map((s) => (
        <button type="button" key={s} onClick={() => onChange(s)} aria-pressed={value === s}
          className={cx('rounded-lg border px-3 py-1.5 text-sm font-semibold', value === s ? 'border-brand bg-brand text-white' : 'border-line bg-white hover:border-brand')}>{s}</button>
      ))}
    </div>
  );
}

export default function PatientAppointments() {
  const { data, loading, error, reload } = useLoad(() => api.get('/patient/appointments').then((r) => r.data), []);
  const [form, setForm] = useState({ doctorId: '', presetId: 'followup', date: today(), time: '', purpose: '' });
  const [busy, setBusy] = useState('');
  const [resched, setResched] = useState(null);
  const toast = useToast();
  useEffect(() => { if (data && !form.doctorId) setForm((f) => ({ ...f, doctorId: data.myDoctorId || data.doctors[0]?.id })); }, [data, form.doctorId]);

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  const preset = data.presets.find((p) => p.id === form.presetId);
  const upcoming = data.items.filter((a) => a.status === 'scheduled');
  const past = data.items.filter((a) => a.status !== 'scheduled').reverse();
  const run = async (key, fn, ok) => {
    setBusy(key);
    try { await fn(); toast(ok); reload(); return true; } catch (e) { toast(errMsg(e), 'critical'); return false; } finally { setBusy(''); }
  };
  const book = () => run('book', () => api.post('/patient/appointments', form), 'Booked. You\'ll get reminders with everything you need to do before the visit.')
    .then((ok) => ok && setForm((f) => ({ ...f, time: '', purpose: '' })));

  return (
    <div className="rise">
      <PageHeader title="Appointments and tests" lead="Book visits and lab tests. Before each one, PulseCare reminds you on WhatsApp what to do: when to stop eating, what to bring, and when to leave." />
      <div className="grid gap-6 xl:grid-cols-[1fr_1.25fr]">
        <div className="space-y-6">
          <Panel title="Book an appointment">
            <div className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <div><label className="label" htmlFor="bd">Doctor</label>
                  <select id="bd" className="field" value={form.doctorId} onChange={(e) => setForm({ ...form, doctorId: e.target.value, time: '' })}>
                    {data.doctors.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.department}){d.id === data.myDoctorId ? ', your doctor' : ''}</option>)}
                  </select></div>
                <div><label className="label" htmlFor="bp">What is it for?</label>
                  <select id="bp" className="field" value={form.presetId} onChange={(e) => setForm({ ...form, presetId: e.target.value })}>
                    {data.presets.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select></div>
              </div>
              {preset && (
                <div className="rounded-xl bg-mint p-3 text-sm space-y-1">
                  <p className="flex gap-2"><Utensils className="size-4 mt-0.5 shrink-0" />{preset.fastingHours ? `Fasting needed: no food for ${preset.fastingHours} hours before.` : 'No fasting needed.'}</p>
                  {preset.documents.length > 0 && <p className="flex gap-2"><FileCheck2 className="size-4 mt-0.5 shrink-0" />Bring: {preset.documents.join(', ')}.</p>}
                  {preset.instructions && <p className="text-muted">{preset.instructions}</p>}
                </div>
              )}
              <div><label className="label" htmlFor="bdate">Date</label><input id="bdate" type="date" min={today()} className="field" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value, time: '' })} /></div>
              <div><span className="label">Time</span><SlotPicker doctorId={form.doctorId} date={form.date} value={form.time} onChange={(time) => setForm({ ...form, time })} /></div>
              <div><label className="label" htmlFor="bn">Note for the clinic (optional)</label><input id="bn" className="field" value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} placeholder={preset?.label} /></div>
              <Button className="w-full" disabled={!form.time} loading={busy === 'book'} onClick={book}><CalendarPlus className="size-4" />Book {form.time ? `for ${form.time}` : ''}</Button>
            </div>
          </Panel>
          <Panel title="Your visit record">
            <div className="flex gap-10">
              <Stat label="Attended" value={data.adherence.total ? `${data.adherence.attended} of ${data.adherence.total}` : '—'} />
              <Stat label="Missed" value={data.adherence.missed} tone={data.adherence.missed ? 'amber' : undefined} />
            </div>
            {data.adherence.level === 'low' && <p className="text-sm mt-3">You've missed a few visits, so we'll also remind you three days ahead.</p>}
          </Panel>
        </div>

        <div className="space-y-6">
          <section>
            <h2 className="font-bold mb-3">Upcoming</h2>
            {!upcoming.length && <Panel><Empty title="Nothing booked" icon={CalendarClock}>Book a visit or test on the left.</Empty></Panel>}
            <div className="space-y-4">
              {upcoming.map((a) => (
                <Panel key={a._id}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2"><Badge tone={a.type === 'lab_test' ? 'indigo' : 'brand'}>{TYPE[a.type]}</Badge>{a.bookedBy === 'patient' && <Badge>Booked by you</Badge>}</div>
                      <h3 className="font-extrabold text-lg mt-1.5">{a.purpose}</h3>
                      <p className="text-sm text-muted">{dateTimeOf(a.date)} with {a.doctorId?.name}</p>
                    </div>
                    {a.confirmedAt ? <Badge tone="brand" icon={CheckCircle2}>You confirmed</Badge> : (
                      <Button size="sm" variant="secondary" loading={busy === `c${a._id}`} onClick={() => run(`c${a._id}`, () => api.patch(`/patient/appointments/${a._id}`, { action: 'confirm' }), 'Confirmed. See you there.')}>I'm coming</Button>
                    )}
                  </div>
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {a.preparation?.fastingHours > 0 && <li className="flex gap-2"><Utensils className="size-4 mt-0.5 text-amber shrink-0" /><span><b>Fasting:</b> last food by {timeOf(new Date(new Date(a.date).getTime() - a.preparation.fastingHours * 3600000))} the night before. Water is fine.</span></li>}
                    {a.preparation?.documents?.length > 0 && <li className="flex gap-2"><FileCheck2 className="size-4 mt-0.5 text-brand shrink-0" /><span><b>Bring:</b> {a.preparation.documents.join(', ')}</span></li>}
                    {a.preparation?.instructions && <li className="text-muted pl-6">{a.preparation.instructions}</li>}
                  </ul>
                  {a.remindersSent?.filter((r) => r.channels?.length).length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {a.remindersSent.filter((r) => r.channels?.length).map((r, i) => <Badge key={i} tone="indigo" icon={BellRing}>{KIND[r.kind] || r.kind}, {dateTimeOf(r.at)}</Badge>)}
                    </div>
                  )}
                  <div className="flex gap-2 mt-4 pt-3 border-t border-line">
                    <Button size="sm" variant="ghost" onClick={() => setResched({ ...a, newDate: today(), newTime: '' })}>Reschedule</Button>
                    <Button size="sm" variant="ghost" loading={busy === `x${a._id}`} onClick={() => run(`x${a._id}`, () => api.patch(`/patient/appointments/${a._id}`, { action: 'cancel' }), 'Appointment cancelled. Your doctor has been told.')}><CalendarX2 className="size-4" />Cancel</Button>
                  </div>
                </Panel>
              ))}
            </div>
          </section>
          <Panel title="Past visits">
            {!past.length && <p className="text-sm text-muted">No past visits yet.</p>}
            <ul className="divide-y divide-line">
              {past.map((a) => (
                <li key={a._id} className="py-2.5 flex justify-between gap-3 text-sm">
                  <span><b>{a.purpose}</b><span className="block text-muted">{dateTimeOf(a.date)}</span></span>
                  <Badge tone={a.status === 'completed' ? 'brand' : a.status === 'missed' ? 'critical' : 'muted'}>{a.status === 'completed' ? 'Attended' : a.status === 'missed' ? 'Missed' : 'Cancelled'}</Badge>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>

      <Modal open={!!resched} onClose={() => setResched(null)} title={`Reschedule ${resched?.purpose || ''}`}>
        {resched && (
          <div className="space-y-3">
            <div><label className="label" htmlFor="rdate">New date</label><input id="rdate" type="date" min={today()} className="field" value={resched.newDate} onChange={(e) => setResched({ ...resched, newDate: e.target.value, newTime: '' })} /></div>
            <SlotPicker doctorId={resched.doctorId?._id} date={resched.newDate} value={resched.newTime} onChange={(t) => setResched({ ...resched, newTime: t })} />
            <Button className="w-full" disabled={!resched.newTime} loading={busy === 'rs'}
              onClick={async () => { if (await run('rs', () => api.patch(`/patient/appointments/${resched._id}`, { action: 'reschedule', date: resched.newDate, time: resched.newTime }), 'Rescheduled. Reminders will follow the new time.')) setResched(null); }}>
              Move to {resched.newTime || '…'}
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}