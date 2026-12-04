import type { ExpiryOption } from './types.ts';

export const EXPIRY_DURATION_MS: Record<ExpiryOption, number> = {
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};

export const EXPIRY_LABELS: Record<ExpiryOption, string> = {
  '24h': '24 hours',
  '7d': '7 days',
  '30d': '30 days',
};

const EXPIRY_RANK: Record<ExpiryOption, number> = {
  '24h': 1,
  '7d': 2,
  '30d': 3,
};

export function getExtendableExpiryOptions(
  current?: ExpiryOption | string | null,
): ExpiryOption[] {
  if (current === '24h') return ['7d', '30d'];
  if (current === '7d') return ['30d'];
  return [];
}

export function canExtendExpiry(current: ExpiryOption, target: ExpiryOption): boolean {
  return EXPIRY_RANK[target] > EXPIRY_RANK[current];
}

export type ExpiryUrgency = 'normal' | 'soon' | 'critical' | 'expired';

export interface ExpiryCountdownState {
  expiresAtMs: number;
  totalDurationMs: number;
  remainingMs: number;
  percentRemaining: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isExpired: boolean;
  urgency: ExpiryUrgency;
  formattedClock: string;
  formattedSummary: string;
}

export function getExpiryDurationMs(option?: ExpiryOption | string | null): number {
  if (option === '24h' || option === '7d' || option === '30d') {
    return EXPIRY_DURATION_MS[option];
  }
  return EXPIRY_DURATION_MS['7d'];
}

export function getExpiryLabel(option?: ExpiryOption | string | null): string {
  if (option === '24h' || option === '7d' || option === '30d') {
    return EXPIRY_LABELS[option];
  }
  return EXPIRY_LABELS['7d'];
}

export function computeClockOffsetMs(
  serverNowMs?: number | null,
  clientNowMs: number = Date.now(),
): number {
  if (typeof serverNowMs !== 'number' || !Number.isFinite(serverNowMs)) {
    return 0;
  }
  return serverNowMs - clientNowMs;
}

export function resolveShareTimestamps(params: {
  expiresAt: string;
  expiresAtMs?: number | null;
  createdAt?: string | null;
  expiryOption?: ExpiryOption | null;
}): { createdAtMs: number | null; expiresAtMs: number; totalDurationMs: number } {
  const parsedExpires =
    typeof params.expiresAtMs === 'number' && Number.isFinite(params.expiresAtMs)
      ? params.expiresAtMs
      : Date.parse(params.expiresAt);

  const fallbackExpires = Date.now() + getExpiryDurationMs(params.expiryOption);
  const expiresAtMs = Number.isFinite(parsedExpires) ? parsedExpires : fallbackExpires;

  const parsedCreated = params.createdAt ? Date.parse(params.createdAt) : Number.NaN;
  const createdAtMs = Number.isFinite(parsedCreated) ? parsedCreated : null;

  const optionDurationMs = getExpiryDurationMs(params.expiryOption);
  const rawSpanMs =
    createdAtMs !== null && expiresAtMs > createdAtMs ? expiresAtMs - createdAtMs : null;
  const durationFromDates =
    rawSpanMs !== null
      ? params.expiryOption && rawSpanMs > optionDurationMs
        ? optionDurationMs
        : rawSpanMs
      : optionDurationMs;

  return {
    createdAtMs,
    expiresAtMs,
    totalDurationMs: Math.max(1000, durationFromDates),
  };
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function computeExpiryCountdown(params: {
  expiresAtMs: number;
  totalDurationMs?: number;
  nowMs?: number;
}): ExpiryCountdownState {
  const nowMs = params.nowMs ?? Date.now();
  const expiresAtMs = Number.isFinite(params.expiresAtMs) ? params.expiresAtMs : nowMs;
  const rawRemaining = expiresAtMs - nowMs;
  const remainingMs = Math.max(0, rawRemaining);
  const isExpired = remainingMs <= 0;

  const totalDurationMs =
    typeof params.totalDurationMs === 'number' &&
    Number.isFinite(params.totalDurationMs) &&
    params.totalDurationMs > 0
      ? params.totalDurationMs
      : Math.max(remainingMs, EXPIRY_DURATION_MS['7d']);

  const percentRemaining = isExpired
    ? 0
    : Math.max(0, Math.min(100, (remainingMs / totalDurationMs) * 100));

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  let urgency: ExpiryUrgency = 'normal';
  if (isExpired) {
    urgency = 'expired';
  } else if (remainingMs <= 15 * 60 * 1000) {
    urgency = 'critical';
  } else if (remainingMs <= 6 * 60 * 60 * 1000) {
    urgency = 'soon';
  }

  let formattedClock: string;
  if (days > 0) {
    formattedClock = `${days}d ${pad2(hours)}h ${pad2(minutes)}m ${pad2(seconds)}s`;
  } else if (hours > 0) {
    formattedClock = `${pad2(hours)}h ${pad2(minutes)}m ${pad2(seconds)}s`;
  } else {
    formattedClock = `${pad2(minutes)}m ${pad2(seconds)}s`;
  }

  let formattedSummary: string;
  if (isExpired) {
    formattedSummary = 'Expired';
  } else if (days >= 1) {
    formattedSummary = `${days} ${days === 1 ? 'day' : 'days'} ${hours}h left`;
  } else if (hours >= 1) {
    formattedSummary = `${hours}h ${minutes}m left`;
  } else if (minutes >= 1) {
    formattedSummary = `${minutes}m ${seconds}s left`;
  } else {
    formattedSummary = `${seconds}s left`;
  }

  return {
    expiresAtMs,
    totalDurationMs,
    remainingMs,
    percentRemaining,
    days,
    hours,
    minutes,
    seconds,
    isExpired,
    urgency,
    formattedClock,
    formattedSummary,
  };
}
