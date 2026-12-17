import { api } from '../../api.js';
import { PageHeader, Spinner, Panel, Badge, useLoad } from '../../components/ui.jsx';

export default function Staff() {
  const { data, loading } = useLoad(() => api.get('/hospital/doctors').then((r) => r.data.items), []);
  if (loading) return <Spinner />;
  return (
    <div className="rise">
      <PageHeader title="Doctors" lead="Caseload and how each doctor's patients are doing between visits." />
      <Panel>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead><tr className="text-left text-muted border-b border-line"><th className="py-2 font-semibold">Doctor</th><th className="font-semibold">Department</th><th className="font-semibold text-right">Patients</th><th className="font-semibold text-right">Avg adherence</th><th className="font-semibold text-right">High risk</th><th className="font-semibold text-right">Visits this week</th></tr></thead>
            <tbody className="divide-y divide-line">
              {data.map((d) => (
                <tr key={d.id}>
                  <td className="py-3"><span className="font-bold block">{d.name}</span><span className="text-muted">{d.specialization}, {d.experience} yrs</span></td>
                  <td>{d.department}</td>
                  <td className="text-right font-semibold">{d.caseload}</td>
                  <td className="text-right font-semibold">{d.avgAdherence ?? '—'}{d.avgAdherence != null && '%'}</td>
                  <td className="text-right">{d.highRisk ? <Badge tone="critical">{d.highRisk}</Badge> : '0'}</td>
                  <td className="text-right">{d.upcoming}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
