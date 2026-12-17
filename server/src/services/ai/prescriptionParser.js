import { fromMinutes, toMinutes } from '../../utils/time.js';

/**
 * Heuristic parser for printed Indian prescriptions / pharmacy bills (used when no AI key is set,
 * and to normalise AI output). Understands the common "1-0-1" (morning-afternoon-night) notation
 * plus OD / BD / TDS / QID / HS abbreviations and before/after food markers.
 */
const FORM_RE = /^\s*(?:\d+[.)]\s*)?(tab(?:let)?s?\.?|cap(?:sule)?s?\.?|syp\.?|syr(?:up)?\.?|inj\.?|t\.|c\.)\s+/i;
const DOSE_RE = /(\d+(?:\.\d+)?\s*(?:mg|mcg|µg|ml|g|iu|units?))\b/i;

const FREQ_MAP = [
  { re: /\b(once (a )?week(ly)?|weekly|every week|1\/week)\b/i, pattern: [1, 0, 0, 0], weekly: true },
  { re: /\b(qid|q\.i\.d|four times)\b/i, pattern: [1, 1, 1, 1] },
  { re: /\b(tds|tid|t\.i\.d|thrice|three times)\b/i, pattern: [1, 1, 0, 1] },
  { re: /\b(bd|bid|b\.i\.d|twice)\b/i, pattern: [1, 0, 0, 1] },
  { re: /\b(hs|at bed ?time|bedtime|night only)\b/i, pattern: [0, 0, 0, 1], bedtime: true },
  { re: /\b(od|o\.d|qd|once daily|once a day|daily)\b/i, pattern: [1, 0, 0, 0] },
  { re: /\b(sos|prn|as needed|when required)\b/i, pattern: [0, 0, 0, 0], prn: true },
];

export function mealFromText(t = '') {
  if (/(after\s*(food|meals?|breakfast|lunch|dinner))|\ba\/f\b|\bpc\b|\baf\b/i.test(t)) return 'after_food';
  if (/(before\s*(food|meals?|breakfast|lunch|dinner))|empty stomach|\bb\/f\b|\bac\b|\bbf\b/i.test(t)) return 'before_food';
  if (/with\s*(food|meals?)/i.test(t)) return 'with_food';
  return 'any';
}

/** pattern: [morning, afternoon, evening, night] flags; accepts "1-0-1" (3 slots) or "1-0-0-1". */
export function patternFromString(str = '') {
  const m = String(str).match(/\b([0-2½])\s*-\s*([0-2½])\s*-\s*([0-2½])(?:\s*-\s*([0-2½]))?\b/);
  if (!m) return null;
  const v = (x) => (x === undefined ? 0 : x === '½' ? 1 : Number(x) > 0 ? 1 : 0);
  return m[4] !== undefined ? [v(m[1]), v(m[2]), v(m[3]), v(m[4])] : [v(m[1]), v(m[2]), 0, v(m[3])];
}

export function timesFromPattern(pattern, meal, routine = {}, { bedtime = false } = {}) {
  const r = { breakfast: '08:00', lunch: '13:30', snack: '17:30', dinner: '20:30', sleep: '22:30', ...routine };
  const anchors = [r.breakfast, r.lunch, r.snack || '17:30', bedtime ? fromMinutes(toMinutes(r.sleep) - 30) : r.dinner];
  const shift = meal === 'before_food' ? -30 : meal === 'after_food' ? 15 : 0;
  return pattern
    .map((on, i) => (on ? fromMinutes(toMinutes(anchors[i]) + (i === 3 && bedtime ? 0 : shift)) : null))
    .filter(Boolean);
}

export function parsePrescriptionText(text = '', routine = {}) {
  const lines = String(text).split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const meds = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const isMed = FORM_RE.test(line) || (DOSE_RE.test(line) && /[a-z]{4,}/i.test(line) && !/(test|hba1c|lab|fasting sugar)/i.test(line));
    if (!isMed) continue;
    // Instructions often continue on the next line
    const ctx = `${line} ${lines[i + 1] && !FORM_RE.test(lines[i + 1]) ? lines[i + 1] : ''}`;
    const dosage = (line.match(DOSE_RE) || [])[1] || '';
    let name = line.replace(FORM_RE, '');
    name = (dosage ? name.split(dosage)[0] : name.split(/\s{2,}|\d-\d|\b(od|bd|tds|bid|tid|qid|hs)\b/i)[0]).replace(/[^\w\s+-]/g, ' ').trim();
    if (!name || name.length < 3) continue;
    let pattern = patternFromString(ctx);
    let freq = null;
    if (!pattern) {
      freq = FREQ_MAP.find((f) => f.re.test(ctx));
      pattern = freq ? freq.pattern : [1, 0, 0, 0];
    }
    const meal = mealFromText(ctx);
    const dur = ctx.match(/(?:x|for)?\s*(\d+)\s*(days?|weeks?|months?)\b/i);
    const durationDays = dur ? Number(dur[1]) * (/week/i.test(dur[2]) ? 7 : /month/i.test(dur[2]) ? 30 : 1) : null;
    const times = timesFromPattern(pattern, meal, routine, { bedtime: !!freq?.bedtime });
    meds.push({
      name: name.replace(/\s+/g, ' '),
      dosage,
      pattern: pattern.join('-'),
      frequency: freq?.prn ? 'Only when needed' : freq?.weekly ? 'Once a week' : `${pattern.filter(Boolean).length}x daily`,
      mealRelation: meal,
      durationDays,
      scheduledTimes: times,
      instructions: ctx.replace(/\s+/g, ' ').trim(),
      asNeeded: !!freq?.prn,
      weekly: !!freq?.weekly,
    });
  }
  return meds;
}
