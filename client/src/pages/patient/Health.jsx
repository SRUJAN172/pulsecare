import { useState } from 'react';
import { Droplet, HeartPulse, CheckCircle2, Circle } from 'lucide-react';
import { api, errMsg } from '../../api.js';
import { Button, Panel, PageHeader, Badge, useLoad, useToast, Empty, cx } from '../../components/ui.jsx';
import { dateTimeOf, dateOf } from '../../format.js';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

export default function Health() {
  const vitals = useLoad(() => api.get('/patient/vitals').then((r) => r.data.items), []);
  const appts = useLoad(() => api.get('/patient/appointments').then((r) => r.data.items), []);
  const tasks = useLoad(() => api.get('/patient/tasks').then((r) => r.data.items), []);
  const [form, setForm] = useState({ type: 'blood_sugar', value: '', value2: '', context: 'fasting' });
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await api.post('/patient/vitals', form); toast('Reading saved.'); setForm((f) => ({ ...f, value: '', value2: '' })); vitals.reload(); } catch (err) { toast(errMsg(err), 'critical'); } finally { setBusy(false); }
  };
  const toggleTask = async (t) => { await api.patch(`/patient/tasks/${t._id}`, { status: t.status === 'done' ? 'pending' : 'done' }); tasks.reload(); };
  const sugar = (vitals.data || []).filter((v) => v.type === 'blood_sugar').slice().reverse().map((v) => ({ label: dateOf(v.takenAt), value: v.value }));

  return (
    <div className="rise">
      <PageHeader title="Health log" lead="Readings you log here help your doctor see whether missed doses are affecting your numbers." />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <div className="space-y-6">
          <Panel title="Log a reading">
            <form onSubmit={save} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {[{ id: 'blood_sugar', t: 'Blood sugar', i: Droplet }, { id: 'blood_pressure', t: 'Blood pressure', i: HeartPulse }].map((o) => (
                  <button type="button" key={o.id} onClick={() => setForm((f) => ({ ...f, type: o.id }))} aria-pressed={form.type === o.id}
                    className={cx('rounded-xl border px-3 py-2.5 font-semibold text-sm flex items-center gap-2 justify-center', form.type === o.id ? 'border-brand bg-mint text-brand-deep' : 'border-line bg-white')}>
                    <o.i className="size-4" />{o.t}
                  </button>
                ))}
              </div>
              {form.type === 'blood_sugar' ? (
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="label" htmlFor="v">mg/dL</label><input id="v" type="number" className="field" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} required /></div>
                  <div><label className="label" htmlFor="c">When</label><select id="c" className="field" value={form.context} onChange={(e) => setForm({ ...form, context: e.target.value })}><option value="fasting">Fasting</option><option value="post_meal">After a meal</option></select></div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="label" htmlFor="s">Systolic</label><input id="s" type="number" className="field" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} required /></div>
                  <div><label className="label" htmlFor="d">Diastolic</label><input id="d" type="number" className="field" value={form.value2} onChange={(e) => setForm({ ...form, value2: e.target.value })} required /></div>
                </div>
              )}
              <Button loading={busy} className="w-full">Save reading</Button>
            </form>
          </Panel>
          <Panel title="Tasks from your doctor">
            {!tasks.data?.length && <Empty title="No tasks right now" />}
            <ul className="space-y-2">
              {tasks.data?.map((t) => (
                <li key={t._id}>
                  <button onClick={() => toggleTask(t)} className="w-full text-left flex gap-3 items-start rounded-xl px-2 py-2 hover:bg-canvas">
                    {t.status === 'done' ? <CheckCircle2 className="size-5 text-brand mt-0.5" /> : <Circle className="size-5 text-muted mt-0.5" />}
                    <span><span className={cx('font-semibold block', t.status === 'done' && 'line-through text-muted')}>{t.title}</span><span className="text-sm text-muted">Due {dateOf(t.dueDate)}{t.description ? ` — ${t.description}` : ''}</span></span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Blood sugar">
            {sugar.length ? (
              <div style={{ height: 220 }}>
                <ResponsiveContainer>
                  <LineChart data={sugar} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid stroke="#D4E2DC" strokeDasharray="3 4" vertical={false} />
                    <XAxis dataKey="label" stroke="#5B726C" fontSize={12} tickLine={false} axisLine={false} minTickGap={18} />
                    <YAxis stroke="#5B726C" fontSize={12} tickLine={false} axisLine={false} domain={['dataMin - 15', 'dataMax + 10']} />
                    <Tooltip formatter={(v) => [`${v} mg/dL`, 'Sugar']} />
                    <Line type="monotone" dataKey="value" stroke="#3D5A99" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : <Empty title="No sugar readings yet" />}
            <ul className="mt-3 divide-y divide-line text-sm max-h-56 overflow-y-auto">
              {vitals.data?.map((v) => (
                <li key={v._id} className="py-2 flex justify-between gap-3">
                  <span className="font-semibold">{v.type === 'blood_sugar' ? `${v.value} mg/dL` : `${v.value}/${v.value2} mmHg`}</span>
                  <span className="text-muted">{v.type === 'blood_sugar' ? (v.context === 'fasting' ? 'Fasting' : 'After meal') : 'BP'}, {dateTimeOf(v.takenAt)}</span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Appointments">
            {!appts.data?.length && <Empty title="No appointments" />}
            <ul className="space-y-3">
              {appts.data?.map((a) => (
                <li key={a._id} className="flex justify-between gap-3">
                  <span><span className="font-semibold block">{a.purpose}</span><span className="text-sm text-muted">{dateTimeOf(a.date)} with {a.doctorId?.name}</span></span>
                  <Badge tone={a.status === 'scheduled' ? 'brand' : a.status === 'missed' ? 'critical' : 'muted'}>{{ scheduled: 'Upcoming', completed: 'Attended', missed: 'Missed', cancelled: 'Cancelled' }[a.status]}</Badge>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
