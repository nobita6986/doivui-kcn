import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConnectorOptions,
  isRateLimitError,
  normalizeConnectorError,
  sanitizeProxyLabel,
} from '../src/providers/connector.js';

test('buildConnectorOptions keeps extended gift info disabled by default', () => {
  const opts = buildConnectorOptions({});
  assert.equal(opts.enableExtendedGiftInfo, false);
  assert.equal(opts.processInitialData, false);
  assert.equal(opts.fetchRoomInfoOnConnect, true);
  assert.ok(!('signApiKey' in opts));
  assert.ok(!('webClientOptions' in opts));
  assert.ok(!('wsClientOptions' in opts));
});

test('buildConnectorOptions preserves roomId, signApiKey and proxy options', () => {
  const opts = buildConnectorOptions({
    roomId: '123 456',
    signApiKey: 'test-key',
    proxyUrl: 'http://user:secretpass@103.1.2.3:8080',
  });
  assert.equal(opts.enableExtendedGiftInfo, false);
  assert.equal(opts.processInitialData, false);
  assert.equal(opts.fetchRoomInfoOnConnect, false);
  assert.equal(opts.signApiKey, 'test-key');
  assert.ok(opts.webClientOptions?.agent?.http);
  assert.ok(opts.webClientOptions?.agent?.https);
  assert.ok(opts.wsClientOptions?.agent);
  assert.equal(sanitizeProxyLabel('http://user:secretpass@103.1.2.3:8080'), 'http://103.1.2.3:8080');
});

test('normalizeConnectorError explains Euler Business plan failures', () => {
  const msg = normalizeConnectorError(
    new Error('[Empty Payload] [fetchWebcastSignatureFromEulerRoute] Failed to sign a request: This endpoint requires a Business plan.'),
    'hrponline',
  );
  assert.match(msg, /Business plan/);
  assert.match(msg, /EULER_API_KEY/);
  assert.ok(!msg.includes('fetchWebcastSignatureFromEulerRoute'));
});

test('normalizeConnectorError explains Euler 429 hourly/free-tier limits and recognizes SignatureRateLimitError', () => {
  const err = Object.assign(new Error('[Rate Limited] (rate_limit_account_hour) Too many connections started, try again later.'), {
    name: 'SignatureRateLimitError',
  });
  assert.equal(isRateLimitError(err), true);
  assert.equal(isRateLimitError(new Error('Token expired')), false);
  const msg = normalizeConnectorError(err, 'hrponline');
  assert.match(msg, /429/);
  assert.match(msg, /EULER_API_KEY/);
  assert.match(msg, /eulerstream\.com/);
  assert.ok(!msg.includes('rate_limit_account_hour'));
  assert.ok(msg.length < 160);
});
