import { PatientProfile, User, VitalLog, AdherenceRecord, StrategyStat, Medication, AIInsight, Appointment } from '../models/index.js';
import { appointmentAdherence } from './appointmentService.js';
import { getPatientStats, perMedicationStats } from './adherenceService.js';
import { summariseArms } from './adaptive/bandit.js';
import { previsitSummary } from './ai/aiService.js';
import { dateStr, daysAgo, to12h } from '../utils/time.js';

/** Adherence vs vitals: fasting sugar on mornings after a day with a missed dose vs other mornings. */
export async function vitalsCorrelation(patientId, days = 14) {
  const [vitals, recs] = await Promise.all([
    VitalLog.find({ patientId, takenAt: { $gte: daysAgo(days) } }).sort({ takenAt: 1 }).lean(),
    AdherenceRecord.find({ patientId, scheduledFor: { $gte: daysAgo(days + 1) } }).lean(),
  ]);
  const missedDays = new Set(recs.filter((r) => r.status === 'missed').map((r) => dateStr(new Date(r.scheduledFor))));
  const sugar = vitals.filter((v) => v.type === 'blood_sugar' && v.context === 'fasting');
  const after = [];
  const normal = [];
  const series = sugar.map((v) => {
    const prev = dateStr(daysAgo(1, new Date(v.takenAt)));
    const afterMiss = missedDays.has(prev);
    (afterMiss ? after : normal).push(v.value);
    return { date: dateStr(new Date(v.takenAt)), value: v.value, afterMiss };
  });
  const avg = (a) => (a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : null);
  const bp = vitals.filter((v) => v.type === 'blood_pressure').map((v) => ({ date: dateStr(new Date(v.takenAt)), systolic: v.value, diastolic: v.value2 }));
  const note = after.length && normal.length
    ? `Fasting sugar averaged ${avg(after)} mg/dL on mornings after a missed dose vs ${avg(normal)} mg/dL otherwise (${after.length} vs ${normal.length} readings).`
    : sugar.length ? `${sugar.length} fasting sugar readings logged, average ${avg(sugar.map((s) => s.value))} mg/dL.` : '';
  return { series, bp, avgAfterMiss: avg(after), avgNormal: avg(normal), note };
}

export async function learnedStrategies(patientId) {
  const [stats, meds] = await Promise.all([StrategyStat.find({ patientId }).lean(), Medication.find({ patientId }).lean()]);
  const medName = Object.fromEntries(meds.map((m) => [String(m._id), m.name]));
  return stats
    .map((s) => {
      const arms = summariseArms(s);
      const pulls = s.arms.reduce((t, a) => t + a.pulls, 0);
      return { medicationId: s.medicationId, medication: medName[String(s.medicationId)] || 'Medicine', slotTime: s.slotTime, slot: to12h(s.slotTime), pulls, arms, best: pulls >= 3 ? arms[0].label : 'still exploring' };
    })
    .filter((s) => s.medication)
    .sort((a, b) => a.slotTime.localeCompare(b.slotTime));
}

/** Visit record for the brief: attended vs missed, which ones were missed, and the next booking. */
export async function appointmentSummary(patientId) {
  const fmt = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const [adherence, missed, next] = await Promise.all([
    appointmentAdherence(patientId),
    Appointment.find({ patientId, status: 'missed' }).sort({ date: -1 }).limit(3).lean(),
    Appointment.findOne({ patientId, status: 'scheduled', date: { $gt: new Date() } }).sort({ date: 1 }).lean(),
  ]);
  return {
    ...adherence,
    recentMissed: missed.map((a) => `${a.purpose || 'visit'} (${fmt(a.date)})`),
    next: next ? {
      purpose: next.purpose,
      when: new Date(next.date).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }),
      confirmed: !!next.confirmedAt,
      remindersSent: (next.remindersSent || []).filter((r) => r.channels?.length).length,
      fastingHours: next.preparation?.fastingHours || 0,
    } : null,
  };
}

export async function buildPrevisit(patientId) {
  const [user, profile, stats, perMedication] = await Promise.all([
    User.findById(patientId).lean(),
    PatientProfile.findOne({ userId: patientId }).lean(),
    getPatientStats(patientId),
    perMedicationStats(patientId),
  ]);
  const skips = await AdherenceRecord.find({ patientId, status: 'skipped', skipReason: { $nin: [null, ''] }, scheduledFor: { $gte: daysAgo(30) } }).lean();
  const counts = {};
  for (const s of skips) counts[s.skipReason] = (counts[s.skipReason] || 0) + 1;
  const skipReasons = Object.entries(counts).map(([r, n]) => `${r} (${n}x)`);
  const vitals = profile.consent?.shareVitalsWithDoctor !== false ? await vitalsCorrelation(patientId) : null;
  const strategies = await learnedStrategies(patientId);
  // Only report what the engine learned for slots that are actually a problem
  const weakSlots = new Set(stats.windows.bySlot.filter((w) => w.vulnerable).map((w) => `${w.medicationId}|${w.slotTime}`));
    const appointments = await appointmentSummary(patientId);
  const data = { stats, perMedication, skipReasons, vitals, appointments, learnedStrategies: strategies.filter((s) => s.pulls >= 3 && weakSlots.has(`${s.medicationId}|${s.slotTime}`)) };
  const summary = await previsitSummary({ user, data });
  const insight = await AIInsight.create({
    patientId, type: 'previsit_summary', content: summary.text, aiGenerated: summary.aiGenerated,
    data: { last14: stats.last14, riskScore: stats.riskScore, perMedication, skipReasons, vitalsNote: vitals?.note, appointments },
  });
  return insight;
}
