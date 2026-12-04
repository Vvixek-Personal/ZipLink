import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarPlus,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileImage,
  Lock,
  Pencil,
  QrCode,
  ScanLine,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { ExpiryOption, ExtendExpiryResponse, UploadSuccessPayload } from '../shared/types.ts';
import { formatBytes } from '../shared/zipSecurity.ts';
import { getExtendableExpiryOptions, getExpiryLabel } from '../shared/expiryTimer.ts';
import { isPdfFilename } from '../shared/pdfUtils.ts';
import { buildSuggestedPrompt } from '../utils/fileTree.ts';
import {
  copyTextSafe,
  describeShareKind,
  detectShareKind,
  generateQrDataUrl,
  sanitizePublicShareUrl,
  saveShareCardPng,
  triggerDataDownload,
} from '../utils/qrShare.ts';
import { ExpiryTimer } from './ExpiryTimer.tsx';
import { FileTile } from './Illustrations.tsx';
import { QrShareModal } from './QrShareModal.tsx';
import { ShineBorder } from './ShineBorder.tsx';

interface UploadSuccessProps {
  result: UploadSuccessPayload;
  onOpenShare: (shareId: string, editToken?: string) => void;
  onResetToUpload: () => void;
}

export const UploadSuccess: React.FC<UploadSuccessProps> = ({
  result,
  onOpenShare,
  onResetToUpload,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deletedDone, setDeletedDone] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [savingCard, setSavingCard] = useState(false);

  const [liveExpiry, setLiveExpiry] = useState<{
    expiresAt: string;
    expiresAtMs?: number;
    expiryOption: ExpiryOption;
    serverNowMs?: number;
  }>({
    expiresAt: result.expiresAt,
    expiresAtMs: result.expiresAtMs,
    expiryOption: result.expiryOption,
    serverNowMs: result.serverNowMs,
  });
  const [extendingOpen, setExtendingOpen] = useState(false);
  const [extendingBusy, setExtendingBusy] = useState(false);
  const [extendError, setExtendError] = useState<string | null>(null);
  const [extendSuccessNote, setExtendSuccessNote] = useState<string | null>(null);

  useEffect(() => {
    setLiveExpiry({
      expiresAt: result.expiresAt,
      expiresAtMs: result.expiresAtMs,
      expiryOption: result.expiryOption,
      serverNowMs: result.serverNowMs,
    });
    setExtendingOpen(false);
    setExtendError(null);
    setExtendSuccessNote(null);
  }, [result.shareId, result.expiresAt, result.expiresAtMs, result.expiryOption, result.serverNowMs]);

  const extendableOptions = getExtendableExpiryOptions(liveExpiry.expiryOption);

  const handleExtendExpiry = async (targetOption: ExpiryOption) => {
    if (extendingBusy) return;
    setExtendingBusy(true);
    setExtendError(null);
    try {
      const res = await fetch(`/api/shares/${encodeURIComponent(result.shareId)}/expiry`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${result.editToken}`,
        },
        body: JSON.stringify({ expiry: targetOption }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.share) {
        throw new Error(body?.error || `Could not extend expiry (${res.status}).`);
      }
      const updated = (body as ExtendExpiryResponse).share;
      setLiveExpiry({
        expiresAt: updated.expiresAt,
        expiresAtMs: updated.expiresAtMs,
        expiryOption: updated.expiryOption,
        serverNowMs: updated.serverNowMs,
      });
      setExtendingOpen(false);
      setExtendSuccessNote(`Extended to ${getExpiryLabel(updated.expiryOption)}`);
    } catch (err) {
      setExtendError(err instanceof Error ? err.message : 'Failed to extend share expiry.');
    } finally {
      setExtendingBusy(false);
    }
  };

  const shareKind = detectShareKind(result.archiveName);
  const isSinglePdf = result.totalFiles === 1 && isPdfFilename(result.archiveName);
  const isImageCollection = shareKind === 'image';
  const publicShareUrl = sanitizePublicShareUrl(result.shareUrl) || result.shareUrl;
  const suggestedPrompt = buildSuggestedPrompt(result.contextUrl, result.archiveName);

  useEffect(() => {
    let cancelled = false;
    if (!publicShareUrl) return;
    generateQrDataUrl(publicShareUrl, 512)
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [publicShareUrl]);

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyTextSafe(value);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2200);
    }
  };

  const handleSaveQr = () => {
    if (!qrDataUrl) return;
    const safeBase = (result.archiveName.replace(/\.[^.]+$/, '') || 'ziplink').replace(/[^A-Za-z0-9._-]+/g, '-');
    triggerDataDownload(qrDataUrl, `${safeBase}-qr-code.png`);
  };

  const handleSaveCard = async () => {
    if (savingCard) return;
    setSavingCard(true);
    try {
      await saveShareCardPng({
        shareUrl: publicShareUrl,
        archiveName: result.archiveName,
        totalFiles: result.totalFiles,
        kind: shareKind,
        expiresAt: liveExpiry.expiresAt,
      });
    } finally {
      setSavingCard(false);
    }
  };

  const handleDownloadContextMd = () => {
    const blob = new Blob([result.contextMd], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'context.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImmediateDelete = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/shares/${encodeURIComponent(result.shareId)}`, {
        method: 'DELETE',
        headers: {
          'X-Delete-Token': result.deleteToken,
        },
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.error || `Delete failed (${res.status}).`);
      }
      setDeletedDone(true);
      setConfirmingDelete(false);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete share.');
    } finally {
      setIsDeleting(false);
    }
  };

  if (deletedDone) {
    return (
      <div className="workspace-container py-10">
        <div className="mx-auto max-w-[640px] animate-ziplink-rise">
          <section className="panel p-7 sm:p-8 space-y-5">
            <span
              aria-hidden="true"
              className="grid h-11 w-11 place-items-center rounded-[12px] bg-[var(--tint)] text-[var(--blue-text)]"
            >
              <Check className="h-5 w-5" />
            </span>
            <div className="space-y-2">
              <p className="eyebrow">SHARE CONTROLS</p>
              <h1 className="text-[28px] font-bold tracking-[-0.04em] text-[var(--ink)]">
                Share removed.
              </h1>
              <p className="text-[13px] leading-[1.7] text-[var(--muted)]">
                All extracted files, <code className="font-mono text-xs">context.md</code>, and
                metadata for <strong className="text-[var(--ink)]">{result.archiveName}</strong>{' '}
                have been permanently removed from storage.
              </p>
            </div>
            <button type="button" onClick={onResetToUpload} className="primary-button">
              <span>Share another file</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="workspace-container py-8 sm:py-10">
      <div className="mx-auto max-w-[820px]">
        <section
          aria-live="polite"
          className="panel relative overflow-hidden p-6 sm:p-8 space-y-6"
        >
          <ShineBorder
            borderWidth={1.5}
            duration={14}
            shineColor={['#3465ee', '#86a9fc', '#577ff5']}
            className="z-10"
          />
          {/* Header + Primary Open Actions */}
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4 min-w-0">
              <motion.div
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                className="shrink-0"
              >
                <FileTile kind={shareKind} />
              </motion.div>
              <div className="min-w-0">
                <p className="eyebrow">UPLOAD COMPLETE</p>
                <h1 className="text-[28px] font-bold tracking-[-0.04em] leading-[1.15] text-[var(--ink)]">
                  Your share is ready.
                </h1>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--secondary)]">
                  <strong className="font-semibold text-[var(--ink)] break-all">
                    {result.archiveName}
                  </strong>{' '}
                  ({describeShareKind(shareKind)}) is live and ready to hand off.
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                  <span>
                    {result.totalFiles} {result.totalFiles === 1 ? 'file' : 'files'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatBytes(result.totalExtractedBytes)}</span>
                  {!isSinglePdf && !isImageCollection && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{result.contextIncludedCount} in context.md</span>
                    </>
                  )}
                  {result.contextOmittedCount > 0 && !isSinglePdf && !isImageCollection && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{result.contextOmittedCount} omitted</span>
                    </>
                  )}
                  {result.isPasswordProtected && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        data-testid="upload-success-password-badge"
                        className="inline-flex items-center gap-1 font-sans font-semibold text-[var(--blue-text)]"
                      >
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        <span>Password protected</span>
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap shrink-0 items-center gap-2">
              {isSinglePdf ? (
                <button
                  type="button"
                  onClick={() => onOpenShare(result.shareId)}
                  className="primary-button"
                >
                  <span>Open PDF reader</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : isImageCollection ? (
                <button
                  type="button"
                  onClick={() => onOpenShare(result.shareId)}
                  className="primary-button"
                >
                  <span>Open image gallery</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenShare(result.shareId, result.editToken)}
                    className="primary-button"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Open owner editor</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenShare(result.shareId)}
                    className="secondary-button"
                  >
                    <span>Open read-only share</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </div>

          {result.isPasswordProtected && (
            <div className="flex items-start gap-2.5 rounded-[10px] border border-[var(--blue-border)] bg-[var(--tint)] px-4 py-3 text-xs text-[var(--ink)]">
              <Lock
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--blue-text)]"
                aria-hidden="true"
              />
              <div>
                <span className="font-semibold">Password protection active.</span>{' '}
                <span className="text-[var(--secondary)]">
                  Anyone opening the share link or API endpoints will be required to enter the
                  password you set. ZipLink does not store or display the password again.
                </span>
              </div>
            </div>
          )}

          {result.sensitiveWarnings.length > 0 && (
            <div className="flex items-start gap-2.5 rounded-[10px] border border-[color-mix(in_srgb,var(--amber)_35%,var(--line))] bg-[var(--amber-soft)] px-4 py-3 text-xs text-[var(--ink)]">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--amber)]"
                aria-hidden="true"
              />
              <div>
                <span className="font-semibold">
                  Reminder: {result.sensitiveWarnings.length} sensitive-looking filename(s) included.
                </span>{' '}
                <span className="text-[var(--muted)]">
                  If you published by mistake, expand revoke controls below to delete immediately.
                </span>
              </div>
            </div>
          )}

          {/* Built-in QR Code & Share Card for this ZIP / PDF / Image Share */}
          <div className="grid gap-4 rounded-[12px] border border-[var(--blue-border)] bg-[var(--tint)] p-4 sm:grid-cols-[156px_minmax(0,1fr)] sm:items-center">
            <div className="flex flex-col items-center justify-center rounded-[10px] border border-[var(--blue-border)] bg-white p-2.5 shadow-xs">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${result.archiveName}`}
                  className="h-[128px] w-[128px] rounded-[6px]"
                />
              ) : (
                <div className="grid h-[128px] w-[128px] place-items-center text-[var(--muted)]">
                  <QrCode className="h-10 w-10" />
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-2.5">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.09em] text-[var(--blue-text)]">
                  <ScanLine className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>QR SHARING FOR THIS {shareKind === 'archive' ? 'ZIP' : shareKind === 'document' ? 'PDF' : 'GALLERY'}</span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--secondary)]">
                  Scan with any phone camera to open the unlisted share page directly, or save a
                  PNG share card. Only the read-only public link is encoded.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy('qrLink', publicShareUrl)}
                  className="secondary-button !min-h-[34px] !px-3 !text-xs"
                >
                  {copiedKey === 'qrLink' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--blue)]" aria-hidden="true" />
                      <span>Public link copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy public link</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={!qrDataUrl}
                  onClick={handleSaveQr}
                  className="secondary-button !min-h-[34px] !px-3 !text-xs"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Save QR PNG</span>
                </button>
                <button
                  type="button"
                  disabled={savingCard}
                  onClick={() => void handleSaveCard()}
                  className="secondary-button !min-h-[34px] !px-3 !text-xs"
                >
                  <FileImage className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{savingCard ? 'Rendering…' : 'Save share card'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  className="secondary-button !min-h-[34px] !px-3 !text-xs"
                >
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Enlarge QR</span>
                </button>
              </div>
            </div>
          </div>

          {/* Primary Public Share URL + context.md URL */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="share-url-input"
                className="block pl-0.5 font-mono text-[10px] font-medium tracking-[0.09em] text-[var(--muted)]"
              >
                Public share link
              </label>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center rounded-[10px] border border-[var(--line)] bg-[var(--soft)] p-1.5 pl-3.5">
                <input
                  id="share-url-input"
                  type="text"
                  readOnly
                  value={result.shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-w-0 flex-1 bg-transparent py-1.5 font-mono text-[11px] text-[var(--ink)] outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy('shareUrl', result.shareUrl)}
                  className="secondary-button !min-h-[36px] !px-3 !text-[11px] shrink-0"
                >
                  {copiedKey === 'shareUrl' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--blue)]" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy share URL</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="context-url-input"
                className="block pl-0.5 font-mono text-[10px] font-medium tracking-[0.09em] text-[var(--muted)]"
              >
                Direct context.md URL
              </label>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center rounded-[10px] border border-[var(--line)] bg-[var(--soft)] p-1.5 pl-3.5">
                <input
                  id="context-url-input"
                  type="text"
                  readOnly
                  value={result.contextUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-w-0 flex-1 bg-transparent py-1.5 font-mono text-[11px] text-[var(--ink)] outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy('contextUrl', result.contextUrl)}
                  className="secondary-button !min-h-[36px] !px-3 !text-[11px] shrink-0"
                >
                  {copiedKey === 'contextUrl' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--blue)]" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy context.md URL</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Live active countdown timer + Extend expiry control */}
          <div className="space-y-2">
            <ExpiryTimer
              variant="card"
              expiresAt={liveExpiry.expiresAt}
              expiresAtMs={liveExpiry.expiresAtMs}
              createdAt={result.createdAt}
              expiryOption={liveExpiry.expiryOption}
              serverNowMs={liveExpiry.serverNowMs}
              actionSlot={
                extendableOptions.length > 0 ? (
                  <button
                    type="button"
                    data-testid="extend-expiry-button"
                    onClick={() => {
                      setExtendError(null);
                      setExtendingOpen((open) => !open);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue-text)]"
                  >
                    <CalendarPlus className="h-3.5 w-3.5 text-[var(--blue-text)]" aria-hidden="true" />
                    <span>Extend expiry</span>
                  </button>
                ) : extendSuccessNote ? (
                  <span className="inline-flex items-center gap-1 rounded-[7px] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--green)]">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    <span>{extendSuccessNote}</span>
                  </span>
                ) : null
              }
            />

            {extendingOpen && extendableOptions.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[11px] border border-[var(--line)] bg-[var(--soft)] px-3.5 py-2.5 text-xs">
                <span className="text-[var(--secondary)]">
                  Extend without re-uploading:
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {extendableOptions.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      disabled={extendingBusy}
                      onClick={() => void handleExtendExpiry(opt)}
                      className="rounded-[8px] bg-[var(--blue)] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--blue-hover)] disabled:opacity-50"
                    >
                      {extendingBusy ? 'Updating…' : `Set to ${getExpiryLabel(opt)}`}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={extendingBusy}
                    onClick={() => setExtendingOpen(false)}
                    className="rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {extendSuccessNote && extendableOptions.length > 0 && !extendingOpen && (
              <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--green)]">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{extendSuccessNote}.</span>
              </p>
            )}

            {extendError && (
              <p role="alert" className="text-xs text-[var(--danger)]">
                {extendError}
              </p>
            )}
          </div>

          {/* Context & manifest quick actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--muted)]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--blue-text)]" aria-hidden="true" />
              <span>All links are live and ready to share</span>
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleDownloadContextMd}
                className="inline-flex items-center gap-1.5 font-semibold text-[var(--blue-text)] hover:underline"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download context.md</span>
              </button>
              <a
                href={result.manifestUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[var(--muted)] hover:text-[var(--ink)] hover:underline"
              >
                <span>manifest.json</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* AI prompt & context snippet */}
          <details className="border-t border-[var(--line)] pt-4">
            <summary className="flex cursor-pointer items-center justify-between gap-3 text-xs font-semibold text-[var(--ink)] list-none">
              <span>Suggested AI prompt &amp; context.md content</span>
              <span className="text-[11px] font-normal text-[var(--muted)]">
                Copy markdown directly
              </span>
            </summary>

            <div className="mt-3 space-y-3">
              <pre className="overflow-x-auto rounded-[10px] border border-[var(--line)] bg-[var(--soft)] p-3.5 font-mono text-[11px] leading-relaxed text-[var(--ink)] whitespace-pre-wrap">
                {suggestedPrompt}
              </pre>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy('prompt', suggestedPrompt)}
                  className="secondary-button !min-h-[32px] !px-3 !text-[11px]"
                >
                  {copiedKey === 'prompt' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--blue)]" aria-hidden="true" />
                      <span>Prompt copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy prompt</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy('contextContent', result.contextMd)}
                  className="secondary-button !min-h-[32px] !px-3 !text-[11px]"
                >
                  {copiedKey === 'contextContent' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--blue)]" aria-hidden="true" />
                      <span>context.md copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy context.md content</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </details>

          {/* Owner editing & expiry link */}
          <details className="border-t border-[var(--line)] pt-4">
            <summary className="flex cursor-pointer items-center justify-between gap-3 text-xs font-semibold text-[var(--ink)] list-none">
              <span>Owner link &amp; token (edit files / extend expiry)</span>
              <span className="text-[11px] font-normal text-[var(--muted)]">
                Keep this private
              </span>
            </summary>

            <div className="mt-3 space-y-2">
              <div className="flex items-center gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] p-1.5 pl-3">
                <label htmlFor="edit-url-input" className="sr-only">
                  Private owner edit URL
                </label>
                <input
                  id="edit-url-input"
                  type="text"
                  readOnly
                  value={result.editUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-w-0 flex-1 bg-transparent font-mono text-[10px] text-[var(--muted)] outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy('editUrl', result.editUrl)}
                  aria-label="Copy owner editing link"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-[7px] border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
                >
                  {copiedKey === 'editUrl' ? (
                    <Check className="h-3.5 w-3.5 text-[var(--blue)]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
              <div className="font-mono text-[11px] text-[var(--muted)] break-all">
                Edit token:{' '}
                <span className="select-all text-[var(--ink)]">{result.editToken}</span>
              </div>
            </div>
          </details>

          {/* Revoke / Delete link */}
          <details className="border-t border-[var(--line)] pt-4">
            <summary className="flex cursor-pointer items-center justify-between gap-3 text-xs font-semibold text-[var(--ink)] list-none">
              <span>Revoke or delete early</span>
              <span className="text-[11px] font-normal text-[var(--muted)]">
                One-time delete token
              </span>
            </summary>

            <div className="mt-3 space-y-3">
              <div className="flex items-center gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] p-1.5 pl-3">
                <label htmlFor="delete-url-input" className="sr-only">
                  One-time delete URL
                </label>
                <input
                  id="delete-url-input"
                  type="text"
                  readOnly
                  value={result.deleteUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-w-0 flex-1 bg-transparent font-mono text-[10px] text-[var(--muted)] outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy('deleteUrl', result.deleteUrl)}
                  aria-label="Copy delete link"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-[7px] border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
                >
                  {copiedKey === 'deleteUrl' ? (
                    <Check className="h-3.5 w-3.5 text-[var(--blue)]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="font-mono text-[11px] text-[var(--muted)] break-all">
                  Token:{' '}
                  <span className="select-all text-[var(--ink)]">{result.deleteToken}</span>
                </div>

                {!confirmingDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-[color-mix(in_srgb,var(--danger)_35%,var(--line))] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)] whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete immediately</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => void handleImmediateDelete()}
                      className="rounded-[8px] bg-[var(--danger)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                    >
                      {isDeleting ? 'Deleting...' : 'Confirm permanent delete'}
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setConfirmingDelete(false)}
                      className="rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--line-strong)]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              {deleteError && (
                <div role="alert" className="text-xs text-[var(--danger)]">
                  {deleteError}
                </div>
              )}
            </div>
          </details>

          <div className="border-t border-[var(--line)] pt-4">
            <button
              type="button"
              onClick={onResetToUpload}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--blue-text)] hover:underline"
            >
              <span>Share another file</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>

      <QrShareModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        shareUrl={publicShareUrl}
        archiveName={result.archiveName}
        totalFiles={result.totalFiles}
        totalBytes={result.totalExtractedBytes}
        kind={shareKind}
        expiresAt={liveExpiry.expiresAt}
      />

      <div aria-live="polite" className="sr-only">
        {copiedKey ? 'Copied to clipboard.' : ''}
      </div>
    </div>
  );
};
