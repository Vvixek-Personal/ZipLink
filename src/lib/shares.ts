/**
 * Cloud share storage backed by Firestore.
 *
 * The data model matches `firestore.rules` exactly:
 *   shares/{shareId}               – share metadata (immutable once created)
 *   shares/{shareId}/chunks/c_{i}  – base64 slices of the (optionally encrypted) ZIP
 *
 * Shares are unlisted (readable only by their high-entropy ID), cannot be listed,
 * updated or deleted from the client, and chunks stop being readable once the
 * share's `expiresAt` has passed.
 */
import {
  Timestamp,
  doc,
  getDoc,
  getDocFromServer,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { db } from "./firebase";

export const SHARE_ID_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;
/** Raw bytes per chunk. Base64 grows this to ~751 KB, under the 850,000-character rule limit. */
export const CHUNK_BYTES = 550 * 1024;
/** Maximum chunks per share, enforced by firestore.rules. */
export const MAX_CHUNKS = 100;
export const MAX_COMPRESSED_BYTES = 50 * 1024 * 1024;
/** Upper bound for `totalSizeBytes`, enforced by firestore.rules. */
export const MAX_TOTAL_BYTES = 200 * 1024 * 1024;

export type ShareKind = "archive" | "images" | "document";
export type ExpiryOption = "24h" | "7d" | "30d";

export interface ShareMeta {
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
  serverNowMs: number;
}

export interface CreateShareInput {
  name: string;
  kind: ShareKind;
  days: number;
  fileCount: number;
  totalSizeBytes: number;
  compressedSizeBytes: number;
  chunkCount: number;
  isPasswordProtected: boolean;
  salt: string;
  iv: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

function fromBase64(value: string) {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

function newShareId() {
  return toBase64(crypto.getRandomValues(new Uint8Array(18)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function clampInt(value: number, min: number, max: number) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

function friendly(error: unknown, fallback: string): Error {
  const code = (error as { code?: string } | null)?.code || "";
  if (code === "unavailable" || /offline|network/i.test(String((error as Error)?.message))) {
    return new Error("Could not reach the share service. Check your connection and try again.");
  }
  if (code === "permission-denied") return new Error(fallback);
  return error instanceof Error && !code ? error : new Error(fallback);
}

function toMeta(id: string, data: Record<string, unknown>): ShareMeta {
  const created = data.createdAt as { toMillis?: () => number } | undefined;
  const kind = data.kind === "images" || data.kind === "document" ? data.kind : "archive";
  const expiryOption = data.expiryOption === "24h" || data.expiryOption === "30d" ? data.expiryOption : "7d";
  return {
    shareId: String(data.shareId || id),
    name: String(data.name || "shared-files.zip"),
    kind,
    createdAtMs: typeof created?.toMillis === "function" ? created.toMillis() : Date.now(),
    expiresAtMs: Number(data.expiresAtMs || 0),
    expiryOption,
    fileCount: Number(data.fileCount || 1),
    totalSizeBytes: Number(data.totalSizeBytes || 0),
    compressedSizeBytes: Number(data.compressedSizeBytes || 0),
    chunkCount: Number(data.chunkCount || 1),
    isPasswordProtected: data.isPasswordProtected === true,
    salt: String(data.salt || ""),
    iv: String(data.iv || ""),
    serverNowMs: Date.now(),
  };
}

/** Creates the share document. Chunks must be uploaded afterwards with `uploadShareChunk`. */
export async function createShare(input: CreateShareInput) {
  const fileCount = clampInt(input.fileCount, 1, 500);
  const chunkCount = clampInt(input.chunkCount, 1, MAX_CHUNKS);
  const compressedSizeBytes = clampInt(input.compressedSizeBytes, 1, MAX_COMPRESSED_BYTES);
  const totalSizeBytes = clampInt(input.totalSizeBytes, 0, MAX_TOTAL_BYTES);
  if (fileCount === null || chunkCount === null || compressedSizeBytes === null || totalSizeBytes === null) {
    throw new Error("This share exceeds the upload limits.");
  }

  const days = input.days <= 1 ? 1 : input.days >= 30 ? 30 : 7;
  const expiryOption: ExpiryOption = days === 1 ? "24h" : days === 30 ? "30d" : "7d";
  const shareId = newShareId();
  const createdAtMs = Date.now();
  const expiresAtMs = createdAtMs + days * DAY_MS;

  try {
    await setDoc(doc(db, "shares", shareId), {
      shareId,
      name: (input.name.trim() || "shared-files.zip").slice(0, 255),
      kind: input.kind,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      expiresAt: Timestamp.fromMillis(expiresAtMs),
      expiresAtMs,
      expiryOption,
      fileCount,
      totalSizeBytes,
      compressedSizeBytes,
      chunkCount,
      isPasswordProtected: input.isPasswordProtected,
      salt: input.isPasswordProtected ? input.salt.slice(0, 64) : "",
      iv: input.isPasswordProtected ? input.iv.slice(0, 64) : "",
    });
  } catch (error) {
    throw friendly(error, "Could not create the share. Please try again.");
  }

  return {
    shareId,
    // Firestore rules forbid updates/deletes, so there is no server-side manage token.
    manageToken: "",
    createdAtMs,
    expiresAtMs,
    expiryOption,
    serverNowMs: Date.now(),
  };
}

export async function uploadShareChunk(shareId: string, index: number, bytes: Uint8Array) {
  if (!bytes.byteLength || bytes.byteLength > CHUNK_BYTES) throw new Error("Invalid chunk size.");
  try {
    await setDoc(doc(db, "shares", shareId, "chunks", `c_${index}`), {
      shareId,
      index,
      data: toBase64(bytes),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    throw friendly(error, "Upload failed. Please try again.");
  }
}

/** Returns share metadata, or throws a user-facing error if it is missing or expired. */
export async function getShare(shareId: string): Promise<ShareMeta> {
  if (!SHARE_ID_PATTERN.test(shareId)) throw new Error("This share link is not valid.");
  let snap;
  try {
    snap = await getDocFromServer(doc(db, "shares", shareId));
  } catch (error) {
    throw friendly(error, "This share link does not exist or is no longer available.");
  }
  if (!snap.exists()) throw new Error("This share link does not exist or has expired.");
  const meta = toMeta(shareId, snap.data());
  if (!Number.isFinite(meta.expiresAtMs) || meta.expiresAtMs <= Date.now()) {
    throw new Error("This share link has expired. Ask the sender for a fresh link.");
  }
  return meta;
}

export async function getShareChunk(shareId: string, index: number): Promise<Uint8Array> {
  let snap;
  try {
    snap = await getDoc(doc(db, "shares", shareId, "chunks", `c_${index}`));
  } catch (error) {
    throw friendly(error, "This share appears incomplete or has expired.");
  }
  const data = snap.exists() ? (snap.data() as { data?: unknown }).data : null;
  if (typeof data !== "string") throw new Error("This share appears incomplete or has expired.");
  return fromBase64(data);
}

/** Looks up the given shares and returns the ones that still exist and have not expired. */
export async function getActiveShares(ids: string[]) {
  const unique = Array.from(new Set(ids.filter((id) => SHARE_ID_PATTERN.test(id)))).slice(0, 100);
  const results = await Promise.all(
    unique.map(async (id) => {
      try {
        const snap = await getDocFromServer(doc(db, "shares", id));
        return snap.exists() ? toMeta(id, snap.data()) : null;
      } catch (error) {
        const code = (error as { code?: string } | null)?.code;
        if (code === "permission-denied" || code === "not-found") return null;
        throw error;
      }
    }),
  );
  const now = Date.now();
  return {
    shares: results.filter((s): s is ShareMeta => !!s && s.expiresAtMs > now),
    serverNowMs: now,
  };
}
