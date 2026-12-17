import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRuntimeConfig } from './env.js';

const base = {
  port: 5000,
  trustProxyHops: 0,
  jwtSecret: 'a'.repeat(40),
  mongo: { maxPoolSize: 20, minPoolSize: 1 },
  demoMode: false,
  useMemoryDb: false,
};

test('runtime configuration rejects invalid MongoDB pool bounds', () => {
  assert.throws(
    () => validateRuntimeConfig({ ...base, mongo: { maxPoolSize: 2, minPoolSize: 3 } }),
    /pool sizes/
  );
});

test('production requires a strong secret, real MongoDB, and demo mode off', () => {
  assert.throws(() => validateRuntimeConfig({ ...base, jwtSecret: 'short' }, { isProduction: true }), /JWT_SECRET/);
  assert.throws(() => validateRuntimeConfig({ ...base, demoMode: true }, { isProduction: true }), /DEMO_MODE/);
  assert.throws(() => validateRuntimeConfig({ ...base, useMemoryDb: true }, { isProduction: true }), /USE_MEMORY_DB/);
  assert.throws(() => validateRuntimeConfig(base, { isProduction: true, hasExplicitMongoUri: false }), /MONGODB_URI/);
  assert.doesNotThrow(() => validateRuntimeConfig(base, { isProduction: true, hasExplicitMongoUri: true }));
});
