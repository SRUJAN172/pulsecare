import { Router } from 'express';
import { Medication, Reminder, AdherenceRecord, User } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncH, HttpError } from '../utils/http.js';
import { tick, dispatchReminder, markMissed, planDay } from '../services/reminderEngine.js';
import { handleMiss } from '../services/escalationService.js';
import { updateArm } from '../services/adaptive/bandit.js';
import { seedDatabase, DEMO_ACCOUNTS } from '../seed/seed.js';
import { addMins, dateStr, combine, timeOfDay } from '../utils/time.js';

const r = Router();

r.get('/accounts', (req, res) => res.json({ items: DEMO_ACCOUNTS.map(({ password, ...a }) => a), password: DEMO_ACCOUNTS[0].password }));

r.post('/run-engine', requireAuth, asyncH(async (req, res) => {
  await tick(new Date());
  res.json({ ok: true });
}));

// Send a specific reminder right now (for live demos when the next dose is hours away)
r.post('/send-now/:id', requireAuth, asyncH(async (req, res) => {
  const rem = await Reminder.findById(req.params.id);
  if (!rem) throw new HttpError(404, 'Reminder not found.');
  if (req.user.role === 'patient' && String(rem.patientId) !== String(req.user._id)) throw new HttpError(403, 'Not your reminder.');
  const now = new Date();
  rem.status = 'pending';
  rem.sendAt = now;
  if (rem.windowEnd <= addMins(now, 30)) rem.windowEnd = addMins(now, 75);
  await rem.save();
  res.json(await dispatchReminder(rem, now));
}));

/**
 * Simulate a missed afternoon dose and run the real escalation ladder.
 * Click repeatedly to walk through: patient check-in -> caregiver alert -> care-team alert.
 */
r.post('/simulate-miss', requireAuth, asyncH(async (req, res) => {
  const patientId = req.user.role === 'patient' ? req.user._id : req.body.patientId;
  if (!patientId) throw new HttpError(400, 'patientId is required.');
  const meds = await Medication.find({ patientId, status: 'active' }).lean();
  const afternoon = meds.find((m) => m.scheduledTimes.some((t) => timeOfDay(t) === 'afternoon')) || meds[0];
  if (!afternoon) throw new HttpError(400, 'This patient has no active medicines.');
  const slot = afternoon.scheduledTimes.find((t) => timeOfDay(t) === 'afternoon') || afternoon.scheduledTimes[0];
  const now = new Date();
  const live = await Reminder.findOne({ medicationId: afternoon._id, doseDate: dateStr(now), slotTime: slot, status: { $in: ['pending', 'sent'] }, scheduledFor: { $lte: now } });
  let result;
  if (live) {
    result = await markMissed(live, now);
  } else {
    // Today's real dose is already settled, so log a synthetic past miss at the same slot
    const prior = await AdherenceRecord.countDocuments({ patientId, source: 'demo' });
    const scheduledFor = new Date(Math.min(now.getTime() - 5 * 60000, combine(dateStr(now), slot).getTime()) - prior * 60000);
    await AdherenceRecord.create({ patientId, medicationId: afternoon._id, status: 'missed', slotTime: slot, scheduledFor, timeOfDay: timeOfDay(slot), source: 'demo' });
    await updateArm(patientId, afternoon._id, slot, 'on_time_gentle', 0);
    result = await handleMiss({ patientId, medicationId: afternoon._id, slotTime: slot, _id: undefined }, now);
  }
  const steps = { 1: 'Patient received a supportive check-in', 2: 'Caregiver alerted on WhatsApp and in-app', 3: 'Care-team alert with AI brief sent to doctor and hospital' };
  res.json({ ...result, medication: afternoon.name, slot, message: steps[result.level] || 'Recorded' });
}));

r.post('/reset', requireAuth, asyncH(async (req, res) => {
  await seedDatabase({ quiet: true });
  res.json({ ok: true, message: 'Demo data restored.' });
}));

r.post('/plan-today', requireAuth, asyncH(async (req, res) => {
  const users = await User.find({ role: 'patient' }).select('_id').lean();
  for (const u of users) await planDay(u._id);
  res.json({ ok: true });
}));

export default r;
