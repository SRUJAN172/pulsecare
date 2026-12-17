import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, ShieldAlert } from 'lucide-react';
import { api, errMsg } from '../api.js';
import { Button, Badge, useToast, cx } from './ui.jsx';
import { ago } from '../format.js';

const STATE = { open: 'New', reviewed: 'Reviewed', contacted: 'Patient contacted', resolved: 'Resolved' };

/** Care-team alert with AI brief and triage actions. `base` is /doctor or /hospital. */
export default function AlertCard({ alert, base = '/doctor', onChange, showSummary = true }) {
  const [busy, setBusy] = useState('');
  const toast = useToast();
  const set = async (status) => {
    setBusy(status);
    try { await api.patch(`${base}/alerts/${alert._id}`, { status }); toast(`Marked as ${STATE[status].toLowerCase()}.`); onChange?.(); } catch (e) { toast(errMsg(e), 'critical'); } finally { setBusy(''); }
  };
  const sev = alert.severity === 'critical' || alert.severity === 'high';
  return (
    <article className={cx('rounded-2xl border p-4 bg-surface', alert.status === 'open' && sev ? 'border-critical/40' : 'border-line', alert.status === 'resolved' && 'opacity-60')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <ShieldAlert className={cx('size-5', sev ? 'text-critical' : 'text-amber')} />
            {base === '/doctor' ? <Link to={`/doctor/patients/${alert.patientId?._id}`} className="font-bold hover:underline">{alert.patientId?.name}</Link> : <span className="font-bold">{alert.patientId?.name}</span>}
          </div>
          <p className="text-sm text-muted mt-0.5">{alert.reason}{alert.doctorId?.name ? `, ${alert.doctorId.name}` : ''}, updated {ago(alert.updatedAt)}</p>
        </div>
        <div className="flex gap-1.5">
          <Badge tone={sev ? 'critical' : 'amber'}>{alert.severity}</Badge>
          <Badge tone={alert.status === 'open' ? 'indigo' : 'muted'}>{STATE[alert.status]}</Badge>
        </div>
      </div>
      {showSummary && alert.aiSummary && (
        <div className="mt-3 rounded-xl bg-canvas p-3">
          <div className="text-xs font-semibold text-muted flex items-center gap-1 mb-1"><Sparkles className="size-3.5" />{alert.aiGenerated ? 'AI clinical brief' : 'Clinical brief'}</div>
          <p className="text-sm whitespace-pre-line leading-relaxed">{alert.aiSummary}</p>
        </div>
      )}
      {alert.notes?.length > 0 && <p className="text-xs text-muted mt-2">Latest note: {alert.notes[alert.notes.length - 1].text} ({alert.notes[alert.notes.length - 1].by})</p>}
      {alert.status !== 'resolved' && (
        <div className="flex flex-wrap gap-2 mt-3">
          {alert.status === 'open' && <Button size="sm" variant="secondary" loading={busy === 'reviewed'} onClick={() => set('reviewed')}>Mark reviewed</Button>}
          {alert.status !== 'contacted' && <Button size="sm" variant="secondary" loading={busy === 'contacted'} onClick={() => set('contacted')}>Contacted patient</Button>}
          <Button size="sm" variant="ghost" loading={busy === 'resolved'} onClick={() => set('resolved')}>Resolve</Button>
        </div>
      )}
    </article>
  );
}
