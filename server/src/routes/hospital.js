import { Router } from 'express';
import { User, PatientProfile, DoctorProfile, HospitalProfile, Alert, Appointment } from '../models/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncH, HttpError } from '../utils/http.js';
import { getPatientStats } from '../services/adherenceService.js';
import { notify } from '../services/channels/index.js';

const r = Router();
r.use(requireAuth, requireRole('hospital'));

// Facility admins see adherence numbers and risk, never medication names or diagnoses.
async function roster(hospitalId) {
  const profiles = await PatientProfile.find({ hospitalId }).populate('userId', 'name').populate('doctorId', 'name').lean();
  const out = [];
  for (const p of profiles.filter((x) => x.userId)) {
    const s = p.consent?.shareAdherenceWithDoctor === false ? null : await getPatientStats(p.userId._id);
    out.push({
      id: p.userId._id, name: p.userId.name, age: p.age, department: p.department,
      doctor: p.doctorId ? { id: p.doctorId._id, name: p.doctorId.name } : null,
      last14: s?.last14 ?? null, riskLevel: s?.riskLevel ?? 'not shared', riskScore: s?.riskScore ?? null,
    });
  }
  return out;
}

r.get('/dashboard', asyncH(async (req, res) => {
  const hospital = await HospitalProfile.findOne({ userId: req.user._id }).lean();
  const patients = await roster(req.user._id);
  const depts = {};
  for (const p of patients) {
    const d = (depts[p.department] ||= { department: p.department, patients: 0, adherenceSum: 0, counted: 0, highRisk: 0 });
    d.patients += 1;
    if (p.last14 != null) { d.adherenceSum += p.last14; d.counted += 1; }
    if (p.riskLevel === 'high') d.highRisk += 1;
  }
  const departments = Object.values(depts).map((d) => ({ department: d.department, patients: d.patients, highRisk: d.highRisk, adherence: d.counted ? Math.round(d.adherenceSum / d.counted) : null }));
  const counted = patients.filter((p) => p.last14 != null);
  const alerts = await Alert.find({ hospitalId: req.user._id, level: 3, status: { $ne: 'resolved' } }).populate('patientId', 'name').populate('doctorId', 'name').sort({ updatedAt: -1 }).lean();
  res.json({
    hospital,
    totals: {
      patients: patients.length,
      doctors: await DoctorProfile.countDocuments({ hospitalId: req.user._id }),
      avgAdherence: counted.length ? Math.round(counted.reduce((t, p) => t + p.last14, 0) / counted.length) : null,
      highRisk: patients.filter((p) => p.riskLevel === 'high').length,
      openAlerts: alerts.filter((a) => a.status === 'open').length,
    },
    departments,
    alerts: alerts.map((a) => ({ ...a, aiSummary: undefined })), // clinical brief stays with the treating doctor
  });
}));

r.get('/doctors', asyncH(async (req, res) => {
  const docs = await DoctorProfile.find({ hospitalId: req.user._id }).populate('userId', 'name email').lean();
  const patients = await roster(req.user._id);
  const weekEnd = new Date(Date.now() + 7 * 86400000);
  const items = [];
  for (const d of docs.filter((x) => x.userId)) {
    const mine = patients.filter((p) => String(p.doctor?.id) === String(d.userId._id));
    const counted = mine.filter((p) => p.last14 != null);
    items.push({
      id: d.userId._id, name: d.userId.name, email: d.userId.email, specialization: d.specialization, department: d.department, experience: d.experience,
      caseload: mine.length, highRisk: mine.filter((p) => p.riskLevel === 'high').length,
      avgAdherence: counted.length ? Math.round(counted.reduce((t, p) => t + p.last14, 0) / counted.length) : null,
      upcoming: await Appointment.countDocuments({ doctorId: d.userId._id, status: 'scheduled', date: { $gte: new Date(), $lt: weekEnd } }),
    });
  }
  res.json({ items });
}));

r.get('/patients', asyncH(async (req, res) => res.json({ items: await roster(req.user._id) })));

r.patch('/patients/:id/assign', asyncH(async (req, res) => {
  const doctor = await DoctorProfile.findOne({ userId: req.body.doctorId, hospitalId: req.user._id }).populate('userId', 'name').lean();
  if (!doctor) throw new HttpError(400, 'Pick a doctor from this hospital.');
  const profile = await PatientProfile.findOneAndUpdate({ userId: req.params.id, hospitalId: req.user._id }, { doctorId: doctor.userId._id, department: doctor.department }, { new: true }).populate('userId', 'name');
  if (!profile) throw new HttpError(404, 'Patient not found in this hospital.');
  await Alert.updateMany({ patientId: req.params.id, status: { $ne: 'resolved' } }, { doctorId: doctor.userId._id });
  await notify(doctor.userId._id, { type: 'assignment', title: `New patient: ${profile.userId.name}`, message: `Assigned to you by ${req.user.name}.` });
  await notify(req.params.id, { type: 'assignment', title: 'Your doctor has changed', message: `${doctor.userId.name} (${doctor.department}) is now your attending doctor.` });
  res.json({ ok: true });
}));

r.patch('/alerts/:id', asyncH(async (req, res) => {
  const alert = await Alert.findOne({ _id: req.params.id, hospitalId: req.user._id });
  if (!alert) throw new HttpError(404, 'Alert not found.');
  if (req.body.status) alert.status = req.body.status;
  if (req.body.note) alert.notes.push({ by: req.user.name, role: 'hospital', text: req.body.note });
  await alert.save();
  res.json(alert);
}));

export default r;
