import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIntent } from './inbound.js';

test('one digit replies map to taken, skipped, and deferred intents', () => {
  assert.equal(parseIntent('1'), 'taken');
  assert.equal(parseIntent('2'), 'skipped');
  assert.equal(parseIntent('3'), 'snooze');
});

test('localized replies map to the same intents and unrelated text remains a question', () => {
  assert.equal(parseIntent('  YES! '), 'taken');
  assert.equal(parseIntent('లేదు'), 'skipped');
  assert.equal(parseIntent('తర్వాత'), 'snooze');
  assert.equal(parseIntent('My sugar is 120'), null);
});
