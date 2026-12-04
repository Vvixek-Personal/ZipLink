import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canExtendExpiry,
  computeClockOffsetMs,
  computeExpiryCountdown,
  EXPIRY_DURATION_MS,
  getExtendableExpiryOptions,
  resolveShareTimestamps,
} from '../src/shared/expiryTimer.ts';

test('computeExpiryCountdown formats days, hours, minutes, seconds and progress percent accurately', () => {
  const start = Date.UTC(2026, 11, 2, 12, 0, 0);
  const expires = start + EXPIRY_DURATION_MS['7d'];

  const full = computeExpiryCountdown({
    expiresAtMs: expires,
    totalDurationMs: EXPIRY_DURATION_MS['7d'],
    nowMs: start,
  });
  assert.equal(full.isExpired, false);
  assert.equal(full.urgency, 'normal');
  assert.equal(full.days, 7);
  assert.equal(full.hours, 0);
  assert.equal(full.minutes, 0);
  assert.equal(full.seconds, 0);
  assert.equal(full.percentRemaining, 100);
  assert.equal(full.formattedClock, '7d 00h 00m 00s');

  const halfway = computeExpiryCountdown({
    expiresAtMs: expires,
    totalDurationMs: EXPIRY_DURATION_MS['7d'],
    nowMs: start + 3.5 * 24 * 60 * 60 * 1000,
  });
  assert.equal(halfway.days, 3);
  assert.equal(halfway.hours, 12);
  assert.equal(Math.round(halfway.percentRemaining), 50);
  assert.equal(halfway.urgency, 'normal');
  assert.equal(halfway.formattedClock, '3d 12h 00m 00s');
});

test('computeExpiryCountdown detects soon, critical, and expired urgency boundaries', () => {
  const base = Date.UTC(2026, 11, 2, 12, 0, 0);
  const total = EXPIRY_DURATION_MS['24h'];

  const soonState = computeExpiryCountdown({
    expiresAtMs: base + 2 * 60 * 60 * 1000 + 30 * 1000,
    totalDurationMs: total,
    nowMs: base,
  });
  assert.equal(soonState.urgency, 'soon');
  assert.equal(soonState.formattedClock, '02h 00m 30s');

  const criticalState = computeExpiryCountdown({
    expiresAtMs: base + 10 * 60 * 1000 + 5000,
    totalDurationMs: total,
    nowMs: base,
  });
  assert.equal(criticalState.urgency, 'critical');
  assert.equal(criticalState.formattedClock, '10m 05s');

  const expiredState = computeExpiryCountdown({
    expiresAtMs: base,
    totalDurationMs: total,
    nowMs: base + 1500,
  });
  assert.equal(expiredState.isExpired, true);
  assert.equal(expiredState.urgency, 'expired');
  assert.equal(expiredState.remainingMs, 0);
  assert.equal(expiredState.percentRemaining, 0);
  assert.equal(expiredState.formattedClock, '00m 00s');
  assert.equal(expiredState.formattedSummary, 'Expired');
});

test('computeClockOffsetMs compensates for skewed local clocks and resolveShareTimestamps falls back cleanly', () => {
  const realServerNow = Date.UTC(2026, 11, 2, 12, 0, 0);
  const skewedClientNow = realServerNow + 2 * 60 * 60 * 1000; // local clock 2h ahead
  const offset = computeClockOffsetMs(realServerNow, skewedClientNow);
  assert.equal(offset, -2 * 60 * 60 * 1000);

  const adjustedNow = skewedClientNow + offset;
  assert.equal(adjustedNow, realServerNow);

  const resolved = resolveShareTimestamps({
    expiresAt: '2026-12-03T12:00:00.000Z',
    createdAt: '2026-12-02T12:00:00.000Z',
    expiryOption: '24h',
  });
  assert.equal(resolved.totalDurationMs, EXPIRY_DURATION_MS['24h']);
  assert.equal(resolved.expiresAtMs, Date.parse('2026-12-03T12:00:00.000Z'));

  assert.deepEqual(getExtendableExpiryOptions('24h'), ['7d', '30d']);
  assert.deepEqual(getExtendableExpiryOptions('7d'), ['30d']);
  assert.deepEqual(getExtendableExpiryOptions('30d'), []);
  assert.equal(canExtendExpiry('24h', '7d'), true);
  assert.equal(canExtendExpiry('7d', '30d'), true);
  assert.equal(canExtendExpiry('7d', '24h'), false);
  assert.equal(canExtendExpiry('30d', '30d'), false);
});
