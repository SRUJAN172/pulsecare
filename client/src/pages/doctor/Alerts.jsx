import { useState } from 'react';
import { api } from '../../api.js';
import { PageHeader, Spinner, Empty, Panel, Tabs, useLoad } from '../../components/ui.jsx';
import AlertCard from '../../components/AlertCard.jsx';

export default function DoctorAlerts() {
  const { data, loading, reload } = useLoad(() => api.get('/doctor/alerts').then((r) => r.data.items), [], { poll: 20000 });
  const [tab, setTab] = useState('active');
  if (loading && !data) return <Spinner />;
  const items = data.filter((a) => (tab === 'active' ? a.status !== 'resolved' : a.status === 'resolved'));
  return (
    <div className="rise max-w-4xl">
      <PageHeader title="Care alerts" lead="Raised only after 3 missed doses in 72 hours, or a high risk score, and only for patients who share adherence with you. Repeat misses update the same alert." />
      <Tabs tabs={[{ id: 'active', label: 'Active' }, { id: 'resolved', label: 'Resolved' }]} value={tab} onChange={setTab} />
      {!items.length && <Panel><Empty title={tab === 'active' ? 'No active alerts' : 'Nothing resolved yet'} /></Panel>}
      <div className="space-y-3">{items.map((a) => <AlertCard key={a._id} alert={a} onChange={reload} />)}</div>
    </div>
  );
}
