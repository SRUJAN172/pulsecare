import { Alert, CaregiverLink, Medication, PatientProfile, User, AdherenceRecord, AIInsight } from '../models/index.js';
import { getPatientStats } from './adherenceService.js';
import { escalationSummary, generatePatientMessage } from './ai/aiService.js';
import { deliverToPatient, notify, sendMessage } from './channels/index.js';
import { timeOfDay, to12h } from '../utils/time.js';

/**
 * Graduated escalation ladder (misses counted over the last 72 hours):
 *   1 miss  -> supportive check-in to the patient
 *   2 misses -> family caregiver is alerted (if the patient linked one and allowed alerts)
 *   3+ misses or high risk -> care-team alert with an AI clinical brief (doctor + hospital), if the patient consented
 * Repeated misses update the open alert instead of flooding the doctor's queue.
 */
export async function handleMiss(reminder, now = new Date()) {
  const patientId = reminder.patientId;
  const [user, profile, med] = await Promise.all([
    User.findById(patientId).lean(),
    PatientProfile.findOne({ userId: patientId }).lean(),
    Medication.findById(reminder.medicationId).lean(),
  ]);
  if (!user || !profile) return { level: 0 };
  const stats = await getPatientStats(patientId, now);
  const missCount = stats.missesLast72h;
  const result = { missCount, level: 1, riskScore: stats.riskScore };

  // Level 1 — always: supportive check-in to the patient
  const msg = await generatePatientMessage({ kind: 'checkin', user, profile, med, slotTime: reminder.slotTime, timeOfDay: timeOfDay(reminder.slotTime), missStreak: stats.consecutiveMisses });
  await deliverToPatient({ user, profile, title: `Missed: ${med?.name}`, text: msg.text, reminderId: reminder._id, type: 'checkin' });

  // Level 2 — caregiver
  if (missCount >= 2) {
    result.level = 2;
    const links = await CaregiverLink.find({ patientId, status: 'active', 'permissions.receiveAlerts': true }).populate('caregiverId').lean();
    if (links.length) {
      let alert = await Alert.findOne({ patientId, level: 2, status: { $in: ['open', 'reviewed'] } });
      const reason = `${missCount} doses missed in 72 hours`;
      if (alert) Object.assign(alert, { missCount, reason, riskScore: stats.riskScore });
      else alert = new Alert({ patientId, doctorId: profile.doctorId, hospitalId: profile.hospitalId, level: 2, severity: 'medium', reason, missCount, riskScore: stats.riskScore });
      alert.medicationIds = [...new Set([...(alert.medicationIds || []).map(String), String(reminder.medicationId)])];
      await alert.save();
      for (const link of links) {
        const cg = link.caregiverId;
        const first = user.name.split(' ')[0];
        const text = `PulseCare: ${first} has missed ${missCount} doses in the last 3 days${link.permissions.viewMedications && med ? ` (latest: ${med.name} at ${to12h(reminder.slotTime)})` : ''}. A quick call might help. Open the caregiver app to send a nudge or confirm a dose.`;
        await notify(cg._id, { type: 'caregiver_alert', title: `${first} needs a check-in`, message: text, priority: 'high', metadata: { patientId, alertId: alert._id } });
        if (cg.phone) await sendMessage({ userId: cg._id, patientId, phone: cg.phone, channel: 'whatsapp', body: text });
      }
      result.caregiversAlerted = links.length;
    }
  }

  // Level 3 — care team
  if ((missCount >= 3 || stats.riskScore >= 70) && profile.consent?.shareAdherenceWithDoctor !== false) {
    result.level = 3;
    const recent = await AdherenceRecord.find({ patientId, status: 'missed', scheduledFor: { $gte: new Date(now - 72 * 3600000) } })
      .populate('medicationId', 'name').sort({ scheduledFor: -1 }).lean();
    const recentMisses = recent.map((r) => ({ med: r.medicationId?.name || 'medicine', slot: r.slotTime }));
    const meds = await Medication.find({ patientId, status: 'active' }).lean();
    let alert = await Alert.findOne({ patientId, level: 3, status: { $in: ['open', 'reviewed'] } });
    const summary = await escalationSummary({ user, stats, meds, missCount, recentMisses });
    const severity = missCount >= 5 || stats.riskScore >= 80 ? 'critical' : 'high';
    const reason = `${missCount} missed doses in 72 hours (risk ${stats.riskScore}/100)`;
    const isNew = !alert;
    if (alert) Object.assign(alert, { missCount, reason, severity, riskScore: stats.riskScore, aiSummary: summary.text, aiGenerated: summary.aiGenerated });
    else alert = new Alert({ patientId, doctorId: profile.doctorId, hospitalId: profile.hospitalId, level: 3, severity, reason, missCount, riskScore: stats.riskScore, aiSummary: summary.text, aiGenerated: summary.aiGenerated });
    alert.medicationIds = [...new Set([...(alert.medicationIds || []).map(String), String(reminder.medicationId)])];
    await alert.save();
    await AIInsight.create({ patientId, type: 'escalation_summary', content: summary.text, aiGenerated: summary.aiGenerated, data: { missCount, riskScore: stats.riskScore } });
    if (isNew) {
      if (profile.doctorId) await notify(profile.doctorId, { type: 'care_alert', title: `Care alert: ${user.name}`, message: reason, priority: 'high', metadata: { patientId, alertId: alert._id } });
      if (profile.hospitalId) await notify(profile.hospitalId, { type: 'care_alert', title: `Escalation: ${user.name}`, message: reason, priority: 'high', metadata: { patientId, alertId: alert._id } });
    }
    result.alertId = alert._id;
  }
  return result;
}
