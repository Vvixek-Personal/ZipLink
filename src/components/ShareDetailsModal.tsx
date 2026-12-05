import { useEffect, useState } from "react";
import { Modal } from "./Modal";
import { ExpiryTimer } from "./ExpiryTimer";
import {
  CalendarPlus,
  Check,
  Copy,
  Eye,
  EyeOff,
  FolderOpen,
  KeyRound,
  Link2,
  Loader2,
  LockKeyhole,
  QrCode,
  ShieldCheck,
  TimerOff,
} from "./Icons";
import { computeExtendedExpiry, getLiveShareState } from "../lib/liveShares";
import { formatBytes } from "../lib/shares";
import type { CloudShareRecord, LiveShareEntry } from "../types";

function formatLocalTimestamp(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return "—";
  return new Date(ms).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatIsoUtc(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return "—";
  return new Date(ms).toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

function kindLabel(kind: CloudShareRecord["kind"]): string {
  if (kind === "images") return "Image Gallery";
  if (kind === "document") return "PDF Document";
  return "ZIP Archive";
}

function base64DecodedBytes(b64: string): number {
  if (!b64) return 0;
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

export function ShareDetailsModal({
  open,
  share,
  busy = false,
  onClose,
  onCopy,
  onOpenWorkspace,
  onOpenQr,
  onExtend,
  onRevoke,
  onSaveToken,
}: {
  open: boolean;
  share: LiveShareEntry | CloudShareRecord | null;
  busy?: boolean;
  onClose: () => void;
  onCopy: (text: string, label: string) => void;
  onOpenWorkspace?: (share: CloudShareRecord) => void;
  onOpenQr?: (share: CloudShareRecord) => void;
  onExtend: (
    share: CloudShareRecord,
    opts: { addDays?: number; setDays?: number },
  ) => Promise<void>;
  onRevoke: (share: CloudShareRecord) => Promise<void>;
  onSaveToken?: (shareId: string, token: string) => Promise<void>;
}) {
  const [revealToken, setRevealToken] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    setRevealToken(false);
    setConfirmRevoke(false);
    setTokenInput("");
    setCopiedField(null);
  }, [open, share?.shareId]);

  if (!share) return null;

  const entry = share as Partial<LiveShareEntry>;
  const state = getLiveShareState({
    expiresAtMs: share.expiresAtMs,
    syncStatus: entry.syncStatus || "synced",
    createdAtMs: share.createdAtMs,
  });
  const hasToken = Boolean(share.ownerToken && share.ownerToken.trim().length >= 16);
  const nowMs = Date.now();
  const capCheck = computeExtendedExpiry({
    nowMs,
    currentExpiresAtMs: share.expiresAtMs,
    addDays: 1,
  });
  const preview7d = computeExtendedExpiry({
    nowMs,
    currentExpiresAtMs: share.expiresAtMs,
    addDays: 7,
  });
  const compressionRatio =
    share.totalSizeBytes > 0
      ? Math.round(
          ((share.totalSizeBytes - share.compressedSizeBytes) /
            share.totalSizeBytes) *
            100,
        )
      : 0;

  const markCopied = (field: string, value: string, label: string) => {
    setCopiedField(field);
    onCopy(value, label);
    setTimeout(() => {
      setCopiedField((prev) => (prev === field ? null : prev));
    }, 1800);
  };

  const stateBadgeClass =
    state === "active"
      ? "bg-[var(--green-soft)] text-[var(--green)]"
      : state === "expiring-soon"
        ? "bg-[var(--amber-soft)] text-[var(--amber)]"
        : "bg-[var(--danger-soft)] text-[var(--danger)]";

  const stateLabel =
    state === "active"
      ? "Active"
      : state === "expiring-soon"
        ? "Expiring soon"
        : state === "revoked"
          ? "Revoked"
          : state === "missing"
            ? "Removed"
            : "Expired";

  return (
    <Modal
      open={open}
      wide
      title={share.name}
      subtitle={`Share ID: ${share.shareId}`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <ExpiryTimer
          variant="card"
          expiresAt={new Date(share.expiresAtMs).toISOString()}
          expiresAtMs={share.expiresAtMs}
          createdAt={new Date(share.createdAtMs).toISOString()}
          expiryOption={share.expiryOption}
        />

        {/* Extend expiration controls */}
        <div className="rounded-[12px] border border-[var(--line)] bg-[var(--soft)] p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
              <CalendarPlus size={15} className="text-[var(--blue)]" />
              <span>Extend expiration</span>
            </div>
            <span className="font-mono text-[11px] text-[var(--muted)]">
              Max 30 days from now
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="secondary-button !min-h-[34px] !px-3 !text-xs"
              disabled={busy || !hasToken || capCheck.alreadyAtCap}
              onClick={() => void onExtend(share, { addDays: 1 })}
            >
              {busy ? <Loader2 size={13} className="spin" /> : <CalendarPlus size={13} />}
              <span>+24 hours</span>
            </button>
            <button
              type="button"
              className="secondary-button !min-h-[34px] !px-3 !text-xs"
              disabled={busy || !hasToken || capCheck.alreadyAtCap}
              onClick={() => void onExtend(share, { addDays: 7 })}
            >
              <span>+7 days</span>
            </button>
            <button
              type="button"
              className="primary-button !min-h-[34px] !px-3 !text-xs"
              disabled={busy || !hasToken || capCheck.alreadyAtCap}
              onClick={() => void onExtend(share, { setDays: 30 })}
            >
              <span>Set 30 days</span>
            </button>
            {!capCheck.alreadyAtCap && hasToken && (
              <span className="ml-auto font-mono text-[11px] text-[var(--muted)]">
                +7d → {formatLocalTimestamp(preview7d.nextExpiresAtMs)}
              </span>
            )}
          </div>
          {!hasToken && (
            <p className="text-[11px] text-[var(--amber)]">
              Save the editing token below to unlock expiry extension and revocation.
            </p>
          )}
        </div>

        {/* Editing / Management Token section */}
        <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
              <KeyRound size={15} className="text-[var(--blue)]" />
              <span>Editing & management token</span>
            </div>
            {share.ownerTokenFingerprint && (
              <span className="rounded bg-[var(--soft)] px-2 py-0.5 font-mono text-[10px] text-[var(--muted)]">
                SHA-256: {share.ownerTokenFingerprint}
              </span>
            )}
          </div>

          {hasToken ? (
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-1 min-w-[200px] overflow-x-auto rounded-[8px] border border-[var(--line)] bg-[var(--soft)] px-3 py-2 font-mono text-xs text-[var(--ink)]">
                {revealToken
                  ? share.ownerToken
                  : `${share.ownerToken!.slice(0, 10)}${"•".repeat(18)}${share.ownerToken!.slice(-4)}`}
              </code>
              <button
                type="button"
                className="secondary-button !min-h-[34px] !px-2.5 !text-xs"
                onClick={() => setRevealToken((prev) => !prev)}
                aria-label={revealToken ? "Hide editing token" : "Show editing token"}
              >
                {revealToken ? <EyeOff size={14} /> : <Eye size={14} />}
                <span>{revealToken ? "Hide" : "Reveal"}</span>
              </button>
              <button
                type="button"
                className="secondary-button !min-h-[34px] !px-2.5 !text-xs"
                onClick={() =>
                  markCopied("token", share.ownerToken!, "Editing token copied.")
                }
              >
                {copiedField === "token" ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedField === "token" ? "Copied" : "Copy token"}</span>
              </button>
            </div>
          ) : (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!tokenInput.trim() || !onSaveToken) return;
                void onSaveToken(share.shareId, tokenInput.trim()).then(() =>
                  setTokenInput(""),
                );
              }}
            >
              <input
                type="password"
                value={tokenInput}
                onChange={(event) => setTokenInput(event.target.value)}
                placeholder="Paste editing token (zl_edit_...)"
                aria-label="Editing token"
                className="flex-1 min-w-[200px] rounded-[8px] border border-[var(--line)] bg-[var(--soft)] px-3 py-1.5 font-mono text-xs text-[var(--ink)]"
              />
              <button
                type="submit"
                className="primary-button !min-h-[34px] !px-3 !text-xs"
                disabled={tokenInput.trim().length < 16 || !onSaveToken}
              >
                Save token
              </button>
            </form>
          )}
          <p className="text-[11px] leading-relaxed text-[var(--muted)]">
            Stored only in this browser. Keep this token private — anyone with it can extend or revoke this link.
          </p>
        </div>

        {/* Advanced Details Grid */}
        <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--ink)]">
              Advanced details
            </span>
            <span
              className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${stateBadgeClass}`}
            >
              {stateLabel}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
            <div className="rounded-[8px] bg-[var(--soft)] px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                Share URL
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[11px] text-[var(--ink)]">
                  {share.shareUrl}
                </span>
                <button
                  type="button"
                  className="text-[var(--blue-text)] hover:underline shrink-0 text-[11px] font-medium"
                  onClick={() =>
                    markCopied("url", share.shareUrl, "Share URL copied.")
                  }
                >
                  {copiedField === "url" ? "Copied" : "Copy"}
                </button>
              </div>
            </div>

            <div className="rounded-[8px] bg-[var(--soft)] px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                Share ID
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[11px] text-[var(--ink)]">
                  {share.shareId}
                </span>
                <button
                  type="button"
                  className="text-[var(--blue-text)] hover:underline shrink-0 text-[11px] font-medium"
                  onClick={() =>
                    markCopied("id", share.shareId, "Share ID copied.")
                  }
                >
                  {copiedField === "id" ? "Copied" : "Copy"}
                </button>
              </div>
            </div>

            <div className="rounded-[8px] bg-[var(--soft)] px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                Type & files
              </div>
              <div className="mt-1 font-medium text-[var(--ink)]">
                {kindLabel(share.kind)} · {share.fileCount} file
                {share.fileCount === 1 ? "" : "s"}
              </div>
            </div>

            <div className="rounded-[8px] bg-[var(--soft)] px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                Payload & chunks
              </div>
              <div className="mt-1 font-medium text-[var(--ink)]">
                {formatBytes(share.compressedSizeBytes)} stored ({formatBytes(share.totalSizeBytes)} raw
                {compressionRatio > 0 ? `, ${compressionRatio}% smaller` : ""}) · {share.chunkCount}{" "}
                chunk{share.chunkCount === 1 ? "" : "s"}
              </div>
            </div>

            <div className="rounded-[8px] bg-[var(--soft)] px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                Created & updated
              </div>
              <div className="mt-1 font-mono text-[11px] text-[var(--ink)]">
                {formatLocalTimestamp(share.createdAtMs)}
              </div>
              {share.updatedAtMs && share.updatedAtMs !== share.createdAtMs && (
                <div className="font-mono text-[10px] text-[var(--muted)]">
                  Updated: {formatLocalTimestamp(share.updatedAtMs)}
                </div>
              )}
            </div>

            <div className="rounded-[8px] bg-[var(--soft)] px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                Expiration ({share.expiryOption})
              </div>
              <div className="mt-1 font-mono text-[11px] text-[var(--ink)]">
                {formatLocalTimestamp(share.expiresAtMs)}
              </div>
              <div className="font-mono text-[10px] text-[var(--muted)]">
                {formatIsoUtc(share.expiresAtMs)}
              </div>
            </div>

            <div className="rounded-[8px] bg-[var(--soft)] px-3 py-2 sm:col-span-2">
              <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                Encryption & access control
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 font-medium text-[var(--ink)]">
                {share.isPasswordProtected ? (
                  <>
                    <LockKeyhole size={13} className="text-[var(--blue)]" />
                    <span>
                      AES-256-GCM + PBKDF2-SHA256 (Salt{" "}
                      {base64DecodedBytes(share.salt)}B · IV{" "}
                      {base64DecodedBytes(share.iv)}B)
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldCheck size={13} className="text-[var(--green)]" />
                    <span>Unlisted URL (no password; directory listing blocked)</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {onOpenWorkspace && (
              <button
                type="button"
                className="primary-button !min-h-[38px] !px-3.5 !text-xs"
                onClick={() => onOpenWorkspace(share)}
              >
                <FolderOpen size={14} />
                <span>Open workspace</span>
              </button>
            )}
            {onOpenQr && (
              <button
                type="button"
                className="secondary-button !min-h-[38px] !px-3.5 !text-xs"
                onClick={() => onOpenQr(share)}
              >
                <QrCode size={14} />
                <span>QR code</span>
              </button>
            )}
            <button
              type="button"
              className="secondary-button !min-h-[38px] !px-3.5 !text-xs"
              onClick={() =>
                markCopied("url_btn", share.shareUrl, "Link copied to clipboard.")
              }
            >
              <Link2 size={14} />
              <span>{copiedField === "url_btn" ? "Copied" : "Copy link"}</span>
            </button>
          </div>

          {hasToken && state !== "expired" && state !== "revoked" && (
            <div>
              {confirmRevoke ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    className="rounded-[8px] bg-[var(--danger)] px-3 py-2 text-xs font-semibold text-white hover:opacity-90"
                    onClick={() => void onRevoke(share)}
                  >
                    {busy ? "Revoking..." : "Confirm expire now"}
                  </button>
                  <button
                    type="button"
                    className="secondary-button !min-h-[34px] !px-2.5 !text-xs"
                    onClick={() => setConfirmRevoke(false)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-[8px] border border-[color-mix(in_srgb,var(--danger)_30%,var(--line))] bg-[var(--danger-soft)] px-3 py-2 text-xs font-medium text-[var(--danger)] hover:opacity-90"
                  onClick={() => setConfirmRevoke(true)}
                >
                  <TimerOff size={13} />
                  <span>Expire now</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
