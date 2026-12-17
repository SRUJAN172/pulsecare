import { GoogleGenAI } from '@google/genai';
import { env, aiEnabled } from '../../config/env.js';
import { LLMAuditLog } from '../../models/index.js';
import { createRedactor } from './deidentify.js';
import { LANG_NAMES, reminderTemplate, followUpTemplate, checkInTemplate, replyHelp, safetyTemplate, appointmentTemplate } from './templates.js';
import {
  simplifyFallback, adherenceNarrativeFallback, escalationFallback, previsitFallback, chatFallback, detectSafety,
} from './fallback.js';
import { parsePrescriptionText, patternFromString, timesFromPattern, mealFromText } from './prescriptionParser.js';
import { to12h } from '../../utils/time.js';

let client = null;
const getClient = () => (client ||= new GoogleGenAI({ apiKey: env.ai.apiKey }));

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`AI timeout after ${ms}ms`)), ms))]);

const SAFETY_RULES = `Safety rules you must always follow:
- Never diagnose, and never suggest starting, stopping or changing a medicine or dose.
- Only restate instructions that appear in the provided context.
- Placeholders in square brackets such as [PATIENT], [DOCTOR], [CAREGIVER] must be copied exactly, never replaced or translated.`;

/**
 * Single gateway to the LLM. Logs the exact (already de-identified) prompt for the privacy inspector,
 * and returns null on any failure so callers fall back deterministically.
 */
async function callModel({ feature, patientId, system, prompt, history = [], json = false, temperature = 0.6, image, redactions = {} }) {
  const logBase = {
    patientId, feature, model: env.ai.model, redactions,
    redactedPrompt: `${system ? `[system]\n${system}\n\n` : ''}${history.map((h) => `[${h.role}] ${h.text}`).join('\n')}${history.length ? '\n' : ''}[user]\n${prompt}${image ? '\n[+ prescription image attached with patient consent]' : ''}`.slice(0, 6000),
  };
  if (!aiEnabled()) {
    await LLMAuditLog.create({ ...logBase, provider: 'fallback', success: true, usedFallback: true, error: 'No AI key configured' }).catch(() => {});
    return null;
  }
  try {
    const parts = [];
    if (image) parts.push({ inlineData: { mimeType: image.mimeType, data: image.buffer.toString('base64') } });
    parts.push({ text: prompt });
    const contents = [...history.map((h) => ({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.text }] })), { role: 'user', parts }];
    const res = await withTimeout(
      getClient().models.generateContent({
        model: env.ai.model,
        contents,
        config: { systemInstruction: system, temperature, ...(json ? { responseMimeType: 'application/json' } : {}) },
      }),
      env.ai.timeoutMs
    );
    const text = (res.text || '').trim();
    if (!text) throw new Error('Empty AI response');
    await LLMAuditLog.create({ ...logBase, provider: 'gemini', success: true, usedFallback: false }).catch(() => {});
    return text;
  } catch (err) {
    console.warn(`[ai] ${feature} failed, using fallback: ${err.message}`);
    await LLMAuditLog.create({ ...logBase, provider: 'gemini', success: false, usedFallback: true, error: err.message.slice(0, 300) }).catch(() => {});
    return null;
  }
}

const parseJson = (text) => {
  try {
    return JSON.parse(text.replace(/```json|```/g, '').trim());
  } catch {
    return null;
  }
};

const MEAL_TEXT = { before_food: 'before food', with_food: 'with food', after_food: 'after food', any: 'with or without food' };

/* ---------------- Feature A: personalised reminder (and follow-up / check-in) ---------------- */
export async function generatePatientMessage({ kind = 'reminder', user, profile, med, slotTime, tone, vulnerable = false, timeOfDay, missStreak = 0 }) {
  const lang = profile.preferredLanguage || 'en';
  const firstName = user.name.split(' ')[0];
  const redactor = createRedactor({ PATIENT: user.name });
  const vars = { lang, med: med.name, dose: med.dosage, meal: med.mealRelation, slot: timeOfDay, vulnerable, time: to12h(slotTime) };

  let template;
  if (kind === 'followup') template = followUpTemplate(vars);
  else if (kind === 'checkin') template = checkInTemplate(vars);
  else template = reminderTemplate({ ...vars, tone });

  let text = null;
  if (profile.consent?.allowAIPersonalization !== false) {
    const context = [
      `Message type: ${kind === 'reminder' ? 'dose reminder' : kind === 'followup' ? 'gentle follow-up because no reply yet' : 'supportive check-in after a missed dose'}`,
      `Medicine: ${med.name} ${med.dosage}, take ${MEAL_TEXT[med.mealRelation]}`,
      med.simplifiedInstructions ? `Doctor's instruction (simplified): ${redactor.redact(med.simplifiedInstructions)}` : '',
      `Dose time: ${to12h(slotTime)} (${timeOfDay})`,
      vulnerable ? `Pattern: the patient often misses ${timeOfDay} doses — acknowledge that this time of day is busy, without blame.` : '',
      missStreak > 0 ? `Recent missed doses in a row: ${missStreak}` : '',
      profile.consent?.includeConditionsInAI && profile.conditions?.length ? `Condition context: ${profile.conditions.join(', ')}` : '',
      `Tone: ${tone || profile.reminderStyle}`,
    ].filter(Boolean).join('\n');
    const system = `You write short WhatsApp medication messages for an Indian hospital's adherence program.\n${SAFETY_RULES}`;
    const prompt = `${context}\n\nWrite ONE message of at most 45 words in ${LANG_NAMES[lang]}. Address the patient as [PATIENT]. ${kind === 'checkin' ? 'Say it is okay, and that they should not take a double dose unless their doctor said so.' : ''} Do not add reply options. Output only the message.`;
    text = await callModel({ feature: `reminder:${kind}`, patientId: user._id, system, prompt, temperature: 0.8, redactions: redactor.counts() });
  }
  const body = redactor.restore(text || template, { PATIENT: firstName });
  const withHelp = kind === 'checkin' ? body : `${body}\n\n${replyHelp(lang)}`;
  return { text: withHelp, aiGenerated: !!text, language: lang };
}

/* ---------------- Feature B: patient-facing adherence narrative ---------------- */
export async function adherenceNarrative({ user, stats }) {
  const tod = Object.entries(stats.timeOfDay).filter(([, v]) => v.total).map(([k, v]) => `${k}: ${v.rate}% of ${v.total} doses`).join(', ');
  const prompt = `14-day adherence ${stats.last14}%, 7-day ${stats.last7}%. By time of day: ${tod}. Vulnerable windows: ${stats.windows.byTimeOfDay.filter((w) => w.vulnerable).map((w) => w.slot).join(', ') || 'none'}. Current streak of fully-taken days: ${stats.streakDays}.\nWrite 2-3 encouraging sentences to [PATIENT] (6th-grade English) that name their strongest and weakest time of day and say reminders are being adjusted around their routine. No medical advice.`;
  const text = stats.last14 == null ? null : await callModel({ feature: 'adherence_narrative', patientId: user._id, system: SAFETY_RULES, prompt, temperature: 0.5 });
  return { text: createRedactor({ PATIENT: user.name }).restore(text || adherenceNarrativeFallback(stats), { PATIENT: user.name.split(' ')[0] }), aiGenerated: !!text };
}

/* ---------------- Feature C: escalation brief for the care team ---------------- */
export async function escalationSummary({ user, stats, meds, missCount, recentMisses }) {
  const prompt = `Patient [PATIENT] (de-identified). Missed doses in last 72h: ${missCount} — ${recentMisses.map((m) => `${m.med} at ${m.slot}`).join(', ')}.
14-day adherence ${stats.last14}%, 7-day ${stats.last7}%, risk ${stats.riskScore}/100.
Time-of-day adherence: ${stats.windows.byTimeOfDay.map((w) => `${w.slot} ${w.weightedRate}% (median delay ${w.medianLatency ?? 'n/a'} min)`).join('; ')}.
Regimen: ${meds.map((m) => `${m.name} ${m.dosage} at ${m.scheduledTimes.join('/')}`).join('; ')}.
Write a clinical decision-support brief for the treating doctor: max 5 short lines covering what happened, the pattern, likely barriers to explore, and a suggested next action (contact, not prescription change).`;
  const text = await callModel({ feature: 'escalation_summary', patientId: user._id, system: `You are a clinical documentation assistant.\n${SAFETY_RULES}`, prompt, temperature: 0.3 });
  const redactor = createRedactor({ PATIENT: user.name });
  return { text: redactor.restore(text || escalationFallback({ stats, meds, missCount, recentMisses })), aiGenerated: !!text };
}

/* ---------------- Feature D: medical instruction simplifier ---------------- */
export async function simplifyInstructions({ text, language = 'en', patientId, names = {} }) {
  const redactor = createRedactor(names);
  const safe = redactor.redact(text);
  const prompt = `Rewrite these prescription instructions for a patient at a 6th-grade reading level in ${LANG_NAMES[language] || 'English'}. Use 3-6 short bullet points starting with "• ". Keep every clinical fact; add nothing new.\n\nInstructions:\n${safe}`;
  const out = await callModel({ feature: 'simplify_instructions', patientId, system: SAFETY_RULES, prompt, temperature: 0.2, redactions: redactor.counts() });
  return { text: redactor.restore(out || simplifyFallback(safe)), aiGenerated: !!out };
}

/* ---------------- Feature E: pre-visit summary for doctors ---------------- */
export async function previsitSummary({ user, data }) {
  const prompt = `De-identified patient [PATIENT]. Data since last review:
- Adherence 14d ${data.stats.last14}%, lifetime ${data.stats.lifetime}%, risk ${data.stats.riskLevel} (${data.stats.riskScore}/100)
- Per medication: ${data.perMedication.map((m) => `${m.name} ${m.rate ?? 'n/a'}% (${m.missed} missed, ${m.skipped} skipped)`).join('; ')}
- Time of day: ${data.stats.windows.byTimeOfDay.map((w) => `${w.slot} ${w.weightedRate}%${w.vulnerable ? ' VULNERABLE' : ''}`).join('; ')}
- Patient-reported skip reasons: ${data.skipReasons.join('; ') || 'none'}
- Vitals: ${data.vitals?.note || 'not shared / none logged'}
- Reminder strategies learned by the adaptive engine: ${data.learnedStrategies.map((s) => `${s.medication} ${s.slot}: ${s.best}`).join('; ') || 'not enough data'}
- Visit record: ${data.appointments?.total ? `attended ${data.appointments.attended} of ${data.appointments.total} (${data.appointments.rate}%, ${data.appointments.level})${data.appointments.recentMissed.length ? `; missed: ${data.appointments.recentMissed.join(', ')}` : ''}` : 'no past visits'}
- Next booking: ${data.appointments?.next ? `${data.appointments.next.purpose}, ${data.appointments.next.when}, ${data.appointments.next.confirmed ? 'confirmed' : 'not confirmed'}${data.appointments.next.fastingHours ? `, ${data.appointments.next.fastingHours} h fasting required` : ''}` : 'none'}
Write a pre-visit brief for the doctor with these headings on their own lines: "Summary", "Patterns", "Barriers to explore", "Suggested discussion points". Cover both missed doses and missed visits. Max 140 words total. Plain text, no markdown symbols.`;
  const text = await callModel({ feature: 'previsit_summary', patientId: user._id, system: `You are a clinical documentation assistant preparing a doctor for a follow-up visit.\n${SAFETY_RULES}`, prompt, temperature: 0.3 });
  return { text: createRedactor({ PATIENT: user.name }).restore(text || previsitFallback(data)), aiGenerated: !!text };
}

/* ---------------- Feature F: patient assistant chatbot ---------------- */
export async function chatReply({ user, profile, message, history, ctx }) {
  const lang = profile.preferredLanguage || 'en';
  const names = { PATIENT: user.name, DOCTOR: ctx.doctorName, CAREGIVER: ctx.caregiverName };
  const redactor = createRedactor(names);
  const display = { PATIENT: user.name.split(' ')[0], DOCTOR: ctx.doctorName || 'your doctor', CAREGIVER: ctx.caregiverName || 'your caregiver' };

  const safety = detectSafety(message);
  if (safety) return { text: safetyTemplate(safety, lang), aiGenerated: false, safetyFlag: true };

  const contextBlock = [
    `Today's doses: ${ctx.today.map((d) => `${d.time} ${d.name} ${d.dosage} [${d.status}]`).join('; ') || 'none'}`,
    `Medicines: ${ctx.meds.map((m) => `${m.name} ${m.dosage} — ${m.mealText}; ${m.instruction}; ~${m.daysLeft} days of stock left`).join(' | ')}`,
    `14-day adherence: ${ctx.adherence14 ?? 'n/a'}%. Weakest time of day: ${ctx.weakest || 'none'}.`,
    `Next appointment: ${ctx.nextAppointment || 'none scheduled'}.`,
  ].join('\n');
  const system = `You are PulseCare Assistant, a friendly medication-adherence helper in a hospital-supervised app. You talk with [PATIENT], whose doctor is [DOCTOR].
You help with: their own schedule and instructions (context below), missed-dose general guidance (never double up unless their doctor or pharmacist says so; check the label or ask the pharmacist), food timing, refills, appointments, and using the app.
For symptoms or side effects: say you can't assess symptoms and they should contact [DOCTOR] or a pharmacist; for anything severe, call 108.
${SAFETY_RULES}
Reply in ${LANG_NAMES[lang]} unless the patient writes in another language — then match theirs. Keep it under 110 words, warm and simple.

Patient context:
${redactor.redact(contextBlock)}`;
  const safeHistory = history.slice(-8).map((h) => ({ role: h.role, text: redactor.redact(h.content) }));
  const safeMsg = redactor.redact(message);
  const out = await callModel({ feature: 'patient_chat', patientId: user._id, system, prompt: safeMsg, history: safeHistory, temperature: 0.5, redactions: redactor.counts() });
  return { text: redactor.restore(out || chatFallback(message, ctx), display), aiGenerated: !!out, safetyFlag: false };
}

/* ---------------- Feature G: prescription structuring (text from local OCR, or image with consent) ---------------- */
function normaliseMeds(items, routine) {
  if (!Array.isArray(items)) return null;
  return items
    .filter((m) => m && m.name)
    .map((m) => {
      const meal = ['before_food', 'with_food', 'after_food', 'any'].includes(m.mealRelation) ? m.mealRelation : mealFromText(m.instructions || '');
      const pattern = patternFromString(m.pattern || '') || [1, 0, 0, 0];
      return {
        name: String(m.name).trim(),
        dosage: m.dosage || '',
        pattern: pattern.join('-'),
        frequency: m.frequency || `${pattern.filter(Boolean).length}x daily`,
        mealRelation: meal,
        durationDays: Number(m.durationDays) || null,
        scheduledTimes: timesFromPattern(pattern, meal, routine),
        instructions: m.instructions || '',
        asNeeded: !!m.asNeeded,
        weekly: !!m.weekly,
      };
    });
}

const RX_PROMPT = `Extract every prescribed medicine as a JSON array. Each item: {"name": string (brand or generic as written), "dosage": string like "500 mg", "pattern": string in morning-afternoon-evening-night form like "1-0-0-1" (convert 1-0-1 → 1-0-0-1, BD → 1-0-0-1, TDS → 1-1-0-1, OD → 1-0-0-0, HS → 0-0-0-1), "mealRelation": one of before_food|with_food|after_food|any, "durationDays": number or null, "instructions": short string, "asNeeded": boolean, "weekly": boolean (true if taken once a week)}. Ignore lab tests, patient details and doctor details. Output JSON only.`;

export async function structurePrescription({ text, image, patientId, routine, names = {} }) {
  if (image) {
    const out = await callModel({ feature: 'prescription_vision', patientId, system: SAFETY_RULES, prompt: RX_PROMPT, image, json: true, temperature: 0 });
    const meds = out && normaliseMeds(parseJson(out), routine);
    if (meds?.length) return { meds, aiGenerated: true, mode: 'vision' };
  }
  const redactor = createRedactor(names);
  const safe = redactor.redact(text || '');
  if (safe.trim()) {
    const out = await callModel({ feature: 'prescription_text', patientId, system: SAFETY_RULES, prompt: `${RX_PROMPT}\n\nOCR text (de-identified):\n${safe}`, json: true, temperature: 0, redactions: redactor.counts() });
    const meds = out && normaliseMeds(parseJson(out), routine);
    if (meds?.length) return { meds, aiGenerated: true, mode: 'text', redactedText: safe };
  }
  return { meds: parsePrescriptionText(safe, routine), aiGenerated: false, mode: 'heuristic', redactedText: safe };
}

export const aiStatus = () => ({ enabled: aiEnabled(), provider: aiEnabled() ? 'gemini' : 'fallback', model: aiEnabled() ? env.ai.model : 'deterministic clinical templates' });


/* ---------------- Feature H: context-aware appointment / test reminders ---------------- */
export async function generateAppointmentMessage({ user, profile, appt, doctorName = 'your doctor', kind, note = '' }) {
  const lang = profile.preferredLanguage || 'en';
  const now = new Date();
  const d = new Date(appt.date);
  const dayDiff = Math.round((new Date(d.toDateString()) - new Date(now.toDateString())) / 86400000);
  const whenKey = dayDiff === 0 ? 'today' : dayDiff === 1 ? 'tomorrow' : 'on';
  const dateText = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const prep = appt.preparation || {};
  const stopTime = prep.fastingHours ? new Date(d.getTime() - prep.fastingHours * 3600000).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';
  const vars = { lang, kind, type: appt.type, purpose: appt.purpose || 'appointment', doctor: '[DOCTOR]', whenKey, dateText, time, fastingHours: prep.fastingHours || 0, stopTime, documents: prep.documents || [], instructions: prep.instructions || '' };
  const template = appointmentTemplate(vars);
  const redactor = createRedactor({ PATIENT: user.name, DOCTOR: doctorName });

  let text = null;
  if (profile.consent?.allowAIPersonalization !== false) {
    const context = [
      `Reminder type: ${{ three_days: 'early reminder 3 days before (patient has missed appointments before)', day_before: 'day-before reminder', fasting_start: 'start-fasting-now reminder the night before', two_hours: 'leave-soon reminder 2 hours before', doctor_extra: 'extra reminder requested by the doctor (patient often misses visits)' }[kind] || kind}`,
      `Appointment: ${appt.type.replace('_', ' ')} — ${appt.purpose || 'visit'} with [DOCTOR], ${whenKey === 'on' ? `on ${dateText}` : whenKey} at ${time}`,
      prep.fastingHours ? `Fasting: no food for ${prep.fastingHours} hours before, i.e. last food by ${stopTime}; water allowed` : 'No fasting needed',
      prep.documents?.length ? `Bring: ${prep.documents.join(', ')}` : '',
      prep.instructions ? `Other instructions: ${redactor.redact(prep.instructions)}` : '',
      note ? `Personal note from the doctor to include: ${redactor.redact(note)}` : '',
    ].filter(Boolean).join('\n');
    const prompt = `${context}\n\nWrite ONE WhatsApp message of at most 60 words in ${LANG_NAMES[lang]}. Address the patient as [PATIENT] and the doctor as [DOCTOR]. Include every preparation step and document above, nothing else. Warm, simple, no blame. Do not add reply options.`;
    text = await callModel({ feature: `appointment:${kind}`, patientId: user._id, system: `You write appointment reminders for an Indian hospital.\n${SAFETY_RULES}`, prompt, temperature: 0.6, redactions: redactor.counts() });
  }
  const display = { PATIENT: user.name.split(' ')[0], DOCTOR: doctorName };
  let body = redactor.restore(text || template, display);
  if (text && kind !== 'fasting_start') body += `\n\n${confirmLine(lang)}`;
  if (note && !text) body += `\n${note}`;
  return { text: body, aiGenerated: !!text, language: lang };
}

const confirmLine = (lang) => ({ en: 'Reply 1 to confirm you\'re coming.', hi: 'आप आ रहे हैं, यह बताने के लिए 1 भेजें।', te: 'మీరు వస్తున్నారని నిర్ధారించడానికి 1 పంపండి.' }[lang] || 'Reply 1 to confirm you\'re coming.');