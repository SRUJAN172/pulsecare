import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimitKey, rateLimit } from './rateLimit.js';

function fakeBuckets() {
  const records = new Map();
  return {
    findOneAndUpdate(filter, update) {
      return {
        lean: async () => {
          const record = records.get(filter._id) || { _id: filter._id, count: 0, expiresAt: update.$setOnInsert.expiresAt };
          record.count += update.$inc.count;
          records.set(filter._id, record);
          return { ...record };
        },
      };
    },
  };
}

function response() {
  return {
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('rate limit keys are deterministic and do not reveal client identifiers', () => {
  const first = createRateLimitKey('auth-login', '192.0.2.15', 100);
  assert.equal(first, createRateLimitKey('auth-login', '192.0.2.15', 100));
  assert.notEqual(first, createRateLimitKey('auth-login', '192.0.2.16', 100));
  assert.doesNotMatch(first, /192\.0\.2/);
});

test('shared fixed-window limits return 429 after the configured threshold', async () => {
  const limiter = rateLimit({ scope: 'test', limit: 1, windowMs: 60000, bucketModel: fakeBuckets() });
  let continued = 0;
  const req = { ip: '198.51.100.4', socket: {} };
  const firstResponse = response();
  await limiter(req, firstResponse, () => { continued += 1; });
  assert.equal(continued, 1);
  assert.equal(firstResponse.headers['RateLimit-Remaining'], '0');

  const secondResponse = response();
  await limiter(req, secondResponse, () => { continued += 1; });
  assert.equal(secondResponse.statusCode, 429);
  assert.equal(secondResponse.body.message, 'Too many requests. Try again shortly.');
  assert.ok(Number(secondResponse.headers['Retry-After']) >= 1);
  assert.equal(continued, 1);
});
