import { Router } from 'express';
import { Notification } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncH } from '../utils/http.js';

const r = Router();
// Auth is applied per route: this router is mounted at /api and must not block other routers (e.g. /api/demo).

r.get('/notifications', requireAuth, asyncH(async (req, res) => {
  const items = await Notification.find({ recipientId: req.user._id }).sort({ createdAt: -1 }).limit(40).lean();
  res.json({ items, unread: items.filter((n) => !n.read).length });
}));

r.post('/notifications/read-all', requireAuth, asyncH(async (req, res) => {
  await Notification.updateMany({ recipientId: req.user._id, read: false }, { read: true });
  res.json({ ok: true });
}));

export default r;
