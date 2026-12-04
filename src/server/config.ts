import path from 'node:path';
import type { AppLimitsInfo } from '../shared/types.ts';

export interface ZipLinkConfig extends AppLimitsInfo {
  port: number;
  host: string;
  dataDir: string;
  cleanupIntervalMs: number;
  uploadRateLimitMax: number;
  uploadRateLimitWindowMs: number;
  gcsBucket: string;
  gcpProjectId: string;
  firestoreCollection: string;
  firestoreDatabaseId: string;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadConfig(overrides: Partial<ZipLinkConfig> = {}): ZipLinkConfig {
  const gcsBucket = overrides.gcsBucket ?? (process.env.GCS_BUCKET || '').trim();
  const requestedDriver = process.env.STORAGE_DRIVER?.trim().toLowerCase();
  const storageDriver: 'local' | 'gcs' =
    overrides.storageDriver ??
    (gcsBucket && requestedDriver !== 'local' ? 'gcs' : 'local');

  const dataDir =
    overrides.dataDir ?? path.resolve(process.cwd(), process.env.ZIPLINK_DATA_DIR || 'data');

  const isProd = process.env.NODE_ENV === 'production';
  const envPort = parsePositiveInt(process.env.PORT, 3000);
  // Outer container shells (where nginx owns 8080) inject PORT=8080 while NODE_ENV=development.
  // Keep dev server anchored to port 3000 unless an explicit override or non-proxy port is specified.
  const resolvedPort = overrides.port ?? (!isProd && envPort === 8080 ? 3000 : envPort);
  const resolvedHost = (overrides.host ?? process.env.HOST?.trim()) || '0.0.0.0';

  return {
    port: resolvedPort,
    host: resolvedHost,
    dataDir,
    storageDriver,
    gcsBucket,
    gcpProjectId: overrides.gcpProjectId ?? (process.env.GOOGLE_CLOUD_PROJECT || '').trim(),
    firestoreCollection:
      overrides.firestoreCollection ??
      (process.env.FIRESTORE_COLLECTION || 'ziplink_shares').trim(),
    firestoreDatabaseId:
      overrides.firestoreDatabaseId ??
      (process.env.FIRESTORE_DATABASE_ID || '').trim(),
    maxCompressedBytes:
      overrides.maxCompressedBytes ??
      parsePositiveInt(process.env.ZIPLINK_MAX_COMPRESSED_BYTES, 50 * 1024 * 1024),
    maxExtractedBytes:
      overrides.maxExtractedBytes ??
      parsePositiveInt(process.env.ZIPLINK_MAX_EXTRACTED_BYTES, 200 * 1024 * 1024),
    maxEntryCount:
      overrides.maxEntryCount ?? parsePositiveInt(process.env.ZIPLINK_MAX_ENTRY_COUNT, 500),
    maxContextMdBytes:
      overrides.maxContextMdBytes ??
      parsePositiveInt(process.env.ZIPLINK_MAX_CONTEXT_MD_BYTES, 512 * 1024),
    maxTextPreviewBytes:
      overrides.maxTextPreviewBytes ??
      parsePositiveInt(process.env.ZIPLINK_MAX_TEXT_PREVIEW_BYTES, 512 * 1024),
    cleanupIntervalMs:
      overrides.cleanupIntervalMs ??
      parsePositiveInt(process.env.ZIPLINK_CLEANUP_INTERVAL_MS, 60 * 1000),
    uploadRateLimitMax:
      overrides.uploadRateLimitMax ??
      parsePositiveInt(process.env.ZIPLINK_UPLOAD_RATE_LIMIT, 20),
    uploadRateLimitWindowMs:
      overrides.uploadRateLimitWindowMs ?? 15 * 60 * 1000,
  };
}
