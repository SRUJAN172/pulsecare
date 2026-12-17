import { randomUUID } from 'node:crypto';
import { SchedulerLease } from '../models/index.js';

const LEASE_ID = 'pulsecare-scheduler';

/** Atomic MongoDB lease keeps multiple API replicas from running the same cron cycle. */
export async function withSchedulerLease(task, { leaseMs = 90000, renewEveryMs = 30000, leaseModel = SchedulerLease } = {}) {
  if (!Number.isFinite(leaseMs) || leaseMs < 3000 || !Number.isFinite(renewEveryMs) ||
      renewEveryMs < 1000 || renewEveryMs >= leaseMs) {
    throw new Error('Invalid scheduler lease timing.');
  }

  const owner = randomUUID();
  let lease;
  try {
    lease = await leaseModel.findOneAndUpdate(
      { _id: LEASE_ID, expiresAt: { $lte: new Date() } },
      { $set: { owner, expiresAt: new Date(Date.now() + leaseMs) } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
  } catch (error) {
    if (error?.code === 11000) return { acquired: false, reason: 'owned' };
    throw error;
  }
  if (!lease || lease.owner !== owner) return { acquired: false, reason: 'owned' };

  let leaseLost = false;
  const renew = setInterval(async () => {
    try {
      const result = await leaseModel.updateOne(
        { _id: LEASE_ID, owner },
        { $set: { expiresAt: new Date(Date.now() + leaseMs) } }
      );
      if (result.matchedCount !== 1) leaseLost = true;
    } catch (error) {
      leaseLost = true;
      console.error('[scheduler] Lease renewal failed:', error.message);
    }
  }, renewEveryMs);
  renew.unref?.();

  try {
    await task();
    return { acquired: true, leaseLost };
  } finally {
    clearInterval(renew);
    await leaseModel.deleteOne({ _id: LEASE_ID, owner });
  }
}
