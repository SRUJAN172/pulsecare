import { Appointment, PatientProfile, User } from '../models/index.js';
import { generateAppointmentMessage } from './ai/aiService.js';
import { deliverToPatient } from './channels/index.js';
import { addMins } from '../utils/time.js';

/** Ready-made preparation rules for common tests, used when booking. */
export const PREP_PRESETS = [
  { id: 'fbs', label: 'Fasting blood sugar', type: 'lab_test', fastingHours: 10, documents: ['Doctor\'s test request slip'], instructions: 'Water is allowed. Take your morning tablets only after the sample is collected.' },
  { id: 'lipid', label: 'Lipid profile', type: 'lab_test', fastingHours: 12, documents: ['Doctor\'s test request slip'], instructions: 'Water is allowed. Avoid oily food the night before.' },
  { id: 'hba1c', label: 'HbA1c', type: 'lab_test', fastingHours: 0, documents: ['Doctor\'s test request slip'], instructions: 'No fasting needed.' },
  { id: 'thyroid', label: 'Thyroid profile (TSH)', type: 'lab_test', fastingHours: 0, documents: ['Doctor\'s test request slip'], instructions: 'Take the test before your thyroid tablet that morning.' },
  { id: 'followup', label: 'Diabetes follow-up', type: 'follow_up', fastingHours: 0, documents: ['Previous prescription', 'Sugar log or glucometer', 'Latest lab reports'], instructions: 'Bring all your current medicine strips.' },
  { id: 'consult', label: 'General consultation', type: 'consultation', fastingHours: 0, documents: ['Previous prescription', 'ID proof / ABHA card'], instructions: '' },
];

/** Appointment adherence: share of past appointments the patient actually attended. */
export async function appointmentAdherence(patientId) {
  const past = await Appointment.find({ patientId, status: { $in: ['completed', 'missed'] } }).sort({ date: -1 }).lean();
  const attended = past.filter((a) => a.status === 'completed').length;
  const missed = past.length - attended;
  const rate = past.length ? Math.round((100 * attended) / past.length) : null;
  const level = rate == null ? 'new' : rate < 70 || missed >= 2 ? 'low' : rate < 90 ? 'fair' : 'good';
  return { attended, missed, total: past.length, rate, level, lastMissed: past.find((a) => a.status === 'missed')?.date || null };
}

/** Which reminders an appointment gets. Low-adherence patients get an extra one 3 days before. */
export function reminderPlan(appt, adherenceLevel) {
  const plan = [];
  if (adherenceLevel === 'low') plan.push({ kind: 'three_days', at: addMins(appt.date, -72 * 60) });
  plan.push({ kind: 'day_before', at: addMins(appt.date, -24 * 60) });
  if (appt.preparation?.fastingHours > 0) plan.push({ kind: 'fasting_start', at: addMins(appt.date, -appt.preparation.fastingHours * 60 - 30) });
  plan.push({ kind: 'two_hours', at: addMins(appt.date, -120) });
  return plan;
}

export async function sendAppointmentReminder(appt, kind, { note = '' } = {}) {
  const [user, profile, doctor] = await Promise.all([
    User.findById(appt.patientId).lean(),
    PatientProfile.findOne({ userId: appt.patientId }).lean(),
    appt.doctorId ? User.findById(appt.doctorId).lean() : null,
  ]);
  if (!user || !profile) return null;
  const msg = await generateAppointmentMessage({ user, profile, appt, doctorName: doctor?.name, kind, note });
  const channels = await deliverToPatient({
    user, profile, text: msg.text, type: 'appointment_reminder',
    title: kind === 'fasting_start' ? 'Start fasting now' : `Reminder: ${appt.purpose || 'appointment'}`,
    priority: kind === 'doctor_extra' || kind === 'fasting_start' ? 'high' : 'normal',
  });
  await Appointment.updateOne({ _id: appt._id }, { $push: { remindersSent: { kind, channels, text: msg.text } } });
  return { ...msg, channels };
}

/** Runs every minute with the medication engine. */
export async function tickAppointments(now = new Date()) {
  try {
    const upcoming = await Appointment.find({ status: 'scheduled', date: { $gt: now, $lte: addMins(now, 4 * 1440) } });
    for (const appt of upcoming) {
      const { level } = await appointmentAdherence(appt.patientId);
      const sent = new Set(appt.remindersSent.map((r) => r.kind));
      // Send only the latest due reminder, so a late booking doesn't get three messages at once
      const due = reminderPlan(appt, level).filter((p) => p.at <= now && !sent.has(p.kind));
      if (due.length) {
        const latest = due[due.length - 1];
        await sendAppointmentReminder(appt, latest.kind);
        const skipped = due.slice(0, -1).map((p) => ({ kind: p.kind, channels: [], text: '(skipped: superseded by a later reminder)' }));
        if (skipped.length) await Appointment.updateOne({ _id: appt._id }, { $push: { remindersSent: { $each: skipped } } });
      }
    }
    // Not marked by the doctor within 24 h of the slot -> no-show
    await Appointment.updateMany({ status: 'scheduled', date: { $lt: addMins(now, -24 * 60) } }, { status: 'missed' });
  } catch (err) {
    console.error('[appointments] tick failed:', err);
  }
}

/** Free 30-minute slots 09:00–16:30 for a doctor on a day. */
export async function freeSlots(doctorId, day) {
  const start = new Date(`${day}T00:00:00`);
  const end = new Date(start.getTime() + 86400000);
  const taken = await Appointment.find({ doctorId, status: 'scheduled', date: { $gte: start, $lt: end } }).select('date').lean();
  const busy = new Set(taken.map((a) => new Date(a.date).getHours() * 60 + new Date(a.date).getMinutes()));
  const slots = [];
  for (let m = 9 * 60; m <= 16 * 60 + 30; m += 30) {
    const d = new Date(start.getTime() + m * 60000);
    if (!busy.has(m) && d > new Date()) slots.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }
  return slots;
}