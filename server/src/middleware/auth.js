import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/index.js';

export const signToken = (user) => jwt.sign({ id: user._id, role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });

export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Sign in to continue.' });
    const payload = jwt.verify(token, env.jwtSecret);
    const user = await User.findById(payload.id).lean();
    if (!user) return res.status(401).json({ message: 'Your session has ended. Sign in again.' });
    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ message: 'Your session has ended. Sign in again.' });
  }
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role) ? next() : res.status(403).json({ message: 'This area is not available for your role.' });
