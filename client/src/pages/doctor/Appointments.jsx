import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BellPlus, Utensils, FileCheck2, CheckCircle2 } from 'lucide-react';
import { api, errMsg } from '../../api.js';
import { PageHeader, Spinner, Panel, Badge, Button, Empty, Modal, useLoad, useToast } from '../../components/ui.jsx';
import { dateTimeOf, dateOf } from '../../format.js';

const TYPE = { consultation: 'Consultation', follow_up: 'Follow-up', lab_test: 'Lab test', procedure: 'Procedure' };
const LEVEL = { low: { tone: 'critical', label: 'Often misses' }, fair: { tone: 'amber', label: 'Sometimes misses' }, good: { tone: 'brand', label: 'Reliable' }, new: { tone: 'muted', label: 'No history' } };

export default function DoctorAppointments() {
  const { data, loading, reload } = useLoad(() => api.get('/doctor/appointments').then((r) => r.data), []);
  const [extra, setExtra] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const toast = useToast();
  if (loading && !data) return <Spinner />;
  const upcoming = data.items.filter((a) => a.status === 'scheduled');
  const past = data.items.filter((a) => a.status !== 'scheduled').reverse();
  const levelOf = (pid) => data.adherence.find((x) => String(x.patientId) === String(pid))?.level;
  const set = async (a, status, msg) => { try { await api.patch(`/doctor/appointments/${a._id}`, { status }); toast(msg); reload(); } catch (e) { toast(errMsg(e), 'critical'); } };
  const sendExtra = async () => {
    setBusy('extra');
    try {
      const { data: r } = await api.post(`/doctor/appointments/${extra.id}/extra-reminder`, { note });
      toast(`Extra reminder sent (${r.channels.join(', ').replace('in_app', 'app')}).`); setExtra(null); setNote(''); reload();
    } catch (e) { toast(errMsg(e), 'critical'); } finally { setBusy(''); }
  };

  return (
    <div className="rise">
      <PageHeader title="Appointments" lead="Who keeps their visits, and who needs a nudge. Patients with a low visit record automatically get an extra reminder three days ahead; you can send one yourself at any time." />
      <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
        <Panel title="Visit adherence" subtitle="Attended vs missed past appointments, lowest first.">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[560px]">
              <thead><tr className="text-left text-muted border-b border-line"><th className="py-2 font-semibold">Patient</th><th className="font-semibold text-right px-3">Attended</th><th className="font-semibold text-right px-3">Missed</th><th className="font-semibold pl-4">Record</th><th className="font-semibold">Next visit</th></tr></thead>
              <tbody className="divide-y divide-line">
                {data.adherence.map((p) => (
                  <tr key={p.patientId}>
                    <td className="py-3"><Link to={`/doctor/patients/${p.patientId}`} className="font-bold hover:underline">{p.name}</Link>{p.lastMissed && <span className="block text-xs text-muted">Last missed {dateOf(p.lastMissed)}</span>}</td>
                    <td className="text-right font-semibold px-3">{p.attended}</td>
                    <td className="text-right font-semibold px-3">{p.missed}</td>
                    <td className="pl-4"><Badge tone={LEVEL[p.level].tone}>{p.rate != null ? `${p.rate}% ` : ''}{LEVEL[p.level].label}</Badge></td>
                    <td>
                      {p.next ? (
                        <div className="flex items-center gap-2">
                          <span className="text-xs"><b>{dateOf(p.next.date)}</b> {p.next.confirmedAt ? <CheckCircle2 className="inline size-3.5 text-brand" aria-label="confirmed" /> : <span className="text-muted">not confirmed</span>}</span>
                          <Button size="sm" variant={p.level === 'low' ? 'indigo' : 'ghost'} onClick={() => setExtra({ ...p.next, name: p.name })} title="Send an extra reminder now"><BellPlus className="size-4" />Remind</Button>
                        </div>
                      ) : <span className="text-xs text-muted">None booked</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Upcoming">
          {!upcoming.length && <Empty title="No upcoming visits" />}
          <ul className="divide-y divide-line">
            {upcoming.map((a) => (
              <li key={a._id} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Link className="font-bold hover:underline" to={`/doctor/patients/${a.patientId?._id}`}>{a.patientId?.name}</Link>
                  <Badge tone={a.type === 'lab_test' ? 'indigo' : 'brand'}>{TYPE[a.type]}</Badge>
                  {levelOf(a.patientId?._id) === 'low' && <Badge tone="critical">Often misses</Badge>}
                  {a.confirmedAt && <Badge tone="brand" icon={CheckCircle2}>Confirmed</Badge>}
                </div>
                <p className="text-sm text-muted">{dateTimeOf(a.date)}, {a.purpose}{a.bookedBy === 'patient' ? ' (booked by patient)' : ''}</p>
                <p className="text-xs text-muted mt-1 flex flex-wrap gap-x-3">
                  {a.preparation?.fastingHours > 0 && <span className="inline-flex items-center gap-1"><Utensils className="size-3.5" />{a.preparation.fastingHours} h fasting</span>}
                  {a.preparation?.documents?.length > 0 && <span className="inline-flex items-center gap-1"><FileCheck2 className="size-3.5" />{a.preparation.documents.length} document(s)</span>}
                  <span>{a.remindersSent?.filter((r) => r.channels?.length).length || 0} reminder(s) sent</span>
                </p>
                <div className="flex gap-1.5 mt-2">
                  {new Date(a.date) < new Date() && (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => set(a, 'completed', 'Marked as attended.')}>Attended</Button>
                      <Button size="sm" variant="ghost" onClick={() => set(a, 'missed', 'Marked as no-show.')}>No-show</Button>
                    </>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setExtra({ id: a._id, date: a.date, purpose: a.purpose, name: a.patientId?.name })}><BellPlus className="size-4" />Remind</Button>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel title="Past" className="mt-6">
        <ul className="divide-y divide-line">
          {past.map((a) => (
            <li key={a._id} className="py-2.5 flex justify-between gap-3 text-sm">
              <span><b>{a.patientId?.name}</b><span className="block text-muted">{dateTimeOf(a.date)}, {a.purpose}</span></span>
              <Badge tone={a.status === 'completed' ? 'brand' : a.status === 'missed' ? 'critical' : 'muted'}>{a.status === 'completed' ? 'Attended' : a.status === 'missed' ? 'No-show' : 'Cancelled'}</Badge>
            </li>
          ))}
        </ul>
      </Panel>

      <Modal open={!!extra} onClose={() => setExtra(null)} title={`Extra reminder to ${extra?.name}`}>
        <p className="text-sm text-muted mb-3">{extra?.purpose} on {dateTimeOf(extra?.date)}. The message goes out now on the patient's channels, in their language, with fasting and document instructions included.</p>
        <label className="label" htmlFor="xn">Personal note (optional)</label>
        <textarea id="xn" className="field min-h-20" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Please do come — we need to review your thyroid dose." />
        <Button className="w-full mt-3" loading={busy === 'extra'} onClick={sendExtra}><BellPlus className="size-4" />Send reminder now</Button>
      </Modal>
    </div>
  );
}