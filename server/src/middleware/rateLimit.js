import { createHash } from 'node:crypto';
import { RateLimitBucket } from '../models/index.js';

export function createRateLimitKey(scope, clientKey, windowNumber) {
  return createHash('sha256').update(`${scope}|${clientKey}|${windowNumber}`).digest('hex');
}

/** Fixed-window limiter shared by API replicas through MongoDB. Raw IPs are never stored. */
export function rateLimit({ scope, limit, windowMs, bucketModel = RateLimitBucket }) {
  if (!scope || !Number.isInteger(limit) || limit < 1 || !Number.isInteger(windowMs) || windowMs < 1000) {
    throw new Error('Invalid rate limit configuration.');
  }

  return async (req, res, next) => {
    const now = Date.now();
    const windowNumber = Math.floor(now / windowMs);
    const resetAt = (windowNumber + 1) * windowMs;
    const clientKey = String(req.user?._id || req.ip || req.socket?.remoteAddress || 'unknown');
    const key = createRateLimitKey(scope, clientKey, windowNumber);

    try {
      const bucket = await bucketModel.findOneAndUpdate(
        { _id: key },
        { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(resetAt) } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      ).lean();
      const remaining = Math.max(0, limit - bucket.count);
      res.setHeader('RateLimit-Limit', String(limit));
      res.setHeader('RateLimit-Remaining', String(remaining));
      res.setHeader('RateLimit-Reset', String(Math.ceil(resetAt / 1000)));
      if (bucket.count > limit) {
        res.setHeader('Retry-After', String(Math.max(1, Math.ceil((resetAt - now) / 1000))));
        return res.status(429).json({ message: 'Too many requests. Try again shortly.' });
      }
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
