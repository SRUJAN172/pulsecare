import * as M from '../models/index.js';
import { planDay } from '../services/reminderEngine.js';
import { reminderTemplate, replyHelp, responseTemplate, checkInTemplate } from '../services/ai/templates.js';
import { ARMS } from '../services/adaptive/bandit.js';
import { getPatientStats } from '../services/adherenceService.js';
import { combine, dateStr, daysAgo, addMins, timeOfDay, to12h } from '../utils/time.js';

const PASSWORD = 'Demo123!';

export const DEMO_ACCOUNTS = [
  { role: 'patient', email: 'patient@example.com', password: PASSWORD, name: 'Ramesh Kumar', persona: '58, type 2 diabetes and hypertension, gets reminders in Telugu, often misses the 2 PM dose' },
  { role: 'caregiver', email: 'caregiver@example.com', password: PASSWORD, name: 'Priya Kumar', persona: 'Ramesh\'s daughter, follows his doses from her phone' },
  { role: 'doctor', email: 'doctor@example.com', password: PASSWORD, name: 'Dr. Ananya Rao', persona: 'Endocrinologist with 4 patients on PulseCare' },
  { role: 'hospital', email: 'hospital@example.com', password: PASSWORD, name: 'Sunrise Multispeciality Hospital', persona: 'Facility administration, Hyderabad' },
];

// Deterministic RNG so every reset produces the same story
function rng(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DOCTORS = [
  { key: 'ananya', name: 'Dr. Ananya Rao', email: 'doctor@example.com', phone: '+919876500101', specialization: 'Endocrinology & Diabetology', department: 'Endocrinology', experience: 12, license: 'TSMC-48213' },
  { key: 'vikram', name: 'Dr. Vikram Reddy', email: 'vikram@example.com', phone: '+919876500102', specialization: 'Interventional Cardiology', department: 'Cardiology', experience: 15, license: 'TSMC-39102' },
  { key: 'sana', name: 'Dr. Sana Fatima', email: 'sana@example.com', phone: '+919876500103', specialization: 'Internal Medicine', department: 'Internal Medicine', experience: 8, license: 'TSMC-55871' },
];

const PATIENTS = [
  {
    key: 'ramesh', name: 'Ramesh Kumar', email: 'patient@example.com', phone: '+919876500001', age: 58, gender: 'male', conditions: ['Type 2 Diabetes', 'Hypertension'],
    lang: 'te', style: 'gentle', doctor: 'ananya', whatsapp: true,
    routine: { wake: '06:00', breakfast: '08:00', lunch: '14:30', dinner: '20:30', sleep: '22:30' },
    meds: [
      { name: 'Metformin', dosage: '500 mg', times: ['08:15', '14:00'], meal: 'with_food', window: [30, 90], qty: 40, instr: 'Take 1 tab PO BID with meals. Do not chew or crush. Monitor for GI distress.', simple: '• Take 1 tablet by mouth twice a day, with breakfast and with lunch.\n• Swallow it whole with water — do not chew or break it.\n• Tell your doctor if you get stomach upset (pain, nausea, loose motions).' },
      { name: 'Telmisartan', dosage: '40 mg', times: ['08:00'], meal: 'any', window: [60, 120], qty: 5, instr: '1 tab OD in the morning. Monitor for dizziness on standing (hypotension).', simple: '• Take 1 tablet once a day in the morning.\n• Stand up slowly — tell your doctor if you feel dizzy.' },
      { name: 'Atorvastatin', dosage: '10 mg', times: ['21:30'], meal: 'after_food', window: [60, 90], qty: 26, instr: '1 tab HS after dinner.', simple: '• Take 1 tablet at bedtime, after dinner.' },
    ],
    probs: { morning: 0.96, afternoon: 0.3, evening: 0.85, night: 0.84 },
    skipReasons: ['At work, tablets were at home', 'Felt nauseous after lunch'],
  },
  {
    key: 'lakshmi', name: 'Lakshmi Devi', email: 'lakshmi@example.com', phone: '+919876500011', age: 67, gender: 'female', conditions: ['Type 2 Diabetes', 'Hypothyroidism'],
    lang: 'hi', style: 'gentle', doctor: 'ananya',
    routine: { wake: '05:30', breakfast: '07:30', lunch: '13:00', dinner: '20:00', sleep: '21:30' },
    meds: [
      { name: 'Levothyroxine', dosage: '50 mcg', times: ['06:30'], meal: 'before_food', window: [15, 30], qty: 30, instr: '1 tab OD on empty stomach, 30 min AC breakfast.' },
      { name: 'Glimepiride', dosage: '1 mg', times: ['07:15'], meal: 'before_food', window: [15, 30], qty: 28, instr: '1 tab OD AC breakfast. Monitor for hypoglycemia.' },
      { name: 'Metformin', dosage: '1000 mg', times: ['20:00'], meal: 'with_food', window: [30, 60], qty: 30, instr: '1 tab with dinner.' },
    ],
    probs: { morning: 0.7, afternoon: 0.6, evening: 0.45, night: 0.45 },
    skipReasons: ['Forgot to buy refill'],
    forceRecentMisses: 4,
  },
  {
    key: 'arjun', name: 'Arjun Reddy', email: 'arjun@example.com', phone: '+919876500012', age: 34, gender: 'male', conditions: ['Prediabetes', 'Hypertension'],
    lang: 'en', style: 'direct', doctor: 'ananya',
    meds: [{ name: 'Amlodipine', dosage: '5 mg', times: ['09:00'], meal: 'any', window: [60, 120], qty: 25, instr: '1 tab OD.' }],
    probs: { morning: 0.97 },
  },
  {
    key: 'meera', name: 'Meera Iyer', email: 'meera@example.com', phone: '+919876500013', age: 45, gender: 'female', conditions: ['PCOS', 'Hypothyroidism'],
    lang: 'en', style: 'motivational', doctor: 'ananya',
    meds: [
      { name: 'Levothyroxine', dosage: '75 mcg', times: ['07:00'], meal: 'before_food', window: [15, 30], qty: 30, instr: '1 tab OD empty stomach.' },
      { name: 'Metformin', dosage: '500 mg', times: ['13:30'], meal: 'with_food', window: [30, 60], qty: 30, instr: '1 tab with lunch.' },
    ],
    probs: { morning: 0.92, afternoon: 0.72 },
  },
  {
    key: 'suresh', name: 'Suresh Babu', email: 'suresh@example.com', phone: '+919876500014', age: 61, gender: 'male', conditions: ['Coronary artery disease', 'Hypertension'],
    lang: 'te', style: 'gentle', doctor: 'vikram',
    meds: [
      { name: 'Aspirin', dosage: '75 mg', times: ['09:00'], meal: 'after_food', window: [60, 90], qty: 30, instr: '1 tab OD PC breakfast.' },
      { name: 'Metoprolol', dosage: '25 mg', times: ['09:00', '21:00'], meal: 'any', window: [30, 60], qty: 40, instr: '1 tab BID. Do not stop abruptly.' },
    ],
    probs: { morning: 0.82, night: 0.62 },
  },
  {
    key: 'fatima', name: 'Fatima Begum', email: 'fatima@example.com', phone: '+919876500015', age: 52, gender: 'female', conditions: ['Atrial fibrillation'],
    lang: 'hi', style: 'gentle', doctor: 'vikram',
    meds: [{ name: 'Apixaban', dosage: '5 mg', times: ['09:00', '21:00'], meal: 'any', window: [30, 30], qty: 50, critical: true, instr: '1 tab BID, 12 hours apart. Do not skip doses.' }],
    probs: { morning: 0.93, night: 0.88 },
  },
  {
    key: 'kiran', name: 'Kiran Rao', email: 'kiran@example.com', phone: '+919876500016', age: 29, gender: 'male', conditions: ['Asthma'],
    lang: 'en', style: 'direct', doctor: 'sana',
    meds: [{ name: 'Montelukast', dosage: '10 mg', times: ['21:00'], meal: 'any', window: [60, 90], qty: 20, instr: '1 tab HS.' }],
    probs: { night: 0.92 },
  },
];

const between = (r, [a, b]) => Math.round(a + r() * (b - a));

export async function seedDatabase({ quiet = false } = {}) {
  const log = (...a) => !quiet && console.log(...a);
  const now = new Date();
  const today = dateStr(now);
  const r = rng(20261011);

  for (const model of Object.values(M)) await model.deleteMany({});

  /* ---------- Hospital, doctors ---------- */
  const hospital = await M.User.create({ name: 'Sunrise Multispeciality Hospital', email: 'hospital@example.com', password: PASSWORD, role: 'hospital', phone: '+914023456789' });
  await M.HospitalProfile.create({ userId: hospital._id, hospitalName: 'Sunrise Multispeciality Hospital', address: 'Road No. 12, Banjara Hills, Hyderabad, Telangana', contactNumber: '+91 40 2345 6789', departments: ['Endocrinology', 'Cardiology', 'Internal Medicine'] });
  const doctors = {};
  for (const d of DOCTORS) {
    const u = await M.User.create({ name: d.name, email: d.email, password: PASSWORD, role: 'doctor', phone: d.phone });
    await M.DoctorProfile.create({ userId: u._id, specialization: d.specialization, department: d.department, hospitalId: hospital._id, licenseNumber: d.license, experience: d.experience });
    doctors[d.key] = { user: u, ...d };
  }

  /* ---------- Caregiver ---------- */
  const priya = await M.User.create({ name: 'Priya Kumar', email: 'caregiver@example.com', password: PASSWORD, role: 'caregiver', phone: '+919876500002' });

  const patients = {};
  for (const p of PATIENTS) {
    const doc = doctors[p.doctor];
    const u = await M.User.create({ name: p.name, email: p.email, password: PASSWORD, role: 'patient', phone: p.phone });
    const profile = await M.PatientProfile.create({
      userId: u._id, age: p.age, gender: p.gender, conditions: p.conditions, preferredLanguage: p.lang, reminderStyle: p.style,
      routine: p.routine || undefined, channels: { inApp: true, whatsapp: !!p.whatsapp, sms: false }, whatsappPhone: p.phone,
      doctorId: doc.user._id, hospitalId: hospital._id, department: doc.department,
      emergencyContact: p.key === 'ramesh' ? { name: 'Priya Kumar', phone: '+919876500002', relation: 'Daughter' } : undefined,
    });
    const meds = [];
    for (const m of p.meds) {
      meds.push(await M.Medication.create({
        patientId: u._id, doctorId: doc.user._id, name: m.name, dosage: m.dosage, frequency: `${m.times.length}x daily`, scheduledTimes: m.times,
        mealRelation: m.meal, allowedWindow: { beforeMins: m.window[0], afterMins: m.window[1] }, criticalTiming: !!m.critical,
        instructions: m.instr, simplifiedInstructions: m.simple || '', startDate: daysAgo(45), stock: { quantity: m.qty, perDose: 1 },
      }));
    }
    patients[p.key] = { user: u, profile, meds, def: p };
  }

  /* ---------- 14 days of adherence history + bandit learning ---------- */
  for (const { user, meds, def } of Object.values(patients)) {
    const records = [];
    const stats = {};
    for (let d = 14; d >= 1; d -= 1) {
      const day = dateStr(daysAgo(d, now));
      for (const med of meds) {
        for (const slot of med.scheduledTimes) {
          const tod = timeOfDay(slot);
          let p = def.probs[tod] ?? 0.85;
          if (def.key === 'ramesh' && tod === 'afternoon' && d <= 6) p = 0.55; // improving since anchor strategy kicked in
          let status = r() < p ? 'taken' : r() < 0.3 ? 'skipped' : 'missed';
          let latency = tod === 'afternoon' && def.key === 'ramesh' ? between(r, [35, 85]) : between(r, [2, 22]);
          // Scripted recent story for the demo
          if (def.key === 'ramesh' && d <= 3) {
            if (tod !== 'afternoon') status = 'taken';
            else if (d === 1) status = 'missed';
            else { status = 'taken'; latency = d === 2 ? 70 : 55; }
          }
          if (def.forceRecentMisses && d <= 2 && tod !== 'morning') status = 'missed';
          const scheduledFor = combine(day, slot);
          const rec = { patientId: user._id, medicationId: med._id, status, slotTime: slot, scheduledFor, timeOfDay: tod, source: 'app' };
          if (status === 'taken') Object.assign(rec, { respondedAt: addMins(scheduledFor, latency), latencyMins: latency });
          if (status === 'skipped') Object.assign(rec, { respondedAt: addMins(scheduledFor, 10), latencyMins: 10, skipReason: def.skipReasons?.[Math.floor(r() * def.skipReasons.length)] || 'Not specified' });
          records.push(rec);
          // Bandit: pretend each historical reminder used a random strategy and learn from its outcome
          const key = `${med._id}|${slot}`;
          const st = (stats[key] ||= { medicationId: med._id, slotTime: slot, arms: ARMS.map((a) => ({ armId: a.id, alpha: 1, beta: 1, pulls: 0 })) });
          const arm = st.arms[Math.floor(r() * st.arms.length)];
          const reward = status === 'taken' ? (latency <= 30 ? 1 : 0.5) : 0;
          arm.alpha += reward; arm.beta += 1 - reward; arm.pulls += 1;
        }
      }
    }
    await M.AdherenceRecord.insertMany(records);
    if (def.key === 'ramesh') {
      // The afternoon story: matching the reminder to his late lunch is what works
      const aft = Object.values(stats).find((s) => s.slotTime === '14:00');
      aft.arms = [
        { armId: 'on_time_gentle', alpha: 1.5, beta: 4.5, pulls: 4 },
        { armId: 'routine_anchor', alpha: 5.5, beta: 1.5, pulls: 5 },
        { armId: 'early_motivational', alpha: 1, beta: 3, pulls: 2 },
        { armId: 'nudge_followup', alpha: 2.5, beta: 2.5, pulls: 3 },
      ];
    }
    await M.StrategyStat.insertMany(Object.values(stats).map((s) => ({ ...s, patientId: user._id })));
  }

  /* ---------- Today's plan; settle doses whose window already closed ---------- */
  for (const { user, profile, meds, def } of Object.values(patients)) {
    await planDay(user._id, today, now);
    const todays = await M.Reminder.find({ patientId: user._id, doseDate: today });
    for (const rem of todays) {
      if (rem.windowEnd > now) continue;
      const med = meds.find((m) => String(m._id) === String(rem.medicationId));
      const tod = timeOfDay(rem.slotTime);
      const status = def.key === 'ramesh' ? 'taken' : r() < (def.probs[tod] ?? 0.85) ? 'taken' : 'missed';
      const latency = def.key === 'ramesh' && tod === 'afternoon' ? 25 : between(r, [3, 20]);
      Object.assign(rem, {
        status, sentAt: rem.sendAt, language: profile.preferredLanguage, aiGenerated: false, channels: ['in_app'],
        messageText: `${reminderTemplate({ lang: profile.preferredLanguage, tone: rem.tone, med: med.name, dose: med.dosage, meal: med.mealRelation, slot: tod }).replace('[PATIENT]', user.name.split(' ')[0])}\n\n${replyHelp(profile.preferredLanguage)}`,
        responseSource: status === 'taken' ? 'app' : 'system',
        ...(status === 'taken' ? { respondedAt: addMins(rem.sendAt, latency), latencyMins: latency } : {}),
      });
      await rem.save();
      await M.AdherenceRecord.create({
        patientId: user._id, medicationId: rem.medicationId, reminderId: rem._id, status, slotTime: rem.slotTime, scheduledFor: rem.scheduledFor,
        timeOfDay: tod, source: 'app', ...(status === 'taken' ? { respondedAt: rem.respondedAt, latencyMins: latency } : {}),
      });
    }
  }

  /* ---------- Vitals (Ramesh: sugar rises the morning after a missed afternoon dose) ---------- */
  const ramesh = patients.ramesh;
  const missDays = new Set((await M.AdherenceRecord.find({ patientId: ramesh.user._id, status: 'missed' }).lean()).map((x) => dateStr(new Date(x.scheduledFor))));
  const vitals = [];
  for (let d = 14; d >= 0; d -= 1) {
    const day = daysAgo(d, now);
    const at = combine(dateStr(day), '07:00');
    if (at > now) continue;
    const afterMiss = missDays.has(dateStr(daysAgo(1, day)));
    vitals.push({ patientId: ramesh.user._id, type: 'blood_sugar', context: 'fasting', value: between(r, afterMiss ? [152, 176] : [118, 136]), takenAt: at });
    if (d % 2 === 0) vitals.push({ patientId: ramesh.user._id, type: 'blood_pressure', value: between(r, [126, 140]), value2: between(r, [80, 88]), takenAt: addMins(at, 10) });
  }
  const lakshmi = patients.lakshmi;
  for (let d = 10; d >= 1; d -= 2) vitals.push({ patientId: lakshmi.user._id, type: 'blood_sugar', context: 'fasting', value: between(r, [150, 190]), takenAt: combine(dateStr(daysAgo(d, now)), '07:00') });
  await M.VitalLog.insertMany(vitals);

  /* ---------- Caregiver link, appointments, tasks ---------- */
  await M.CaregiverLink.create({ caregiverId: priya._id, patientId: ramesh.user._id, relation: 'Daughter', permissions: { viewMedications: true, receiveAlerts: true, confirmDoses: true } });
  const at = (days, hm) => combine(dateStr(daysAgo(-days, now)), hm);
    const A = (patient, doctor, days, hm, extra) => ({ patientId: patients[patient].user._id, doctorId: doctors[doctor].user._id, hospitalId: hospital._id, date: at(days, hm), ...extra });
  const FOLLOW_UP_DOCS = ['Previous prescription', 'Sugar log or glucometer', 'Latest lab reports'];
  await M.Appointment.insertMany([
    // Ramesh: fasting lab test tomorrow + follow-up; history 3 attended, 1 missed (75%)
    A('ramesh', 'ananya', 1, '08:00', { type: 'lab_test', purpose: 'Fasting lipid profile', bookedBy: 'doctor', preparation: { fastingHours: 12, documents: ['Doctor\'s test request slip'], instructions: 'Water is allowed. Take your morning tablets only after the sample is collected.' } }),
    A('ramesh', 'ananya', 3, '11:00', { type: 'follow_up', purpose: 'Diabetes follow-up and HbA1c review', preparation: { fastingHours: 0, documents: FOLLOW_UP_DOCS, instructions: 'Bring all your current medicine strips.' } }),
    A('ramesh', 'ananya', -90, '10:30', { type: 'consultation', purpose: 'First diabetes consultation', status: 'completed' }),
    A('ramesh', 'ananya', -60, '10:30', { type: 'follow_up', purpose: 'Diabetes review', status: 'missed' }),
    A('ramesh', 'ananya', -45, '09:00', { type: 'follow_up', purpose: 'Rescheduled diabetes review', status: 'completed' }),
    A('ramesh', 'ananya', -30, '10:30', { type: 'follow_up', purpose: 'Diabetes review', status: 'completed', notes: 'Started Metformin 500 mg BID.' }),
    // Lakshmi: often misses visits (2 of 4 attended -> low)
    A('lakshmi', 'ananya', 2, '09:00', { type: 'lab_test', purpose: 'Fasting sugar and TSH', preparation: { fastingHours: 10, documents: ['Doctor\'s test request slip', 'Thyroid tablet strip'], instructions: 'Take the test before your thyroid tablet.' } }),
    A('lakshmi', 'ananya', 5, '10:30', { type: 'follow_up', purpose: 'Thyroid and sugar review', preparation: { documents: FOLLOW_UP_DOCS } }),
    A('lakshmi', 'ananya', -75, '10:00', { type: 'consultation', purpose: 'Diabetes consultation', status: 'completed' }),
    A('lakshmi', 'ananya', -50, '10:00', { type: 'follow_up', purpose: 'Sugar review', status: 'missed' }),
    A('lakshmi', 'ananya', -35, '11:30', { type: 'lab_test', purpose: 'HbA1c', status: 'completed' }),
    A('lakshmi', 'ananya', -20, '10:00', { type: 'follow_up', purpose: 'Sugar review', status: 'missed' }),
    // Others
    A('arjun', 'ananya', -40, '17:00', { type: 'consultation', purpose: 'BP review', status: 'completed' }),
    A('arjun', 'ananya', 10, '17:00', { type: 'follow_up', purpose: 'BP review', preparation: { documents: ['Home BP readings'] } }),
    A('meera', 'ananya', -28, '16:00', { type: 'follow_up', purpose: 'Thyroid review', status: 'completed' }),
    A('meera', 'ananya', -56, '16:00', { type: 'consultation', purpose: 'PCOS consultation', status: 'completed' }),
    A('meera', 'ananya', 5, '16:00', { type: 'follow_up', purpose: 'TSH results discussion', preparation: { documents: ['TSH report'] } }),
    A('suresh', 'vikram', -60, '12:00', { type: 'procedure', purpose: 'Angioplasty', status: 'completed' }),
    A('suresh', 'vikram', -30, '12:00', { type: 'follow_up', purpose: 'Post-angioplasty review', status: 'missed' }),
    A('suresh', 'vikram', 4, '12:00', { type: 'follow_up', purpose: 'Post-angioplasty review', preparation: { documents: ['Discharge summary', 'ECG reports'] } }),
    A('fatima', 'vikram', -30, '09:30', { type: 'follow_up', purpose: 'Anticoagulation check', status: 'completed' }),
    A('fatima', 'vikram', 9, '09:30', { type: 'lab_test', purpose: 'PT/INR blood test', preparation: { documents: ['Doctor\'s test request slip'] } }),
  ]);
  await M.HealthcareTask.insertMany([
    { patientId: ramesh.user._id, doctorId: doctors.ananya.user._id, type: 'lab_test', title: 'HbA1c blood test', description: 'Fasting not required. Visit the hospital lab before your follow-up.', dueDate: at(2, '09:00'), priority: 'high' },
    { patientId: ramesh.user._id, doctorId: doctors.ananya.user._id, type: 'vitals', title: 'Log fasting sugar every morning', description: 'Check before breakfast and log it in PulseCare.', dueDate: at(0, '07:30'), priority: 'medium' },
    { patientId: lakshmi.user._id, doctorId: doctors.ananya.user._id, type: 'lab_test', title: 'TSH and fasting glucose', dueDate: at(1, '08:00'), priority: 'high' },
  ]);

  /* ---------- Existing care-team alert for Lakshmi ---------- */
  const ls = await getPatientStats(lakshmi.user._id, now);
  await M.Alert.create({
    patientId: lakshmi.user._id, doctorId: doctors.ananya.user._id, hospitalId: hospital._id, level: 3, severity: ls.riskScore >= 55 ? 'high' : 'medium',
    missCount: ls.missesLast72h, riskScore: ls.riskScore, reason: `${ls.missesLast72h} missed doses in 72 hours (risk ${ls.riskScore}/100)`, aiGenerated: false,
    aiSummary: `${ls.missesLast72h} doses missed in the last 72 hours, mostly Metformin 1000 mg at 8:00 PM.\n14-day adherence ${ls.last14}%, risk ${ls.riskScore}/100.\nRecurring vulnerable window: ${ls.windows.byTimeOfDay.filter((w) => w.vulnerable).map((w) => w.slot).join(' and ') || 'evening'}.\nPatient reported "Forgot to buy refill" earlier this month — check stock and pharmacy access.\nSuggested action: phone call to confirm supply and evening routine before any regimen change.`,
  });

  /* ---------- A little WhatsApp history for the simulator ---------- */
  const y = dateStr(daysAgo(1, now));
  const met = ramesh.meds[0];
  const morningMsg = `${reminderTemplate({ lang: 'te', tone: 'gentle', med: met.name, dose: met.dosage, meal: met.mealRelation, slot: 'morning' }).replace('[PATIENT]', 'Ramesh')}\n\n${replyHelp('te')}`;
  const afternoonMsg = `${reminderTemplate({ lang: 'te', tone: 'gentle', med: met.name, dose: met.dosage, meal: met.mealRelation, slot: 'afternoon', vulnerable: true }).replace('[PATIENT]', 'Ramesh')}\n\n${replyHelp('te')}`;
  const phone = ramesh.user.phone;
  await M.MessageLog.insertMany([
    { patientId: ramesh.user._id, userId: ramesh.user._id, direction: 'outbound', channel: 'whatsapp', phone, body: morningMsg, createdAt: combine(y, '08:15') },
    { patientId: ramesh.user._id, userId: ramesh.user._id, direction: 'inbound', channel: 'whatsapp', phone, body: '1', status: 'received', createdAt: combine(y, '08:21') },
    { patientId: ramesh.user._id, userId: ramesh.user._id, direction: 'outbound', channel: 'whatsapp', phone, body: responseTemplate('taken', { lang: 'te', med: 'Metformin' }).replace('[PATIENT]', 'Ramesh'), createdAt: combine(y, '08:21') },
    { patientId: ramesh.user._id, userId: ramesh.user._id, direction: 'outbound', channel: 'whatsapp', phone, body: afternoonMsg, createdAt: combine(y, '14:30') },
    { patientId: ramesh.user._id, userId: ramesh.user._id, direction: 'outbound', channel: 'whatsapp', phone, body: checkInTemplate({ lang: 'te', med: 'Metformin', time: to12h('14:00') }).replace('[PATIENT]', 'Ramesh'), createdAt: combine(y, '15:45') },
  ]);

  await M.Notification.insertMany([
    { recipientId: doctors.ananya.user._id, type: 'care_alert', title: 'Care alert: Lakshmi Devi', message: `${ls.missesLast72h} missed doses in 72 hours`, priority: 'high', metadata: { patientId: lakshmi.user._id } },
    { recipientId: ramesh.user._id, type: 'task', title: 'HbA1c blood test due soon', message: 'Visit the hospital lab before your follow-up.' },
  ]);

  log(`[seed] Ready: ${PATIENTS.length} patients, ${DOCTORS.length} doctors, 1 caregiver, 1 hospital. Password for all accounts: ${PASSWORD}`);
  return { patients: Object.keys(patients).length };
}
