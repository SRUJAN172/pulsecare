import { Router } from 'express';
import { CaregiverLink, PatientProfile, Reminder, Alert, User } from '../models/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncH, HttpError } from '../utils/http.js';
import { getPatientStats } from '../services/adherenceService.js';
import { respond } from '../services/reminderEngine.js';
import { deliverToPatient, notify } from '../services/channels/index.js';
import { caregiverNudgeTemplate } from '../services/ai/templates.js';
import { dateStr } from '../utils/time.js';

const r = Router();
r.use(requireAuth, requireRole('caregiver'));

async function linkFor(req, patientId) {
  const link = await CaregiverLink.findOne({ caregiverId: req.user._id, patientId, status: 'active' }).lean();
  if (!link) throw new HttpError(403, 'You are not in this patient\'s care circle.');
  return link;
}

r.get('/dashboard', asyncH(async (req, res) => {
  const links = await CaregiverLink.find({ caregiverId: req.user._id, status: 'active' }).populate('patientId', 'name').lean();
  const people = [];
  for (const l of links.filter((x) => x.patientId)) {
    const pid = l.patientId._id;
    const [profile, stats, today, alerts] = await Promise.all([
      PatientProfile.findOne({ userId: pid }).select('age preferredLanguage').lean(),
      getPatientStats(pid),
      Reminder.find({ patientId: pid, doseDate: dateStr() }).populate('medicationId', 'name dosage').sort({ scheduledFor: 1 }).lean(),
      Alert.find({ patientId: pid, level: { $gte: 2 }, status: { $in: ['open', 'reviewed'] } }).sort({ updatedAt: -1 }).lean(),
    ]);
    people.push({
      id: pid, name: l.patientId.name, relation: l.relation, permissions: l.permissions, age: profile?.age,
      last7: stats.last7, last14: stats.last14, missesLast72h: stats.missesLast72h, streakDays: stats.streakDays,
      dailyCurve: stats.dailyCurve,
      today: today.filter((t) => t.medicationId).map((t, i) => ({
        id: t._id, slotTime: t.slotTime, status: t.status, respondedAt: t.respondedAt, responseSource: t.responseSource,
        label: l.permissions.viewMedications ? `${t.medicationId.name} ${t.medicationId.dosage}` : `Dose ${i + 1}`,
      })),
      alerts: alerts.map((a) => ({ id: a._id, level: a.level, reason: a.reason, status: a.status, updatedAt: a.updatedAt, missCount: a.missCount })),
    });
  }
  res.json({ caregiver: { name: req.user.name, phone: req.user.phone }, people });
}));

r.post('/patients/:id/nudge', asyncH(async (req, res) => {
  await linkFor(req, req.params.id);
  const [user, profile] = await Promise.all([User.findById(req.params.id).lean(), PatientProfile.findOne({ userId: req.params.id }).lean()]);
  const custom = (req.body?.message || '').trim().slice(0, 300);
  const text = custom || caregiverNudgeTemplate(profile.preferredLanguage)
    .replace('[PATIENT]', user.name.split(' ')[0])
    .replace('[CAREGIVER]', req.user.name.split(' ')[0]);
  const channels = await deliverToPatient({ user, profile, title: `A nudge from ${req.user.name.split(' ')[0]}`, text, type: 'caregiver_nudge' });
  res.json({ ok: true, text, channels });
}));

r.post('/reminders/:id/confirm', asyncH(async (req, res) => {
  const rem = await Reminder.findById(req.params.id);
  if (!rem) throw new HttpError(404, 'Dose not found.');
  const link = await linkFor(req, rem.patientId);
  if (!link.permissions.confirmDoses) throw new HttpError(403, 'The patient has not allowed you to confirm doses.');
  if (['missed', 'expired'].includes(rem.status)) { rem.status = 'sent'; await rem.save(); }
  await respond(rem._id, 'taken', { source: 'caregiver' });
  await notify(rem.patientId, { type: 'caregiver_confirm', title: 'Dose confirmed', message: `${req.user.name.split(' ')[0]} confirmed a dose for you.` });
  res.json({ ok: true });
}));

r.patch('/alerts/:id', asyncH(async (req, res) => {
  const alert = await Alert.findById(req.params.id);
  if (!alert) throw new HttpError(404, 'Alert not found.');
  await linkFor(req, alert.patientId);
  if (alert.level === 2 && req.body.status) alert.status = req.body.status;
  if (req.body.note) alert.notes.push({ by: req.user.name, role: 'caregiver', text: req.body.note });
  await alert.save();
  res.json(alert);
}));

export default r;
