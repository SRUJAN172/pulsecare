import test from 'node:test';
import assert from 'node:assert/strict';
import { withSchedulerLease } from './schedulerLease.js';

test('scheduler lease rejects invalid timing before attempting database work', async () => {
  await assert.rejects(
    withSchedulerLease(async () => {}, { leaseMs: 2000, renewEveryMs: 500 }),
    /Invalid scheduler lease timing/
  );
});
