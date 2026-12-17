// Deterministic multilingual message templates (English, Hindi, Telugu).
// Used directly when AI is unavailable, and always for the reply instructions so inbound parsing is reliable.
export const LANG_NAMES = { en: 'English', hi: 'Hindi (Devanagari script)', te: 'Telugu (Telugu script)' };

const SLOT_WORD = {
  en: { morning: 'mornings', afternoon: 'afternoons', evening: 'evenings', night: 'nights' },
  hi: { morning: 'सुबह', afternoon: 'दोपहर', evening: 'शाम', night: 'रात' },
  te: { morning: 'ఉదయం', afternoon: 'మధ్యాహ్నం', evening: 'సాయంత్రం', night: 'రాత్రి' },
};

const T = {
  meal: {
    en: { before_food: 'Please take it before your meal.', with_food: 'Please take it with your meal.', after_food: 'Please take it after your meal.', any: '' },
    hi: { before_food: 'कृपया इसे भोजन से पहले लें।', with_food: 'कृपया इसे भोजन के साथ लें।', after_food: 'कृपया इसे भोजन के बाद लें।', any: '' },
    te: { before_food: 'దయచేసి భోజనానికి ముందు వేసుకోండి.', with_food: 'దయచేసి భోజనంతో పాటు వేసుకోండి.', after_food: 'దయచేసి భోజనం తర్వాత వేసుకోండి.', any: '' },
  },
  busy: {
    en: 'We know {SLOT} can get busy. ',
    hi: 'हम जानते हैं कि {SLOT} में व्यस्तता रहती है। ',
    te: '{SLOT} సమయంలో పని ఒత్తిడి ఎక్కువగా ఉంటుందని మాకు తెలుసు. ',
  },
  reminder: {
    gentle: {
      en: 'Hi [PATIENT], it\'s time for your {MED} ({DOSE}). {MEAL} Taking it on time keeps your treatment working well.',
      hi: 'नमस्ते [PATIENT], आपकी {MED} ({DOSE}) लेने का समय हो गया है। {MEAL} समय पर दवा लेने से इलाज बेहतर काम करता है।',
      te: 'నమస్కారం [PATIENT], మీ {MED} ({DOSE}) వేసుకునే సమయం అయ్యింది. {MEAL} సమయానికి మందు వేసుకుంటే చికిత్స బాగా పనిచేస్తుంది.',
    },
    motivational: {
      en: '[PATIENT], you\'ve got this! Your {MED} ({DOSE}) is due now. {MEAL} Every dose on time is a step toward steadier health.',
      hi: '[PATIENT], आप बहुत अच्छा कर रहे हैं! अब आपकी {MED} ({DOSE}) का समय है। {MEAL} समय पर ली गई हर खुराक बेहतर सेहत की ओर एक कदम है।',
      te: '[PATIENT], మీరు చాలా బాగా చేస్తున్నారు! ఇప్పుడు మీ {MED} ({DOSE}) సమయం. {MEAL} సమయానికి వేసుకునే ప్రతి మోతాదు మంచి ఆరోగ్యం వైపు ఒక అడుగు.',
    },
    direct: {
      en: 'Reminder for [PATIENT]: {MED} {DOSE} is due now. {MEAL}',
      hi: '[PATIENT] के लिए रिमाइंडर: {MED} {DOSE} लेने का समय अभी है। {MEAL}',
      te: '[PATIENT] గారికి రిమైండర్: {MED} {DOSE} ఇప్పుడు వేసుకోవాలి. {MEAL}',
    },
  },
  followup: {
    en: 'Just checking in, [PATIENT] — have you taken your {MED} yet?',
    hi: '[PATIENT], क्या आपने अपनी {MED} ले ली?',
    te: '[PATIENT], మీరు మీ {MED} వేసుకున్నారా?',
  },
  checkin: {
    en: 'Hi [PATIENT], your {TIME} dose of {MED} was missed. That\'s okay. Check your instructions or ask your pharmacist what to do, and don\'t take a double dose unless your doctor told you to.',
    hi: 'नमस्ते [PATIENT], आपकी {TIME} वाली {MED} की खुराक छूट गई। कोई बात नहीं। क्या करना है यह अपने निर्देशों में देखें या फार्मासिस्ट से पूछें, और डॉक्टर के कहे बिना दोहरी खुराक न लें।',
    te: 'నమస్కారం [PATIENT], మీ {TIME} {MED} మోతాదు తప్పిపోయింది. పరవాలేదు. ఏం చేయాలో మీ సూచనల్లో చూడండి లేదా ఫార్మసిస్ట్‌ను అడగండి. డాక్టర్ చెప్పకపోతే రెండు మోతాదులు ఒకేసారి వేసుకోకండి.',
  },
  replyHelp: {
    en: 'Reply 1 if taken, 2 to skip, 3 to remind me in 15 min.',
    hi: 'दवा ले ली हो तो 1 भेजें, छोड़नी हो तो 2, 15 मिनट बाद याद दिलाने के लिए 3।',
    te: 'వేసుకుంటే 1, దాటవేయడానికి 2, 15 నిమిషాల తర్వాత గుర్తు చేయడానికి 3 పంపండి.',
  },
  taken: {
    en: 'Great job, [PATIENT]! {MED} is marked as taken. ✅',
    hi: 'बहुत बढ़िया, [PATIENT]! {MED} ली गई के रूप में दर्ज हो गई। ✅',
    te: 'చాలా బాగుంది, [PATIENT]! {MED} వేసుకున్నట్లు నమోదు చేశాం. ✅',
  },
  skipped: {
    en: 'Okay, {MED} is marked as skipped. If something is stopping you from taking it, tell your doctor at your next visit.',
    hi: 'ठीक है, {MED} छोड़ी गई के रूप में दर्ज है। अगर कोई परेशानी है तो अगली मुलाकात में डॉक्टर को बताएं।',
    te: 'సరే, {MED} దాటవేసినట్లు నమోదు చేశాం. ఏదైనా ఇబ్బంది ఉంటే తదుపరి సందర్శనలో డాక్టర్‌కు చెప్పండి.',
  },
  snoozed: {
    en: 'No problem — I\'ll remind you again in 15 minutes.',
    hi: 'ठीक है — 15 मिनट बाद फिर याद दिलाऊँगा।',
    te: 'సరే — 15 నిమిషాల తర్వాత మళ్ళీ గుర్తు చేస్తాను.',
  },
  nothingPending: {
    en: 'You have no dose waiting for a reply right now. You can also ask me any question about your medicines.',
    hi: 'अभी कोई खुराक जवाब के लिए बाकी नहीं है। आप अपनी दवाओं के बारे में कोई भी सवाल पूछ सकते हैं।',
    te: 'ప్రస్తుతం జవాబు కోసం ఎదురుచూస్తున్న మోతాదు ఏదీ లేదు. మీ మందుల గురించి ఏ ప్రశ్న అయినా అడగవచ్చు.',
  },
  caregiverNudge: {
    en: '[PATIENT], [CAREGIVER] is thinking of you. Gentle reminder to take your medicines on time today. 💚',
    hi: '[PATIENT], [CAREGIVER] आपको याद कर रहे हैं। आज अपनी दवाएं समय पर लेना न भूलें। 💚',
    te: '[PATIENT], [CAREGIVER] మిమ్మల్ని గుర్తు చేసుకుంటున్నారు. ఈరోజు మీ మందులు సమయానికి వేసుకోవడం మర్చిపోకండి. 💚',
  },
  emergency: {
    en: 'This could be an emergency. Please call 108 for an ambulance or go to the nearest emergency department now, and tell someone near you. I can\'t assess symptoms, but your care team can help.',
    hi: 'यह आपात स्थिति हो सकती है। कृपया अभी 108 पर एम्बुलेंस बुलाएं या नज़दीकी इमरजेंसी विभाग जाएं, और पास के किसी व्यक्ति को बताएं।',
    te: 'ఇది అత్యవసర పరిస్థితి కావచ్చు. దయచేసి వెంటనే 108కి కాల్ చేసి అంబులెన్స్ పిలవండి లేదా దగ్గరలోని ఎమర్జెన్సీ విభాగానికి వెళ్లండి, మీ దగ్గర ఉన్నవారికి చెప్పండి.',
  },
  selfHarm: {
    en: 'I\'m really glad you told me. You deserve support right now. Please call Tele-MANAS at 14416 (free, 24x7) or 108 if you are in immediate danger, and reach out to someone you trust.',
    hi: 'आपने बताया, यह अच्छा किया। आपको अभी सहारे की ज़रूरत है। कृपया Tele-MANAS 14416 (मुफ़्त, 24x7) पर कॉल करें, या तुरंत खतरा हो तो 108 पर, और किसी भरोसेमंद व्यक्ति से बात करें।',
    te: 'మీరు చెప్పినందుకు సంతోషం. మీకు ఇప్పుడు సహాయం అవసరం. దయచేసి Tele-MANAS 14416 (ఉచితం, 24x7)కి కాల్ చేయండి, తక్షణ ప్రమాదం ఉంటే 108కి, మరియు మీరు నమ్మే వారితో మాట్లాడండి.',
  },
};

const fill = (str, vars) => str.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? '')).replace(/\s{2,}/g, ' ').trim();
const pick = (group, lang) => group[lang] || group.en;

export function reminderTemplate({ lang = 'en', tone = 'gentle', med, dose, meal = 'any', slot, vulnerable }) {
  const base = fill(pick(T.reminder[tone] || T.reminder.gentle, lang), { MED: med, DOSE: dose, MEAL: pick(T.meal, lang)[meal] || '' });
  const prefix = vulnerable && slot ? fill(pick(T.busy, lang), { SLOT: pick(SLOT_WORD, lang)[slot] }) + ' ' : '';
  return prefix + base;
}

export const followUpTemplate = ({ lang = 'en', med }) => fill(pick(T.followup, lang), { MED: med });
export const checkInTemplate = ({ lang = 'en', med, time }) => fill(pick(T.checkin, lang), { MED: med, TIME: time });
export const replyHelp = (lang = 'en') => pick(T.replyHelp, lang);
export const responseTemplate = (kind, { lang = 'en', med = '' } = {}) => fill(pick(T[kind], lang), { MED: med });
export const caregiverNudgeTemplate = (lang = 'en') => pick(T.caregiverNudge, lang);
export const safetyTemplate = (kind, lang = 'en') => pick(kind === 'self_harm' ? T.selfHarm : T.emergency, lang);


/* ---------------- Appointment & test reminders ---------------- */
const APPT = {
  type: {
    en: { consultation: 'consultation', follow_up: 'follow-up visit', lab_test: 'lab test', procedure: 'procedure' },
    hi: { consultation: 'डॉक्टर से मुलाकात', follow_up: 'फॉलो-अप मुलाकात', lab_test: 'लैब टेस्ट', procedure: 'प्रक्रिया' },
    te: { consultation: 'డాక్టర్ సంప్రదింపు', follow_up: 'ఫాలో-అప్ సందర్శన', lab_test: 'ల్యాబ్ పరీక్ష', procedure: 'ప్రక్రియ' },
  },
  when: {
    en: { today: 'today', tomorrow: 'tomorrow', on: 'on {DATE}' },
    hi: { today: 'आज', tomorrow: 'कल', on: '{DATE} को' },
    te: { today: 'ఈరోజు', tomorrow: 'రేపు', on: '{DATE}న' },
  },
  opening: {
    en: 'Hi [PATIENT], your {TYPE} ({PURPOSE}) with {DOCTOR} is {WHEN} at {TIME}.',
    hi: 'नमस्ते [PATIENT], {DOCTOR} के साथ आपकी {TYPE} ({PURPOSE}) {WHEN} {TIME} बजे है।',
    te: 'నమస్కారం [PATIENT], {DOCTOR} గారితో మీ {TYPE} ({PURPOSE}) {WHEN} {TIME}కి ఉంది.',
  },
  fasting: {
    en: 'Please don\'t eat for {H} hours before the test: last food by {STOP}. Water is fine.',
    hi: 'टेस्ट से {H} घंटे पहले कुछ न खाएं: आखिरी भोजन {STOP} तक। पानी पी सकते हैं।',
    te: 'పరీక్షకు {H} గంటల ముందు నుంచి ఏమీ తినకండి: చివరి భోజనం {STOP} లోపు. నీళ్లు తాగవచ్చు.',
  },
  fastingNow: {
    en: '[PATIENT], please start fasting now for your {PURPOSE} tomorrow at {TIME}. No food after this; water is fine.',
    hi: '[PATIENT], कल {TIME} बजे के {PURPOSE} के लिए अभी से उपवास शुरू करें। अब कुछ न खाएं; पानी पी सकते हैं।',
    te: '[PATIENT], రేపు {TIME}కి ఉన్న {PURPOSE} కోసం ఇప్పటి నుంచి ఉపవాసం ప్రారంభించండి. ఇక ఏమీ తినకండి; నీళ్లు తాగవచ్చు.',
  },
  documents: { en: 'Please bring: {DOCS}.', hi: 'कृपया साथ लाएं: {DOCS}।', te: 'దయచేసి తీసుకురండి: {DOCS}.' },
  extra: {
    en: 'Your care team asked us to remind you — they\'re keen to see you.',
    hi: 'आपकी केयर टीम ने याद दिलाने को कहा है — वे आपसे मिलना चाहते हैं।',
    te: 'మీ కేర్ టీమ్ గుర్తు చేయమని చెప్పింది — వారు మిమ్మల్ని కలవాలనుకుంటున్నారు.',
  },
  confirm: {
    en: 'Reply 1 to confirm you\'re coming.',
    hi: 'आप आ रहे हैं, यह बताने के लिए 1 भेजें।',
    te: 'మీరు వస్తున్నారని నిర్ధారించడానికి 1 పంపండి.',
  },
  confirmed: {
    en: 'Thanks, [PATIENT]! Your appointment on {DATE} at {TIME} is confirmed. ✅',
    hi: 'धन्यवाद, [PATIENT]! {DATE} को {TIME} बजे की आपकी मुलाकात पक्की हो गई। ✅',
    te: 'ధన్యవాదాలు, [PATIENT]! {DATE} {TIME}కి మీ అపాయింట్‌మెంట్ నిర్ధారించబడింది. ✅',
  },
};

export function appointmentTemplate({ lang = 'en', kind, type, purpose, doctor, whenKey, dateText, time, fastingHours, stopTime, documents = [], instructions = '' }) {
  if (kind === 'fasting_start') return fill(pick(APPT.fastingNow, lang), { PURPOSE: purpose, TIME: time });
  const when = fill(pick(APPT.when, lang)[whenKey], { DATE: dateText });
  const parts = [fill(pick(APPT.opening, lang), { TYPE: pick(APPT.type, lang)[type] || type, PURPOSE: purpose, DOCTOR: doctor, WHEN: when, TIME: time })];
  if (fastingHours > 0) parts.push(fill(pick(APPT.fasting, lang), { H: fastingHours, STOP: stopTime }));
  if (documents.length) parts.push(fill(pick(APPT.documents, lang), { DOCS: documents.join(', ') }));
  if (instructions && lang === 'en') parts.push(instructions);
  if (kind === 'doctor_extra' || kind === 'three_days') parts.push(pick(APPT.extra, lang));
  parts.push(pick(APPT.confirm, lang));
  return parts.join(' ');
}

export const appointmentConfirmedTemplate = (lang, dateText, time) => fill(pick(APPT.confirmed, lang), { DATE: dateText, TIME: time });