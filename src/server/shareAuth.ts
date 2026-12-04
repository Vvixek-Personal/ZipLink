import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

const SCRYPT_KEY_BYTES = 64;
const PASSWORD_MAX_LENGTH = 128;

export function validateSharePasswordInput(raw: unknown): {
  provided: boolean;
  password: string | null;
  error?: string;
} {
  if (raw === undefined || raw === null || raw === '') {
    return { provided: false, password: null };
  }
  if (typeof raw !== 'string') {
    return { provided: true, password: null, error: 'Share password must be a string.' };
  }
  if (raw.length === 0) {
    return { provided: false, password: null };
  }
  if (raw.length > PASSWORD_MAX_LENGTH) {
    return {
      provided: true,
      password: null,
      error: `Share password cannot exceed ${PASSWORD_MAX_LENGTH} characters.`,
    };
  }
  return { provided: true, password: raw };
}

export async function hashSharePassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, SCRYPT_KEY_BYTES)) as Buffer;
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export async function verifySharePassword(
  password: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  if (!password || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) return false;

  try {
    const expected = Buffer.from(hashHex, 'hex');
    const derived = (await scryptAsync(password, saltHex, expected.length)) as Buffer;
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export interface SignedAccessTokenPayload {
  shareId: string;
  pwdTag: string;
  expMs: number;
}

function getPasswordBindingTag(passwordHash: string): string {
  return crypto.createHash('sha256').update(passwordHash).digest('base64url').slice(0, 12);
}

export function createShareAccessToken(params: {
  shareId: string;
  passwordHash: string;
  signingSecret: string;
  nowMs: number;
  expiresAtMs: number;
  ttlMs?: number;
}): { token: string; tokenExpiresAtMs: number } {
  const {
    shareId,
    passwordHash,
    signingSecret,
    nowMs,
    expiresAtMs,
    ttlMs = 12 * 60 * 60 * 1000,
  } = params;

  const tokenExpiresAtMs = Math.min(expiresAtMs, nowMs + ttlMs);
  const payload: SignedAccessTokenPayload = {
    shareId,
    pwdTag: getPasswordBindingTag(passwordHash),
    expMs: tokenExpiresAtMs,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', signingSecret)
    .update(payloadB64)
    .digest('base64url');

  return {
    token: `${payloadB64}.${sigB64}`,
    tokenExpiresAtMs,
  };
}

export function verifyShareAccessToken(params: {
  token: string;
  shareId: string;
  passwordHash: string | null | undefined;
  signingSecret: string;
  nowMs: number;
}): boolean {
  const { token, shareId, passwordHash, signingSecret, nowMs } = params;
  if (!passwordHash) return true;
  if (!token || typeof token !== 'string') return false;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx === token.length - 1) return false;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return false;

  const expectedSigB64 = crypto
    .createHmac('sha256', signingSecret)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expBuf = Buffer.from(expectedSigB64, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as Partial<SignedAccessTokenPayload>;
    if (parsed.shareId !== shareId) return false;
    if (typeof parsed.expMs !== 'number' || !Number.isFinite(parsed.expMs)) return false;
    if (parsed.expMs <= nowMs) return false;
    if (parsed.pwdTag !== getPasswordBindingTag(passwordHash)) return false;
    return true;
  } catch {
    return false;
  }
}
