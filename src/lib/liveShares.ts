import type { ExpiryOption } from '../shared/types';
import type { CloudShareRecord, LiveShareEntry } from '../types';

export const LIVE_SHARES_STORAGE_KEY = 'ziplink-live-shares-v1';
export const LIVE_SYNC_COOLDOWN_MS = 5 * 60 * 1000;
export const FIRESTORE_QUOTA_MESSAGE =
  'Daily database write limit reached. Free-tier write quota resets at midnight Pacific — try again after reset or upgrade the database plan.';
const MAX_STORED_SHARES = 60;
const DAY_MS = 86_400_000;
const MAX_EXPIRY_DAYS = 30;
const SHARE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

export function isFirestoreQuotaExceeded(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  if (code === 'resource-exhausted') return true;
  const msg = error instanceof Error ? error.message : String(error || '');
  return /resource[_-]exhausted|quota limit exceeded|free daily (?:write|read) units/i.test(msg);
}

export function formatShareErrorMessage(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : String(error || '');
  if (!raw) return fallback;

  let extracted = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      extracted = parsed.error;
    }
  } catch {
    // Plain text or FirebaseError message
  }

  if (isFirestoreQuotaExceeded(error) || isFirestoreQuotaExceeded(extracted)) {
    return FIRESTORE_QUOTA_MESSAGE;
  }
  if (/missing or insufficient permissions|permission[_-]denied/i.test(extracted)) {
    return 'Sharing permissions are unavailable right now. Check that Firestore rules are deployed.';
  }
  if (/the client is offline|network request failed|unavailable/i.test(extracted)) {
    return 'Could not reach the sharing database right now. Check your connection and try again.';
  }
  return extracted;
}

export function shouldSyncLiveShareEntry(
  entry: LiveShareEntry,
  options?: { force?: boolean; nowMs?: number },
): boolean {
  if (options?.force) return true;
  if (entry.syncStatus === 'missing' || entry.syncStatus === 'revoked') {
    return false;
  }
  const nowMs = options?.nowMs ?? Date.now();
  if (!Number.isFinite(entry.expiresAtMs) || entry.expiresAtMs <= nowMs) {
    return false;
  }
  if (entry.lastSyncedAtMs && nowMs - entry.lastSyncedAtMs < LIVE_SYNC_COOLDOWN_MS) {
    return false;
  }
  return true;
}

export function parseShareIdInput(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  if (SHARE_ID_RE.test(trimmed)) return trimmed;

  try {
    const parsed = new URL(
      trimmed,
      typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000',
    );
    const pathMatch = parsed.pathname.match(/\/s\/([^/?#]+)/);
    if (pathMatch) {
      const candidate = decodeURIComponent(pathMatch[1]);
      if (SHARE_ID_RE.test(candidate)) return candidate;
    }
    const queryId = parsed.searchParams.get('share')?.trim();
    if (queryId && SHARE_ID_RE.test(queryId)) return queryId;
  } catch {
    const match = trimmed.match(/\/s\/([A-Za-z0-9_-]{16,64})/);
    if (match) return match[1];
  }
  return null;
}

export function inferExpiryOption(expiresAtMs: number, nowMs: number): ExpiryOption {
  const remainingDays = (expiresAtMs - nowMs) / DAY_MS;
  if (remainingDays <= 2) return '24h';
  if (remainingDays <= 8) return '7d';
  return '30d';
}

export function computeExtendedExpiry(params: {
  nowMs?: number;
  currentExpiresAtMs: number;
  addDays?: number;
  setDays?: number;
}): {
  nextExpiresAtMs: number;
  nextExpiryOption: ExpiryOption;
  maxExpiresAtMs: number;
  alreadyAtCap: boolean;
} {
  const nowMs = params.nowMs ?? Date.now();
  const maxExpiresAtMs = nowMs + MAX_EXPIRY_DAYS * DAY_MS;

  let desiredMs: number;
  if (typeof params.setDays === 'number' && params.setDays > 0) {
    desiredMs = nowMs + params.setDays * DAY_MS;
  } else {
    const add = Math.max(1, params.addDays ?? 7);
    const base = Math.max(nowMs, params.currentExpiresAtMs);
    desiredMs = base + add * DAY_MS;
  }

  const clamped = Math.min(maxExpiresAtMs, desiredMs);
  const alreadyAtCap = params.currentExpiresAtMs >= maxExpiresAtMs - 60_000 && clamped <= params.currentExpiresAtMs + 1000;
  const nextExpiresAtMs = Math.max(clamped, params.currentExpiresAtMs + 1000);

  return {
    nextExpiresAtMs: Math.min(maxExpiresAtMs, nextExpiresAtMs),
    nextExpiryOption: inferExpiryOption(Math.min(maxExpiresAtMs, nextExpiresAtMs), nowMs),
    maxExpiresAtMs,
    alreadyAtCap,
  };
}

export type LiveShareComputedState = 'active' | 'expiring-soon' | 'expired' | 'revoked' | 'missing';

export function getLiveShareState(
  entry: Pick<LiveShareEntry, 'expiresAtMs' | 'syncStatus' | 'createdAtMs'>,
  nowMs: number = Date.now(),
): LiveShareComputedState {
  if (entry.syncStatus === 'missing') return 'missing';
  if (entry.syncStatus === 'revoked') return 'revoked';
  if (!Number.isFinite(entry.expiresAtMs) || entry.expiresAtMs <= nowMs) {
    return 'expired';
  }
  const remainingMs = entry.expiresAtMs - nowMs;
  if (remainingMs <= 6 * 3600 * 1000) return 'expiring-soon';
  return 'active';
}

export function loadLiveShares(): LiveShareEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(LIVE_SHARES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is LiveShareEntry =>
          Boolean(item) &&
          typeof item.shareId === 'string' &&
          SHARE_ID_RE.test(item.shareId) &&
          typeof item.name === 'string' &&
          typeof item.expiresAtMs === 'number',
      )
      .sort((a, b) => (b.savedAtMs || b.createdAtMs || 0) - (a.savedAtMs || a.createdAtMs || 0))
      .slice(0, MAX_STORED_SHARES);
  } catch {
    return [];
  }
}

export function saveLiveShares(entries: LiveShareEntry[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const trimmed = [...entries]
      .sort((a, b) => (b.savedAtMs || b.createdAtMs || 0) - (a.savedAtMs || a.createdAtMs || 0))
      .slice(0, MAX_STORED_SHARES);
    window.localStorage.setItem(LIVE_SHARES_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function upsertLiveShare(
  list: LiveShareEntry[],
  record: CloudShareRecord,
  options?: {
    nowMs?: number;
    ownerToken?: string;
    replacedShareId?: string;
  },
): LiveShareEntry[] {
  const nowMs = options?.nowMs ?? Date.now();
  const existing = list.find((item) => item.shareId === record.shareId);
  const entry: LiveShareEntry = {
    ...existing,
    ...record,
    ownerToken: options?.ownerToken || record.ownerToken || existing?.ownerToken,
    ownerTokenFingerprint:
      record.ownerTokenFingerprint || existing?.ownerTokenFingerprint,
    savedAtMs: existing?.savedAtMs || nowMs,
    lastSyncedAtMs: nowMs,
    syncStatus: record.expiresAtMs <= nowMs ? (existing?.syncStatus === 'revoked' ? 'revoked' : 'synced') : 'synced',
  };

  let next = list.filter((item) => item.shareId !== record.shareId);
  if (options?.replacedShareId) {
    next = next.map((item) =>
      item.shareId === options.replacedShareId
        ? { ...item, replacedByShareId: record.shareId }
        : item,
    );
  }
  return [entry, ...next]
    .sort((a, b) => (b.savedAtMs || b.createdAtMs || 0) - (a.savedAtMs || a.createdAtMs || 0))
    .slice(0, MAX_STORED_SHARES);
}

export function mergeRemoteShareMeta(
  entry: LiveShareEntry,
  remote: CloudShareRecord | null,
  statusIfMissing?: 'missing' | 'stale',
  nowMs: number = Date.now(),
): LiveShareEntry {
  if (!remote) {
    return {
      ...entry,
      lastSyncedAtMs: nowMs,
      syncStatus: statusIfMissing || 'stale',
    };
  }
  return {
    ...entry,
    ...remote,
    ownerToken: entry.ownerToken || remote.ownerToken,
    ownerTokenFingerprint: entry.ownerTokenFingerprint || remote.ownerTokenFingerprint,
    savedAtMs: entry.savedAtMs,
    lastSyncedAtMs: nowMs,
    syncStatus: 'synced',
  };
}

export function removeLiveShareEntry(list: LiveShareEntry[], shareId: string): LiveShareEntry[] {
  return list.filter((item) => item.shareId !== shareId);
}

export function updateLiveShareOwnerToken(
  list: LiveShareEntry[],
  shareId: string,
  ownerToken: string,
  ownerTokenFingerprint?: string,
): LiveShareEntry[] {
  return list.map((item) =>
    item.shareId === shareId
      ? {
          ...item,
          ownerToken: ownerToken.trim(),
          ownerTokenFingerprint: ownerTokenFingerprint || item.ownerTokenFingerprint,
        }
      : item,
  );
}
