import { AdherenceRecord, Medication } from '../models/index.js';
import { analyzeWindows } from './adaptive/windowAnalyzer.js';
import { dateStr, daysAgo } from '../utils/time.js';

const rate = (arr) => (arr.length ? Math.round((100 * arr.filter((r) => r.status === 'taken').length) / arr.length) : null);

export function riskFrom({ last14, vulnerableCount, consecutiveMisses, missesLast72h }) {
  let risk = (100 - (last14 ?? 100)) * 0.8;
  risk += Math.min(2, vulnerableCount) * 8;
  risk += Math.min(4, consecutiveMisses) * 6;
  risk += Math.min(3, missesLast72h) * 4;
  const score = Math.max(0, Math.min(100, Math.round(risk)));
  return { riskScore: score, riskLevel: score >= 50 ? 'high' : score >= 25 ? 'moderate' : 'low' };
}

export async function getPatientStats(patientId, now = new Date()) {
  const recs = await AdherenceRecord.find({ patientId, scheduledFor: { $lte: now } }).sort({ scheduledFor: 1 }).lean();
  const since = (d) => recs.filter((r) => new Date(r.scheduledFor) >= daysAgo(d, now));
  const last14Recs = since(14);

  const timeOfDay = {};
  for (const t of ['morning', 'afternoon', 'evening', 'night']) {
    const arr = last14Recs.filter((r) => r.timeOfDay === t);
    timeOfDay[t] = { rate: rate(arr), total: arr.length };
  }

  const dailyCurve = [];
  for (let i = 13; i >= 0; i -= 1) {
    const day = dateStr(daysAgo(i, now));
    const arr = recs.filter((r) => dateStr(new Date(r.scheduledFor)) === day);
    dailyCurve.push({ date: day, rate: rate(arr), taken: arr.filter((r) => r.status === 'taken').length, total: arr.length });
  }

  let consecutiveMisses = 0;
  for (let i = recs.length - 1; i >= 0 && recs[i].status === 'missed'; i -= 1) consecutiveMisses += 1;
  const missesLast72h = recs.filter((r) => r.status === 'missed' && new Date(r.scheduledFor) >= new Date(now - 72 * 3600000)).length;

  let streakDays = 0;
  for (let i = dailyCurve.length - 2; i >= 0; i -= 1) { // exclude today (in progress)
    if (dailyCurve[i].total && dailyCurve[i].rate === 100) streakDays += 1;
    else break;
  }

  const windows = analyzeWindows(last14Recs, now);
  const vulnerableCount = windows.byTimeOfDay.filter((w) => w.vulnerable).length;
  const last14 = rate(last14Recs);
  return {
    lifetime: rate(recs),
    last14,
    last7: rate(since(7)),
    totals: { taken: recs.filter((r) => r.status === 'taken').length, missed: recs.filter((r) => r.status === 'missed').length, skipped: recs.filter((r) => r.status === 'skipped').length },
    timeOfDay,
    dailyCurve,
    consecutiveMisses,
    missesLast72h,
    streakDays,
    windows,
    ...riskFrom({ last14, vulnerableCount, consecutiveMisses, missesLast72h }),
  };
}

export async function perMedicationStats(patientId, days = 14) {
  const meds = await Medication.find({ patientId, status: 'active' }).lean();
  const recs = await AdherenceRecord.find({ patientId, scheduledFor: { $gte: daysAgo(days) } }).lean();
  return meds.map((m) => {
    const arr = recs.filter((r) => String(r.medicationId) === String(m._id));
    return {
      medicationId: m._id,
      name: m.name,
      dosage: m.dosage,
      rate: rate(arr),
      taken: arr.filter((r) => r.status === 'taken').length,
      missed: arr.filter((r) => r.status === 'missed').length,
      skipped: arr.filter((r) => r.status === 'skipped').length,
    };
  });
}

/** Days of stock left, used for refill prediction. */
export function daysOfStock(med) {
  const perDay = ((med.scheduledTimes?.length || 1) * (med.stock?.perDose || 1)) / (med.daysOfWeek?.length ? 7 / med.daysOfWeek.length : 1);
  return Math.max(0, Math.floor((med.stock?.quantity ?? 0) / perDay));
}
