/**
 * De-identification layer. Every piece of text that leaves the server for an LLM passes through here.
 * Known people are replaced by role placeholders ([PATIENT], [DOCTOR], [CAREGIVER]) that the model is told
 * to keep verbatim; the server swaps the real names back in after the response returns.
 * Generic identifiers (phones, emails, Aadhaar/ABHA numbers, names on prescription letterheads) are masked.
 */
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const PATTERNS = [
  { type: 'EMAIL', early: true, re: /[\w.+-]+@[\w-]+\.[\w.-]+/g, token: '[EMAIL]' },
  { type: 'PHONE', early: true, re: /\+\d{10,13}\b|(\+?\d{1,3}[ -]?)?\b\d{5}[ -]?\d{5}\b/g, token: '[PHONE]' },
  { type: 'ABHA', early: true, re: /\b\d{2}-\d{4}-\d{4}-\d{4}\b/g, token: '[HEALTH_ID]' },
  { type: 'AADHAAR', early: true, re: /\b\d{4} \d{4} \d{4}\b|\b\d{12}\b/g, token: '[GOV_ID]' },
  { type: 'LABELLED_NAME', re: /\b(patient(?:'s)?\s*name|pt\.?\s*name)\s*[:\-]\s*[^\n,|]+/gi, token: (m, label) => `${label}: [NAME]` },
  { type: 'LABELLED_NAME', re: /^(\s*name)\s*[:\-]\s*[^\n,|]+/gim, token: (m, label) => `${label}: [NAME]` },
  { type: 'ADDRESS', re: /\b(address|addr)\s*[:\-]\s*[^\n]+/gi, token: (m, label) => `${label}: [ADDRESS]` },
  { type: 'REG_NO', re: /\b(reg(?:istration)?\.?\s*no\.?|uhid|mrn|op\s*no\.?|ip\s*no\.?)\s*[:\-]?\s*[\w/-]+/gi, token: (m, label) => `${label}: [ID]` },
  { type: 'CLINICIAN', re: /\bDr\.?[ \t]+[A-Z][a-zA-Z]+(?:[ \t]+[A-Z][a-zA-Z.]*){0,3}/g, token: 'Dr. [CLINICIAN]' },
];

export function createRedactor(entities = {}) {
  const known = Object.entries(entities).filter(([, v]) => v && typeof v === 'string');
  const counts = {};
  const bump = (k) => { counts[k] = (counts[k] || 0) + 1; };

  function applyPatterns(text, early) {
    for (const p of PATTERNS.filter((x) => !!x.early === early)) {
      text = text.replace(p.re, (...args) => {
        bump(p.type);
        return typeof p.token === 'function' ? p.token(...args) : p.token;
      });
    }
    return text;
  }

  function redact(input) {
    if (!input) return input;
    let text = applyPatterns(String(input), true); // contact details and government IDs
    // Known people: full name first, then each name token (3+ letters, ignoring honorifics)
    for (const [role, full] of known) {
      const variants = [full, ...full.replace(/^(dr|mr|mrs|ms)\.?\s+/i, '').split(/\s+/)]
        .filter((t) => t && t.replace(/\./g, '').length >= 3 && !/^(dr|mr|mrs|ms)\.?$/i.test(t));
      for (const v of variants) {
        const re = new RegExp(`(?<![\\w\\[])${escapeRe(v)}(?![\\w\\]])`, 'gi');
        text = text.replace(re, () => { bump(role); return `[${role}]`; });
      }
    }
    return applyPatterns(text, false); // labelled names, addresses, record numbers, other clinicians
  }

  function restore(output, display = {}) {
    if (!output) return output;
    let text = String(output);
    for (const [role, full] of known) {
      const shown = display[role] || full;
      text = text.replace(new RegExp(`\\[${role}\\]`, 'g'), shown);
    }
    return text;
  }

  return { redact, restore, counts: () => ({ ...counts }) };
}
