import { Router } from 'express';
import {
  User, PatientProfile, DoctorProfile, Medication, Alert, Appointment, HealthcareTask, AIInsight, Reminder,
} from '../models/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncH, HttpError } from '../utils/http.js';
import { getPatientStats, perMedicationStats, daysOfStock } from '../services/adherenceService.js';
import { buildPrevisit, vitalsCorrelation, learnedStrategies } from '../services/previsitService.js';
import { simplifyInstructions } from '../services/ai/aiService.js';
import { planDay } from '../services/reminderEngine.js';
import { notify } from '../services/channels/index.js';
import { dateStr } from '../utils/time.js';
import { appointmentAdherence, sendAppointmentReminder, PREP_PRESETS } from '../services/appointmentService.js';

const r = Router();
r.use(requireAuth, requireRole('doctor'));

async function myPatient(req) {
  const profile = await PatientProfile.findOne({ userId: req.params.id, doctorId: req.user._id }).lean();
  if (!profile) throw new HttpError(404, 'This patient is not assigned to you.');
  return profile;
}

r.get('/dashboard', asyncH(async (req, res) => {
  const profiles = await PatientProfile.find({ doctorId: req.user._id }).populate('userId', 'name email phone').lean();
  const patients = [];
  for (const p of profiles.filter((x) => x.userId)) {
    const s = p.consent?.shareAdherenceWithDoctor === false ? null : await getPatientStats(p.userId._id);
    const [alerts, unverified] = await Promise.all([
      Alert.countDocuments({ patientId: p.userId._id, level: 3, status: { $in: ['open', 'reviewed'] } }),
      Medication.countDocuments({ patientId: p.userId._id, verifiedByDoctor: false, status: 'active' }),
    ]);
    patients.push({
      id: p.userId._id, name: p.userId.name, age: p.age, gender: p.gender, conditions: p.conditions, department: p.department,
      language: p.preferredLanguage, sharing: !!s, last14: s?.last14 ?? null, last7: s?.last7 ?? null, riskScore: s?.riskScore ?? null,
      riskLevel: s?.riskLevel ?? 'not shared', vulnerable: s ? s.windows.byTimeOfDay.filter((w) => w.vulnerable).map((w) => w.slot) : [],
            openAlerts: alerts, unverified, trend: s?.dailyCurve.map((d) => d.rate) || [], appointments: await appointmentAdherence(p.userId._id),
    });
  }
  const shared = patients.filter((p) => p.last14 != null);
  const alerts = await Alert.find({ doctorId: req.user._id, level: 3, status: { $in: ['open', 'reviewed', 'contacted'] } }).populate('patientId', 'name').sort({ updatedAt: -1 }).lean();
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 7 * 86400000);
  const appointments = await Appointment.find({ doctorId: req.user._id, status: 'scheduled', date: { $gte: start, $lt: end } }).populate('patientId', 'name').sort({ date: 1 }).lean();
  res.json({
    doctor: { name: req.user.name, profile: await DoctorProfile.findOne({ userId: req.user._id }).lean() },
    cohort: {
      patients: patients.length,
      avgAdherence: shared.length ? Math.round(shared.reduce((t, p) => t + p.last14, 0) / shared.length) : null,
      highRisk: patients.filter((p) => p.riskLevel === 'high').length,
      openAlerts: alerts.filter((a) => a.status === 'open').length,
      toVerify: patients.reduce((t, p) => t + p.unverified, 0),
    },
    attention: patients.filter((p) => p.openAlerts || p.unverified || (p.riskScore ?? 0) >= 30 || (p.last14 ?? 100) < 70).sort((a, b) => (b.riskScore ?? 0) - (a.riskScore ?? 0)),
    patients: patients.sort((a, b) => a.name.localeCompare(b.name)),
    alerts,
    appointments,
  });
}));

r.get('/patients/:id', asyncH(async (req, res) => {
  const profile = await myPatient(req);
  const user = await User.findById(req.params.id).select('name email phone').lean();
  const sharing = profile.consent?.shareAdherenceWithDoctor !== false;
  const [meds, alerts, appointments, tasks, previsit, todays] = await Promise.all([
    Medication.find({ patientId: req.params.id, status: { $ne: 'completed' } }).lean(),
    Alert.find({ patientId: req.params.id, level: 3 }).sort({ updatedAt: -1 }).limit(10).lean(),
    Appointment.find({ patientId: req.params.id }).sort({ date: -1 }).limit(6).lean(),
    HealthcareTask.find({ patientId: req.params.id }).sort({ dueDate: 1 }).lean(),
    AIInsight.findOne({ patientId: req.params.id, type: 'previsit_summary' }).sort({ createdAt: -1 }).lean(),
    Reminder.find({ patientId: req.params.id, doseDate: dateStr() }).populate('medicationId', 'name dosage').sort({ scheduledFor: 1 }).lean(),
  ]);
  res.json({
    user, profile, sharing,
    medications: meds.map((m) => ({ ...m, daysLeft: daysOfStock(m) })),
    stats: sharing ? await getPatientStats(req.params.id) : null,
    perMedication: sharing ? await perMedicationStats(req.params.id) : [],
    strategies: sharing ? await learnedStrategies(req.params.id) : [],
    vitals: profile.consent?.shareVitalsWithDoctor !== false ? await vitalsCorrelation(req.params.id) : null,
    today: sharing ? todays.filter((t) => t.medicationId).map((t) => ({ id: t._id, slotTime: t.slotTime, status: t.status, name: t.medicationId.name, dosage: t.medicationId.dosage })) : [],
        alerts, appointments, tasks, previsit, appointmentAdherence: await appointmentAdherence(req.params.id), presets: PREP_PRESETS,
  });
}));

r.post('/patients/:id/previsit', asyncH(async (req, res) => {
  await myPatient(req);
  res.json(await buildPrevisit(req.params.id));
}));

r.post('/patients/:id/medications', asyncH(async (req, res) => {
  const profile = await myPatient(req);
  const b = req.body || {};
  if (!b.name || !Array.isArray(b.scheduledTimes) || !b.scheduledTimes.length) throw new HttpError(400, 'Name and at least one dose time are required.');
  const med = await Medication.create({
    patientId: req.params.id, doctorId: req.user._id, name: b.name, dosage: b.dosage, frequency: b.frequency || `${b.scheduledTimes.length}x daily`,
    scheduledTimes: [...new Set(b.scheduledTimes)].sort(), mealRelation: b.mealRelation || 'any',
    allowedWindow: { beforeMins: Number(b.allowedWindow?.beforeMins ?? 30), afterMins: Number(b.allowedWindow?.afterMins ?? 60) },
    criticalTiming: !!b.criticalTiming, instructions: b.instructions || '', simplifiedInstructions: b.simplifiedInstructions || '',
    stock: { quantity: Number(b.quantity) || 30, perDose: 1 }, source: 'doctor', verifiedByDoctor: true,
  });
  await notify(req.params.id, { type: 'prescription', title: `New medicine: ${med.name}`, message: `${req.user.name} added ${med.name} ${med.dosage || ''} to your plan.` });
  await planDay(profile.userId);
  res.status(201).json(med);
}));

r.patch('/medications/:id', asyncH(async (req, res) => {
  const med = await Medication.findById(req.params.id);
  if (!med) throw new HttpError(404, 'Medicine not found.');
  const profile = await PatientProfile.findOne({ userId: med.patientId, doctorId: req.user._id });
  if (!profile) throw new HttpError(403, 'This patient is not assigned to you.');
  const b = req.body || {};
  for (const k of ['name', 'dosage', 'frequency', 'mealRelation', 'instructions', 'simplifiedInstructions', 'status', 'criticalTiming']) if (b[k] !== undefined) med[k] = b[k];
  if (b.scheduledTimes) med.scheduledTimes = [...new Set(b.scheduledTimes)].sort();
  if (b.allowedWindow) med.allowedWindow = { beforeMins: Number(b.allowedWindow.beforeMins), afterMins: Number(b.allowedWindow.afterMins) };
  if (b.verify) { med.verifiedByDoctor = true; med.doctorId = req.user._id; }
  await med.save();
  if (b.scheduledTimes || b.allowedWindow || b.status) {
    await Reminder.deleteMany({ medicationId: med._id, doseDate: dateStr(), status: 'pending' });
    await planDay(med.patientId);
  }
  res.json(med);
}));

r.post('/simplify', asyncH(async (req, res) => {
  const { text, language = 'en' } = req.body || {};
  if (!text?.trim()) throw new HttpError(400, 'Type the clinical instruction to simplify.');
  res.json(await simplifyInstructions({ text, language, names: { DOCTOR: req.user.name } }));
}));

r.get('/alerts', asyncH(async (req, res) => {
  res.json({ items: await Alert.find({ doctorId: req.user._id, level: 3 }).populate('patientId', 'name').sort({ updatedAt: -1 }).limit(50).lean() });
}));

r.patch('/alerts/:id', asyncH(async (req, res) => {
  const alert = await Alert.findOne({ _id: req.params.id, doctorId: req.user._id });
  if (!alert) throw new HttpError(404, 'Alert not found.');
  if (req.body.status) alert.status = req.body.status;
  if (req.body.note) alert.notes.push({ by: req.user.name, role: 'doctor', text: req.body.note });
  await alert.save();
  res.json(alert);
}));

r.get('/appointments', asyncH(async (req, res) => {
  const items = await Appointment.find({ doctorId: req.user._id }).populate('patientId', 'name').sort({ date: 1 }).lean();
  const profiles = await PatientProfile.find({ doctorId: req.user._id }).populate('userId', 'name').lean();
  const adherence = [];
  for (const p of profiles.filter((x) => x.userId)) {
    const a = await appointmentAdherence(p.userId._id);
    const next = items.find((i) => String(i.patientId?._id) === String(p.userId._id) && i.status === 'scheduled' && new Date(i.date) > new Date());
    adherence.push({ patientId: p.userId._id, name: p.userId.name, ...a, next: next ? { id: next._id, date: next.date, purpose: next.purpose, confirmedAt: next.confirmedAt, remindersSent: next.remindersSent?.length || 0 } : null });
  }
  adherence.sort((x, y) => (x.rate ?? 101) - (y.rate ?? 101));
  res.json({ items, adherence });
}));

// Doctor-triggered extra reminder, e.g. for patients who often miss visits
r.post('/appointments/:id/extra-reminder', asyncH(async (req, res) => {
  const appt = await Appointment.findOne({ _id: req.params.id, doctorId: req.user._id, status: 'scheduled' });
  if (!appt) throw new HttpError(404, 'Upcoming appointment not found.');
  const out = await sendAppointmentReminder(appt, 'doctor_extra', { note: String(req.body?.note || '').slice(0, 300) });
  res.json(out);
}));

r.post('/patients/:id/appointments', asyncH(async (req, res) => {
  const profile = await myPatient(req);
    const { date, purpose, notes, type = 'follow_up', preparation = {} } = req.body || {};
  if (!date) throw new HttpError(400, 'Pick a date and time.');
  const documents = Array.isArray(preparation.documents) ? preparation.documents : String(preparation.documents || '').split(',');
  const appt = await Appointment.create({
    patientId: req.params.id, doctorId: req.user._id, hospitalId: profile.hospitalId, date, purpose, notes, type, bookedBy: 'doctor',
    preparation: { fastingHours: Number(preparation.fastingHours) || 0, documents: documents.map((d) => d.trim()).filter(Boolean), instructions: preparation.instructions || '' },
  });
  await notify(req.params.id, { type: 'appointment', title: 'New appointment', message: `${purpose || 'Visit'} on ${new Date(date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` });
  res.status(201).json(appt);
}));

r.patch('/appointments/:id', asyncH(async (req, res) => {
    const allowed = {};
  if (['scheduled', 'completed', 'missed', 'cancelled'].includes(req.body.status)) allowed.status = req.body.status;
  if (req.body.notes !== undefined) allowed.notes = req.body.notes;
  const appt = await Appointment.findOneAndUpdate({ _id: req.params.id, doctorId: req.user._id }, { $set: allowed }, { new: true });
  if (!appt) throw new HttpError(404, 'Appointment not found.');
  res.json(appt);
}));

r.post('/patients/:id/tasks', asyncH(async (req, res) => {
  await myPatient(req);
  const { title, type = 'lab_test', dueDate, description, priority } = req.body || {};
  if (!title) throw new HttpError(400, 'Give the task a title.');
  const task = await HealthcareTask.create({ patientId: req.params.id, doctorId: req.user._id, title, type, dueDate, description, priority });
  await notify(req.params.id, { type: 'task', title: `New task: ${title}`, message: description || '' });
  res.status(201).json(task);
}));

export default r;
