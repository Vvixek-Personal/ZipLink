import type { ExpiryOption } from './shared/types';

export type ShareKind = 'archive' | 'images' | 'document';

export interface CloudShareRecord {
  shareId: string;
  name: string;
  kind: ShareKind;
  createdAtMs: number;
  updatedAtMs?: number;
  expiresAtMs: number;
  expiryOption: ExpiryOption;
  fileCount: number;
  totalSizeBytes: number;
  compressedSizeBytes: number;
  chunkCount: number;
  isPasswordProtected: boolean;
  salt: string;
  iv: string;
  lastActionId?: string;
  ownerToken?: string;
  ownerTokenFingerprint?: string;
  shareUrl: string;
}

export type LiveShareSyncStatus = 'synced' | 'revoked' | 'missing' | 'stale';

export interface LiveShareEntry extends CloudShareRecord {
  savedAtMs: number;
  lastSyncedAtMs?: number;
  syncStatus: LiveShareSyncStatus;
  replacedByShareId?: string;
}

export interface WorkspaceFile {
  path: string;
  blob: Blob;
  original: Blob;
  text?: string;
  edited?: boolean;
}

export type DialogKind =
  | 'how'
  | 'privacy'
  | 'limits'
  | 'images'
  | 'pdf'
  | 'qr'
  | 'details'
  | null;
