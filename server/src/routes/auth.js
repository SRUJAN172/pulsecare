import { Router } from 'express';
import { User, PatientProfile } from '../models/index.js';
import { signToken, requireAuth } from '../middleware/auth.js';
import { asyncH, HttpError } from '../utils/http.js';
import { normalizePhone } from '../utils/phone.js';
import { rateLimit } from '../middleware/rateLimit.js';

const r = Router();
const loginLimit = rateLimit({ scope: 'auth-login', limit: 10, windowMs: 60000 });
const registrationLimit = rateLimit({ scope: 'auth-register', limit: 5, windowMs: 60000 });

const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, role: u.role, phone: u.phone });

r.post('/login', loginLimit, asyncH(async (req, res) => {
  const { email, password } = req.body || {};
  const user = await User.findOne({ email: String(email || '').toLowerCase() }).select('+password');
  if (!user || !(await user.checkPassword(password || ''))) throw new HttpError(401, 'Email or password is incorrect.');
  res.json({ token: signToken(user), user: publicUser(user) });
}));

// Self-registration is open to patients and caregivers; clinicians are onboarded by their hospital.
r.post('/register', registrationLimit, asyncH(async (req, res) => {
  const { name, email, password, role = 'patient', phone, preferredLanguage } = req.body || {};
  if (!['patient', 'caregiver'].includes(role)) throw new HttpError(400, 'Only patients and caregivers can sign up here.');
  if (!name || !email || !password || password.length < 6) throw new HttpError(400, 'Name, email and a password of at least 6 characters are required.');
  if (await User.findOne({ email: email.toLowerCase() })) throw new HttpError(409, 'An account with this email already exists.');
  const user = await User.create({ name, email, password, role, phone: normalizePhone(phone) });
  if (role === 'patient') {
    const doctor = await User.findOne({ role: 'doctor' });
    const hospital = await User.findOne({ role: 'hospital' });
    await PatientProfile.create({ userId: user._id, preferredLanguage: preferredLanguage || 'en', whatsappPhone: normalizePhone(phone), doctorId: doctor?._id, hospitalId: hospital?._id });
  }
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
}));

r.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

export default r;
