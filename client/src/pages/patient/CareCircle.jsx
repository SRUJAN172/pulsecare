import { useState } from 'react';
import { UserPlus, UserMinus, HandHeart } from 'lucide-react';
import { api, errMsg } from '../../api.js';
import { Button, Panel, PageHeader, Toggle, useLoad, useToast, Empty, ErrorNote } from '../../components/ui.jsx';

export default function CareCircle() {
  const { data, reload } = useLoad(() => api.get('/patient/caregivers').then((r) => r.data.items), []);
  const [form, setForm] = useState({ email: '', relation: 'Daughter' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const add = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await api.post('/patient/caregivers', form); toast('Added to your care circle.'); setForm({ email: '', relation: 'Daughter' }); reload(); } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };
  const setPerm = async (link, key, val) => { await api.patch(`/patient/caregivers/${link._id}`, { permissions: { [key]: val } }); reload(); };
  const remove = async (link) => { await api.delete(`/patient/caregivers/${link._id}`); toast(`${link.caregiverId.name} removed.`); reload(); };

  return (
    <div className="rise max-w-4xl">
      <PageHeader title="Care circle" lead="Family members who can follow your doses. If you miss two doses in three days, they hear about it before your doctor does. You decide what they see, and you can remove them any time." />
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          {!data?.length && <Panel><Empty title="No one in your care circle yet" icon={HandHeart}>Add a family member who uses PulseCare as a caregiver.</Empty></Panel>}
          {data?.map((l) => (
            <Panel key={l._id} tone="indigo">
              <div className="flex flex-wrap justify-between gap-3">
                <div><h2 className="font-extrabold text-lg">{l.caregiverId.name}</h2><p className="text-sm text-muted">{l.relation}, {l.caregiverId.phone || l.caregiverId.email}</p></div>
                <Button variant="ghost" size="sm" onClick={() => remove(l)}><UserMinus className="size-4" />Remove</Button>
              </div>
              <div className="mt-3 divide-y divide-indigo/15">
                <Toggle label="Get missed-dose alerts" hint="WhatsApp and in-app, after 2 misses in 72 hours" checked={l.permissions.receiveAlerts} onChange={(v) => setPerm(l, 'receiveAlerts', v)} />
                <Toggle label="See medicine names" hint="Off shows only &quot;Dose 1, Dose 2&quot; and times" checked={l.permissions.viewMedications} onChange={(v) => setPerm(l, 'viewMedications', v)} />
                <Toggle label="Confirm doses for me" hint="Useful if they help you take your tablets" checked={l.permissions.confirmDoses} onChange={(v) => setPerm(l, 'confirmDoses', v)} />
              </div>
            </Panel>
          ))}
        </div>
        <Panel title="Add someone">
          <form onSubmit={add} className="space-y-3">
            <div><label className="label" htmlFor="ce">Their PulseCare email</label><input id="ce" type="email" className="field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></div>
            <div><label className="label" htmlFor="cr">They are my</label><select id="cr" className="field" value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })}>{['Daughter', 'Son', 'Spouse', 'Parent', 'Sibling', 'Friend', 'Home nurse'].map((r) => <option key={r}>{r}</option>)}</select></div>
            <ErrorNote>{error}</ErrorNote>
            <Button loading={busy} className="w-full"><UserPlus className="size-4" />Add to care circle</Button>
          </form>
          <p className="text-xs text-muted mt-3">They need to sign up as a caregiver first. Your diagnoses are never shared with them.</p>
        </Panel>
      </div>
    </div>
  );
}
