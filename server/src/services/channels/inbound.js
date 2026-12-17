import { MessageLog, PatientProfile, User, Reminder, Medication, Appointment } from '../../models/index.js';
import { normalizePhone } from '../../utils/phone.js';
import { respond, snooze } from '../reminderEngine.js';
import { responseTemplate, appointmentConfirmedTemplate } from '../ai/templates.js';
import { handleChat } from '../chatService.js';

const INTENTS = {
  taken: ['1', 'taken', 'done', 'yes', 'y', 'ok', 'haan', 'ha', 'han', 'हाँ', 'हां', 'ले ली', 'ले लिया', 'అవును', 'వేసుకున్నా', 'వేసుకున్నాను'],
  skipped: ['2', 'skip', 'no', 'n', 'nahi', 'नहीं', 'छोड़ें', 'వద్దు', 'లేదు'],
  snooze: ['3', 'later', 'snooze', 'remind later', 'baad me', 'बाद में', 'తర్వాత'],
};

export function parseIntent(body = '') {
  const t = body.trim().toLowerCase().replace(/[.!]+$/, '');
  for (const [intent, words] of Object.entries(INTENTS)) if (words.includes(t)) return intent;
  return null;
}

async function findPatientByPhone(phone) {
  const profile = await PatientProfile.findOne({ whatsappPhone: phone }).lean();
  if (profile) return { userId: profile.userId, profile };
  const user = await User.findOne({ phone, role: 'patient' }).lean();
  if (!user) return null;
  return { userId: user._id, profile: await PatientProfile.findOne({ userId: user._id }).lean() };
}

/**
 * Handles a reply from WhatsApp/SMS (Twilio webhook or the simulator).
 * "1/2/3" (or yes/no/later in English, Hindi, Telugu) answer the latest reminder;
 * anything else is a question for the patient assistant.
 */
export async function handleInbound({ from, body, channel = 'whatsapp', provider = 'simulator' }) {
  const phone = normalizePhone(from);
  const who = await findPatientByPhone(phone);
  const anyUser = who ? null : await User.findOne({ phone }).lean();
  await MessageLog.create({ userId: who?.userId || anyUser?._id, patientId: who?.userId, direction: 'inbound', channel, phone, body, provider, status: 'received' });

  let reply;
  if (!who) {
    reply = anyUser?.role === 'caregiver'
      ? 'Thanks! Open the PulseCare caregiver app to confirm doses or send a nudge.'
      : 'This number is not linked to a PulseCare patient. Ask your clinic to add it to your profile.';
  } else {
    const lang = who.profile?.preferredLanguage || 'en';
    const user = await User.findById(who.userId).lean();
    const first = user.name.split(' ')[0];
    const intent = parseIntent(body);
    if (intent) {
      const pending = await Reminder.findOne({ patientId: who.userId, status: 'sent' }).sort({ sentAt: -1 });
      // No dose waiting? A "1" may be confirming an appointment we just reminded them about.
      const apptToConfirm = !pending && intent === 'taken'
        ? await Appointment.findOne({ patientId: who.userId, status: 'scheduled', confirmedAt: null, date: { $gt: new Date() }, 'remindersSent.0': { $exists: true } }).sort({ date: 1 })
        : null;
      if (apptToConfirm) {
        apptToConfirm.confirmedAt = new Date();
        await apptToConfirm.save();
        const d = new Date(apptToConfirm.date);
        reply = appointmentConfirmedTemplate(lang, d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })).replace('[PATIENT]', first);
      } else if (!pending) {
        reply = responseTemplate('nothingPending', { lang });
      } else {
        const med = await Medication.findById(pending.medicationId).lean();
        if (intent === 'snooze') {
          await snooze(pending._id, 15);
          reply = responseTemplate('snoozed', { lang });
        } else {
          await respond(pending._id, intent, { source: channel, skipReason: intent === 'skipped' ? 'Skipped via WhatsApp' : undefined });
          reply = responseTemplate(intent, { lang, med: med?.name }).replace('[PATIENT]', first);
        }
      }
    } else {
      const answer = await handleChat(who.userId, body, channel);
      reply = answer.content;
    }
  }
  await MessageLog.create({ userId: who?.userId || anyUser?._id, patientId: who?.userId, direction: 'outbound', channel, phone, body: reply, provider, status: 'delivered' });
  return { reply };
}
