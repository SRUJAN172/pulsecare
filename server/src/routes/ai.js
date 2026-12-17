import { Router } from 'express';
import { ChatMessage, Medication, PatientProfile } from '../models/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncH, HttpError } from '../utils/http.js';
import { aiStatus, generatePatientMessage, simplifyInstructions } from '../services/ai/aiService.js';
import { handleChat } from '../services/chatService.js';
import { timeOfDay } from '../utils/time.js';

const r = Router();
r.use(requireAuth);

r.get('/status', (req, res) => res.json(aiStatus()));

r.get('/chat', requireRole('patient'), asyncH(async (req, res) => {
  res.json({ items: await ChatMessage.find({ patientId: req.user._id }).sort({ createdAt: 1 }).limit(100).lean() });
}));

r.post('/chat', requireRole('patient'), asyncH(async (req, res) => {
  const message = String(req.body?.message || '').trim().slice(0, 1000);
  if (!message) throw new HttpError(400, 'Type a question first.');
  res.json(await handleChat(req.user._id, message, 'app'));
}));

r.delete('/chat', requireRole('patient'), asyncH(async (req, res) => {
  await ChatMessage.deleteMany({ patientId: req.user._id });
  res.json({ ok: true });
}));

// Multilingual studio: preview a reminder in any language/tone without sending it.
r.post('/reminder-preview', requireRole('patient'), asyncH(async (req, res) => {
  const { medicationId, language = 'en', tone = 'gentle', vulnerable = false } = req.body || {};
  const med = await Medication.findOne({ _id: medicationId, patientId: req.user._id }).lean();
  if (!med) throw new HttpError(404, 'Choose one of your medicines.');
  const profile = await PatientProfile.findOne({ userId: req.user._id }).lean();
  const slotTime = med.scheduledTimes[0] || '08:00';
  const msg = await generatePatientMessage({
    kind: 'reminder', user: req.user, profile: { ...profile, preferredLanguage: language }, med, slotTime, tone, vulnerable, timeOfDay: timeOfDay(slotTime),
  });
  res.json(msg);
}));

r.post('/simplify', asyncH(async (req, res) => {
  const { text, language = 'en' } = req.body || {};
  if (!text?.trim()) throw new HttpError(400, 'Type the instruction to simplify.');
  res.json(await simplifyInstructions({ text, language, patientId: req.user.role === 'patient' ? req.user._id : undefined, names: { PATIENT: req.user.role === 'patient' ? req.user.name : undefined } }));
}));

export default r;
