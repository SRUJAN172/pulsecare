import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeWindows } from './windowAnalyzer.js';
import { ARMS, computeSendTime, rewardFor, sampleBeta } from './bandit.js';
import { parsePrescriptionText, patternFromString } from '../ai/prescriptionParser.js';

test('adaptive engine exposes four strategies and samples a valid beta value', () => {
  assert.equal(ARMS.length, 4);
  for (let i = 0; i < 100; i += 1) {
    const draw = sampleBeta(2, 3);
    assert.ok(draw >= 0 && draw <= 1);
  }
});

test('dose outcomes map to the documented learning rewards', () => {
  assert.equal(rewardFor('taken', 30), 1);
  assert.equal(rewardFor('taken', 31), 0.5);
  assert.equal(rewardFor('skipped', 0), 0);
  assert.equal(rewardFor('missed', 0), 0);
});

test('scheduled reminder stays inside the clinician window', () => {
  const result = computeSendTime({
    med: { allowedWindow: { beforeMins: 30, afterMins: 60 } },
    slotTime: '14:00',
    doseDate: '2026-12-17',
    arm: { anchor: true, offsetMins: 0 },
    routine: { lunch: '16:30' },
  });
  assert.equal(result.sendAt.toISOString(), '2026-12-17T15:00:00.000Z');
  assert.equal(result.clamped, true);
});

test('critical timing medicines never move from the prescribed time', () => {
  const result = computeSendTime({
    med: { criticalTiming: true, allowedWindow: { beforeMins: 30, afterMins: 60 } },
    slotTime: '14:00',
    doseDate: '2026-12-17',
    arm: { offsetMins: -15 },
  });
  assert.equal(result.sendAt.toISOString(), result.scheduledFor.toISOString());
});

test('weak slots use recency-weighted adherence and need at least three records', () => {
  const now = new Date('2026-12-17T12:00:00Z');
  const records = [0, 1, 2].map((days) => ({
    medicationId: 'med-1', slotTime: '14:00', timeOfDay: 'afternoon',
    scheduledFor: new Date(now.getTime() - days * 86400000), status: days === 0 ? 'taken' : 'missed',
  }));
  const result = analyzeWindows(records, now).bySlot[0];
  assert.equal(result.n, 3);
  assert.equal(result.vulnerable, true);
  assert.ok(result.weightedRate < 60);
  assert.equal(analyzeWindows(records.slice(0, 2), now).bySlot[0].vulnerable, false);
});

test('prescription parser handles 1-0-1 notation, food instructions and duration', () => {
  const [med] = parsePrescriptionText('Metformin 500 mg 1-0-1 after food for 30 days');
  assert.equal(med.name, 'Metformin');
  assert.equal(med.pattern, '1-0-0-1');
  assert.equal(med.mealRelation, 'after_food');
  assert.equal(med.durationDays, 30);
  assert.deepEqual(med.scheduledTimes, ['08:15', '20:45']);
});

test('prescription parser handles weekly dosing and rejects a lab result', () => {
  const meds = parsePrescriptionText('Tab. Vitamin D 60000 IU once weekly\nHbA1c test 7.2%');
  assert.equal(meds.length, 1);
  assert.equal(meds[0].name, 'Vitamin D');
  assert.equal(meds[0].weekly, true);
  assert.equal(meds[0].frequency, 'Once a week');
});

test('dose-pattern parser rejects unrelated number sequences', () => {
  assert.deepEqual(patternFromString('1-0-1'), [1, 0, 0, 1]);
  assert.equal(patternFromString('patient id 123456'), null);
});
