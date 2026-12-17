import { to12h } from '../../utils/time.js';

// Deterministic "clinical NLP" fallbacks. They keep every AI feature working (and demo-safe)
// without an API key, and act as the safety net when the model times out.

const ABBREV = [
  [/\bp\.?o\.?\b/gi, 'by mouth'],
  [/\bb\.?i\.?d\.?\b|\bbd\b/gi, 'twice a day'],
  [/\bt\.?i\.?d\.?\b|\btds\b/gi, 'three times a day'],
  [/\bq\.?i\.?d\.?\b/gi, 'four times a day'],
  [/\bq\.?d\.?\b|\bo\.?d\.?\b/gi, 'once a day'],
  [/\bh\.?s\.?\b/gi, 'at bedtime'],
  [/\bp\.?r\.?n\.?\b|\bsos\b/gi, 'only when needed'],
  [/\ba\.?c\.?\b/gi, 'before food'],
  [/\bp\.?c\.?\b/gi, 'after food'],
  [/\bstat\b/gi, 'right away'],
  [/\btab(let)?s?\b/gi, 'tablet'],
  [/\bcap(sule)?s?\b/gi, 'capsule'],
  [/\bGI distress\b/gi, 'stomach upset (pain, nausea, loose motions)'],
  [/\bhypoglyc(a)?emia\b/gi, 'low blood sugar (shaking, sweating, dizziness)'],
  [/\bhypotension\b/gi, 'low blood pressure (dizziness when standing)'],
  [/\bdo not chew or crush\b/gi, 'swallow it whole with water — do not chew or break it'],
  [/\bmonitor for\b/gi, 'watch for'],
  [/\bdiscontinue\b/gi, 'stop'],
  [/\badminister\b/gi, 'take'],
  [/\bemesis\b/gi, 'vomiting'],
];

export function simplifyFallback(text = '') {
  let t = ` ${text} `;
  for (const [re, rep] of ABBREV) t = t.replace(re, rep);
  const parts = t.split(/[.;\n]+/).map((s) => s.trim()).filter((s) => s.length > 2);
  const bullets = parts.map((p) => `• ${p.charAt(0).toUpperCase()}${p.slice(1)}.`);
  bullets.push('• If you feel unwell or are unsure, call your doctor or pharmacist.');
  return bullets.join('\n');
}

export function adherenceNarrativeFallback(s) {
  if (s.last14 == null) return 'No dose history yet. Once you start responding to reminders, your patterns will appear here.';
  const tods = Object.entries(s.timeOfDay).filter(([, v]) => v.total > 0).sort((a, b) => b[1].rate - a[1].rate);
  const best = tods[0];
  const worst = tods[tods.length - 1];
  let msg = `Over the last 14 days you took ${s.last14}% of your doses.`;
  if (best && worst && best[0] !== worst[0] && best[1].rate - worst[1].rate >= 15) {
    msg += ` Your ${best[0]} doses are your strongest (${best[1].rate}%), while ${worst[0]} doses slip more often (${worst[1].rate}%).`;
    msg += ` We've started timing ${worst[0]} reminders around your routine to make them easier to catch.`;
  } else {
    msg += ' Your doses are consistent across the day — keep it up.';
  }
  return msg;
}

export function escalationFallback({ stats, meds, missCount, recentMisses = [] }) {
  const vuln = stats.windows.byTimeOfDay.filter((w) => w.vulnerable).map((w) => `${w.slot} (${w.weightedRate}%)`);
  const grouped = {};
  for (const m of recentMisses) { const k = `${m.med} at ${to12h(m.slot)}`; grouped[k] = (grouped[k] || 0) + 1; }
  const missedList = Object.entries(grouped).map(([k, n]) => (n > 1 ? `${k} (${n}x)` : k)).join(', ');
  return [
    `${missCount} doses missed in the last 72 hours${missedList ? `: ${missedList}` : ''}.`,
    `14-day adherence ${stats.last14 ?? '—'}% (7-day ${stats.last7 ?? '—'}%), risk score ${stats.riskScore}/100.`,
    vuln.length ? `Recurring vulnerable window: ${vuln.join(', ')}.` : 'No single recurring time-of-day pattern.',
    `Active regimen: ${meds.map((m) => `${m.name} ${m.dosage}`).join(', ')}.`,
    'Suggested action: brief call to explore barriers (schedule, side effects, cost, stock) before changing therapy.',
  ].join('\n');
}

export function previsitFallback(d) {
  const lines = [];
  lines.push(`Adherence: ${d.stats.last14 ?? '—'}% over 14 days (lifetime ${d.stats.lifetime ?? '—'}%), risk ${d.stats.riskLevel}.`);
  const weak = d.perMedication.filter((m) => m.rate != null && m.rate < 80);
  lines.push(weak.length ? `Lower adherence: ${weak.map((m) => `${m.name} ${m.rate}%`).join(', ')}.` : 'All medications above 80% adherence.');
  const vuln = d.stats.windows.byTimeOfDay.filter((w) => w.vulnerable);
  if (vuln.length) lines.push(`Pattern: ${vuln.map((w) => `${w.slot} doses ${w.weightedRate}% (median delay ${w.medianLatency ?? '—'} min)`).join('; ')}.`);
  if (d.skipReasons.length) lines.push(`Patient-reported reasons for skipping: ${d.skipReasons.join('; ')}.`);
  if (d.vitals?.note) lines.push(`Vitals: ${d.vitals.note}`);
    if (d.learnedStrategies.length) lines.push(`Reminder strategy that works best: ${d.learnedStrategies.map((s) => `${s.medication} ${s.slot} → ${s.best}`).join('; ')}.`);
  const a = d.appointments;
  if (a?.total) {
    lines.push(`Visits: attended ${a.attended} of ${a.total} (${a.rate}%)${a.recentMissed.length ? `; missed ${a.recentMissed.join(', ')}` : ''}.`);
  }
  if (a?.next) {
    lines.push(`Next booking: ${a.next.purpose}, ${a.next.when}; ${a.next.confirmed ? 'confirmed by patient' : 'not yet confirmed'}, ${a.next.remindersSent} reminder(s) sent${a.next.fastingHours ? `, needs ${a.next.fastingHours} h fasting` : ''}.`);
  }
  // Discussion points built from what the data actually shows
  const points = [];
  if (vuln.length) points.push(`confirm the ${vuln.map((w) => w.slot).join(' and ')} routine`);
  if (d.skipReasons.length) points.push('go through the reasons given for skipping');
  else points.push('ask about side effects or stock-outs');
  if (a?.level === 'low') points.push('ask what makes it hard to attend visits (work hours, travel, cost) and agree a convenient slot');
  if (a?.next?.fastingHours && !a.next.confirmed) points.push('check the patient understood the fasting instructions');
  if (weak.length) points.push('consider whether dose timing can be simplified');
  lines.push(`Discussion points: ${points.join('; ')}.`);
  return lines.join('\n');
}

const EMERGENCY_RE = /(chest pain|can'?t breathe|cannot breathe|breathing (problem|difficulty)|short(ness)? of breath|unconscious|fainted|seizure|fits|stroke|face drooping|severe bleeding|throat (is )?swelling|swollen (face|lips|throat)|overdose|took too many|double dose by mistake|सीने में दर्द|सांस नहीं|బేహోష్|ఛాతీ నొప్పి|ఊపిరి ఆడటం లేదు)/i;
const SELF_HARM_RE = /(suicid|kill myself|end my life|want to die|self[- ]?harm|hurt myself|आत्महत्या|మరణించాలని|ఆత్మహత్య)/i;

export function detectSafety(text = '') {
  if (SELF_HARM_RE.test(text)) return 'self_harm';
  if (EMERGENCY_RE.test(text)) return 'emergency';
  return null;
}

export function chatFallback(message, ctx) {
  const q = message.toLowerCase();
  const list = (doses) => doses.map((d) => `• ${to12h(d.time)} — ${d.name} ${d.dosage} (${d.status})`).join('\n');
  if (/^(hi|hello|hey|namaste|namaskaram)\b/.test(q)) {
    return 'Hello [PATIENT]! I can tell you today\'s doses, your next dose, what to do if you miss one, food timing, refills, or your next appointment.';
  }
  if (/(next|upcoming) dose|what.*next/.test(q)) {
    const next = ctx.today.find((d) => ['pending', 'sent'].includes(d.status));
    return next ? `Your next dose is ${next.name} ${next.dosage} at ${to12h(next.time)}. ${next.meal}` : 'You have no more doses scheduled today. Nice work!';
  }
  if (/(today|schedule|which|what).*(medicine|medication|tablet|dose|take)|my (medicines|meds|tablets)/.test(q)) {
    return ctx.today.length ? `Here's your plan for today:\n${list(ctx.today)}` : 'There are no doses scheduled for today.';
  }
  if (/(miss|forgot|forget|skipped)/.test(q)) {
    return 'If you miss a dose, don\'t take two doses together to make up for it unless your doctor told you to. Check the instructions on your medicine page or ask your pharmacist whether to take it now or wait for the next dose. Your care team can see your history, so just carry on with the next scheduled dose.';
  }
  if (/(side effect|feel(ing)? (sick|dizzy|unwell)|nausea|vomit|rash|dizz)/.test(q)) {
    return 'I can\'t assess symptoms, but please tell [DOCTOR] or a pharmacist about this — don\'t stop a medicine on your own. If it feels severe, call 108.';
  }
  if (/(food|meal|eat|empty stomach|breakfast|lunch|dinner)/.test(q)) {
    return ctx.meds.map((m) => `• ${m.name}: ${m.mealText}`).join('\n') || 'No food instructions on file.';
  }
  if (/(refill|stock|run out|pills left|tablets left)/.test(q)) {
    return ctx.meds.map((m) => `• ${m.name}: about ${m.daysLeft} days left`).join('\n');
  }
  if (/(appointment|visit|checkup|check-up)/.test(q)) {
    return ctx.nextAppointment ? `Your next appointment is on ${ctx.nextAppointment}.` : 'No upcoming appointment is scheduled.';
  }
  if (/(score|adherence|how am i doing|progress)/.test(q)) {
    return `You've taken ${ctx.adherence14 ?? '—'}% of doses in the last 14 days. ${ctx.narrative}`;
  }
  return 'I can help with your medicine schedule, missed doses, food timing, refills and appointments. For anything about symptoms or changing a medicine, please ask [DOCTOR].';
}
