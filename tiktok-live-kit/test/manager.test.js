import test from 'node:test';
import assert from 'node:assert/strict';
import { createManager, planRetry } from '../src/providers/manager.js';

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
    { delayMs: 3600000, nextFailures: 1 },
  );
});

test('manager does not hammer the provider when connect is tapped repeatedly during a 429 cooldown', async () => {
  const config = {
    provider: 'connector',
    retryBaseMs: 1000,
    retryMaxMs: 60000,
    rateLimitRetryMs: 60000,
    stableConnectionMs: 300000,
  };
  let starts = 0;
  const manager = createManager({
    config,
    onEvent() {},
    onStatus() {},
    lastEventAt: () => Date.now(),
    createConnector: () => ({
      name: 'connector',
      async start() {
        starts++;
        const err = new Error('Euler/TikTok giới hạn kết nối (429) — chờ vài phút');
        err.rateLimited = true;
        err.retryAfterMs = 120000;
        throw err;
      },
      async stop() {},
    }),
  });
  try {
    await manager.connect('hrponline', 'connector');
    assert.equal(starts, 1);
    assert.match(manager.status.message, /thử lại sau 2 phút/);
    const firstRetryAt = manager.status.retryAt;
    assert.ok(firstRetryAt > Date.now());
    assert.ok(firstRetryAt <= Date.now() + 120000 + 50);

    // Same channel/credentials: second tap must reuse the cooldown, not call start again.
    await manager.connect('hrponline', 'connector');
    assert.equal(starts, 1);
    assert.equal(manager.status.state, 'reconnecting');
    assert.match(manager.status.message, /thử lại sau/);
    assert.equal(manager.status.retryAt, firstRetryAt);

    // Changing channel during the same 429 cooldown must keep the single wait, not retry immediately.
    await manager.connect('another_channel', 'connector');
    assert.equal(starts, 1);
    assert.equal(manager.status.username, 'another_channel');
    assert.equal(manager.status.state, 'reconnecting');

    // Adding an Euler key changes the credential identity, so an immediate retry is allowed.
    config.signApiKey = 'free-key';
    await manager.connect('hrponline', 'connector');
    assert.equal(starts, 2);
    assert.ok(manager.status.retryAt >= firstRetryAt);
  } finally {
    await manager.stop();
    assert.equal(manager.status.state, 'idle');
    assert.equal(manager.status.retryAt, 0);
  }
});

test('manager coalesces repeated clicks and channel changes into one retry when 429 cooldown ends', async () => {
  const config = {
    provider: 'connector',
    retryBaseMs: 100,
    retryMaxMs: 1000,
    rateLimitRetryMs: 100,
    stableConnectionMs: 300000,
  };
  const starts = [];
  let shouldRateLimit = true;
  let lastStartedUsername = '';
  const manager = createManager({
    config,
    onEvent() {},
    onStatus() {},
    lastEventAt: () => Date.now(),
    createConnector: ({ username }) => {
      lastStartedUsername = username;
      return {
        name: 'connector',
        async start() {
          starts.push(username);
          if (shouldRateLimit) {
            shouldRateLimit = false;
            const err = new Error('Euler/TikTok giới hạn kết nối (429) — thử lại sau 1s');
            err.rateLimited = true;
            throw err;
          }
          return 'room 123';
        },
        async stop() {},
      };
    },
  });
  try {
    await manager.connect('channel_one', 'connector');
    assert.deepEqual(starts, ['channel_one']);

    // Multiple taps and channel changes while rate-limited must not start extra attempts.
    await manager.connect('channel_one', 'connector');
    await manager.connect('channel_two', 'connector');
    await manager.connect('channel_three', 'connector');
    await manager.connect('channel_three', 'connector');
    assert.deepEqual(starts, ['channel_one']);
    assert.equal(manager.status.state, 'reconnecting');
    assert.equal(manager.status.username, 'channel_three');

    // At cooldown expiry there is exactly one attempt, using the latest requested channel.
    await new Promise((resolve) => setTimeout(resolve, 1250));
    assert.deepEqual(starts, ['channel_one', 'channel_three']);
    assert.equal(lastStartedUsername, 'channel_three');
    assert.equal(manager.status.state, 'connected');
    assert.equal(manager.status.username, 'channel_three');

    // No stray duplicate retry fires afterwards.
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(starts.length, 2);
  } finally {
    await manager.stop();
  }
});
