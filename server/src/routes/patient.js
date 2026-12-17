import { Router } from 'express';
import multer from 'multer';
import {
  User, PatientProfile, Medication, Reminder, AdherenceRecord, Appointment, HealthcareTask, AIInsight,
  CaregiverLink, VitalLog, LLMAuditLog, Alert, DoctorProfile,
} from '../models/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncH, HttpError } from '../utils/http.js';
import { getPatientStats, daysOfStock } from '../services/adherenceService.js';
import { adherenceNarrative, structurePrescription, aiStatus, simplifyInstructions } from '../services/ai/aiService.js';
import { respond, planDay } from '../services/reminderEngine.js';
import { ocrImage } from '../services/ocrService.js';
import { channelStatus, notify } from '../services/channels/index.js';
import { computeSendTime, armById } from '../services/adaptive/bandit.js';
import { dateStr, daysAgo } from '../utils/time.js';
import { appointmentAdherence, freeSlots, PREP_PRESETS } from '../services/appointmentService.js';
import { normalizePhone } from '../utils/phone.js';
import { rateLimit } from '../middleware/rateLimit.js';

const r = Router();
r.use(requireAuth, requireRole('patient'));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });
const prescriptionScanLimit = rateLimit({ scope: 'prescription-scan', limit: 5, windowMs: 60000 });

const me = (req) => req.user._id;

async function todayPlan(patientId) {
  const reminders = await Reminder.find({ patientId, doseDate: dateStr() }).populate('medicationId').sort({ scheduledFor: 1 }).lean();
  const profile = await PatientProfile.findOne({ userId: patientId }).lean();
  return reminders.filter((x) => x.medicationId).map((x) => {
    const med = x.medicationId;
    const t = computeSendTime({ med, slotTime: x.slotTime, doseDate: x.doseDate, arm: armById(x.armId), routine: profile.routine });
    return {
      id: x._id, slotTime: x.slotTime, scheduledFor: x.scheduledFor, sendAt: x.sendAt, windowEnd: x.windowEnd,
      windowStart: new Date(new Date(x.scheduledFor).getTime() - (med.criticalTiming ? 0 : med.allowedWindow.beforeMins) * 60000),
      status: x.status, sentAt: x.sentAt, respondedAt: x.respondedAt, latencyMins: x.latencyMins, messageText: x.messageText,
      aiGenerated: x.aiGenerated, channels: x.channels, responseSource: x.responseSource, strategy: armById(x.armId).label, timingNote: t.note,
      medication: { id: med._id, name: med.name, dosage: med.dosage, mealRelation: med.mealRelation, verified: med.verifiedByDoctor },
    };
  });
}

r.get('/dashboard', asyncH(async (req, res) => {
  const [profile, stats, today, appointment, tasks, openAlerts] = await Promise.all([
    PatientProfile.findOne({ userId: me(req) }).populate('doctorId', 'name').lean(),
    getPatientStats(me(req)),
    todayPlan(me(req)),
    Appointment.findOne({ patientId: me(req), status: 'scheduled', date: { $gte: new Date() } }).populate('doctorId', 'name').sort({ date: 1 }).lean(),
    HealthcareTask.find({ patientId: me(req), status: 'pending' }).sort({ dueDate: 1 }).limit(5).lean(),
    Alert.countDocuments({ patientId: me(req), status: 'open', level: { $gte: 2 } }),
  ]);
  // Narrative is cached for 3 hours unless the 14-day score moved
  let insight = await AIInsight.findOne({ patientId: me(req), type: 'adherence_summary' }).sort({ createdAt: -1 }).lean();
  if (!insight || Date.now() - new Date(insight.createdAt) > 3 * 3600000 || insight.data?.last14 !== stats.last14) {
    const n = await adherenceNarrative({ user: req.user, stats });
    insight = await AIInsight.create({ patientId: me(req), type: 'adherence_summary', content: n.text, aiGenerated: n.aiGenerated, data: { last14: stats.last14 } });
  }
  res.json({ user: { name: req.user.name }, profile, stats, today, insight, appointment, tasks, openAlerts, ai: aiStatus(), channel: channelStatus() });
}));

r.post('/reminders/:id/respond', asyncH(async (req, res) => {
  const { status, skipReason } = req.body || {};
  if (!['taken', 'skipped'].includes(status)) throw new HttpError(400, 'Status must be taken or skipped.');
  const rem = await Reminder.findOne({ _id: req.params.id, patientId: me(req) });
  if (!rem) throw new HttpError(404, 'That dose was not found.');
  if (['missed', 'expired'].includes(rem.status) && status === 'taken') {
    // Late confirmation after the window: record it honestly as taken late
    rem.status = 'sent';
    await rem.save();
  }
  await respond(rem._id, status, { source: 'app', skipReason });
  res.json({ ok: true, stats: await getPatientStats(me(req)) });
}));

r.get('/medications', asyncH(async (req, res) => {
  const meds = await Medication.find({ patientId: me(req), status: { $ne: 'completed' } }).populate('doctorId', 'name').sort({ createdAt: 1 }).lean();
  res.json({ items: meds.map((m) => ({ ...m, daysLeft: daysOfStock(m) })) });
}));

r.post('/medications/:id/refill', asyncH(async (req, res) => {
  const qty = Number(req.body?.quantity) || 30;
  const med = await Medication.findOneAndUpdate({ _id: req.params.id, patientId: me(req) }, { $inc: { 'stock.quantity': qty } }, { new: true }).lean();
  if (!med) throw new HttpError(404, 'Medicine not found.');
  res.json({ ...med, daysLeft: daysOfStock(med) });
}));

r.get('/history', asyncH(async (req, res) => {
  const days = Math.min(90, Number(req.query.days) || 14);
  const items = await AdherenceRecord.find({ patientId: me(req), scheduledFor: { $gte: daysAgo(days) } }).populate('medicationId', 'name dosage').sort({ scheduledFor: -1 }).lean();
  res.json({ items });
}));

r.get('/settings', asyncH(async (req, res) => {
  res.json({ profile: await PatientProfile.findOne({ userId: me(req) }).lean(), user: { name: req.user.name, phone: req.user.phone, email: req.user.email } });
}));

r.put('/settings', asyncH(async (req, res) => {
  const allowed = ['preferredLanguage', 'reminderStyle', 'routine', 'channels', 'consent', 'whatsappPhone', 'emergencyContact'];
  const update = {};
  for (const k of allowed) if (req.body[k] !== undefined) update[k] = req.body[k];
  if (update.whatsappPhone !== undefined) update.whatsappPhone = normalizePhone(update.whatsappPhone);
  const before = await PatientProfile.findOne({ userId: me(req) }).lean();
  const profile = await PatientProfile.findOneAndUpdate({ userId: me(req) }, { $set: update }, { new: true }).lean();
  let retimed = 0;
  if (update.routine && JSON.stringify(update.routine) !== JSON.stringify(before.routine)) {
    // Re-time today's reminders that haven't gone out yet around the new routine
    const del = await Reminder.deleteMany({ patientId: me(req), doseDate: dateStr(), status: 'pending' });
    retimed = del.deletedCount;
    await planDay(me(req));
  }
  res.json({ profile, retimed });
}));

/* -------- Prescription upload: local OCR (default, private) or vision AI (opt-in) -------- */
r.post('/prescriptions/scan', prescriptionScanLimit, upload.single('image'), asyncH(async (req, res) => {
  if (!req.file || !/^image\//.test(req.file.mimetype)) throw new HttpError(400, 'Upload a photo (JPG or PNG) of the prescription or pharmacy bill.');
  const mode = req.body.mode === 'vision' ? 'vision' : 'local';
  const profile = await PatientProfile.findOne({ userId: me(req) }).populate('doctorId', 'name').lean();
  let ocrText = '';
  try {
    ocrText = await ocrImage(req.file.buffer);
  } catch (err) {
    console.warn('[ocr] local OCR failed:', err.message);
  }
  const result = await structurePrescription({
    text: ocrText,
    image: mode === 'vision' ? { buffer: req.file.buffer, mimeType: req.file.mimetype } : null,
    patientId: me(req),
    routine: profile.routine,
    names: { PATIENT: req.user.name, DOCTOR: profile.doctorId?.name },
  });
  res.json({ ...result, requestedMode: mode, ocrChars: ocrText.length });
}));

r.post('/prescriptions/confirm', asyncH(async (req, res) => {
  const items = Array.isArray(req.body?.meds) ? req.body.meds : [];
  if (!items.length) throw new HttpError(400, 'Add at least one medicine to save.');
  const profile = await PatientProfile.findOne({ userId: me(req) }).lean();
  const created = [];
  for (const m of items) {
    if (!m.name || !Array.isArray(m.scheduledTimes) || !m.scheduledTimes.length) continue;
    const simplified = m.instructions ? (await simplifyInstructions({ text: m.instructions, language: 'en', patientId: me(req), names: { PATIENT: req.user.name } })).text : '';
    created.push(await Medication.create({
      patientId: me(req), doctorId: profile.doctorId, name: m.name, dosage: m.dosage || '', frequency: m.frequency || '',
      scheduledTimes: [...new Set(m.scheduledTimes)].sort(), mealRelation: m.mealRelation || 'any', instructions: m.instructions || '',
      daysOfWeek: m.weekly ? [Number.isInteger(m.weekday) ? m.weekday : new Date().getDay()] : [],
      simplifiedInstructions: simplified, source: 'patient_upload', verifiedByDoctor: false,
      endDate: m.durationDays ? new Date(Date.now() + m.durationDays * 86400000) : undefined,
      stock: { quantity: m.weekly ? Math.ceil((m.durationDays || 56) / 7) : (m.durationDays || 30) * m.scheduledTimes.length, perDose: 1 },
    }));
  }
  if (profile.doctorId && created.length) {
    await notify(profile.doctorId, { type: 'verification', title: `${req.user.name} added ${created.length} medicine(s)`, message: 'Uploaded from a prescription — please verify timing and window.', metadata: { patientId: me(req) } });
  }
  await planDay(me(req));
  res.status(201).json({ created });
}));

/* -------- Care circle (caregivers) -------- */
r.get('/caregivers', asyncH(async (req, res) => {
  const links = await CaregiverLink.find({ patientId: me(req), status: 'active' }).populate('caregiverId', 'name email phone').lean();
  res.json({ items: links });
}));

r.post('/caregivers', asyncH(async (req, res) => {
  const { email, relation = 'Family' } = req.body || {};
  const cg = await User.findOne({ email: String(email || '').toLowerCase(), role: 'caregiver' });
  if (!cg) throw new HttpError(404, 'No caregiver account uses that email. Ask them to sign up as a caregiver first.');
  const link = await CaregiverLink.findOneAndUpdate(
    { patientId: me(req), caregiverId: cg._id },
    { $set: { status: 'active', relation } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).populate('caregiverId', 'name email phone');
  await notify(cg._id, { type: 'care_circle', title: `${req.user.name} added you to their care circle`, message: `You can now follow ${req.user.name.split(' ')[0]}'s daily doses.` });
  res.status(201).json(link);
}));

r.patch('/caregivers/:id', asyncH(async (req, res) => {
  const link = await CaregiverLink.findOne({ _id: req.params.id, patientId: me(req) });
  if (!link) throw new HttpError(404, 'Caregiver not found.');
  if (req.body.permissions) link.permissions = { ...link.permissions.toObject(), ...req.body.permissions };
  if (req.body.relation) link.relation = req.body.relation;
  await link.save();
  res.json(link);
}));

r.delete('/caregivers/:id', asyncH(async (req, res) => {
  await CaregiverLink.updateOne({ _id: req.params.id, patientId: me(req) }, { status: 'revoked' });
  res.json({ ok: true });
}));

/* -------- Vitals, appointments, tasks -------- */
r.get('/vitals', asyncH(async (req, res) => {
  res.json({ items: await VitalLog.find({ patientId: me(req) }).sort({ takenAt: -1 }).limit(60).lean() });
}));

r.post('/vitals', asyncH(async (req, res) => {
  const { type, value, value2, context } = req.body || {};
  if (!['blood_sugar', 'blood_pressure'].includes(type) || !Number(value)) throw new HttpError(400, 'Enter a valid reading.');
  res.status(201).json(await VitalLog.create({ patientId: me(req), type, value: Number(value), value2: value2 ? Number(value2) : undefined, context }));
}));

r.get('/appointments', asyncH(async (req, res) => {
  const [items, adherence, profile] = await Promise.all([
    Appointment.find({ patientId: me(req) }).populate('doctorId', 'name').sort({ date: 1 }).lean(),
    appointmentAdherence(me(req)),
    PatientProfile.findOne({ userId: me(req) }).lean(),
  ]);
  const doctors = await DoctorProfile.find({ hospitalId: profile.hospitalId }).populate('userId', 'name').lean();
  res.json({
    items, adherence, presets: PREP_PRESETS, myDoctorId: profile.doctorId,
    doctors: doctors.filter((d) => d.userId).map((d) => ({ id: d.userId._id, name: d.userId.name, department: d.department })),
  });
}));

r.get('/appointments/slots', asyncH(async (req, res) => {
  const { doctorId, date } = req.query;
  if (!doctorId || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new HttpError(400, 'Choose a doctor and a date.');
  res.json({ slots: await freeSlots(doctorId, date) });
}));

r.post('/appointments', asyncH(async (req, res) => {
  const { doctorId, date, time, presetId, purpose } = req.body || {};
  const profile = await PatientProfile.findOne({ userId: me(req) }).lean();
  const doctor = await DoctorProfile.findOne({ userId: doctorId, hospitalId: profile.hospitalId }).lean();
  if (!doctor) throw new HttpError(400, 'Choose a doctor from your hospital.');
  if (!(await freeSlots(doctorId, date)).includes(time)) throw new HttpError(409, 'That slot was just taken. Pick another time.');
  const preset = PREP_PRESETS.find((p) => p.id === presetId) || PREP_PRESETS.find((p) => p.id === 'consult');
  const appt = await Appointment.create({
    patientId: me(req), doctorId, hospitalId: profile.hospitalId, date: new Date(`${date}T${time}:00`), bookedBy: 'patient',
    type: preset.type, purpose: purpose?.trim() || preset.label,
    preparation: { fastingHours: preset.fastingHours, documents: preset.documents, instructions: preset.instructions },
  });
  await notify(doctorId, { type: 'appointment', title: `New booking: ${req.user.name}`, message: `${appt.purpose} on ${appt.date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`, metadata: { patientId: me(req) } });
  res.status(201).json(appt);
}));

r.patch('/appointments/:id', asyncH(async (req, res) => {
  const appt = await Appointment.findOne({ _id: req.params.id, patientId: me(req), status: 'scheduled' });
  if (!appt) throw new HttpError(404, 'Upcoming appointment not found.');
  if (req.body.action === 'cancel') {
    appt.status = 'cancelled';
  } else if (req.body.action === 'reschedule') {
    const { date, time } = req.body;
    if (!(await freeSlots(appt.doctorId, date)).includes(time)) throw new HttpError(409, 'That slot is not free. Pick another time.');
    appt.date = new Date(`${date}T${time}:00`);
    appt.remindersSent = [];
    appt.confirmedAt = undefined;
  } else if (req.body.action === 'confirm') {
    appt.confirmedAt = new Date();
  } else throw new HttpError(400, 'Unknown action.');
  await appt.save();
  if (appt.doctorId && req.body.action !== 'confirm') {
    await notify(appt.doctorId, { type: 'appointment', title: `${req.user.name} ${req.body.action === 'cancel' ? 'cancelled' : 'rescheduled'} a visit`, message: `${appt.purpose}: ${appt.date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` });
  }
  res.json(appt);
}));

r.get('/tasks', asyncH(async (req, res) => {
  res.json({ items: await HealthcareTask.find({ patientId: me(req) }).sort({ dueDate: 1 }).lean() });
}));

r.patch('/tasks/:id', asyncH(async (req, res) => {
  const t = await HealthcareTask.findOneAndUpdate({ _id: req.params.id, patientId: me(req) }, { status: req.body.status === 'done' ? 'done' : 'pending' }, { new: true });
  res.json(t);
}));

/* -------- Privacy inspector: exactly what the AI saw -------- */
r.get('/privacy/ai-log', asyncH(async (req, res) => {
  res.json({ items: await LLMAuditLog.find({ patientId: me(req) }).sort({ createdAt: -1 }).limit(25).lean(), ai: aiStatus() });
}));

export default r;
