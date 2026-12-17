import { ChatMessage, Medication, PatientProfile, Reminder, Appointment, User, CaregiverLink } from '../models/index.js';
import { getPatientStats, daysOfStock } from './adherenceService.js';
import { chatReply } from './ai/aiService.js';
import { adherenceNarrativeFallback } from './ai/fallback.js';
import { dateStr } from '../utils/time.js';

const MEAL_TEXT = { before_food: 'take before food', with_food: 'take with food', after_food: 'take after food', any: 'with or without food' };

export async function buildChatContext(userId) {
  const [profile, meds, today, stats, appt] = await Promise.all([
    PatientProfile.findOne({ userId }).lean(),
    Medication.find({ patientId: userId, status: 'active' }).lean(),
    Reminder.find({ patientId: userId, doseDate: dateStr() }).populate('medicationId').sort({ scheduledFor: 1 }).lean(),
    getPatientStats(userId),
    Appointment.findOne({ patientId: userId, status: 'scheduled', date: { $gte: new Date() } }).sort({ date: 1 }).lean(),
  ]);
  const doctor = profile?.doctorId ? await User.findById(profile.doctorId).lean() : null;
  const link = await CaregiverLink.findOne({ patientId: userId, status: 'active' }).populate('caregiverId').lean();
  const weakest = stats.windows.byTimeOfDay.filter((w) => w.vulnerable).map((w) => w.slot).join(', ');
  return {
    profile,
    doctorName: doctor?.name,
    caregiverName: link?.caregiverId?.name,
    today: today.filter((r) => r.medicationId).map((r) => ({
      time: r.slotTime, name: r.medicationId.name, dosage: r.medicationId.dosage, status: r.status === 'sent' ? 'due now' : r.status,
      meal: MEAL_TEXT[r.medicationId.mealRelation] ? `Remember to ${MEAL_TEXT[r.medicationId.mealRelation]}.` : '',
    })),
    meds: meds.map((m) => ({
      name: m.name, dosage: m.dosage, mealText: MEAL_TEXT[m.mealRelation], instruction: m.simplifiedInstructions || m.instructions || 'as prescribed', daysLeft: daysOfStock(m),
    })),
    adherence14: stats.last14,
    weakest,
    narrative: adherenceNarrativeFallback(stats),
    nextAppointment: appt ? new Date(appt.date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) + (appt.purpose ? ` (${appt.purpose})` : '') : null,
  };
}

export async function handleChat(userId, message, channel = 'app') {
  const user = await User.findById(userId).lean();
  const ctx = await buildChatContext(userId);
  const history = await ChatMessage.find({ patientId: userId }).sort({ createdAt: -1 }).limit(10).lean();
  await ChatMessage.create({ patientId: userId, role: 'user', content: message, channel });
  const reply = await chatReply({ user, profile: ctx.profile, message, history: history.reverse(), ctx });
  const saved = await ChatMessage.create({ patientId: userId, role: 'assistant', content: reply.text, channel, aiGenerated: reply.aiGenerated, safetyFlag: reply.safetyFlag });
  return saved;
}
