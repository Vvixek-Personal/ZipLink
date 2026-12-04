import type { ExpiryOption } from './shared/types';

export type ShareKind = 'archive' | 'images' | 'document';

export interface CloudShareRecord {
  shareId: string;
  name: string;
  kind: ShareKind;
  createdAtMs: number;
  expiresAtMs: number;
  expiryOption: ExpiryOption;
  fileCount: number;
  totalSizeBytes: number;
  compressedSizeBytes: number;
  chunkCount: number;
  isPasswordProtected: boolean;
  salt: string;
  iv: string;
  shareUrl: string;
}

export interface WorkspaceFile {
  path: string;
  blob: Blob;
  original: Blob;
  text?: string;
  edited?: boolean;
}

export type DialogKind = 'how' | 'privacy' | 'limits' | 'images' | 'pdf' | 'qr' | null;
