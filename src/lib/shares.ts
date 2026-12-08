import JSZip from 'jszip';
import {
  doc,
  getDoc,
  getDocFromServer,
  serverTimestamp,
  setDoc,
  Timestamp,
  writeBatch,
} from '@firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  computeExtendedExpiry,
  FIRESTORE_QUOTA_MESSAGE,
  isFirestoreQuotaExceeded,
} from './liveShares';
import type { ExpiryOption } from '../shared/types';
import type { CloudShareRecord, ShareKind, WorkspaceFile } from '../types';

export const MAX_UPLOAD = 50 * 1024 * 1024;
const MAX_EXTRACTED = 150 * 1024 * 1024;
const CHUNK_RAW_BYTES = 550 * 1024;
const MAX_CHUNKS = 100;
const LEGACY_RULES_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_LEGACY_CLONE_BYTES = 4 * 1024 * 1024;
const SHARE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const TEXT_EXT =
  /\.(txt|md|mdx|json|js|jsx|ts|tsx|css|scss|html|xml|svg|yml|yaml|py|sh|toml|sql|csv|gitignore|env|lock|rs|go|java|c|cpp|h)$/i;

let legacyRulesCooldownUntil = 0;

export function formatBytes(bytes: number) {
  if (!bytes) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function timeLeft(expiresAtMs: number) {
  const hours = Math.ceil((expiresAtMs - Date.now()) / 3600000);
  if (hours <= 0) return 'Expired';
  if (hours < 24) return `${hours}h left`;
  return `${Math.ceil(hours / 24)} days left`;
}

export function isTextFile(path: string) {
  return (
    TEXT_EXT.test(path) ||
    /(^|\/)(README|LICENSE|Dockerfile|Makefile|\.gitignore|\.env)$/i.test(path)
  );
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

function buffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

function generateShareId(): string {
  const random = crypto.getRandomValues(new Uint8Array(18));
  return toBase64(random).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateOwnerToken(): string {
  const random = crypto.getRandomValues(new Uint8Array(24));
  const encoded = toBase64(random).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `zl_edit_${encoded}`;
}

export async function sha256Base64(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return toBase64(new Uint8Array(digest));
}

export async function computeTokenFingerprint(token: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)),
  );
  return Array.from(digest.slice(0, 6))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function isFirestorePermissionDenied(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  if (code === 'permission-denied') return true;
  const msg = error instanceof Error ? error.message : String(error || '');
  return /permission[_-]denied|missing or insufficient permissions/i.test(msg);
}

export function resolvePublicShareOrigin(): string {
  if (typeof window === 'undefined') return '';
  const { protocol, hostname, port } = window.location;
  // Convert developer preview origin (ais-dev-...) to public Shared App origin (ais-pre-...)
  // so links and QR codes open cleanly on any external device and network.
  const publicHost =
    hostname.startsWith('ais-dev-') && hostname.endsWith('.run.app')
      ? hostname.replace(/^ais-dev-/, 'ais-pre-')
      : hostname;
  const portSuffix = port ? `:${port}` : '';
  return `${protocol}//${publicHost}${portSuffix}`;
}

export function getShareUrl(shareId: string): string {
  return `${resolvePublicShareOrigin()}/s/${encodeURIComponent(shareId)}`;
}

async function passwordKey(password: string, salt: Uint8Array) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: buffer(salt), iterations: 150000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function safePath(path: string) {
  return (
    !path.startsWith('/') &&
    !path.startsWith('\\') &&
    !path.includes('\0') &&
    !path.split(/[\\/]/).includes('..') &&
    !/^[A-Za-z]:/.test(path)
  );
}

export function mimeType(path: string) {
  const ext = path.split('.').pop()?.toLowerCase();
  return (
    (
      {
        png: 'image/png',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        webp: 'image/webp',
        gif: 'image/gif',
        avif: 'image/avif',
        pdf: 'application/pdf',
      } as Record<string, string>
    )[ext || ''] || 'application/octet-stream'
  );
}

export async function unpackZip(blob: Blob): Promise<WorkspaceFile[]> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const entries = Object.values(zip.files).filter(
    (file) => !file.dir && !file.name.startsWith('__MACOSX/'),
  );
  if (entries.length > 500) {
    throw new Error('This archive has more than 500 files. Please choose a smaller archive.');
  }
  let total = 0;
  const output: WorkspaceFile[] = [];
  for (const entry of entries) {
    const originalPath =
      (entry as typeof entry & { unsafeOriginalName?: string }).unsafeOriginalName || entry.name;
    if (!safePath(originalPath)) {
      throw new Error('This archive contains an unsafe file path.');
    }
    const declaredSize =
      (entry as typeof entry & { _data?: { uncompressedSize?: number } })._data
        ?.uncompressedSize || 0;
    if (total + declaredSize > MAX_EXTRACTED) {
      throw new Error('The extracted archive exceeds the 150 MB safety limit.');
    }
    const data = await new Promise<Uint8Array>((resolve, reject) => {
      const chunks: Uint8Array[] = [];
      let size = 0;
      const stream = (
        entry as JSZip.JSZipObject & {
          internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>;
        }
      ).internalStream('uint8array');
      stream
        .on('data', (chunk: Uint8Array) => {
          size += chunk.length;
          if (total + size > MAX_EXTRACTED) {
            stream.pause();
            reject(new Error('The extracted archive exceeds the 150 MB safety limit.'));
            return;
          }
          chunks.push(chunk);
        })
        .on('error', reject)
        .on('end', () => {
          const bytes = new Uint8Array(size);
          let offset = 0;
          for (const chunk of chunks) {
            bytes.set(chunk, offset);
            offset += chunk.length;
          }
          resolve(bytes);
        })
        .resume();
    });
    total += data.length;
    if (total > MAX_EXTRACTED) {
      throw new Error('The extracted archive exceeds the 150 MB safety limit.');
    }
    const fileBlob = new Blob([buffer(data)], { type: mimeType(entry.name) });
    output.push({ path: entry.name, blob: fileBlob, original: fileBlob });
  }
  return output.sort((a, b) => a.path.localeCompare(b.path));
}

export async function prepareFiles(
  files: File[],
): Promise<{ files: WorkspaceFile[]; rawZipBlob?: Blob }> {
  if (!files.length) throw new Error('Choose at least one file to get started.');
  if (files.reduce((size, file) => size + file.size, 0) > MAX_UPLOAD) {
    throw new Error('Your selection is larger than 50 MB. Choose smaller files and try again.');
  }
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) {
    const unpacked = await unpackZip(files[0]);
    return { files: unpacked, rawZipBlob: files[0] };
  }
  if (files.length > 500) {
    throw new Error('You can include up to 500 files in a share.');
  }
  const paths = new Set<string>();
  const prepared = await Promise.all(
    files.map(async (file) => {
      const path = file.webkitRelativePath || file.name;
      if (!safePath(path)) throw new Error('This selection contains an unsafe file path.');
      if (paths.has(path)) {
        throw new Error(
          'Two files have the same name. Put them in separate folders before sharing.',
        );
      }
      paths.add(path);
      if (/\.pdf$/i.test(path) && (await file.slice(0, 5).text()) !== '%PDF-') {
        throw new Error(`${file.name} is not a valid PDF document. Please choose the original PDF.`);
      }
      return { path, blob: file, original: file };
    }),
  );
  return { files: prepared };
}

export async function collectDroppedFiles(transfer: DataTransfer): Promise<File[]> {
  const roots = Array.from(transfer.items)
    .filter((item) => item.kind === 'file')
    .map((item) => item.webkitGetAsEntry?.());
  if (!roots.some((entry) => entry?.isDirectory)) {
    return Array.from(transfer.files);
  }
  const files: File[] = [];
  const walk = async (entry: FileSystemEntry, prefix = '') => {
    const path = `${prefix}${entry.name}`;
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject),
      );
      Object.defineProperty(file, 'webkitRelativePath', { value: path });
      files.push(file);
      if (files.length > 500) {
        throw new Error('Folders can include up to 500 files per share.');
      }
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      let batch: FileSystemEntry[];
      do {
        batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
          reader.readEntries(resolve, reject),
        );
        for (const child of batch) await walk(child, `${path}/`);
      } while (batch.length);
    }
  };
  for (const root of roots) if (root) await walk(root);
  return files;
}

export async function zipFiles(files: WorkspaceFile[]): Promise<Blob> {
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.path, await file.blob.arrayBuffer());
  }
  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
}

function daysToExpiryOption(days: number): ExpiryOption {
  if (days <= 1) return '24h';
  if (days >= 30) return '30d';
  return '7d';
}

function detectKind(files: WorkspaceFile[]): ShareKind {
  if (files.length > 0 && files.every((file) => /\.(png|jpe?g|gif|webp|avif)$/i.test(file.path))) {
    return 'images';
  }
  if (files.length === 1 && /\.pdf$/i.test(files[0].path)) {
    return 'document';
  }
  return 'archive';
}

export async function createCloudShare(params: {
  files: WorkspaceFile[];
  name: string;
  days: number;
  password: string;
  rawZipBlob?: Blob;
  onProgress?: (label: string) => void;
}): Promise<CloudShareRecord> {
  const { files, name, days, password, rawZipBlob, onProgress } = params;
  if (!files.length) throw new Error('Choose at least one file to share.');

  const cleanName = (name.trim() || 'shared-files.zip').slice(0, 255);
  const totalSizeBytes = files.reduce((sum, file) => sum + file.blob.size, 0);

  onProgress?.(rawZipBlob ? 'Preparing archive...' : 'Compressing files...');
  const archiveBlob = rawZipBlob ?? (await zipFiles(files));
  let payloadBytes = new Uint8Array(await archiveBlob.arrayBuffer());

  let isPasswordProtected = false;
  let saltStr = '';
  let ivStr = '';
  if (password) {
    onProgress?.('Encrypting archive...');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await passwordKey(password, salt);
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      buffer(payloadBytes),
    );
    payloadBytes = new Uint8Array(encrypted);
    isPasswordProtected = true;
    saltStr = toBase64(salt);
    ivStr = toBase64(iv);
  }

  if (payloadBytes.byteLength > MAX_UPLOAD) {
    throw new Error('Compressed share exceeds the 50 MB upload limit.');
  }

  const chunkCount = Math.max(1, Math.ceil(payloadBytes.byteLength / CHUNK_RAW_BYTES));
  if (chunkCount > MAX_CHUNKS) {
    throw new Error('Share exceeds the maximum chunk limit. Please upload a smaller archive.');
  }

  const shareId = generateShareId();
  const safeDays = days <= 1 ? 1 : days >= 30 ? 30 : 7;
  const expiryOption = daysToExpiryOption(safeDays);
  const createdAtMs = Date.now();
  const expiresAtMs = createdAtMs + safeDays * 86400000;
  const kind = detectKind(files);
  const ownerToken = generateOwnerToken();
  const [ownerTokenHash, ownerTokenFingerprint] = await Promise.all([
    sha256Base64(ownerToken),
    computeTokenFingerprint(ownerToken),
  ]);

  onProgress?.('Creating share...');
  const sharePath = `shares/${shareId}`;
  const baseShareDoc = {
    shareId,
    name: cleanName,
    kind,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(expiresAtMs),
    expiresAtMs,
    expiryOption,
    fileCount: files.length,
    totalSizeBytes,
    compressedSizeBytes: payloadBytes.byteLength,
    chunkCount,
    isPasswordProtected,
    salt: saltStr,
    iv: ivStr,
  };

  let createdWithOwnerMeta = false;
  const shouldSkipOwnerBatch = Date.now() < legacyRulesCooldownUntil;
  if (shouldSkipOwnerBatch) {
    try {
      await setDoc(doc(db, 'shares', shareId), baseShareDoc);
    } catch (error) {
      if (isFirestoreQuotaExceeded(error)) {
        throw new Error(FIRESTORE_QUOTA_MESSAGE);
      }
      handleFirestoreError(error, OperationType.CREATE, sharePath);
    }
  } else {
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'shares', shareId), {
        ...baseShareDoc,
        lastActionId: '',
      });
      batch.set(doc(db, 'shares', shareId, 'meta', 'owner'), {
        shareId,
        ownerTokenHash,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      createdWithOwnerMeta = true;
    } catch (error) {
      if (isFirestoreQuotaExceeded(error)) {
        throw new Error(FIRESTORE_QUOTA_MESSAGE);
      }
      if (isFirestorePermissionDenied(error)) {
        legacyRulesCooldownUntil = Date.now() + LEGACY_RULES_COOLDOWN_MS;
        try {
          await setDoc(doc(db, 'shares', shareId), baseShareDoc);
        } catch (fallbackError) {
          if (isFirestoreQuotaExceeded(fallbackError)) {
            throw new Error(FIRESTORE_QUOTA_MESSAGE);
          }
          handleFirestoreError(fallbackError, OperationType.CREATE, sharePath);
        }
      } else {
        handleFirestoreError(error, OperationType.CREATE, sharePath);
      }
    }
  }

  // Upload chunks in small parallel batches and abort immediately on quota errors
  let uploaded = 0;
  let quotaAborted = false;
  const batchSize = 4;
  for (let start = 0; start < chunkCount; start += batchSize) {
    if (quotaAborted) {
      throw new Error(FIRESTORE_QUOTA_MESSAGE);
    }
    const indices = Array.from(
      { length: Math.min(batchSize, chunkCount - start) },
      (_, offset) => start + offset,
    );
    await Promise.all(
      indices.map(async (index) => {
        if (quotaAborted) return;
        const slice = payloadBytes.subarray(
          index * CHUNK_RAW_BYTES,
          Math.min(payloadBytes.byteLength, (index + 1) * CHUNK_RAW_BYTES),
        );
        const chunkId = `c_${index}`;
        const chunkPath = `shares/${shareId}/chunks/${chunkId}`;
        try {
          await setDoc(doc(db, 'shares', shareId, 'chunks', chunkId), {
            shareId,
            index,
            data: toBase64(slice),
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          if (isFirestoreQuotaExceeded(error)) {
            quotaAborted = true;
            throw new Error(FIRESTORE_QUOTA_MESSAGE);
          }
          handleFirestoreError(error, OperationType.CREATE, chunkPath);
        }
        uploaded += 1;
        const pct = Math.round((uploaded / chunkCount) * 100);
        onProgress?.(chunkCount > 1 ? `Uploading (${pct}%)...` : 'Uploading...');
      }),
    );
  }

  return {
    shareId,
    name: cleanName,
    kind,
    createdAtMs,
    updatedAtMs: createdAtMs,
    expiresAtMs,
    expiryOption,
    fileCount: files.length,
    totalSizeBytes,
    compressedSizeBytes: payloadBytes.byteLength,
    chunkCount,
    isPasswordProtected,
    salt: saltStr,
    iv: ivStr,
    lastActionId: createdWithOwnerMeta ? '' : undefined,
    ownerToken,
    ownerTokenFingerprint,
    shareUrl: getShareUrl(shareId),
  };
}

export async function fetchCloudShareMeta(
  shareId: string,
  options?: { allowExpired?: boolean; fromServer?: boolean },
): Promise<CloudShareRecord> {
  if (!SHARE_ID_RE.test(shareId)) {
    throw new Error('This share link is not valid.');
  }
  const sharePath = `shares/${shareId}`;
  const docRef = doc(db, 'shares', shareId);
  let snap;
  try {
    snap = options?.fromServer ? await getDocFromServer(docRef) : await getDoc(docRef);
  } catch (error) {
    if (isFirestoreQuotaExceeded(error)) {
      throw new Error(FIRESTORE_QUOTA_MESSAGE);
    }
    handleFirestoreError(error, OperationType.GET, sharePath);
  }
  if (!snap.exists()) {
    throw new Error('This share link does not exist or is no longer available.');
  }
  const data = snap.data() as Record<string, unknown>;
  const expiresTs = data.expiresAt as { toMillis?: () => number } | undefined;
  const expiresAtMs = Number(
    data.expiresAtMs ||
      (expiresTs && typeof expiresTs.toMillis === 'function' ? expiresTs.toMillis() : 0),
  );
  if (!options?.allowExpired && (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now())) {
    throw new Error('This share link has expired. Ask the sender for a fresh link.');
  }
  const createdTs = data.createdAt as { toMillis?: () => number } | undefined;
  const updatedTs = data.updatedAt as { toMillis?: () => number } | undefined;
  const createdAtMs =
    createdTs && typeof createdTs.toMillis === 'function' ? createdTs.toMillis() : Date.now();
  const updatedAtMs =
    updatedTs && typeof updatedTs.toMillis === 'function' ? updatedTs.toMillis() : createdAtMs;

  return {
    shareId: String(data.shareId || shareId),
    name: String(data.name || 'shared-files.zip'),
    kind:
      data.kind === 'images' || data.kind === 'document' || data.kind === 'archive'
        ? data.kind
        : 'archive',
    createdAtMs,
    updatedAtMs,
    expiresAtMs,
    expiryOption:
      data.expiryOption === '24h' || data.expiryOption === '30d' ? data.expiryOption : '7d',
    fileCount: Number(data.fileCount || 1),
    totalSizeBytes: Number(data.totalSizeBytes || 0),
    compressedSizeBytes: Number(data.compressedSizeBytes || 0),
    chunkCount: Number(data.chunkCount || 1),
    isPasswordProtected: Boolean(data.isPasswordProtected),
    salt: String(data.salt || ''),
    iv: String(data.iv || ''),
    lastActionId: typeof data.lastActionId === 'string' ? data.lastActionId : undefined,
    shareUrl: getShareUrl(shareId),
  };
}

export async function extendCloudShareExpiry(params: {
  shareId: string;
  ownerToken?: string;
  currentExpiresAtMs: number;
  addDays?: number;
  setDays?: number;
  onProgress?: (label: string) => void;
}): Promise<{
  mode: 'updated' | 'republished';
  record: CloudShareRecord;
  previousShareId: string;
}> {
  const { shareId, ownerToken, currentExpiresAtMs, addDays, setDays, onProgress } = params;
  const token = ownerToken?.trim() || '';
  if (!token || token.length < 16) {
    throw new Error('An editing token (16+ chars) is required to extend this share.');
  }

  const nowMs = Date.now();
  const { nextExpiresAtMs, nextExpiryOption, alreadyAtCap } = computeExtendedExpiry({
    nowMs,
    currentExpiresAtMs,
    addDays,
    setDays,
  });
  if (alreadyAtCap) {
    throw new Error('This share is already at the 30-day maximum expiration limit.');
  }

  const actionId = generateShareId();
  onProgress?.('Extending expiration...');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'shares', shareId, 'actions', actionId), {
      shareId,
      actionId,
      actionType: 'extend',
      ownerToken: token,
      requestedExpiresAtMs: nextExpiresAtMs,
      requestedExpiryOption: nextExpiryOption,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'shares', shareId), {
      expiresAt: Timestamp.fromMillis(nextExpiresAtMs),
      expiresAtMs: nextExpiresAtMs,
      expiryOption: nextExpiryOption,
      updatedAt: serverTimestamp(),
      lastActionId: actionId,
    });
    await batch.commit();

    const refreshed = await fetchCloudShareMeta(shareId, { allowExpired: true, fromServer: true });
    return {
      mode: 'updated',
      record: {
        ...refreshed,
        ownerToken: token,
        ownerTokenFingerprint: await computeTokenFingerprint(token),
      },
      previousShareId: shareId,
    };
  } catch (error) {
    if (isFirestoreQuotaExceeded(error)) {
      throw new Error(FIRESTORE_QUOTA_MESSAGE);
    }
    if (!isFirestorePermissionDenied(error)) {
      handleFirestoreError(error, OperationType.UPDATE, `shares/${shareId}`);
    }
  }

  // Fallback when legacy deployed Firestore rules have `allow update: if false`:
  // clone encrypted/compressed chunks into a fresh extended share document (capped at 4 MB to protect write quota).
  onProgress?.('Reading existing archive chunks...');
  const currentMeta = await fetchCloudShareMeta(shareId);
  const chunkCount = Math.max(1, currentMeta.chunkCount);
  if (currentMeta.compressedSizeBytes > MAX_LEGACY_CLONE_BYTES || chunkCount > 8) {
    throw new Error(
      'Could not extend in-place because updated Firestore rules are not deployed yet. Publish firestore.rules to extend shares larger than 4 MB with a single write.',
    );
  }
  const chunkPayloads: string[] = new Array(chunkCount);
  const readBatchSize = 6;
  for (let start = 0; start < chunkCount; start += readBatchSize) {
    const indices = Array.from(
      { length: Math.min(readBatchSize, chunkCount - start) },
      (_, offset) => start + offset,
    );
    await Promise.all(
      indices.map(async (index) => {
        const snap = await getDoc(doc(db, 'shares', shareId, 'chunks', `c_${index}`));
        if (!snap.exists()) {
          throw new Error('Original share chunks are no longer available to extend.');
        }
        const chunkData = snap.data() as { data?: string };
        if (typeof chunkData.data !== 'string') {
          throw new Error('Could not read original share chunk.');
        }
        chunkPayloads[index] = chunkData.data;
      }),
    );
  }

  const newShareId = generateShareId();
  const newToken = generateOwnerToken();
  const [newTokenHash, newFingerprint] = await Promise.all([
    sha256Base64(newToken),
    computeTokenFingerprint(newToken),
  ]);
  const createdAtMs = Date.now();
  const baseShareDoc = {
    shareId: newShareId,
    name: currentMeta.name,
    kind: currentMeta.kind,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(nextExpiresAtMs),
    expiresAtMs: nextExpiresAtMs,
    expiryOption: nextExpiryOption,
    fileCount: currentMeta.fileCount,
    totalSizeBytes: currentMeta.totalSizeBytes,
    compressedSizeBytes: currentMeta.compressedSizeBytes,
    chunkCount,
    isPasswordProtected: currentMeta.isPasswordProtected,
    salt: currentMeta.salt,
    iv: currentMeta.iv,
  };

  onProgress?.('Publishing extended link...');
  let createdWithMeta = false;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'shares', newShareId), { ...baseShareDoc, lastActionId: '' });
    batch.set(doc(db, 'shares', newShareId, 'meta', 'owner'), {
      shareId: newShareId,
      ownerTokenHash: newTokenHash,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    createdWithMeta = true;
  } catch (err) {
    if (isFirestoreQuotaExceeded(err)) {
      throw new Error(FIRESTORE_QUOTA_MESSAGE);
    }
    if (isFirestorePermissionDenied(err)) {
      legacyRulesCooldownUntil = Date.now() + LEGACY_RULES_COOLDOWN_MS;
      try {
        await setDoc(doc(db, 'shares', newShareId), baseShareDoc);
      } catch (fallbackErr) {
        if (isFirestoreQuotaExceeded(fallbackErr)) {
          throw new Error(FIRESTORE_QUOTA_MESSAGE);
        }
        handleFirestoreError(fallbackErr, OperationType.CREATE, `shares/${newShareId}`);
      }
    } else {
      handleFirestoreError(err, OperationType.CREATE, `shares/${newShareId}`);
    }
  }

  let quotaAborted = false;
  const writeBatchSize = 4;
  for (let start = 0; start < chunkCount; start += writeBatchSize) {
    if (quotaAborted) {
      throw new Error(FIRESTORE_QUOTA_MESSAGE);
    }
    const indices = Array.from(
      { length: Math.min(writeBatchSize, chunkCount - start) },
      (_, offset) => start + offset,
    );
    await Promise.all(
      indices.map(async (index) => {
        if (quotaAborted) return;
        try {
          await setDoc(doc(db, 'shares', newShareId, 'chunks', `c_${index}`), {
            shareId: newShareId,
            index,
            data: chunkPayloads[index],
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          if (isFirestoreQuotaExceeded(err)) {
            quotaAborted = true;
            throw new Error(FIRESTORE_QUOTA_MESSAGE);
          }
          handleFirestoreError(err, OperationType.CREATE, `shares/${newShareId}/chunks/c_${index}`);
        }
      }),
    );
  }

  return {
    mode: 'republished',
    previousShareId: shareId,
    record: {
      shareId: newShareId,
      name: currentMeta.name,
      kind: currentMeta.kind,
      createdAtMs,
      updatedAtMs: createdAtMs,
      expiresAtMs: nextExpiresAtMs,
      expiryOption: nextExpiryOption,
      fileCount: currentMeta.fileCount,
      totalSizeBytes: currentMeta.totalSizeBytes,
      compressedSizeBytes: currentMeta.compressedSizeBytes,
      chunkCount,
      isPasswordProtected: currentMeta.isPasswordProtected,
      salt: currentMeta.salt,
      iv: currentMeta.iv,
      lastActionId: createdWithMeta ? '' : undefined,
      ownerToken: newToken,
      ownerTokenFingerprint: newFingerprint,
      shareUrl: getShareUrl(newShareId),
    },
  };
}

export async function revokeCloudShare(params: {
  shareId: string;
  ownerToken?: string;
}): Promise<CloudShareRecord> {
  const { shareId, ownerToken } = params;
  const token = ownerToken?.trim() || '';
  if (!token || token.length < 16) {
    throw new Error('An editing token (16+ chars) is required to revoke this share.');
  }

  const revokeMs = Math.max(1_000_000_000_001, Date.now() - 60_000);
  const actionId = generateShareId();
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'shares', shareId, 'actions', actionId), {
      shareId,
      actionId,
      actionType: 'revoke',
      ownerToken: token,
      requestedExpiresAtMs: revokeMs,
      requestedExpiryOption: '24h',
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'shares', shareId), {
      expiresAt: serverTimestamp(),
      expiresAtMs: revokeMs,
      expiryOption: '24h',
      updatedAt: serverTimestamp(),
      lastActionId: actionId,
    });
    await batch.commit();

    const refreshed = await fetchCloudShareMeta(shareId, { allowExpired: true, fromServer: true });
    return {
      ...refreshed,
      ownerToken: token,
      ownerTokenFingerprint: await computeTokenFingerprint(token),
    };
  } catch (error) {
    if (isFirestoreQuotaExceeded(error)) {
      throw new Error(FIRESTORE_QUOTA_MESSAGE);
    }
    if (isFirestorePermissionDenied(error)) {
      throw new Error(
        'Could not revoke share. Either the editing token did not match or updated firestore.rules must be deployed to Firebase.',
      );
    }
    handleFirestoreError(error, OperationType.UPDATE, `shares/${shareId}`);
  }
}

export async function openCloudShare(params: {
  record: CloudShareRecord;
  password?: string;
  onProgress?: (label: string) => void;
}): Promise<WorkspaceFile[]> {
  const { record, password = '', onProgress } = params;
  if (record.expiresAtMs <= Date.now()) {
    throw new Error('This share link has expired. Ask the sender for a fresh link.');
  }
  if (record.isPasswordProtected && !password) {
    throw new Error('Enter the password to unlock this share.');
  }

  const chunkCount = Math.max(1, record.chunkCount);
  const chunkArrays: Uint8Array[] = new Array(chunkCount);
  let loaded = 0;
  const batchSize = 6;

  for (let start = 0; start < chunkCount; start += batchSize) {
    const indices = Array.from(
      { length: Math.min(batchSize, chunkCount - start) },
      (_, offset) => start + offset,
    );
    await Promise.all(
      indices.map(async (index) => {
        const chunkId = `c_${index}`;
        const chunkPath = `shares/${record.shareId}/chunks/${chunkId}`;
        let snap;
        try {
          snap = await getDoc(doc(db, 'shares', record.shareId, 'chunks', chunkId));
        } catch (error) {
          if (isFirestoreQuotaExceeded(error)) {
            throw new Error(FIRESTORE_QUOTA_MESSAGE);
          }
          handleFirestoreError(error, OperationType.GET, chunkPath);
        }
        if (!snap.exists()) {
          throw new Error('This share appears incomplete or has expired.');
        }
        const chunkData = snap.data() as { data?: string };
        if (typeof chunkData.data !== 'string') {
          throw new Error('Could not decode share chunk.');
        }
        chunkArrays[index] = fromBase64(chunkData.data);
        loaded += 1;
        const pct = Math.round((loaded / chunkCount) * 100);
        onProgress?.(
          chunkCount > 1 ? `Downloading (${pct}%)...` : 'Downloading...',
        );
      }),
    );
  }

  const totalBytes = chunkArrays.reduce((sum, arr) => sum + arr.byteLength, 0);
  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const part of chunkArrays) {
    combined.set(part, offset);
    offset += part.byteLength;
  }

  let archiveBlob: Blob;
  if (record.isPasswordProtected) {
    onProgress?.('Decrypting files...');
    try {
      const key = await passwordKey(password, fromBase64(record.salt));
      const decrypted = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: buffer(fromBase64(record.iv)) },
        key,
        buffer(combined),
      );
      archiveBlob = new Blob([decrypted], { type: 'application/zip' });
    } catch {
      throw new Error('That password did not work. Please try again.');
    }
  } else {
    archiveBlob = new Blob([buffer(combined)], { type: 'application/zip' });
  }

  onProgress?.('Unpacking files...');
  return unpackZip(archiveBlob);
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const field = document.createElement('textarea');
    field.value = text;
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    if (!copied) {
      throw new Error('Clipboard access was blocked. Please copy the link manually.');
    }
  }
}

export async function generateContext(files: WorkspaceFile[], name: string) {
  let remaining = 512 * 1024;
  const encoder = new TextEncoder();
  const sections: string[] = [];
  const omitted: { path: string; reason: string }[] = [];
  const cleanName = (value: string) => value.replace(/[\r\n]/g, ' ').replace(/`/g, '\\`');
  const append = (section: string) => {
    const bytes = encoder.encode(section).length;
    if (bytes > remaining) return false;
    sections.push(section);
    remaining -= bytes;
    return true;
  };
  append(`# ${cleanName(name)}\n\nGenerated by ZipLink. ${files.length} files.\n\n## File tree\n`);
  for (const file of files) {
    if (!append(`- \`${cleanName(file.path)}\` (${formatBytes(file.blob.size)})\n`)) break;
  }
  for (const file of files) {
    if (!isTextFile(file.path) || file.blob.size > remaining) {
      omitted.push({
        path: file.path,
        reason: isTextFile(file.path) ? 'Context size budget' : 'Binary or unsupported text format',
      });
      continue;
    }
    const text = await file.blob.text();
    let longestFence = 2;
    for (const match of text.matchAll(/`+/g)) {
      longestFence = Math.max(longestFence, match[0].length);
    }
    const fence = '`'.repeat(longestFence + 1);
    if (!append(`\n\n## ${cleanName(file.path)}\n\n${fence}\n${text}\n${fence}\n`)) {
      omitted.push({ path: file.path, reason: 'Context size budget' });
    }
  }
  if (omitted.length && append('\n\n## Omitted files\n')) {
    for (const file of omitted) {
      if (!append(`- \`${cleanName(file.path)}\`: ${file.reason}\n`)) break;
    }
  }
  return sections.join('');
}

export async function importGitHub(
  input: string,
  onProgress: (label: string) => void,
): Promise<{ files: WorkspaceFile[]; name: string; rawZipBlob?: Blob }> {
  const match = input
    .trim()
    .match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
  if (!match) {
    throw new Error('Enter a public repository URL, such as https://github.com/owner/repository.');
  }
  const [, owner, repo] = match;

  onProgress('Downloading repository from GitHub...');
  try {
    const proxyRes = await fetch('/api/github/fetch-zip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: input.trim() }),
    });
    if (proxyRes.ok) {
      const zipBlob = await proxyRes.blob();
      onProgress('Unpacking repository...');
      const files = await unpackZip(zipBlob);
      return { files, name: `${repo}.zip`, rawZipBlob: zipBlob };
    }
    if ([400, 404, 413, 429].includes(proxyRes.status)) {
      const errJson = (await proxyRes.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errJson?.error || 'Could not import this repository.');
    }
  } catch (err) {
    if (err instanceof Error && !/fetch|network/i.test(err.message)) {
      throw err;
    }
  }

  // Fallback to direct GitHub REST API if proxy unavailable
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const request = async (path: string) => {
    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}${path}`, {
      headers,
    });
    if (!response.ok) {
      throw new Error(
        response.status === 403
          ? 'GitHub rate limit reached. Try again later, or upload a downloaded ZIP.'
          : 'Could not read this repository. Check that it exists and is public.',
      );
    }
    return response.json();
  };
  onProgress('Reading repository...');
  const repository = await request('');
  const commit = await request(`/commits/${encodeURIComponent(repository.default_branch)}`);
  const tree = await request(`/git/trees/${encodeURIComponent(commit.sha)}?recursive=1`);
  const entries = (
    tree.tree as { path: string; type: string; size?: number; mode: string }[]
  ).filter((file) => file.type === 'blob' && file.mode !== '120000');
  if (tree.truncated || entries.length > 500) {
    throw new Error(
      'This repository has too many files. Upload a ZIP with up to 500 files instead.',
    );
  }
  if (entries.reduce((sum, item) => sum + (item.size || 0), 0) > MAX_UPLOAD) {
    throw new Error('This repository is larger than 50 MB. Upload a smaller folder instead.');
  }
  const files: WorkspaceFile[] = [];
  for (let start = 0; start < entries.length; start += 6) {
    const batch = await Promise.all(
      entries.slice(start, start + 6).map(async (entry) => {
        const response = await fetch(
          `https://raw.githubusercontent.com/${owner}/${repo}/${commit.sha}/${entry.path
            .split('/')
            .map(encodeURIComponent)
            .join('/')}`,
        );
        if (!response.ok) {
          throw new Error(`Could not download ${entry.path}. Please try again.`);
        }
        const blob = await response.blob();
        return { path: entry.path, blob, original: blob };
      }),
    );
    files.push(...batch);
    onProgress(`Importing files ${files.length} of ${entries.length}...`);
  }
  return { files, name: `${repo}.zip` };
}

export function exampleFiles(): WorkspaceFile[] {
  const content: Record<string, string> = {
    'README.md':
      '# Starter Project\n\nAn example workspace loaded in ZipLink.\n\n## Features\n\n- Browse files in the explorer\n- Preview Markdown and syntax-highlighted code\n- Edit files, inspect diffs, and create a share link\n- Export the archive or `context.md`\n\n```bash\nnpm install\nnpm run dev\n```\n',
    'src/App.tsx':
      "import { useState } from 'react';\nimport './styles.css';\n\nexport default function App() {\n  const [count, setCount] = useState(0);\n\n  return (\n    <main className=\"welcome\">\n      <h1>ZipLink Example</h1>\n      <p>Edit this component and save to inspect the diff view.</p>\n      <button onClick={() => setCount(count + 1)}>\n        Count: {count}\n      </button>\n    </main>\n  );\n}\n",
    'src/styles.css':
      ':root {\n  font-family: "DM Sans", sans-serif;\n  color: #192235;\n  background: #f7f8fc;\n}\n\n.welcome {\n  max-width: 720px;\n  margin: 100px auto;\n  text-align: center;\n}\n\nbutton {\n  border: 0;\n  border-radius: 8px;\n  padding: 12px 20px;\n  color: white;\n  background: #3465ee;\n  cursor: pointer;\n}\n',
    'package.json': JSON.stringify(
      {
        name: 'ziplink-example',
        version: '1.0.0',
        private: true,
        scripts: { dev: 'vite', build: 'vite build' },
        dependencies: {
          react: '^19.0.0',
          'react-dom': '^19.0.0',
          vite: '^7.0.0',
        },
      },
      null,
      2,
    ),
    '.gitignore': 'node_modules\ndist\n.env\n.DS_Store\n',
  };
  return Object.entries(content).map(([path, text]) => {
    const blob = new Blob([text], { type: 'text/plain' });
    return { path, blob, original: blob };
  });
}
