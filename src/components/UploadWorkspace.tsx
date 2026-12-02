import React, { useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  Clock3,
  CloudUpload,
  FileArchive,
  FileText,
  Link2,
  LoaderCircle,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  AppLimitsInfo,
  ExpiryOption,
  SensitiveFileWarning,
  UploadSuccessPayload,
} from '../shared/types.ts';
import { formatBytes, resolveExpiryTimestamp } from '../shared/zipSecurity.ts';
import { getExpiryLabel } from '../shared/expiryTimer.ts';
import { formatUtcDate } from '../utils/fileTree.ts';
import { inspectZipFileInBrowser } from '../shared/zipInspect.ts';
import { hasPdfMagicHeader, isPdfFilename } from '../shared/pdfUtils.ts';

interface UploadWorkspaceProps {
  limits: AppLimitsInfo | null;
  onUploadSuccess: (payload: UploadSuccessPayload) => void;
}

const EXPIRY_CHOICES: Array<{ value: ExpiryOption; label: string; detail: string }> = [
  { value: '24h', label: '24 hours', detail: 'Auto-deleted after 1 day' },
  { value: '7d', label: '7 days', detail: 'Default retention' },
  { value: '30d', label: '30 days', detail: 'Maximum retention' },
];

export const UploadWorkspace: React.FC<UploadWorkspaceProps> = ({ limits, onUploadSuccess }) => {
  const fileInputId = useId();
  const expirySelectId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [inspectedCount, setInspectedCount] = useState<number | null>(null);
  const [sensitiveWarnings, setSensitiveWarnings] = useState<SensitiveFileWarning[]>([]);
  const [invalidEntries, setInvalidEntries] = useState<string[]>([]);
  const [confirmedSensitiveUpload, setConfirmedSensitiveUpload] = useState(false);

  const [expiry, setExpiry] = useState<ExpiryOption>('7d');
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadPhase, setUploadPhase] = useState<'idle' | 'uploading' | 'processing'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const maxCompressedBytes = limits?.maxCompressedBytes ?? 50 * 1024 * 1024;
  const maxExtractedBytes = limits?.maxExtractedBytes ?? 200 * 1024 * 1024;
  const maxEntryCount = limits?.maxEntryCount ?? 500;

  const handleFileSelection = async (file: File | null) => {
    setErrorMessage(null);
    setConfirmedSensitiveUpload(false);
    setSensitiveWarnings([]);
    setInvalidEntries([]);
    setInspectedCount(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (file.size === 0) {
      setSelectedFile(null);
      setErrorMessage('The selected file is empty.');
      return;
    }

    if (file.size > maxCompressedBytes) {
      setSelectedFile(null);
      setErrorMessage(
        `File is ${formatBytes(file.size)}, which exceeds the ${formatBytes(maxCompressedBytes)} upload limit.`,
      );
      return;
    }

    if (isPdfFilename(file.name) || file.type === 'application/pdf') {
      try {
        const headBytes = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
        if (!hasPdfMagicHeader(headBytes)) {
          setSelectedFile(null);
          setErrorMessage('This .pdf file does not begin with a valid %PDF- signature.');
          return;
        }
      } catch {
        // Server performs authoritative PDF validation
      }
      setSelectedFile(file);
      setInspectedCount(1);
      return;
    }

    setSelectedFile(file);

    try {
      const inspection = await inspectZipFileInBrowser(file);
      setInspectedCount(inspection.fileCount);
      setSensitiveWarnings(inspection.sensitiveWarnings);
      setInvalidEntries(inspection.invalidEntries);
    } catch {
      // Server performs authoritative ZIP validation
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isUploading) return;
    const dropped = e.dataTransfer.files?.[0] ?? null;
    void handleFileSelection(dropped);
  };

  const handleUploadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || isUploading) return;

    if (sensitiveWarnings.length > 0 && !confirmedSensitiveUpload) {
      setErrorMessage('Please confirm the sensitive-file warning before publishing.');
      return;
    }

    setErrorMessage(null);
    setIsUploading(true);
    setUploadPercent(0);
    setUploadPhase('uploading');

    const formData = new FormData();
    formData.append('expiry', expiry);
    formData.append('archive', selectedFile);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/shares');
    xhr.responseType = 'json';

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        setUploadPercent(pct);
        if (pct >= 100) {
          setUploadPhase('processing');
        }
      }
    };

    xhr.upload.onload = () => {
      setUploadPercent(100);
      setUploadPhase('processing');
    };

    xhr.onload = () => {
      setIsUploading(false);
      setUploadPhase('idle');
      const body = xhr.response;
      if (xhr.status >= 200 && xhr.status < 300 && body && body.shareId) {
        onUploadSuccess(body as UploadSuccessPayload);
        return;
      }
      const serverError =
        body && typeof body.error === 'string'
          ? body.error
          : `Upload failed with status ${xhr.status}.`;
      setErrorMessage(serverError);
    };

    xhr.onerror = () => {
      setIsUploading(false);
      setUploadPhase('idle');
      setErrorMessage('Network error while uploading the archive. Please try again.');
    };

    xhr.send(formData);
  };

  const canPublish =
    Boolean(selectedFile) &&
    !isUploading &&
    (sensitiveWarnings.length === 0 || confirmedSensitiveUpload);

  const selectedIsPdf = selectedFile ? isPdfFilename(selectedFile.name) : false;
  const expiryPreviewDate = useMemo(
    () => formatUtcDate(resolveExpiryTimestamp(expiry).expiresAt),
    [expiry],
  );

  return (
    <div>
      {/* Centered minimal hero + single elevated upload workspace */}
      <section className="mx-auto max-w-[820px] pt-4 sm:pt-8 text-center">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-3"
        >
          <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-[var(--green)]">
            A lighter file handoff
          </p>
          <h1
            className="mx-auto font-bold tracking-[-0.06em] text-[var(--ink)] text-[clamp(56px,10vw,96px)] leading-[0.98]"
            style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
          >
            Zip<span className="font-medium">Link</span>
            <span className="text-[var(--lime)]">.</span>
          </h1>
          <p
            className="mx-auto max-w-[490px] text-[15px] sm:text-[17px] leading-[1.65] text-[var(--muted)]"
            style={{ textWrap: 'balance' }}
          >
            Turn a ZIP archive or PDF into a clean, temporary link anyone can browse, inspect, and export.
          </p>
        </motion.div>

        <motion.section
          id="upload"
          aria-label="Create an expiring file share"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto mt-9 max-w-[720px]"
        >
          <form
            onSubmit={handleUploadSubmit}
            aria-label="Upload ZIP archive or PDF document"
            className="rounded-[23px] border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 text-left shadow-[var(--shadow)]"
          >
            <motion.div
              animate={{ scale: isDragging ? 1.01 : 1 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onDragOver={(e) => {
                e.preventDefault();
                if (!isUploading) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`relative grid min-h-[224px] place-items-center overflow-hidden rounded-[15px] border border-dashed p-5 transition-colors duration-150 ${
                isDragging
                  ? 'border-[var(--green)] bg-[var(--green-soft)]'
                  : 'border-[var(--line-strong)] bg-[var(--soft)] hover:border-[var(--green)]'
              } ${isUploading ? 'border-solid' : ''}`}
            >
              <input
                ref={fileInputRef}
                id={fileInputId}
                type="file"
                accept=".zip,.pdf,application/zip,application/x-zip-compressed,application/pdf"
                disabled={isUploading}
                tabIndex={-1}
                aria-label="Choose a ZIP archive or PDF document"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  void handleFileSelection(file);
                  e.currentTarget.value = '';
                }}
                className="sr-only"
              />

              <AnimatePresence mode="wait" initial={false}>
                {selectedFile ? (
                  <motion.div
                    key={`selected:${selectedFile.name}:${selectedFile.size}`}
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="flex w-full max-w-[480px] items-center gap-4"
                  >
                  <span
                    aria-hidden="true"
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] border border-[var(--line)] bg-[var(--surface)] text-[var(--green)]"
                  >
                    {selectedIsPdf ? (
                      <FileText className="h-5 w-5" />
                    ) : (
                      <FileArchive className="h-5 w-5" />
                    )}
                  </span>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div
                      title={selectedFile.name}
                      className="truncate text-sm font-semibold text-[var(--ink)]"
                    >
                      {selectedFile.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                      <span>{selectedIsPdf ? 'PDF document' : 'ZIP archive'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(selectedFile.size)}</span>
                      {!selectedIsPdf && inspectedCount !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {inspectedCount} {inspectedCount === 1 ? 'file' : 'files'}
                          </span>
                        </>
                      )}
                    </div>
                    {!isUploading && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-xs font-medium text-[var(--green)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--green)]"
                      >
                        Choose a different file
                      </button>
                    )}
                  </div>

                  {!isUploading && (
                    <button
                      type="button"
                      aria-label="Remove selected file"
                      onClick={() => {
                        setSelectedFile(null);
                        setSensitiveWarnings([]);
                        setInvalidEntries([]);
                        setInspectedCount(null);
                        setErrorMessage(null);
                      }}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)] focus-visible:outline-2 focus-visible:outline-[var(--green)]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                  </motion.div>
                ) : (
                  <motion.button
                    key="drop-prompt"
                    type="button"
                    disabled={isUploading}
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    onClick={() => fileInputRef.current?.click()}
                    className="group flex min-h-[180px] w-full flex-col items-center justify-center rounded-[12px] p-2 text-center text-[var(--ink)] cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--green)]"
                  >
                    <motion.span
                      aria-hidden="true"
                      animate={isDragging ? { y: -4, scale: 1.06 } : { y: 0, scale: 1 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="mb-4 grid h-[52px] w-[52px] place-items-center rounded-[16px] border border-[color-mix(in_srgb,var(--lime)_45%,var(--line))] bg-[var(--green-soft)] text-[var(--green)] transition-transform duration-150 group-hover:-translate-y-0.5"
                    >
                      <CloudUpload className="h-6 w-6" strokeWidth={1.7} />
                    </motion.span>
                    <span
                      className="text-[17px] font-semibold tracking-[-0.03em] text-[var(--ink)]"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {isDragging ? 'Release to inspect file' : 'Drop your file here'}
                    </span>
                    <span className="mt-1.5 text-xs text-[var(--muted)]">
                      or{' '}
                      <span className="font-semibold text-[var(--green)] underline decoration-[color-mix(in_srgb,var(--green)_38%,transparent)] underline-offset-3">
                        browse from your computer
                      </span>
                    </span>
                    <span className="mt-3.5 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                      ZIP or PDF · up to {formatBytes(maxCompressedBytes)} · {maxEntryCount} entries max
                    </span>
                  </motion.button>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {isUploading && (
                  <motion.div
                    aria-live="polite"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="mt-4 w-full max-w-[480px] space-y-2"
                  >
                    <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[var(--muted)]">
                      <span>
                        {uploadPhase === 'processing'
                          ? 'Validating and extracting on server...'
                          : 'Uploading archive...'}
                      </span>
                      <span>{uploadPhase === 'processing' ? 'Almost there' : `${uploadPercent}%`}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--line)]">
                      <div
                        className="ziplink-bar-sheen h-full w-full origin-left rounded-full bg-[var(--lime)] transition-transform duration-150 ease-out"
                        style={{ transform: `scaleX(${Math.max(uploadPercent, 4) / 100})` }}
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>

            {invalidEntries.length > 0 && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2.5 rounded-[12px] border border-[color-mix(in_srgb,var(--danger)_30%,var(--line))] bg-[var(--danger-soft)] p-3.5 text-xs text-[var(--danger)]"
              >
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="space-y-0.5">
                  <div className="font-semibold">Unsafe paths detected in archive</div>
                  <p>
                    This archive contains unsafe entry paths (such as{' '}
                    <code className="font-mono">../</code> or absolute paths) and will be rejected on
                    upload.
                  </p>
                </div>
              </div>
            )}

            {sensitiveWarnings.length > 0 && (
              <div
                role="region"
                aria-label="Sensitive file warning"
                className="mt-3 space-y-3 rounded-[12px] border border-[color-mix(in_srgb,var(--amber)_35%,var(--line))] bg-[var(--amber-soft)] p-4 text-xs text-[var(--ink)]"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--amber)]"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <div className="font-semibold">
                      Likely sensitive files detected ({sensitiveWarnings.length})
                    </div>
                    <p className="leading-relaxed text-[var(--muted)]">
                      Anyone with the share link can read and download these files. Consider
                      removing them before uploading.
                    </p>
                  </div>
                </div>

                <ul className="max-h-28 overflow-y-auto rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3 py-2 space-y-1 font-mono text-[11px] text-[var(--ink)]">
                  {sensitiveWarnings.map((w) => (
                    <li key={w.relativePath} className="truncate" title={`${w.relativePath}: ${w.reason}`}>
                      {w.relativePath} — {w.reason}
                    </li>
                  ))}
                </ul>

                <label className="flex cursor-pointer select-none items-start gap-2.5 pt-0.5">
                  <input
                    type="checkbox"
                    checked={confirmedSensitiveUpload}
                    onChange={(e) => setConfirmedSensitiveUpload(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[var(--line-strong)] accent-[var(--green)]"
                  />
                  <span className="font-medium text-[var(--ink)]">
                    I understand these files will be readable via the unlisted share URL and want to
                    publish anyway.
                  </span>
                </label>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-[11px] border border-[color-mix(in_srgb,var(--danger)_30%,var(--line))] bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs text-[var(--danger)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="mt-4 grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
              <div className="min-w-0 space-y-1.5">
                <label
                  htmlFor={expirySelectId}
                  className="block pl-0.5 font-mono text-[10px] font-medium tracking-[0.09em] text-[var(--muted)]"
                >
                  Link expiry
                </label>
                <div className="relative flex h-[49px] items-center gap-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--surface-raised)] px-3 text-[var(--muted)] focus-within:border-[var(--green)]">
                  <Clock3 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <select
                    id={expirySelectId}
                    value={expiry}
                    disabled={isUploading}
                    onChange={(e) => setExpiry(e.target.value as ExpiryOption)}
                    className="h-full w-full appearance-none bg-transparent pr-6 text-[13px] font-medium text-[var(--ink)] outline-none cursor-pointer disabled:cursor-wait"
                  >
                    {EXPIRY_CHOICES.map((c) => (
                      <option key={c.value} value={c.value} className="bg-[var(--surface)] text-[var(--ink)]">
                        {c.label} — {c.detail}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-3 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={!canPublish}
                className="inline-flex min-h-[49px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--green)] px-4 text-[13px] font-semibold text-[var(--page)] transition-all duration-150 hover:-translate-y-px hover:bg-[var(--green-hover)] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--green)]"
              >
                {isUploading ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {isUploading
                    ? uploadPhase === 'processing'
                      ? 'Preparing share...'
                      : 'Uploading...'
                    : 'Create share link'}
                </span>
                {!isUploading && <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] px-3.5 py-2 font-mono text-[11px] tabular-nums text-[var(--muted)]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={expiry}
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="text-[var(--ink)] font-medium"
                >
                  Active for {getExpiryLabel(expiry)}
                </motion.span>
              </AnimatePresence>
              <span>Auto-deletes {expiryPreviewDate}</span>
            </div>

            <p className="mt-3.5 flex items-center justify-center gap-2 text-center text-[11px] leading-relaxed text-[var(--muted)]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--lime)]" aria-hidden="true" />
              <span>
                Unlisted by default. No account needed. Read-only for visitors; owner editing uses a
                private token.
              </span>
            </p>
          </form>
        </motion.section>

        <p className="mx-auto mt-5 max-w-[540px] text-xs leading-relaxed text-[var(--muted)]">
          Files validate on the server and expire automatically. Note: ZipLink checks archive structure
          and limits rather than running antivirus scans.
        </p>
      </section>

      {/* How it works — clean hairline editorial triad */}
      <section id="how-it-works" className="mt-24 border-t border-[var(--line)] py-16 sm:py-20">
        <div className="mx-auto mb-12 max-w-[590px] text-center">
          <p className="font-mono text-[11px] font-medium tracking-[0.11em] text-[var(--green)]">
            Three small steps
          </p>
          <h2
            className="mt-3 text-[clamp(28px,4vw,39px)] font-semibold tracking-[-0.055em] leading-[1.15] text-[var(--ink)]"
            style={{ textWrap: 'balance' }}
          >
            A better way to hand things over.
          </h2>
          <p
            className="mt-2.5 text-sm leading-[1.7] text-[var(--muted)]"
            style={{ textWrap: 'balance' }}
          >
            Everything stays together, easy to explore, edit safely, and ready for humans or AI tools.
          </p>
        </div>

        <div className="grid gap-8 md:grid-cols-3">
          <motion.article
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="border-t border-[var(--line-strong)] pt-5"
          >
            <span className="font-mono text-[11px] tracking-[0.08em] text-[var(--muted)]">
              01 · Upload
            </span>
            <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.03em] text-[var(--ink)]">
              Drop in a ZIP or PDF.
            </h3>
            <p className="mt-2 max-w-[300px] text-[13px] leading-[1.7] text-[var(--muted)]">
              Archives extract inside an isolated directory with path-traversal and ZIP-bomb checks.
            </p>
          </motion.article>

          <motion.article
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.3, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
            className="border-t border-[var(--line-strong)] pt-5"
          >
            <span className="font-mono text-[11px] tracking-[0.08em] text-[var(--muted)]">
              02 · Explore
            </span>
            <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.03em] text-[var(--ink)]">
              Inspect, edit &amp; read PDFs.
            </h3>
            <p className="mt-2 max-w-[300px] text-[13px] leading-[1.7] text-[var(--muted)]">
              Syntax-highlighted code viewing, owner diffs, browser-side PDF reading, image export,
              and local OCR.
            </p>
          </motion.article>

          <motion.article
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.3, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
            className="border-t border-[var(--line-strong)] pt-5"
          >
            <span className="font-mono text-[11px] tracking-[0.08em] text-[var(--muted)]">
              03 · Share
            </span>
            <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.03em] text-[var(--ink)]">
              Send one simple link.
            </h3>
            <p className="mt-2 max-w-[300px] text-[13px] leading-[1.7] text-[var(--muted)]">
              Rebuilds <code className="font-mono text-xs">context.md</code> and{' '}
              <code className="font-mono text-xs">.md</code> endpoints cleanly, then deletes all files
              on expiry.
            </p>
          </motion.article>
        </div>
      </section>

      {/* Privacy & Security limits — calm asymmetric split */}
      <section
        id="limits"
        className="mb-10 grid gap-10 border-t border-b border-[var(--line)] py-12 lg:grid-cols-[1.05fr_0.95fr] lg:items-start lg:gap-14"
      >
        <div>
          <p className="font-mono text-[11px] font-medium tracking-[0.11em] text-[var(--green)]">
            Temporary by design
          </p>
          <h2
            className="mt-3 text-[clamp(30px,4.2vw,44px)] font-semibold tracking-[-0.055em] leading-[1.12] text-[var(--ink)]"
            style={{ textWrap: 'balance' }}
          >
            Useful for now.
            <br />
            <span className="text-[var(--muted)]">Gone when it should be.</span>
          </h2>
          <p className="mt-4 max-w-[440px] text-[13px] leading-[1.75] text-[var(--muted)]">
            Shares stay unlisted, require no account, and remove every extracted file, original backup,
            and saved edit when your 24-hour, 7-day, or 30-day window ends.
          </p>
          <a
            href="#upload"
            className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--green)] hover:underline"
          >
            <span>Create an expiring link</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>

        <dl className="divide-y divide-[var(--line)] border-t border-[var(--line)] text-xs sm:text-[13px]">
          <div className="grid grid-cols-1 gap-1 py-3.5 sm:grid-cols-[180px_1fr] sm:gap-4">
            <dt className="font-semibold text-[var(--ink)]">Max upload size</dt>
            <dd className="font-mono tabular-nums text-[var(--muted)]">
              {formatBytes(maxCompressedBytes)} compressed ZIP or PDF
            </dd>
          </div>
          <div className="grid grid-cols-1 gap-1 py-3.5 sm:grid-cols-[180px_1fr] sm:gap-4">
            <dt className="font-semibold text-[var(--ink)]">Extracted budget</dt>
            <dd className="font-mono tabular-nums text-[var(--muted)]">
              {formatBytes(maxExtractedBytes)} across {maxEntryCount} entries
            </dd>
          </div>
          <div className="grid grid-cols-1 gap-1 py-3.5 sm:grid-cols-[180px_1fr] sm:gap-4">
            <dt className="font-semibold text-[var(--ink)]">Safe file handling</dt>
            <dd className="leading-relaxed text-[var(--muted)]">
              HTML, JS, and SVG files view strictly as escaped source text and download with{' '}
              <code className="font-mono text-[11px]">nosniff</code>.
            </dd>
          </div>
          <div className="grid grid-cols-1 gap-1 py-3.5 sm:grid-cols-[180px_1fr] sm:gap-4">
            <dt className="font-semibold text-[var(--ink)]">AI-ready URLs</dt>
            <dd className="leading-relaxed text-[var(--muted)]">
              Open <code className="font-mono text-[11px]">/s/:id</code>,{' '}
              <code className="font-mono text-[11px]">/s/:id.md</code>, or{' '}
              <code className="font-mono text-[11px]">context.md</code> directly, or paste the
              generated markdown anywhere.
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
};
