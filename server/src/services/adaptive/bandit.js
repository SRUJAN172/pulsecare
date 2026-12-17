import { StrategyStat } from '../../models/index.js';
import { combine, addMins, toMinutes, fromMinutes } from '../../utils/time.js';

/**
 * Reminder strategies ("arms"). The engine learns, per patient + medication + dose slot,
 * which strategy actually gets the dose taken — using Thompson sampling over Beta posteriors.
 */
export const ARMS = [
  { id: 'on_time_gentle', label: 'On time, gentle tone', offsetMins: 0, tone: 'gentle', followUp: false },
  { id: 'routine_anchor', label: 'Matched to meal routine', anchor: true, tone: 'gentle', followUp: false },
  { id: 'early_motivational', label: '15 min early, motivational', offsetMins: -15, tone: 'motivational', followUp: false },
  { id: 'nudge_followup', label: 'On time + 20-min nudge', offsetMins: 0, tone: 'direct', followUp: true, followUpAfterMins: 20 },
];
export const armById = (id) => ARMS.find((a) => a.id === id) || ARMS[0];

// Marsaglia–Tsang gamma sampler -> Beta sample
function randn() {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function sampleGamma(k) {
  if (k < 1) return sampleGamma(k + 1) * Math.random() ** (1 / k);
  const d = k - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x;
    let v;
    do {
      x = randn();
      v = 1 + c * x;
    } while (v <= 0);
    v **= 3;
    const u = Math.random();
    if (u < 1 - 0.0331 * x ** 4) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}
export function sampleBeta(a, b) {
  const x = sampleGamma(a);
  const y = sampleGamma(b);
  return x / (x + y);
}

async function getStat(patientId, medicationId, slotTime) {
  let stat = await StrategyStat.findOne({ medicationId, slotTime });
  if (!stat) {
    stat = await StrategyStat.create({ patientId, medicationId, slotTime, arms: ARMS.map((a) => ({ armId: a.id })) });
  }
  return stat;
}

/** Thompson sampling: draw from each arm's Beta posterior, pick the highest draw. */
export async function chooseArm(patientId, medicationId, slotTime) {
  const stat = await getStat(patientId, medicationId, slotTime);
  const draws = stat.arms.map((a) => ({ armId: a.armId, draw: sampleBeta(a.alpha, a.beta) }));
  draws.sort((x, y) => y.draw - x.draw);
  return { arm: armById(draws[0].armId), draws };
}

/** reward in [0,1]: 1 = taken within 30 min of the reminder, 0.5 = taken late, 0 = skipped/missed */
export async function updateArm(patientId, medicationId, slotTime, armId, reward) {
  const stat = await getStat(patientId, medicationId, slotTime);
  const arm = stat.arms.find((a) => a.armId === armId);
  if (!arm) return;
  arm.alpha += reward;
  arm.beta += 1 - reward;
  arm.pulls += 1;
  stat.markModified('arms');
  await stat.save();
}

export function rewardFor(status, latencyMins) {
  if (status !== 'taken') return 0;
  if (latencyMins == null || latencyMins <= 30) return 1;
  return 0.5;
}

/** Posterior summary for dashboards ("what the engine learned"). */
export function summariseArms(stat) {
  return stat.arms
    .map((a) => ({
      armId: a.armId,
      label: armById(a.armId).label,
      successRate: Math.round((100 * a.alpha) / (a.alpha + a.beta)),
      pulls: a.pulls,
    }))
    .sort((x, y) => y.successRate - x.successRate);
}

/**
 * Compute when to send. The clinical boundary (allowedWindow) is enforced here and can never be crossed:
 * the reminder may move, the prescription may not.
 */
export function computeSendTime({ med, slotTime, doseDate, arm, routine = {} }) {
  const scheduled = combine(doseDate, slotTime);
  const before = med.criticalTiming ? 0 : med.allowedWindow?.beforeMins ?? 30;
  const after = med.criticalTiming ? 0 : med.allowedWindow?.afterMins ?? 60;
  const earliest = addMins(scheduled, -before);
  const latest = addMins(scheduled, after);

  let target = addMins(scheduled, arm.offsetMins || 0);
  let note = arm.offsetMins ? `${Math.abs(arm.offsetMins)} min ${arm.offsetMins < 0 ? 'early' : 'late'}` : 'at prescribed time';
  if (arm.anchor) {
    const anchors = ['breakfast', 'lunch', 'dinner'].filter((k) => routine[k]);
    const slotMin = toMinutes(slotTime);
    const nearest = anchors.sort((a, b) => Math.abs(toMinutes(routine[a]) - slotMin) - Math.abs(toMinutes(routine[b]) - slotMin))[0];
    if (nearest) {
      const shift = med.mealRelation === 'before_food' ? -20 : med.mealRelation === 'after_food' ? 10 : 0;
      target = combine(doseDate, fromMinutes(toMinutes(routine[nearest]) + shift));
      note = `aligned to ${nearest} (${routine[nearest]})`;
    }
  }
  let clamped = false;
  if (target < earliest) { target = earliest; clamped = true; }
  if (target > latest) { target = latest; clamped = true; }
  // Leave room for a follow-up nudge inside the window
  const windowEnd = addMins(latest, 15);
  return { scheduledFor: scheduled, sendAt: target, windowEnd, note: clamped ? `${note}, clamped to doctor's window` : note, clamped };
}
