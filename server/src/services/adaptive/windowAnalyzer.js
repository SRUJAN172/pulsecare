import { timeOfDay as todOf } from '../../utils/time.js';

const DECAY = 0.9; // a dose from yesterday counts 0.9, two days ago 0.81, ...
const VULNERABLE_RATE = 60;
const VULNERABLE_LATENCY = 45;

const median = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return Math.round(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
};

function summarise(records, now) {
  let w = 0;
  let wt = 0;
  for (const r of records) {
    const age = Math.max(0, (now - new Date(r.scheduledFor)) / 86400000);
    const weight = DECAY ** age;
    w += weight;
    if (r.status === 'taken') wt += weight;
  }
  const taken = records.filter((r) => r.status === 'taken');
  const weightedRate = w ? Math.round((100 * wt) / w) : null;
  const rawRate = records.length ? Math.round((100 * taken.length) / records.length) : null;
  const medianLatency = median(taken.map((r) => r.latencyMins).filter((x) => x != null));
  const vulnerable = records.length >= 3 && (weightedRate < VULNERABLE_RATE || (medianLatency ?? 0) > VULNERABLE_LATENCY);
  return { n: records.length, weightedRate, rawRate, medianLatency, vulnerable };
}

/**
 * Vulnerable-window detection: recency-weighted adherence + median response latency,
 * per time of day and per (medication, slot).
 */
export function analyzeWindows(records, now = new Date()) {
  const byTod = {};
  const bySlot = {};
  for (const r of records) {
    const tod = r.timeOfDay || todOf(r.slotTime || '08:00');
    (byTod[tod] ||= []).push(r);
    const key = `${r.medicationId}|${r.slotTime}`;
    (bySlot[key] ||= []).push(r);
  }
  return {
    byTimeOfDay: ['morning', 'afternoon', 'evening', 'night']
      .filter((t) => byTod[t])
      .map((t) => ({ slot: t, ...summarise(byTod[t], now) })),
    bySlot: Object.entries(bySlot).map(([key, recs]) => {
      const [medicationId, slotTime] = key.split('|');
      return { medicationId, slotTime, ...summarise(recs, now) };
    }),
  };
}
