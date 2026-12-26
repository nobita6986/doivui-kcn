import test from 'node:test';
import assert from 'node:assert/strict';
import { planRetry } from '../src/providers/manager.js';

const DEFAULTS = {
  stableMs: 300000,
  baseMs: 2000,
  maxMs: 300000,
  rateLimitMs: 60000,
};

test('planRetry backs off exponentially across failures up to the 5 minute cap', () => {
  assert.deepEqual(planRetry({ ...DEFAULTS, failures: 0 }), { delayMs: 2000, nextFailures: 1 });
  assert.deepEqual(planRetry({ ...DEFAULTS, failures: 1 }), { delayMs: 4000, nextFailures: 2 });
  assert.deepEqual(planRetry({ ...DEFAULTS, failures: 4 }), { delayMs: 32000, nextFailures: 5 });
  assert.deepEqual(planRetry({ ...DEFAULTS, failures: 7 }), { delayMs: 256000, nextFailures: 8 });
  assert.deepEqual(planRetry({ ...DEFAULTS, failures: 9 }), { delayMs: 300000, nextFailures: 10 });
});

test('planRetry keeps failure count for short-lived connections and resets only after a stable session', () => {
  // Connected 1s then dropped: must not reset the counter (connect -> drop loop caused Euler 429).
  assert.deepEqual(
    planRetry({ ...DEFAULTS, failures: 3, connectedForMs: 1000 }),
    { delayMs: 16000, nextFailures: 4 },
  );
  // Four minutes is still below the 5-minute stability window.
  assert.deepEqual(
    planRetry({ ...DEFAULTS, failures: 3, connectedForMs: 240000 }),
    { delayMs: 16000, nextFailures: 4 },
  );
  // Connected for the full 5-minute stability window: reset to the initial 2s retry.
  assert.deepEqual(
    planRetry({ ...DEFAULTS, failures: 3, connectedForMs: 300000 }),
    { delayMs: 2000, nextFailures: 1 },
  );
});

test('planRetry starts rate limits at 60s, grows, and honors retry-after', () => {
  assert.deepEqual(
    planRetry({ ...DEFAULTS, failures: 0, rateLimited: true }),
    { delayMs: 64000, nextFailures: 1 },
  );
  assert.deepEqual(
    planRetry({ ...DEFAULTS, failures: 1, rateLimited: true }),
    { delayMs: 128000, nextFailures: 2 },
  );
  assert.deepEqual(
    planRetry({ ...DEFAULTS, failures: 8, rateLimited: true }),
    { delayMs: 300000, nextFailures: 9 },
  );
  assert.deepEqual(
    planRetry({ ...DEFAULTS, failures: 0, rateLimited: true, retryAfterMs: 600000 }),
    { delayMs: 600000, nextFailures: 1 },
  );
  assert.deepEqual(
    planRetry({ ...DEFAULTS, failures: 0, rateLimited: true, retryAfterMs: 3600000 }),
    { delayMs: 1800000, nextFailures: 1 },
  );
});
