import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  CloudUpload,
  Eye,
  EyeOff,
  FileArchive,
  FileText,
  FolderPlus,
  Grid2X2,
  Github,
  Image as ImageIcon,
  Info,
  Link2,
  LoaderCircle,
  Lock,
  Paperclip,
  Plus,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppLimitsInfo,
  ExpiryOption,
  SensitiveFileWarning,
  UploadSuccessPayload,
} from '../shared/types.ts';
import { parseGitHubRepository } from '../shared/github.ts';
import { formatBytes } from '../shared/zipSecurity.ts';
import { inspectZipFileInBrowser } from '../shared/zipInspect.ts';
import { hasPdfMagicHeader, isPdfFilename } from '../shared/pdfUtils.ts';
import {
  classifyUploadSelection,
  collectFilesFromDataTransfer,
  mapInputFilesToEntries,
  packageFilesToZipArchive,
  type RelativeDropEntry,
} from '../utils/browserZip.ts';
import { SAFE_RASTER_IMAGE_EXT } from '../utils/qrShare.ts';
import { FlightArt, FolderArt, LockArt } from './Illustrations.tsx';
import type { WorkspaceDialogKind } from './InfoDialogs.tsx';
import LoadingState from './LoadingState.tsx';
import { ShineBorder } from './ShineBorder.tsx';

interface UploadDropzonePanelProps {
  limits: AppLimitsInfo | null;
  imagesOnly?: boolean;
  onUploadSuccess: (payload: UploadSuccessPayload) => void;
}

const ImageThumb: React.FC<{ file: File }> = ({ file }) => {
  const [src, setSrc] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src ? <img src={src} alt="" className="upload-thumb" /> : null;
};

export const UploadDropzonePanel: React.FC<UploadDropzonePanelProps> = ({
  limits,
  imagesOnly = false,
  onUploadSuccess,
}) => {
  const fileInputId = useId();
  const expirySelectId = useId();
  const passwordInputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const dragDepthRef = useRef(0);
  const busyRef = useRef(false);
  const githubAbortRef = useRef<AbortController | null>(null);

  const [githubUrl, setGithubUrl] = useState('');
  const [githubImporting, setGithubImporting] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [packagedSummary, setPackagedSummary] = useState<string | null>(null);
  const [expiry, setExpiry] = useState<ExpiryOption>('7d');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [warnings, setWarnings] = useState<SensitiveFileWarning[]>([]);
  const [approved, setApproved] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [packagingLabel, setPackagingLabel] = useState('Inspecting file structure...');
  const [count, setCount] = useState(0);

  const maxCompressedBytes = limits?.maxCompressedBytes ?? 50 * 1024 * 1024;
  const maxExtractedBytes = limits?.maxExtractedBytes ?? 150 * 1024 * 1024;
  const maxEntryCount = limits?.maxEntryCount ?? 500;
  const maxLabel = formatBytes(maxCompressedBytes).replace('.0 MB', ' MB');

  const pickEntries = useCallback(
    async (entries: RelativeDropEntry[], fromDirectory = false) => {
      if (busyRef.current || entries.length === 0) return;
      setError('');
      setPackagedSummary(null);

      const selectionKind = classifyUploadSelection({
        entries,
        fromDirectory,
        imagesOnly,
      });

      if (selectionKind === 'invalid-images-only') {
        setError('Choose PNG, JPG, WebP, or GIF images for your gallery.');
        return;
      }

      if (selectionKind === 'image-gallery') {
        const incomingFiles = entries.map((e) => e.file);
        if (
          incomingFiles.length > 30 ||
          incomingFiles.reduce((sum, f) => sum + f.size, 0) > maxCompressedBytes
        ) {
          setError(`Keep the total under ${maxLabel}, with no more than 30 images.`);
          return;
        }
        if (incomingFiles.some((f) => f.size === 0)) {
          setError('Empty files cannot be shared in an image gallery.');
          return;
        }
        setGithubUrl('');
        setApproved(false);
        setWarnings([]);
        setCount(incomingFiles.length);
        setFiles(incomingFiles);
        return;
      }

      if (selectionKind === 'single-zip' || selectionKind === 'single-pdf') {
        const single = entries[0].file;
        if (single.size > maxCompressedBytes) {
          setError(`File exceeds the ${maxLabel} upload size limit.`);
          return;
        }
        if (single.size === 0) {
          setError('This file is empty. Please choose a different file.');
          return;
        }

        setGithubUrl('');
        setApproved(false);
        setWarnings([]);
        setPackagingLabel('Inspecting file structure...');
        setInspecting(true);
        setFiles([]);
        setCount(1);
        busyRef.current = true;

        try {
          if (selectionKind === 'single-zip') {
            const check = await inspectZipFileInBrowser(single);
            if (check.invalidEntries.length > 0) {
              throw new Error(
                'The archive contains unsafe file paths (such as ../ or absolute paths) and will be rejected.',
              );
            }
            if (check.fileCount === 0) {
              throw new Error('This ZIP is empty or unreadable. Try another archive.');
            }
            if (check.fileCount > maxEntryCount) {
              throw new Error(`A share can contain up to ${maxEntryCount} files.`);
            }
            setCount(check.fileCount);
            setWarnings(check.sensitiveWarnings);
          } else {
            const headBytes = new Uint8Array(await single.slice(0, 1024).arrayBuffer());
            if (!hasPdfMagicHeader(headBytes)) {
              throw new Error('This .pdf file does not begin with a valid %PDF- signature.');
            }
            setCount(1);
          }
          setFiles([single]);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'This file could not be read.');
        } finally {
          setInspecting(false);
          busyRef.current = false;
        }
        return;
      }

      // bundle-zip: folder drop/pick OR multiple/non-zip files -> package into .zip in browser
      setGithubUrl('');
      setApproved(false);
      setWarnings([]);
      setPackagingLabel(
        fromDirectory
          ? `Zipping ${entries.length} folder files in browser...`
          : `Packaging ${entries.length} ${entries.length === 1 ? 'file' : 'files'} into ZIP...`,
      );
      setInspecting(true);
      setFiles([]);
      setCount(entries.length);
      busyRef.current = true;

      try {
        const bundled = await packageFilesToZipArchive({
          entries,
          maxEntryCount,
          maxExtractedBytes,
          maxCompressedBytes,
        });
        setCount(bundled.entryCount);
        setWarnings(bundled.sensitiveWarnings);
        setPackagedSummary(
          `Packaged ${bundled.entryCount} ${bundled.entryCount === 1 ? 'file' : 'files'} in your browser`,
        );
        setFiles([bundled.zipFile]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not package selected files into a ZIP.');
      } finally {
        setInspecting(false);
        busyRef.current = false;
      }
    },
    [imagesOnly, maxCompressedBytes, maxExtractedBytes, maxEntryCount, maxLabel],
  );

  const pick = useCallback(
    async (incoming: File[], fromDirectory = false) => {
      const { entries, hasDirectory } = mapInputFilesToEntries(incoming);
      await pickEntries(entries, fromDirectory || hasDirectory);
    },
    [pickEntries],
  );

  // Allow pasting images directly from clipboard into the workspace
  const importGitHub = useCallback(async (url: string) => {
    if (busyRef.current || imagesOnly) return;
    setGithubUrl(url.trim());
    if (!parseGitHubRepository(url)) {
      setError('Paste a public repository URL such as https://github.com/owner/repo.');
      return;
    }
    busyRef.current = true;
    setGithubImporting(true);
    setError('');
    const controller = new AbortController();
    githubAbortRef.current = controller;
    try {
      const response = await fetch('/api/shares/github', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          expiry,
          ...(password ? { password } : {}),
        }),
        signal: controller.signal,
      });
      const body = await response.json();
      if (!response.ok || !body.shareId) throw new Error(body.error || 'GitHub import failed. Please try again.');
      setPassword('');
      setShowPassword(false);
      onUploadSuccess(body as UploadSuccessPayload);
    } catch (error) {
      setError(controller.signal.aborted
        ? 'GitHub import canceled. You can retry.'
        : error instanceof Error ? error.message : 'Unable to import this repository. Please try again.');
    } finally {
      busyRef.current = false;
      setGithubImporting(false);
      githubAbortRef.current = null;
    }
  }, [expiry, password, imagesOnly, onUploadSuccess]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') return;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!imagesOnly && parseGitHubRepository(text)) {
        e.preventDefault();
        void importGitHub(text);
        return;
      }
      const pastedImages = Array.from(e.clipboardData?.files ?? []).filter((f) =>
        f.type.startsWith('image/'),
      );
      if (pastedImages.length > 0) {
        e.preventDefault();
        void pick(pastedImages);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [pick, importGitHub, imagesOnly]);

  useEffect(() => () => {
    xhrRef.current?.abort();
    githubAbortRef.current?.abort();
  }, []);

  const clear = () => {
    setFiles([]);
    setPackagedSummary(null);
    setWarnings([]);
    setError('');
    setCount(0);
    setApproved(false);
    if (inputRef.current) inputRef.current.value = '';
    if (folderInputRef.current) folderInputRef.current.value = '';
  };

  const handleUpload = (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    if (!imagesOnly && githubUrl.trim()) {
      void importGitHub(githubUrl);
      return;
    }
    if (files.length === 0) {
      inputRef.current?.click();
      return;
    }
    if (warnings.length > 0 && !approved) {
      setError('Please confirm the sensitive-file warning before publishing.');
      return;
    }

    setError('');
    setProgress(0);
    busyRef.current = true;

    const form = new FormData();
    form.append('expiry', expiry);
    if (password) {
      form.append('password', password);
    }
    if (files.every((f) => SAFE_RASTER_IMAGE_EXT.test(f.name))) {
      for (const f of files) form.append('images', f);
    } else {
      form.append('archive', files[0]);
    }

    const req = new XMLHttpRequest();
    xhrRef.current = req;
    req.open('POST', '/api/shares');
    req.responseType = 'json';
    req.timeout = 120_000;

    req.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        setProgress(Math.min(96, Math.round((ev.loaded / ev.total) * 95)));
      }
    };
    req.upload.onload = () => setProgress(97);

    const finish = () => {
      setProgress(null);
      busyRef.current = false;
      xhrRef.current = null;
    };

    req.onload = () => {
      finish();
      const body = req.response;
      if (req.status >= 200 && req.status < 300 && body && body.shareId) {
        clear();
        setPassword('');
        setShowPassword(false);
        onUploadSuccess(body as UploadSuccessPayload);
        return;
      }
      const serverErr =
        body && typeof body.error === 'string'
          ? body.error
          : `Upload failed with status ${req.status}.`;
      setError(serverErr);
    };

    req.onerror = () => {
      finish();
      setError('The connection was interrupted. Your selection is ready to retry.');
    };
    req.onabort = () => {
      finish();
      setError('Upload canceled. Your files are still selected.');
    };
    req.ontimeout = () => {
      finish();
      setError('The upload timed out. Please retry.');
    };

    req.send(form);
  };

  const processing = progress !== null || inspecting || githubImporting;
  const selected = files.length > 0;
  const imageFiles = selected && files.every((f) => SAFE_RASTER_IMAGE_EXT.test(f.name));

  return (
    <form
      onSubmit={handleUpload}
      className={`upload-panel ${imagesOnly ? 'image-upload-panel' : 'panel'}`}
      aria-label={imagesOnly ? 'Image upload' : 'Create a share'}
    >
      {!imagesOnly && (
        <div className="panel-heading">
          <div className="heading-icon blue">
            <CloudUpload size={22} strokeWidth={1.8} />
          </div>
          <div>
            <h2>Create a share</h2>
            <p>Drop a file or paste a GitHub repository link.</p>
          </div>
          <span className={`ready-pill ${processing ? 'is-working' : ''}`}>
            <i />
            {processing ? 'Working' : selected ? 'Selected' : 'Ready'}
          </span>
        </div>
      )}

      {!imagesOnly && (
        <div className="github-import">
          <label htmlFor={`${fileInputId}-github`}>
            <Github size={16} /> Import a public GitHub repository
          </label>
          <input
            id={`${fileInputId}-github`}
            type="url"
            placeholder="https://github.com/owner/repo"
            value={githubUrl}
            onChange={(event) => setGithubUrl(event.target.value)}
            disabled={processing}
            aria-describedby={`${fileInputId}-github-hint`}
          />
          <p id={`${fileInputId}-github-hint`}>
            Paste to automatically extract the default branch and create a share link.
            Anyone with the link can read the imported files.
          </p>
          {githubImporting && (
            <div role="status" className="github-import-status">
              <LoaderCircle size={16} className="animate-spin" />
              <span>Downloading repository and creating your share…</span>
              <button type="button" onClick={() => githubAbortRef.current?.abort()}>Cancel</button>
            </div>
          )}
          <div className="github-import-divider">or upload files</div>
        </div>
      )}

      <input
        ref={inputRef}
        id={fileInputId}
        type="file"
        multiple
        accept={imagesOnly ? 'image/png,image/jpeg,image/webp,image/gif' : undefined}
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose files to share"
        disabled={processing}
        onChange={(e) => {
          void pick(Array.from(e.target.files ?? []));
          e.currentTarget.value = '';
        }}
      />

      {!imagesOnly && (
        <input
          ref={folderInputRef}
          type="file"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose folder to zip and share"
          disabled={processing}
          {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
          onChange={(e) => {
            void pick(Array.from(e.target.files ?? []), true);
            e.currentTarget.value = '';
          }}
        />
      )}

      <div
        className={`dropzone ${dragging ? 'is-dragging' : ''} ${selected ? 'has-files' : ''} ${
          processing ? 'is-processing' : ''
        }`}
        onDragEnter={(e) => {
          e.preventDefault();
          dragDepthRef.current++;
          setDragging(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={(e) => {
          e.preventDefault();
          if (--dragDepthRef.current <= 0) {
            dragDepthRef.current = 0;
            setDragging(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragDepthRef.current = 0;
          setDragging(false);
          void collectFilesFromDataTransfer(e.dataTransfer).then(({ entries, hasDirectory }) =>
            pickEntries(entries, hasDirectory),
          );
        }}
      >
        {!selected ? (
          <div className="drop-target">
            {inspecting ? (
              <div className="flex flex-col items-center justify-center py-6">
                <LoadingState variant="Drive" label={packagingLabel} />
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={processing}
                  aria-label="Browse files or drop files and folders here"
                  className="flex flex-col items-center text-center bg-transparent border-0 p-0 text-inherit cursor-pointer"
                >
                  <FolderArt image={imagesOnly} />
                  <strong>
                    {dragging
                      ? 'Drop it here'
                      : imagesOnly
                        ? 'Drop your images here'
                        : 'Drag & drop files or folders here'}
                  </strong>
                </button>
                <div className="browse-line flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    disabled={processing}
                    className="bg-transparent border-0 p-0 text-inherit cursor-pointer"
                  >
                    or <b>browse files</b>
                  </button>
                  {!imagesOnly && (
                    <>
                      <span aria-hidden="true" className="text-[var(--muted)]">·</span>
                      <button
                        type="button"
                        data-testid="browse-folder-btn"
                        onClick={() => folderInputRef.current?.click()}
                        disabled={processing}
                        className="inline-flex items-center gap-1 bg-transparent border-0 p-0 font-semibold text-[var(--blue-text)] hover:underline cursor-pointer"
                      >
                        <FolderPlus size={13} aria-hidden="true" />
                        <span>browse folder</span>
                      </button>
                    </>
                  )}
                </div>
                <span className="file-formats">
                  {(imagesOnly ? ['PNG', 'JPG', 'WEBP'] : ['ZIP', 'Folder', 'PDF', 'Any files']).map(
                    (fmt) => (
                      <span key={fmt}>{fmt}</span>
                    ),
                  )}
                  <i />
                  Up to {maxLabel}
                </span>
              </>
            )}
          </div>
        ) : (
          <div className="selected-files">
            <span className="small-label">
              <Check size={12} /> READY TO SHARE
            </span>
            <div className="selected-preview">
              {imageFiles ? (
                <div className="thumb-strip">
                  {files.slice(0, 4).map((f, idx) => (
                    <ImageThumb key={`${f.name}-${idx}`} file={f} />
                  ))}
                  {files.length > 4 && <span>+{files.length - 4}</span>}
                </div>
              ) : isPdfFilename(files[0].name) ? (
                <FileText size={43} />
              ) : (
                <FileArchive size={43} />
              )}
            </div>
            <strong>
              {files.length === 1 ? files[0].name : `${files.length} images selected`}
            </strong>
            <p>
              {formatBytes(files.reduce((sum, f) => sum + f.size, 0))}
              <span>·</span>
              {count} {count === 1 ? 'file' : 'files'}
              {packagedSummary && (
                <>
                  <span>·</span>
                  <span data-testid="browser-packaged-note" className="text-[var(--blue-text)] font-medium">
                    {packagedSummary}
                  </span>
                </>
              )}
            </p>
            {progress === null ? (
              <div className="selection-actions">
                <button type="button" onClick={() => inputRef.current?.click()}>
                  <Paperclip size={13} />
                  <span>Change files</span>
                </button>
                {!imagesOnly && (
                  <button
                    type="button"
                    data-testid="change-folder-btn"
                    onClick={() => folderInputRef.current?.click()}
                  >
                    <FolderPlus size={13} />
                    <span>Pick folder</span>
                  </button>
                )}
                {imageFiles && (
                  <button
                    type="button"
                    onClick={() => {
                      const extraInput = document.createElement('input');
                      extraInput.type = 'file';
                      extraInput.multiple = true;
                      extraInput.accept = 'image/png,image/jpeg,image/webp,image/gif';
                      extraInput.onchange = () =>
                        void pick([...files, ...Array.from(extraInput.files ?? [])]);
                      extraInput.click();
                    }}
                  >
                    <Plus size={13} />
                    <span>Add</span>
                  </button>
                )}
                <button type="button" onClick={clear} aria-label="Remove selected files">
                  <Trash2 size={13} />
                </button>
              </div>
            ) : (
              <div className="progress-wrap space-y-2">
                <LoadingState
                  variant="Surfer"
                  label={progress >= 96 ? 'Preparing your share…' : `Uploading files (${progress}%)`}
                />
                <div className="progress-track">
                  <div style={{ width: `${progress}%` }} />
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span>{progress >= 96 ? 'Preparing your share…' : `Uploading ${progress}%`}</span>
                  <button type="button" onClick={() => xhrRef.current?.abort()}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {warnings.length > 0 && (
        <div className="warning-box" role="region" aria-label="Sensitive file warning">
          <div>
            <ShieldAlert size={17} />
            <b>Likely sensitive filenames ({warnings.length})</b>
          </div>
          <p>
            {warnings
              .map((w) => w.relativePath)
              .slice(0, 5)
              .join(', ')}
            . Anyone with the share link can read and download these files.
          </p>
          <label>
            <input
              type="checkbox"
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
            />
            <span>I reviewed these files and want to publish anyway.</span>
          </label>
        </div>
      )}

      {error && (
        <div className="form-error" role="alert">
          <Info size={15} />
          <span>{error}</span>
          <button type="button" aria-label="Dismiss error" onClick={() => setError('')}>
            <X size={13} />
          </button>
        </div>
      )}

      <div className="upload-controls">
        <label className="expiry-control" htmlFor={expirySelectId}>
          <span>Link expiration</span>
          <span className="select-wrap">
            <Clock3 size={15} />
            <select
              id={expirySelectId}
              value={expiry}
              onChange={(e) => setExpiry(e.target.value as ExpiryOption)}
              disabled={processing}
              aria-label="Link expiration"
            >
              <option value="24h">24 hours</option>
              <option value="7d">7 days</option>
              <option value="30d">30 days</option>
            </select>
            <ChevronDown size={14} />
          </span>
        </label>

        <div className="password-control">
          <label htmlFor={passwordInputId} className="field-label">
            Optional password
          </label>
          <div className="password-input-wrap">
            <Lock size={14} aria-hidden="true" />
            <input
              id={passwordInputId}
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={processing}
              maxLength={128}
              autoComplete="new-password"
              placeholder="Leave blank for open link"
              data-testid="upload-password-input"
            />
            {password.length > 0 && (
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            )}
          </div>
        </div>

        <button
          type="submit"
          className="primary-button create-button"
          disabled={processing || (warnings.length > 0 && !approved)}
        >
          {processing ? (
            <LoaderCircle className="animate-spin" size={16} />
          ) : imagesOnly ? (
            <ImageIcon size={16} />
          ) : (
            <Link2 size={17} />
          )}
          <span>
            {processing
              ? 'Creating share…'
              : imagesOnly
                ? 'Create image share'
                : 'Create share link'}
          </span>
          {!processing && <ArrowRight size={16} />}
        </button>
      </div>
    </form>
  );
};

interface UploadWorkspaceProps {
  limits: AppLimitsInfo | null;
  onUploadSuccess: (payload: UploadSuccessPayload) => void;
  onOpenDialog: (dialog: WorkspaceDialogKind) => void;
}

export const UploadWorkspace: React.FC<UploadWorkspaceProps> = ({
  limits,
  onUploadSuccess,
  onOpenDialog,
}) => {
  return (
    <div className="workspace-container">
      <section className="workspace-hero">
        <div className="hero-text">
          <div className="workspace-label">
            <span className="workspace-dot" />
            SHARING WORKSPACE
          </div>
          <h1>
            One drop. <span>One link.</span>
          </h1>
          <p>Turn GitHub repos, archives, documents, and images into shareable links.</p>
        </div>
        <FlightArt />
      </section>

      <div className="studio-grid">
        <div className="upload-stack relative">
          <ShineBorder
            borderWidth={1.5}
            duration={14}
            shineColor={['#3465ee', '#86a9fc', '#8b68c7']}
            className="z-10"
          />
          <UploadDropzonePanel limits={limits} onUploadSuccess={onUploadSuccess} />
          <div className="upload-footnote">
            <span>
              <ShieldCheck size={14} />
              Unlisted by default
            </span>
            <button type="button" onClick={() => onOpenDialog('limits')}>
              <span>Upload limits</span>
              <ArrowUpRight size={12} />
            </button>
          </div>
        </div>

        <aside className="tool-column">
          <section className="toolkit panel">
            <div className="toolkit-heading">
              <span className="tiny-grid">
                <Grid2X2 size={17} />
              </span>
              <h2>Sharing toolkit</h2>
              <span className="tool-count">1 tool</span>
            </div>

            <div className="tool-list">
              <button
                type="button"
                className="tool-row"
                onClick={() => onOpenDialog('image')}
              >
                <span className="tool-icon violet">
                  <ImageIcon size={22} strokeWidth={1.75} />
                </span>
                <span className="tool-copy">
                  <strong>Image share</strong>
                  <span>Share your images in a clean gallery.</span>
                </span>
                <ChevronRight size={16} className="tool-arrow" />
              </button>

              <button
                type="button"
                className="tool-row"
                onClick={() => onOpenDialog('limits')}
              >
                <span className="tool-icon mint">
                  <ShieldCheck size={22} strokeWidth={1.75} />
                </span>
                <span className="tool-copy">
                  <strong>Upload limits</strong>
                  <span>Archive size budgets, formats, and expiry windows.</span>
                </span>
                <ChevronRight size={16} className="tool-arrow" />
              </button>
            </div>

            <div className="toolkit-qr-note">
              <QrCode size={16} />
              <span>
                Every ZIP, PDF, and image upload includes a built-in scannable QR code &amp; share
                card.
              </span>
            </div>
          </section>

          <button
            type="button"
            className="privacy-card"
            onClick={() => onOpenDialog('privacy')}
          >
            <div className="privacy-copy">
              <span className="privacy-label">
                <i />
                PRIVACY FIRST
              </span>
              <strong>Private by design.</strong>
              <span>
                Unlisted links. Automatic expiration.
                <br />
                Your files stay in your control.
              </span>
            </div>
            <LockArt />
            <ArrowUpRight className="privacy-arrow" size={15} />
          </button>
        </aside>
      </div>
    </div>
  );
};
