import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Pencil,
  Trash2,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { UploadSuccessPayload } from '../shared/types.ts';
import { formatBytes } from '../shared/zipSecurity.ts';
import { isPdfFilename } from '../shared/pdfUtils.ts';
import { buildSuggestedPrompt } from '../utils/fileTree.ts';
import { ExpiryTimer } from './ExpiryTimer.tsx';

interface UploadSuccessProps {
  result: UploadSuccessPayload;
  onOpenShare: (shareId: string, editToken?: string) => void;
  onResetToUpload: () => void;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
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

  const suggestedPrompt = buildSuggestedPrompt(result.contextUrl, result.archiveName);
  const isSinglePdf = result.totalFiles === 1 && isPdfFilename(result.archiveName);

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyTextSafe(value);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2200);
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
      <div className="mx-auto max-w-[640px] py-8 animate-ziplink-rise">
        <section className="rounded-[23px] border border-[var(--line)] bg-[var(--surface)] p-7 sm:p-8 space-y-5 shadow-[var(--shadow)]">
          <span
            aria-hidden="true"
            className="grid h-11 w-11 place-items-center rounded-[14px] bg-[var(--green-soft)] text-[var(--green)]"
          >
            <Check className="h-5 w-5" />
          </span>
          <div className="space-y-2">
            <p className="font-mono text-[10px] font-medium tracking-[0.11em] text-[var(--green)]">
              Share controls
            </p>
            <h1 className="text-[28px] font-semibold tracking-[-0.055em] text-[var(--ink)]">
              Share removed.
            </h1>
            <p className="text-[13px] leading-[1.7] text-[var(--muted)]">
              All extracted files, <code className="font-mono text-xs">context.md</code>, and
              metadata for <strong className="text-[var(--ink)]">{result.archiveName}</strong> have
              been permanently removed from storage.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetToUpload}
            className="inline-flex min-h-[45px] items-center gap-2 rounded-[11px] bg-[var(--green)] px-5 text-xs font-semibold text-[var(--page)] transition-colors hover:bg-[var(--green-hover)] focus-visible:outline-2 focus-visible:outline-[var(--green)]"
          >
            <span>Share another file</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[740px] py-4">
      <section
        aria-live="polite"
        className="rounded-[23px] border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-7 shadow-[var(--shadow)]"
      >
        {/* Intro + primary open actions */}
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4 min-w-0">
            <motion.span
              aria-hidden="true"
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 380, damping: 24 }}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-[var(--green-soft)] text-[var(--green)]"
            >
              <Check className="h-5 w-5" strokeWidth={2.3} />
            </motion.span>
            <div className="min-w-0">
              <p className="font-mono text-[10px] font-medium tracking-[0.11em] text-[var(--green)]">
                Your share is ready
              </p>
              <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.055em] leading-[1.15] text-[var(--ink)]">
                All set.
              </h1>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--muted)]">
                <strong className="font-semibold text-[var(--ink)] break-all">
                  {result.archiveName}
                </strong>{' '}
                is ready for its handoff.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                <span>
                  {result.totalFiles} {result.totalFiles === 1 ? 'file' : 'files'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatBytes(result.totalExtractedBytes)}</span>
                {!isSinglePdf && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{result.contextIncludedCount} in context.md</span>
                  </>
                )}
                {result.contextOmittedCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{result.contextOmittedCount} omitted</span>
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
                className="inline-flex min-h-[41px] items-center gap-1.5 rounded-[11px] bg-[var(--green)] px-4 text-xs font-semibold text-[var(--page)] transition-colors hover:bg-[var(--green-hover)] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--green)]"
              >
                <span>Open PDF reader</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenShare(result.shareId, result.editToken)}
                  className="inline-flex min-h-[41px] items-center gap-1.5 rounded-[11px] bg-[var(--green)] px-4 text-xs font-semibold text-[var(--page)] transition-colors hover:bg-[var(--green-hover)] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--green)]"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open owner editor</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenShare(result.shareId)}
                  className="inline-flex min-h-[41px] items-center gap-1.5 rounded-[11px] border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--line-strong)] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--green)]"
                >
                  <span>Open read-only share</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>

        {result.sensitiveWarnings.length > 0 && (
          <div className="mt-5 flex items-start gap-2.5 rounded-[12px] border border-[color-mix(in_srgb,var(--amber)_35%,var(--line))] bg-[var(--amber-soft)] px-4 py-3 text-xs text-[var(--ink)]">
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

        {/* Primary Public Share URL */}
        <div className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="share-url-input"
              className="block pl-0.5 font-mono text-[10px] font-medium tracking-[0.09em] text-[var(--muted)]"
            >
              Public share link
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center rounded-[12px] border border-[var(--line)] bg-[var(--soft)] p-1.5 pl-3.5">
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
                className="inline-flex min-h-[37px] items-center justify-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3.5 text-[11px] font-semibold text-[var(--ink)] transition-colors hover:border-[var(--line-strong)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--green)]"
              >
                {copiedKey === 'shareUrl' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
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
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center rounded-[12px] border border-[var(--line)] bg-[var(--soft)] p-1.5 pl-3.5">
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
                className="inline-flex min-h-[37px] items-center justify-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3.5 text-[11px] font-semibold text-[var(--ink)] transition-colors hover:border-[var(--line-strong)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--green)]"
              >
                {copiedKey === 'contextUrl' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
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

        {/* Live active countdown timer */}
        <div className="mt-5">
          <ExpiryTimer
            variant="card"
            expiresAt={result.expiresAt}
            expiresAtMs={result.expiresAtMs}
            createdAt={result.createdAt}
            expiryOption={result.expiryOption}
            serverNowMs={result.serverNowMs}
          />
        </div>

        {/* Context & manifest quick actions */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--muted)]">
          <span>All links are live and ready to share</span>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleDownloadContextMd}
              className="inline-flex items-center gap-1.5 font-semibold text-[var(--green)] hover:underline"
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
        <details className="mt-5 border-t border-[var(--line)] pt-4">
          <summary className="flex cursor-pointer items-center justify-between gap-3 text-xs font-semibold text-[var(--ink)] list-none">
            <span>Suggested AI prompt &amp; context.md content</span>
            <span className="text-[11px] font-normal text-[var(--muted)]">
              Copy markdown directly
            </span>
          </summary>

          <div className="mt-3 space-y-3">
            <pre className="overflow-x-auto rounded-[11px] border border-[var(--line)] bg-[var(--soft)] p-3.5 font-mono text-[11px] leading-relaxed text-[var(--ink)] whitespace-pre-wrap">
              {suggestedPrompt}
            </pre>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopy('prompt', suggestedPrompt)}
                className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
              >
                {copiedKey === 'prompt' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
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
                className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
              >
                {copiedKey === 'contextContent' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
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

        {/* Owner editing link */}
        <details className="mt-4 border-t border-[var(--line)] pt-4">
          <summary className="flex cursor-pointer items-center justify-between gap-3 text-xs font-semibold text-[var(--ink)] list-none">
            <span>Owner editing link &amp; token</span>
            <span className="text-[11px] font-normal text-[var(--muted)]">
              Keep this private
            </span>
          </summary>

          <div className="mt-3 space-y-2">
            <div className="flex items-center gap-2 rounded-[11px] border border-[var(--line)] bg-[var(--soft)] p-1.5 pl-3">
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
                className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
              >
                {copiedKey === 'editUrl' ? (
                  <Check className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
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
        <details className="mt-4 border-t border-[var(--line)] pt-4">
          <summary className="flex cursor-pointer items-center justify-between gap-3 text-xs font-semibold text-[var(--ink)] list-none">
            <span>Revoke or delete early</span>
            <span className="text-[11px] font-normal text-[var(--muted)]">
              One-time delete token
            </span>
          </summary>

          <div className="mt-3 space-y-3">
            <div className="flex items-center gap-2 rounded-[11px] border border-[var(--line)] bg-[var(--soft)] p-1.5 pl-3">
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
                className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
              >
                {copiedKey === 'deleteUrl' ? (
                  <Check className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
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
                  className="inline-flex items-center justify-center gap-1.5 rounded-[9px] border border-[color-mix(in_srgb,var(--danger)_35%,var(--line))] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)] whitespace-nowrap"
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
                    className="rounded-[9px] bg-[var(--danger)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {isDeleting ? 'Deleting...' : 'Confirm permanent delete'}
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => setConfirmingDelete(false)}
                    className="rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--line-strong)]"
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

        <div className="mt-5 border-t border-[var(--line)] pt-4">
          <button
            type="button"
            onClick={onResetToUpload}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--green)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--green)]"
          >
            <span>Share another file</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      <div aria-live="polite" className="sr-only">
        {copiedKey ? 'Copied to clipboard.' : ''}
      </div>
    </div>
  );
};
