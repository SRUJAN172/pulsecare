import { Router } from 'express';
import express from 'express';
import twilio from 'twilio';
import { MessageLog, PatientProfile } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncH, HttpError } from '../utils/http.js';
import { handleInbound } from '../services/channels/inbound.js';
import { channelStatus } from '../services/channels/index.js';
import { normalizePhone } from '../utils/phone.js';
import { env } from '../config/env.js';
import { isValidTwilioRequest } from '../services/channels/twilioSignature.js';

const r = Router();

const escapeXml = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));

/**
 * Twilio webhook (WhatsApp sandbox or SMS). Point "When a message comes in" to:
 *   https://<your-ngrok-domain>/api/channels/twilio/inbound
 * Set TWILIO_WEBHOOK_URL to that exact public URL when the app is behind a proxy.
 */
r.post('/twilio/inbound', express.urlencoded({ extended: false }), asyncH(async (req, res) => {
  const url = env.twilio.webhookUrl || `${req.protocol}://${req.get('host')}${req.originalUrl}`;
  const valid = isValidTwilioRequest({
    authToken: env.twilio.token,
    signature: req.get('X-Twilio-Signature'),
    url,
    params: req.body,
  });
  if (!valid) return res.status(403).type('text/plain').send('Invalid Twilio signature');

  const from = req.body.From || '';
  const channel = from.startsWith('whatsapp:') ? 'whatsapp' : 'sms';
  const { reply } = await handleInbound({ from, body: req.body.Body || '', channel, provider: 'twilio' });
  const twiml = new twilio.twiml.MessagingResponse();
  twiml.message(reply);
  res.type('text/xml').send(twiml.toString() || `<Response><Message>${escapeXml(reply)}</Message></Response>`);
}));

r.get('/status', (req, res) => res.json(channelStatus()));

async function myPhone(user) {
  if (user.role === 'patient') {
    const p = await PatientProfile.findOne({ userId: user._id }).lean();
    return normalizePhone(p?.whatsappPhone || user.phone);
  }
  return normalizePhone(user.phone);
}

// Built-in phone simulator: the signed-in user's WhatsApp thread
r.get('/simulator/thread', requireAuth, asyncH(async (req, res) => {
  const phone = await myPhone(req.user);
  if (!phone) return res.json({ phone: null, items: [] });
  const items = await MessageLog.find({ phone }).sort({ createdAt: 1 }).limit(200).lean();
  res.json({ phone, items, ...channelStatus() });
}));

r.post('/simulator/reply', requireAuth, asyncH(async (req, res) => {
  const phone = await myPhone(req.user);
  if (!phone) throw new HttpError(400, 'Add a WhatsApp number in Settings first.');
  const body = String(req.body?.body || '').trim();
  if (!body) throw new HttpError(400, 'Type a reply.');
  res.json(await handleInbound({ from: phone, body, channel: 'whatsapp', provider: 'simulator' }));
}));

export default r;
