import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { isValidTwilioRequest } from './twilioSignature.js';

const token = 'test-auth-token';
const url = 'https://example.test/api/channels/twilio/inbound';
const params = { Body: '1', From: 'whatsapp:+15551234567' };
const signature = createHmac('sha1', token)
  .update(url + Object.keys(params).sort().map((key) => key + params[key]).join(''))
  .digest('base64');

test('accepts an authentic Twilio signature', () => {
  assert.equal(isValidTwilioRequest({ authToken: token, signature, url, params }), true);
});

test('rejects missing credentials, missing signatures and altered payloads', () => {
  assert.equal(isValidTwilioRequest({ authToken: '', signature, url, params }), false);
  assert.equal(isValidTwilioRequest({ authToken: token, signature: '', url, params }), false);
  assert.equal(isValidTwilioRequest({ authToken: token, signature, url, params: { ...params, Body: '2' } }), false);
});
