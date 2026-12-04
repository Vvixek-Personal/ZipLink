export type ShareKind = "archive" | "images" | "document";

export interface ShareRecord {
  id: string;
  name: string;
  kind: ShareKind;
  createdAt: number;
  expiresAt: number;
  fileCount: number;
  size: number;
  data: Blob;
  portable: boolean;
  protection?: { salt: string; iv: string };
  backup?: { data: Blob; protection?: { salt: string; iv: string } };
  editedPaths?: string[];
}

export interface WorkspaceFile {
  path: string;
  blob: Blob;
  original: Blob;
  text?: string;
  edited?: boolean;
}

export type DialogKind =
  "how" | "privacy" | "limits" | "images" | "pdf" | "qr" | null;

