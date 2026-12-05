import { useMemo, useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { ExpiryTimer } from "./ExpiryTimer";
import {
  CalendarPlus,
  Check,
  Copy,
  FileArchive,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  KeyRound,
  Link2,
  Loader2,
  LockKeyhole,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
} from "./Icons";
import { getLiveShareState, parseShareIdInput } from "../lib/liveShares";
import { formatBytes } from "../lib/shares";
import type { CloudShareRecord, LiveShareEntry } from "../types";

export function LiveSharesView({
  shares,
  syncing,
  busyShareId,
  onRefresh,
  onNewShare,
  onOpenShare,
  onOpenQr,
  onOpenDetails,
  onExtend,
  onCopy,
  onRemove,
  onTrackExisting,
}: {
  shares: LiveShareEntry[];
  syncing: boolean;
  busyShareId: string | null;
  onRefresh: () => Promise<void>;
  onNewShare: () => void;
  onOpenShare: (share: LiveShareEntry) => void;
  onOpenQr: (share: LiveShareEntry) => void;
  onOpenDetails: (share: LiveShareEntry) => void;
  onExtend: (
    share: CloudShareRecord,
    opts: { addDays?: number; setDays?: number },
  ) => Promise<void>;
  onCopy: (text: string, label: string) => void;
  onRemove: (shareId: string) => void;
  onTrackExisting: (shareId: string, ownerToken?: string) => Promise<void>;
}) {
  const [filter, setFilter] = useState<"all" | "active" | "expired">("all");
  const [query, setQuery] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [importLink, setImportLink] = useState("");
  const [importToken, setImportToken] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const nowMs = Date.now();
  const counts = useMemo(() => {
    let active = 0;
    let expired = 0;
    let totalFiles = 0;
    let totalStored = 0;
    let encrypted = 0;
    for (const item of shares) {
      const state = getLiveShareState(item, nowMs);
      if (state === "active" || state === "expiring-soon") {
        active += 1;
      } else {
        expired += 1;
      }
      totalFiles += item.fileCount || 0;
      totalStored += item.compressedSizeBytes || 0;
      if (item.isPasswordProtected) encrypted += 1;
    }
    return { active, expired, totalFiles, totalStored, encrypted };
  }, [shares, nowMs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return shares.filter((item) => {
      const state = getLiveShareState(item, nowMs);
      const isActive = state === "active" || state === "expiring-soon";
      if (filter === "active" && !isActive) return false;
      if (filter === "expired" && isActive) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.shareId.toLowerCase().includes(q)
      );
    });
  }, [shares, filter, query, nowMs]);

  const handleImportSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setImportError("");
    const shareId = parseShareIdInput(importLink);
    if (!shareId) {
      setImportError("Enter a valid ZipLink URL or 16+ character Share ID.");
      return;
    }
    setImporting(true);
    try {
      await onTrackExisting(shareId, importToken.trim() || undefined);
      setImportLink("");
      setImportToken("");
      setShowImport(false);
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : "Could not load share metadata.",
      );
    } finally {
      setImporting(false);
    }
  };

  const handleCopyAction = (key: string, value: string, label: string) => {
    setCopiedId(key);
    onCopy(value, label);
    setTimeout(() => {
      setCopiedId((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  return (
    <motion.div
      className="content-width py-8 sm:py-10 space-y-6"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow">
            <i />
            LIVE SHARES
          </div>
          <h1 className="mt-2 font-[Manrope] text-3xl sm:text-4xl font-extrabold tracking-[-0.04em] text-[var(--ink)]">
            Your active & recent shares
          </h1>
          <p className="mt-1.5 text-sm text-[var(--secondary)]">
            Re-open shared archives, extend expiration, inspect editing tokens, and check live metadata.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            className="secondary-button !min-h-[38px] !px-3.5 !text-xs"
            onClick={() => {
              setShowImport((v) => !v);
              setImportError("");
            }}
          >
            <Link2 size={14} />
            <span>Track share link</span>
          </button>
          <button
            type="button"
            className="secondary-button !min-h-[38px] !px-3.5 !text-xs"
            disabled={syncing || !shares.length}
            onClick={() => void onRefresh()}
          >
            <RefreshCw size={14} className={syncing ? "spin" : ""} />
            <span>{syncing ? "Syncing..." : "Refresh status"}</span>
          </button>
          <button
            type="button"
            className="primary-button !min-h-[38px] !px-4 !text-xs"
            onClick={onNewShare}
          >
            <Plus size={15} />
            <span>New share</span>
          </button>
        </div>
      </div>

      {/* Optional Track existing share form */}
      {showImport && (
        <form
          onSubmit={handleImportSubmit}
          className="rounded-[12px] border border-[var(--line-strong)] bg-[var(--surface)] p-4 space-y-3 shadow-[var(--shadow)]"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--ink)]">
                Add an existing share to Live Shares
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Paste any ZipLink share URL or ID (plus its editing token if you have it).
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              value={importLink}
              onChange={(event) => setImportLink(event.target.value)}
              placeholder="https://.../s/xxxxxxxx or Share ID"
              aria-label="Share URL or ID"
              className="rounded-[8px] border border-[var(--line)] bg-[var(--soft)] px-3 py-2 text-xs text-[var(--ink)]"
              required
            />
            <input
              type="password"
              value={importToken}
              onChange={(event) => setImportToken(event.target.value)}
              placeholder="Editing token (optional, zl_edit_...)"
              aria-label="Editing token (optional)"
              className="rounded-[8px] border border-[var(--line)] bg-[var(--soft)] px-3 py-2 font-mono text-xs text-[var(--ink)]"
            />
          </div>
          {importError && (
            <p className="text-xs font-medium text-[var(--danger)]" role="alert">
              {importError}
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="primary-button !min-h-[34px] !px-3.5 !text-xs"
              disabled={importing}
            >
              {importing ? <Loader2 size={13} className="spin" /> : <Plus size={13} />}
              <span>{importing ? "Loading..." : "Add to Live Shares"}</span>
            </button>
            <button
              type="button"
              className="secondary-button !min-h-[34px] !px-3 !text-xs"
              onClick={() => setShowImport(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Summary metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-3.5">
          <div className="text-[11px] font-medium text-[var(--muted)]">Active shares</div>
          <div className="mt-1 font-[Manrope] text-2xl font-extrabold text-[var(--ink)] tabular-nums">
            {counts.active}
          </div>
        </div>
        <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-3.5">
          <div className="text-[11px] font-medium text-[var(--muted)]">Total files</div>
          <div className="mt-1 font-[Manrope] text-2xl font-extrabold text-[var(--ink)] tabular-nums">
            {counts.totalFiles}
          </div>
        </div>
        <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-3.5">
          <div className="text-[11px] font-medium text-[var(--muted)]">Stored payload</div>
          <div className="mt-1 font-[Manrope] text-2xl font-extrabold text-[var(--ink)] tabular-nums">
            {formatBytes(counts.totalStored)}
          </div>
        </div>
        <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-3.5">
          <div className="text-[11px] font-medium text-[var(--muted)]">Password protected</div>
          <div className="mt-1 font-[Manrope] text-2xl font-extrabold text-[var(--ink)] tabular-nums">
            {counts.encrypted}
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-[9px] border border-[var(--line)] bg-[var(--surface)] p-1">
          {(
            [
              { id: "all", label: `All (${shares.length})` },
              { id: "active", label: `Active (${counts.active})` },
              { id: "expired", label: `Expired (${counts.expired})` },
            ] as const
          ).map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setFilter(tabItem.id)}
              className={`rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === tabItem.id
                  ? "bg-[var(--blue-soft)] text-[var(--blue-text)] font-semibold"
                  : "text-[var(--secondary)] hover:text-[var(--ink)]"
              }`}
            >
              {tabItem.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 min-w-[220px]">
          <Search size={14} className="text-[var(--muted)]" />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by name or Share ID..."
            aria-label="Filter live shares"
            className="w-full bg-transparent text-xs text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
          />
        </div>
      </div>

      {/* Shares List */}
      {!shares.length ? (
        <div className="rounded-[14px] border border-dashed border-[var(--line-strong)] bg-[var(--surface)] px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue)]">
            <Radio size={22} />
          </div>
          <h2 className="mt-4 font-[Manrope] text-lg font-bold text-[var(--ink)]">
            No live shares recorded yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--secondary)]">
            Every share you create on this browser is saved here automatically so you can reopen files, copy links, inspect editing tokens, and extend expiration anytime.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              className="primary-button !min-h-[38px] !px-4 !text-xs"
              onClick={onNewShare}
            >
              <Plus size={14} />
              <span>Create a share</span>
            </button>
            <button
              type="button"
              className="secondary-button !min-h-[38px] !px-4 !text-xs"
              onClick={() => setShowImport(true)}
            >
              <Link2 size={14} />
              <span>Track existing link</span>
            </button>
          </div>
        </div>
      ) : !filtered.length ? (
        <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-8 text-center text-xs text-[var(--muted)]">
          No shares match the current filter.
        </div>
      ) : (
        <div className="space-y-3.5">
          {filtered.map((item) => {
            const state = getLiveShareState(item, nowMs);
            const isActive = state === "active" || state === "expiring-soon";
            const isBusy = busyShareId === item.shareId;
            const KindIcon =
              item.kind === "images"
                ? ImageIcon
                : item.kind === "document"
                  ? FileText
                  : FileArchive;

            return (
              <div
                key={item.shareId}
                data-testid={`live-share-card-${item.shareId}`}
                className="rounded-[13px] border border-[var(--line-strong)] bg-[var(--surface)] p-4 sm:p-5 shadow-[var(--shadow)] space-y-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--blue-soft)] text-[var(--blue)]">
                      <KindIcon size={19} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate font-[Manrope] text-base font-bold text-[var(--ink)]">
                          {item.name}
                        </h3>
                        {item.isPasswordProtected && (
                          <span className="inline-flex items-center gap-1 rounded bg-[var(--soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--secondary)]">
                            <LockKeyhole size={10} />
                            Encrypted
                          </span>
                        )}
                        {item.ownerToken && (
                          <span className="inline-flex items-center gap-1 rounded bg-[var(--blue-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--blue-text)]">
                            <KeyRound size={10} />
                            Token saved
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-[var(--muted)]">
                        <span>ID: {item.shareId}</span>
                        <span>·</span>
                        <span>
                          {item.fileCount} file{item.fileCount === 1 ? "" : "s"}
                        </span>
                        <span>·</span>
                        <span>{formatBytes(item.compressedSizeBytes)}</span>
                        <span>·</span>
                        <span>
                          {item.chunkCount} chunk{item.chunkCount === 1 ? "" : "s"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Primary row buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!isActive || isBusy}
                      className="primary-button !min-h-[34px] !px-3 !text-xs"
                      onClick={() => onOpenShare(item)}
                    >
                      <FolderOpen size={13} />
                      <span>Open</span>
                    </button>
                    <button
                      type="button"
                      className="secondary-button !min-h-[34px] !px-3 !text-xs"
                      onClick={() =>
                        handleCopyAction(
                          `url-${item.shareId}`,
                          item.shareUrl,
                          "Share link copied.",
                        )
                      }
                    >
                      {copiedId === `url-${item.shareId}` ? (
                        <Check size={13} />
                      ) : (
                        <Copy size={13} />
                      )}
                      <span>
                        {copiedId === `url-${item.shareId}` ? "Copied" : "Copy link"}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="secondary-button !min-h-[34px] !px-2.5 !text-xs"
                      onClick={() => onOpenQr(item)}
                      aria-label={`QR code for ${item.name}`}
                    >
                      <QrCode size={14} />
                    </button>
                    <button
                      type="button"
                      className="secondary-button !min-h-[34px] !px-3 !text-xs"
                      onClick={() => onOpenDetails(item)}
                    >
                      <SlidersHorizontal size={13} />
                      <span>Details & token</span>
                    </button>
                  </div>
                </div>

                {/* ExpiryTimer with direct Extend button */}
                <ExpiryTimer
                  variant="compact"
                  expiresAt={new Date(item.expiresAtMs).toISOString()}
                  expiresAtMs={item.expiresAtMs}
                  createdAt={new Date(item.createdAtMs).toISOString()}
                  expiryOption={item.expiryOption}
                  actionSlot={
                    item.ownerToken ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onExtend(item, { addDays: 7 })}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--line-strong)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--blue-text)] hover:border-[var(--blue)]"
                      >
                        {isBusy ? (
                          <Loader2 size={11} className="spin" />
                        ) : (
                          <CalendarPlus size={11} />
                        )}
                        <span>Extend +7d</span>
                      </button>
                    ) : undefined
                  }
                />

                {/* Bottom row: quick editing token strip & remove */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.ownerToken ? (
                      <>
                        <span className="font-medium text-[var(--secondary)]">
                          Editing token:
                        </span>
                        <code className="rounded bg-[var(--soft)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink)]">
                          {item.ownerToken.slice(0, 10)}••••••••{item.ownerToken.slice(-4)}
                        </code>
                        <button
                          type="button"
                          className="text-[var(--blue-text)] font-medium hover:underline"
                          onClick={() =>
                            handleCopyAction(
                              `tok-${item.shareId}`,
                              item.ownerToken!,
                              "Editing token copied.",
                            )
                          }
                        >
                          {copiedId === `tok-${item.shareId}` ? "Copied" : "Copy token"}
                        </button>
                      </>
                    ) : (
                      <span>No editing token saved for this share.</span>
                    )}
                    {item.replacedByShareId && (
                      <span className="rounded bg-[var(--soft)] px-2 py-0.5 font-mono text-[10px]">
                        Extended as {item.replacedByShareId.slice(0, 8)}…
                      </span>
                    )}
                  </div>

                  <div>
                    {confirmRemoveId === item.shareId ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="font-semibold text-[var(--danger)] hover:underline"
                          onClick={() => {
                            onRemove(item.shareId);
                            setConfirmRemoveId(null);
                          }}
                        >
                          Confirm remove from list
                        </button>
                        <button
                          type="button"
                          className="hover:text-[var(--ink)]"
                          onClick={() => setConfirmRemoveId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 hover:text-[var(--danger)]"
                        onClick={() => setConfirmRemoveId(item.shareId)}
                      >
                        <Trash2 size={12} />
                        <span>Remove from list</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
