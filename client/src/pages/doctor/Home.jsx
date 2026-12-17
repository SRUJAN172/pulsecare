import { Link } from "react-router-dom";
import { CalendarClock, ClipboardCheck } from "lucide-react";
import { api } from "../../api.js";
import {
  Panel,
  PageHeader,
  Stat,
  Spinner,
  ErrorNote,
  Empty,
  RiskBadge,
  Badge,
  useLoad,
} from "../../components/ui.jsx";
import { Sparkline } from "../../components/charts.jsx";
import AlertCard from "../../components/AlertCard.jsx";
import { dateTimeOf, LANG } from "../../format.js";

export default function DoctorHome() {
  const { data, loading, error, reload } = useLoad(
    () => api.get("/doctor/dashboard").then((r) => r.data),
    [],
    { poll: 20000 },
  );
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  const { cohort, attention, patients, alerts, appointments, doctor } = data;
  return (
    <div className="rise">
      <PageHeader
        title={doctor.name}
        lead={`${doctor.profile?.specialization || ""}. What happened between visits, sorted by who needs you first.`}
      />
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
        <Panel>
          <Stat label="Patients" value={cohort.patients} />
        </Panel>
        <Panel>
          <Stat
            label="Avg adherence"
            value={cohort.avgAdherence}
            suffix="%"
            hint="last 14 days"
          />
        </Panel>
        <Panel>
          <Stat
            label="High risk"
            value={cohort.highRisk}
            tone={cohort.highRisk ? "critical" : undefined}
          />
        </Panel>
        <Panel>
          <Stat
            label="New alerts"
            value={cohort.openAlerts}
            tone={cohort.openAlerts ? "critical" : undefined}
          />
        </Panel>
        <Panel>
          <Stat
            label="To verify"
            value={cohort.toVerify}
            tone={cohort.toVerify ? "amber" : undefined}
            hint="patient-added medicines"
          />
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.35fr_1fr]">
        <div className="space-y-6">
          <Panel
            title="Needs your attention"
            subtitle="Risk combines 14-day adherence, recurring weak times of day and recent misses."
          >
            {!attention.length && <Empty title="Everyone is on track" />}
            <ul className="divide-y divide-line">
              {attention.map((p) => (
                <PatientRow key={p.id} p={p} />
              ))}
            </ul>
          </Panel>
          <Panel title="All patients">
            <ul className="divide-y divide-line">
              {patients.map((p) => (
                <PatientRow key={p.id} p={p} compact />
              ))}
            </ul>
          </Panel>
        </div>
        <div className="space-y-6">
          <section>
            <h2 className="font-bold mb-3">Care alerts</h2>
            {!alerts.length && (
              <Panel>
                <Empty title="No open alerts" />
              </Panel>
            )}
            <div className="space-y-3">
              {alerts.map((a) => (
                <AlertCard key={a._id} alert={a} onChange={reload} />
              ))}
            </div>
          </section>
          <Panel title="Next 7 days">
            {!appointments.length && (
              <p className="text-sm text-muted">No visits booked.</p>
            )}
            <ul className="space-y-3">
              {appointments.map((a) => (
                <li key={a._id} className="flex gap-3">
                  <CalendarClock className="size-5 text-brand mt-0.5" />
                  <div>
                    <Link
                      to={`/doctor/patients/${a.patientId?._id}`}
                      className="font-semibold hover:underline"
                    >
                      {a.patientId?.name}
                    </Link>
                    <div className="text-sm text-muted">
                      {dateTimeOf(a.date)}, {a.purpose}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function PatientRow({ p, compact }) {
  return (
    <li>
      <Link
        to={`/doctor/patients/${p.id}`}
        className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 hover:bg-canvas -mx-2 px-2 rounded-xl"
      >
        <span className="flex-1 min-w-[180px]">
          <span className="font-bold block">{p.name}</span>
          <span className="text-sm text-muted">
            {p.age}
            {p.gender ? p.gender[0].toUpperCase() : ""},{" "}
            {p.conditions?.join(", ")}
            {compact ? "" : `, ${LANG[p.language]?.split(" ").pop()}`}
          </span>
        </span>
        {!compact && p.vulnerable.length > 0 && (
          <Badge tone="amber">Weak: {p.vulnerable.join(", ")}</Badge>
        )}
        {p.unverified > 0 && (
          <Badge tone="amber" icon={ClipboardCheck}>
            {p.unverified} to verify
          </Badge>
        )}
        {p.appointments?.level === "low" && (
          <Badge tone="amber">Misses visits ({p.appointments.missed})</Badge>
        )}
        {p.openAlerts > 0 && <Badge tone="critical">Alert</Badge>}
        <Sparkline values={p.trend} />
        <span className="w-14 text-right font-extrabold">
          {p.last14 ?? "—"}
          {p.last14 != null && "%"}
        </span>
        <RiskBadge level={p.riskLevel} score={p.riskScore} />
      </Link>
    </li>
  );
}
