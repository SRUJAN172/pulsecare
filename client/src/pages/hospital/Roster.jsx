import { useState } from 'react';
import { api, errMsg } from '../../api.js';
import { PageHeader, Spinner, Panel, RiskBadge, useLoad, useToast } from '../../components/ui.jsx';

export default function Roster() {
  const patients = useLoad(() => api.get('/hospital/patients').then((r) => r.data.items), []);
  const doctors = useLoad(() => api.get('/hospital/doctors').then((r) => r.data.items), []);
  const [q, setQ] = useState('');
  const toast = useToast();
  if (patients.loading || doctors.loading) return <Spinner />;
  const assign = async (p, doctorId) => {
    try { await api.patch(`/hospital/patients/${p.id}/assign`, { doctorId }); toast(`${p.name} reassigned. Both doctor and patient were notified.`); patients.reload(); doctors.reload(); } catch (e) { toast(errMsg(e), 'critical'); }
  };
  const rows = patients.data.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()) || p.department.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="rise">
      <PageHeader title="Patient roster" lead="Assign or reassign attending doctors. Medicine names and diagnoses are not shown to administrators.">
        <input className="field w-64" placeholder="Search name or department" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search patients" />
      </PageHeader>
      <Panel>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[680px]">
            <thead><tr className="text-left text-muted border-b border-line"><th className="py-2 font-semibold">Patient</th><th className="font-semibold">Department</th><th className="font-semibold text-right">14-day</th><th className="font-semibold">Risk</th><th className="font-semibold">Attending doctor</th></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className="py-3"><span className="font-bold block">{p.name}</span><span className="text-muted">{p.age} years</span></td>
                  <td>{p.department}</td>
                  <td className="text-right font-semibold">{p.last14 ?? '—'}{p.last14 != null && '%'}</td>
                  <td><RiskBadge level={p.riskLevel} score={p.riskScore} /></td>
                  <td>
                    <select className="field py-1.5" value={p.doctor?.id || ''} onChange={(e) => assign(p, e.target.value)} aria-label={`Attending doctor for ${p.name}`}>
                      {doctors.data.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.department})</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
