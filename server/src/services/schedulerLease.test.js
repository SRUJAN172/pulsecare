import test from 'node:test';
import assert from 'node:assert/strict';
import { withSchedulerLease } from './schedulerLease.js';

function fakeLeaseModel() {
  let record = null;
  return {
    findOneAndUpdate(_filter, update) {
      return {
        lean: async () => {
          if (record && record.expiresAt > new Date()) {
            const error = new Error('Duplicate lease key');
            error.code = 11000;
            throw error;
          }
          record = { _id: 'pulsecare-scheduler', ...update.$set };
          return { ...record };
        },
      };
    },
    async updateOne(filter, update) {
      if (!record || record.owner !== filter.owner) return { matchedCount: 0 };
      Object.assign(record, update.$set);
      return { matchedCount: 1 };
    },
    async deleteOne(filter) {
      if (record?.owner === filter.owner) record = null;
    },
  };
}

test('scheduler lease rejects invalid timing before attempting database work', async () => {
  await assert.rejects(
    withSchedulerLease(async () => {}, { leaseMs: 2000, renewEveryMs: 500 }),
    /Invalid scheduler lease timing/
  );
});

test('only one overlapping scheduler cycle acquires the lease', async () => {
  const leaseModel = fakeLeaseModel();
  let releaseFirst;
  let signalStarted;
  const started = new Promise((resolve) => { signalStarted = resolve; });
  let secondRuns = 0;
  const firstCycle = withSchedulerLease(async () => {
    signalStarted();
    await new Promise((resolve) => { releaseFirst = resolve; });
  }, { leaseMs: 6000, renewEveryMs: 2000, leaseModel });

  await started;
  const second = await withSchedulerLease(async () => { secondRuns += 1; }, {
    leaseMs: 6000, renewEveryMs: 2000, leaseModel,
  });
  assert.equal(second.acquired, false);
  assert.equal(secondRuns, 0);

  releaseFirst();
  assert.deepEqual(await firstCycle, { acquired: true, leaseLost: false });
  const third = await withSchedulerLease(async () => { secondRuns += 1; }, {
    leaseMs: 6000, renewEveryMs: 2000, leaseModel,
  });
  assert.equal(third.acquired, true);
  assert.equal(secondRuns, 1);
});
