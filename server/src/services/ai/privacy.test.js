import test from 'node:test';
import assert from 'node:assert/strict';
import { createRedactor } from './deidentify.js';

test('de-identification removes direct names, contact details, and health identifiers', () => {
  const redactor = createRedactor({ PATIENT: 'Ramesh Kumar' });
  const output = redactor.redact('Patient name: Ramesh Kumar; phone +919876543210; email ramesh@example.test; ABHA 12-3456-7890-1234');
  assert.doesNotMatch(output, /Ramesh|Kumar|919876543210|ramesh@example\.test|12-3456-7890-1234/i);
  assert.ok(Object.values(redactor.counts()).some((count) => count > 0));
});

test('role placeholders can be restored after a model response', () => {
  const redactor = createRedactor({ PATIENT: 'Ramesh Kumar' });
  assert.equal(redactor.restore('Hello [PATIENT].', { PATIENT: 'Ramesh' }), 'Hello Ramesh.');
});
