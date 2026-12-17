import { Reminder, Medication, PatientProfile, User, AdherenceRecord } from '../models/index.js';
import { chooseArm, updateArm, rewardFor, computeSendTime, armById } from './adaptive/bandit.js';
import { getPatientStats } from './adherenceService.js';
import { generatePatientMessage } from './ai/aiService.js';
import { deliverToPatient, notify } from './channels/index.js';
import { handleMiss } from './escalationService.js';
import { dateStr, addMins, minsBetween, timeOfDay } from '../utils/time.js';

/** Create today's reminders for one patient (idempotent thanks to the unique index). */
export async function planDay(patientId, day = dateStr(), now = new Date()) {
  const profile = await PatientProfile.findOne({ userId: patientId }).lean();
  if (!profile) return [];
  const meds = await Medication.find({ patientId, status: 'active' }).lean();
  const existing = await Reminder.find({ patientId, doseDate: day }).select('medicationId slotTime').lean();
  const have = new Set(existing.map((r) => `${r.medicationId}|${r.slotTime}`));
  const created = [];
  const weekday = new Date(`${day}T12:00:00`).getDay();
  for (const med of meds) {
    if (med.daysOfWeek?.length && !med.daysOfWeek.includes(weekday)) continue;
    for (const slotTime of med.scheduledTimes || []) {
      if (have.has(`${med._id}|${slotTime}`)) continue;
      const { arm } = await chooseArm(patientId, med._id, slotTime);
      const t = computeSendTime({ med, slotTime, doseDate: day, arm, routine: profile.routine });
      try {
        created.push(await Reminder.create({
          patientId, medicationId: med._id, doseDate: day, slotTime, ...t, armId: arm.id, tone: arm.tone,
          status: t.windowEnd < now ? 'expired' : 'pending',
        }));
      } catch (e) {
        if (e.code !== 11000) throw e; // another tick planned it first
      }
    }
  }
  return created;
}

export async function planAll(day = dateStr(), now = new Date()) {
  const patients = await PatientProfile.find().select('userId').lean();
  for (const p of patients) await planDay(p.userId, day, now);
}

async function loadCtx(reminder) {
  const [user, profile, med] = await Promise.all([
    User.findById(reminder.patientId).lean(),
    PatientProfile.findOne({ userId: reminder.patientId }).lean(),
    Medication.findById(reminder.medicationId).lean(),
  ]);
  return { user, profile, med };
}

export async function dispatchReminder(reminder, now = new Date()) {
  const { user, profile, med } = await loadCtx(reminder);
  if (!user || !profile || !med) return null;
  const stats = await getPatientStats(user._id, now);
  const tod = timeOfDay(reminder.slotTime);
  const vulnerable = stats.windows.byTimeOfDay.some((w) => w.slot === tod && w.vulnerable);
  const msg = await generatePatientMessage({
    kind: 'reminder', user, profile, med, slotTime: reminder.slotTime, tone: reminder.tone, vulnerable, timeOfDay: tod, missStreak: stats.consecutiveMisses,
  });
  const channels = await deliverToPatient({ user, profile, title: `Time for ${med.name}`, text: msg.text, reminderId: reminder._id });
  const arm = armById(reminder.armId);
  Object.assign(reminder, {
    status: 'sent', sentAt: now, messageText: msg.text, language: msg.language, aiGenerated: msg.aiGenerated, channels,
    followUpAt: arm.followUp ? addMins(now, arm.followUpAfterMins) : undefined,
  });
  await reminder.save();
  return reminder;
}

/** Record a response from any channel and feed the outcome back to the bandit. */
export async function respond(reminderId, status, { source = 'app', skipReason, now = new Date() } = {}) {
  const reminder = await Reminder.findById(reminderId);
  if (!reminder) throw new Error('Reminder not found');
  if (['taken', 'skipped'].includes(reminder.status)) return reminder;
  const latency = minsBetween(reminder.sentAt || reminder.sendAt, now);
  Object.assign(reminder, { status, respondedAt: now, latencyMins: Math.max(0, latency), responseSource: source, skipReason });
  await reminder.save();

  await AdherenceRecord.findOneAndUpdate(
    { reminderId: reminder._id },
    {
      patientId: reminder.patientId, medicationId: reminder.medicationId, reminderId: reminder._id, status,
      slotTime: reminder.slotTime, scheduledFor: reminder.scheduledFor, respondedAt: now, latencyMins: reminder.latencyMins,
      timeOfDay: timeOfDay(reminder.slotTime), skipReason, source,
    },
    { upsert: true }
  );
  await updateArm(reminder.patientId, reminder.medicationId, reminder.slotTime, reminder.armId, rewardFor(status, reminder.latencyMins));
  if (status === 'taken') {
    await Medication.updateOne({ _id: reminder.medicationId, 'stock.quantity': { $gt: 0 } }, { $inc: { 'stock.quantity': -1 } });
  }
  return reminder;
}

export async function markMissed(reminder, now = new Date()) {
  reminder.status = 'missed';
  reminder.responseSource = 'system';
  await reminder.save();
  await AdherenceRecord.findOneAndUpdate(
    { reminderId: reminder._id },
    {
      patientId: reminder.patientId, medicationId: reminder.medicationId, reminderId: reminder._id, status: 'missed',
      slotTime: reminder.slotTime, scheduledFor: reminder.scheduledFor, timeOfDay: timeOfDay(reminder.slotTime), source: 'system',
    },
    { upsert: true }
  );
  await updateArm(reminder.patientId, reminder.medicationId, reminder.slotTime, reminder.armId, 0);
  return handleMiss(reminder, now);
}

export async function snooze(reminderId, mins = 15, now = new Date()) {
  const r = await Reminder.findById(reminderId);
  if (!r || !['sent', 'pending'].includes(r.status)) return r;
  const next = addMins(now, mins);
  r.status = 'pending';
  r.sendAt = next < r.windowEnd ? next : r.windowEnd;
  r.snoozeCount += 1;
  await r.save();
  return r;
}

let running = false;
/** One engine cycle: plan -> dispatch -> follow up -> detect misses. Runs every minute via cron. */
export async function tick(now = new Date()) {
  if (running) return;
  running = true;
  try {
    await planAll(dateStr(now), now);
    const due = await Reminder.find({ status: 'pending', sendAt: { $lte: now }, windowEnd: { $gt: now } }).limit(50);
    for (const r of due) await dispatchReminder(r, now);

    const follow = await Reminder.find({ status: 'sent', followUpSent: false, followUpAt: { $lte: now } }).limit(50);
    for (const r of follow) {
      const { user, profile, med } = await loadCtx(r);
      if (!user) continue;
      const msg = await generatePatientMessage({ kind: 'followup', user, profile, med, slotTime: r.slotTime, timeOfDay: timeOfDay(r.slotTime) });
      await deliverToPatient({ user, profile, title: `Checking in: ${med.name}`, text: msg.text, reminderId: r._id, type: 'followup' });
      r.followUpSent = true;
      await r.save();
    }

    const overdue = await Reminder.find({ status: { $in: ['pending', 'sent'] }, windowEnd: { $lte: now } }).limit(50);
    for (const r of overdue) await markMissed(r, now);
  } catch (err) {
    console.error('[engine] tick failed:', err);
  } finally {
    running = false;
  }
}

export { notify };
