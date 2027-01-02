import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkSlidingWindowRateLimit,
  evaluateOrigin,
  isAllowedOrigin,
  isPlainObject,
  isValidPlayerId,
  isValidRoomCode,
  sanitizeText,
} from './security';

test('sanitizeText strips control characters, collapses spaces, trims, and enforces max length', () => {
  assert.equal(sanitizeText('  Alice\u0000\u0007  Smith\n\t', 24), 'Alice Smith');
  assert.equal(sanitizeText('A'.repeat(200), 120).length, 120);
  assert.equal(sanitizeText('B'.repeat(100), 24).length, 24);
  assert.equal(sanitizeText(null, 24), '');
  assert.equal(sanitizeText(undefined, 24), '');
  assert.equal(sanitizeText(12345, 24), '12345');
  assert.equal(sanitizeText('Cat\u001F\u007Fegory', 90), 'Cat egory');
});

test('isPlainObject rejects primitives, null, and arrays', () => {
  assert.equal(isPlainObject({ type: 'ping' }), true);
  assert.equal(isPlainObject(null), false);
  assert.equal(isPlainObject(undefined), false);
  assert.equal(isPlainObject([]), false);
  assert.equal(isPlainObject('{"type":"ping"}'), false);
  assert.equal(isPlainObject(42), false);
});

test('isValidRoomCode and isValidPlayerId validate identifiers strictly', () => {
  assert.equal(isValidRoomCode('K7MP2W'), true);
  assert.equal(isValidRoomCode('ab23cd'), true);
  assert.equal(isValidRoomCode('K7MP'), false);
  assert.equal(isValidRoomCode('K7MP2'), false);
  assert.equal(isValidRoomCode('K7MP2WX'), false);
  assert.equal(isValidRoomCode('K7MP0W'), false);
  assert.equal(isValidRoomCode('K7MPOW'), false);
  assert.equal(isValidRoomCode('K7MP1W'), false);
  assert.equal(isValidRoomCode('K7MPIW'), false);
  assert.equal(isValidRoomCode('K7-P2W'), false);

  assert.equal(isValidPlayerId('p_123456'), true);
  assert.equal(isValidPlayerId('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isValidPlayerId('short'), false);
  assert.equal(isValidPlayerId('bad id with spaces'), false);
  assert.equal(isValidPlayerId('x'.repeat(81)), false);
});

test('isAllowedOrigin enforces APP_URL, ALLOWED_ORIGINS, same-origin host, and dev localhost', () => {
  // Missing origin allowed (non-browser clients) unless requireOrigin is set
  assert.equal(isAllowedOrigin({ isProd: true }), true);
  assert.deepEqual(evaluateOrigin({ isProd: true, requireOrigin: true }), {
    allowed: false,
    reason: 'missing_origin',
  });
  // Explicitly blank Origin header is rejected
  assert.deepEqual(evaluateOrigin({ origin: '   ', isProd: true }), {
    allowed: false,
    reason: 'missing_origin',
  });

  // Same-origin match via Host or X-Forwarded-Host (including default :443 port)
  assert.equal(
    isAllowedOrigin({
      origin: 'https://letterdash.example.com',
      hostHeader: 'letterdash.example.com',
      isProd: true,
    }),
    true
  );
  assert.equal(
    isAllowedOrigin({
      origin: 'https://letterdash.tnjunction.net',
      hostHeader: 'beebox:3010',
      forwardedHostHeader: 'letterdash.tnjunction.net:443',
      forwardedProtoHeader: 'https',
      appUrl: 'https://letterdash.tnjunction.net',
      isProd: true,
    }),
    true
  );
  assert.equal(
    isAllowedOrigin({
      origin: 'https://play.example.com',
      forwardedHostHeader: 'play.example.com, internal.local',
      isProd: true,
    }),
    true
  );

  // Caddy HTTPS production match via APP_URL even if host header is rewritten
  assert.deepEqual(
    evaluateOrigin({
      origin: 'https://letterdash.tnjunction.net',
      hostHeader: 'beebox:3010',
      forwardedProtoHeader: 'https',
      appUrl: 'https://letterdash.tnjunction.net',
      isProd: true,
    }),
    { allowed: true, reason: 'allowed_app_url' }
  );

  // APP_URL match with path/query and wss:// scheme
  assert.equal(
    isAllowedOrigin({
      origin: 'https://app.letterdash.io',
      appUrl: 'https://app.letterdash.io/path?foo=bar',
      isProd: true,
    }),
    true
  );
  assert.equal(
    isAllowedOrigin({
      origin: 'https://letterdash.tnjunction.net',
      appUrl: 'wss://letterdash.tnjunction.net',
      isProd: true,
    }),
    true
  );

  // ALLOWED_ORIGINS match
  assert.equal(
    isAllowedOrigin({
      origin: 'https://friends.example.org',
      allowedOrigins: 'https://one.example.org, https://friends.example.org',
      isProd: true,
    }),
    true
  );

  // Rejects http:// downgrade when proxy explicitly forwards https
  assert.deepEqual(
    evaluateOrigin({
      origin: 'http://letterdash.tnjunction.net',
      hostHeader: 'letterdash.tnjunction.net',
      forwardedProtoHeader: 'https',
      appUrl: 'https://letterdash.tnjunction.net',
      isProd: true,
    }),
    { allowed: false, reason: 'disallowed_origin' }
  );

  // Rejects unknown cross-origin in production
  assert.deepEqual(
    evaluateOrigin({
      origin: 'https://evil.example.com',
      hostHeader: 'letterdash.example.com',
      appUrl: 'https://app.letterdash.io',
      isProd: true,
    }),
    { allowed: false, reason: 'disallowed_origin' }
  );

  // Rejects malformed or javascript: origins
  assert.deepEqual(evaluateOrigin({ origin: 'not-a-url', isProd: false }), {
    allowed: false,
    reason: 'invalid_origin',
  });
  assert.deepEqual(evaluateOrigin({ origin: 'javascript:alert(1)', isProd: false }), {
    allowed: false,
    reason: 'invalid_origin',
  });

  // Allows localhost in dev, rejects localhost cross-origin in prod
  assert.equal(
    isAllowedOrigin({ origin: 'http://localhost:5173', isProd: false }),
    true
  );
  assert.equal(
    isAllowedOrigin({ origin: 'http://127.0.0.1:3001', isProd: false }),
    true
  );
  assert.equal(
    isAllowedOrigin({
      origin: 'http://localhost:5173',
      hostHeader: 'letterdash.example.com',
      isProd: true,
    }),
    false
  );
});

test('checkSlidingWindowRateLimit enforces max messages per window and expires old entries', () => {
  const timestamps: number[] = [];
  for (let i = 0; i < 30; i++) {
    assert.equal(checkSlidingWindowRateLimit(timestamps, 1000 + i * 10, 30, 1000), true);
  }
  // 31st within same second is rejected
  assert.equal(checkSlidingWindowRateLimit(timestamps, 1500, 30, 1000), false);
  // After oldest entry falls outside the 1000ms window, new message is accepted
  assert.equal(checkSlidingWindowRateLimit(timestamps, 2001, 30, 1000), true);
});
