export function normalizePhone(raw = '') {
  let p = String(raw).replace(/^whatsapp:/i, '').replace(/[\s\-()]/g, '');
  if (!p) return '';
  if (/^\d{10}$/.test(p)) p = `+91${p}`; // Indian 10-digit mobile number
  if (!p.startsWith('+')) p = `+${p}`;
  return p;
}
