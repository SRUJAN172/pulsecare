import twilio from 'twilio';
import { env, twilioEnabled } from '../../config/env.js';
import { MessageLog, Notification } from '../../models/index.js';
import { normalizePhone } from '../../utils/phone.js';

let client = null;
const getClient = () => (client ||= twilio(env.twilio.sid, env.twilio.token));

export const channelStatus = () => ({
  provider: twilioEnabled() ? 'twilio' : 'simulator',
  whatsappFrom: twilioEnabled() ? env.twilio.whatsappFrom : null,
  smsEnabled: twilioEnabled() && !!env.twilio.smsFrom,
});

export async function notify(recipientId, { type = 'info', title, message, priority = 'normal', metadata = {} }) {
  return Notification.create({ recipientId, type, title, message, priority, metadata });
}

/** Send one WhatsApp/SMS message. Uses Twilio when configured, otherwise the in-app phone simulator. */
export async function sendMessage({ userId, patientId, phone, channel = 'whatsapp', body, reminderId }) {
  const to = normalizePhone(phone);
  if (!to) return null;
  const log = { userId, patientId, direction: 'outbound', channel, phone: to, body, reminderId, provider: 'simulator', status: 'delivered' };
  if (twilioEnabled() && (channel === 'whatsapp' ? env.twilio.whatsappFrom : env.twilio.smsFrom)) {
    try {
      const msg = await getClient().messages.create({
        from: channel === 'whatsapp' ? `whatsapp:${normalizePhone(env.twilio.whatsappFrom)}` : env.twilio.smsFrom,
        to: channel === 'whatsapp' ? `whatsapp:${to}` : to,
        body,
      });
      Object.assign(log, { provider: 'twilio', status: msg.status, providerSid: msg.sid });
    } catch (err) {
      console.warn(`[channels] Twilio ${channel} send failed: ${err.message}`);
      Object.assign(log, { provider: 'twilio', status: 'failed', error: err.message.slice(0, 300) });
    }
  }
  return MessageLog.create(log);
}

/** Fan a message out to every channel the patient switched on (in-app is always on). */
export async function deliverToPatient({ user, profile, title, text, reminderId, type = 'reminder', priority = 'normal' }) {
  const used = ['in_app'];
  await notify(user._id, { type, title, message: text, priority, metadata: { reminderId } });
  const phone = profile.whatsappPhone || user.phone;
  if (profile.channels?.whatsapp && phone) {
    await sendMessage({ userId: user._id, patientId: user._id, phone, channel: 'whatsapp', body: text, reminderId });
    used.push('whatsapp');
  }
  if (profile.channels?.sms && phone) {
    await sendMessage({ userId: user._id, patientId: user._id, phone, channel: 'sms', body: text, reminderId });
    used.push('sms');
  }
  return used;
}
