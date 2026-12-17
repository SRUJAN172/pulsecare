import { Lock } from 'lucide-react';
import { api } from '../../api.js';
import { Panel, PageHeader, Stat, Spinner, ErrorNote, Empty, useLoad } from '../../components/ui.jsx';
import { DeptBars } from '../../components/charts.jsx';
import AlertCard from '../../components/AlertCard.jsx';

export default function HospitalHome() {
  const { data, loading, error, reload } = useLoad(() => api.get('/hospital/dashboard').then((r) => r.data), [], { poll: 30000 });
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  const { hospital, totals, departments, alerts } = data;
  return (
    <div className="rise">
      <PageHeader title={hospital?.hospitalName} lead={hospital?.address} />
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
        <Panel><Stat label="Patients enrolled" value={totals.patients} /></Panel>
        <Panel><Stat label="Doctors" value={totals.doctors} /></Panel>
        <Panel><Stat label="Facility adherence" value={totals.avgAdherence} suffix="%" hint="14-day average" /></Panel>
        <Panel><Stat label="High-risk patients" value={totals.highRisk} tone={totals.highRisk ? 'critical' : undefined} /></Panel>
        <Panel><Stat label="New escalations" value={totals.openAlerts} tone={totals.openAlerts ? 'critical' : undefined} /></Panel>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_1.1fr]">
        <Panel title="Adherence by department" subtitle="Orange bars are below 75%.">
          <DeptBars data={departments.filter((d) => d.adherence != null)} />
          <ul className="mt-4 divide-y divide-line text-sm">
            {departments.map((d) => <li key={d.department} className="py-2 flex justify-between"><span className="font-semibold">{d.department}</span><span className="text-muted">{d.patients} patients, {d.highRisk} high risk</span></li>)}
          </ul>
        </Panel>
        <section>
          <h2 className="font-bold mb-1">Escalation queue</h2>
          <p className="text-sm text-muted mb-3 flex gap-1.5 items-center"><Lock className="size-3.5" />Clinical briefs stay with the treating doctor. Administrators see who, when and status.</p>
          {!alerts.length && <Panel><Empty title="No active escalations" /></Panel>}
          <div className="space-y-3">{alerts.map((a) => <AlertCard key={a._id} alert={a} base="/hospital" onChange={reload} showSummary={false} />)}</div>
        </section>
      </div>
    </div>
  );
}
