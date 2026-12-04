import LoadingState from './LoadingState.tsx';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileWarning,
  FolderTree,
  GitCompare,
  Grid2X2,
  KeyRound,
  Lock,
  PanelLeftOpen,
  Pencil,
  QrCode,
  Redo2,
  RotateCcw,
  Save,
  Share2,
  ShieldCheck,
  Undo2,
  WrapText,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  ExpiryOption,
  ExtendExpiryResponse,
  FileConflictPayload,
  FileOriginalPayload,
  FilePreviewPayload,
  PublicShareMetadata,
  SaveFileResponse,
  ShareFileEntry,
} from '../shared/types.ts';
import { formatBytes } from '../shared/zipSecurity.ts';
import { getExtendableExpiryOptions, getExpiryLabel } from '../shared/expiryTimer.ts';
import { isPdfFilename } from '../shared/pdfUtils.ts';
import { detectLanguageFromPath } from '../shared/language.ts';
import {
  clampSidebarWidth,
  formatUtcDate,
  SIDEBAR_WIDTH_DEFAULT,
  SIDEBAR_WIDTH_MAX,
  SIDEBAR_WIDTH_MIN,
  SIDEBAR_WIDTH_WIDE,
} from '../utils/fileTree.ts';
import { detectShareKind, SAFE_RASTER_IMAGE_EXT } from '../utils/qrShare.ts';
import { FileTree } from './FileTree.tsx';
import { CodeEditor, type CodeEditorHandle } from './CodeEditor.tsx';
import { DiffViewer } from './DiffViewer.tsx';
import { ModalDialog } from './ConfirmModal.tsx';
import { PdfReader } from './PdfReader.tsx';
import { ExpiryTimer } from './ExpiryTimer.tsx';
import { QrShareModal } from './QrShareModal.tsx';
import { MarkdownPreview } from './MarkdownPreview.tsx';
import { JsonTreeView } from './JsonTreeView.tsx';

interface ShareViewProps {
  shareId: string;
  initialEditToken?: string;
  effectiveTheme: 'light' | 'dark';
  maxTextPreviewBytes?: number;
  storageDriver?: 'local' | 'gcs';
  onNavigateHome: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
}

type SelectedView =
  | { kind: 'context' }
  | { kind: 'manifest' }
  | { kind: 'file'; fileId: string };

type FilePaneMode = 'preview' | 'source' | 'edit' | 'diff';
type DiffTarget = 'draft-vs-saved' | 'saved-vs-original' | 'draft-vs-conflict';

type PendingAction =
  | { type: 'selectContext' }
  | { type: 'selectManifest' }
  | { type: 'selectFile'; file: ShareFileEntry }
  | { type: 'openGallery' }
  | { type: 'downloadZip' }
  | { type: 'downloadFile'; file: ShareFileEntry };

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function triggerUrlDownload(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const ShareView: React.FC<ShareViewProps> = ({
  shareId,
  initialEditToken = '',
  effectiveTheme,
  maxTextPreviewBytes = 512 * 1024,
  storageDriver,
  onNavigateHome,
  onDirtyChange,
}) => {
  const [share, setShare] = useState<PublicShareMetadata | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);

  const handleShareExpired = useCallback(() => {
    setLoadError({
      status: 410,
      message: 'This share link has expired and its files were deleted.',
    });
  }, []);

  // Edit authorization state (held in memory / URL hash, never localStorage)
  const [editToken, setEditToken] = useState<string>(initialEditToken);
  const [canEdit, setCanEdit] = useState<boolean>(false);
  const [editAuthError, setEditAuthError] = useState<string | null>(null);
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockChecking, setUnlockChecking] = useState(false);

  const [selectedView, setSelectedView] = useState<SelectedView>({ kind: 'context' });
  const [contextMd, setContextMd] = useState<string | null>(null);
  const [manifestJson, setManifestJson] = useState<string | null>(null);
  const [contextViewMode, setContextViewMode] = useState<'preview' | 'source'>('preview');
  const [manifestViewMode, setManifestViewMode] = useState<'preview' | 'source'>('preview');

  // Extend share expiry state
  const [extendModalOpen, setExtendModalOpen] = useState(false);
  const [extendTargetOption, setExtendTargetOption] = useState<ExpiryOption>('7d');
  const [extendTokenInput, setExtendTokenInput] = useState('');
  const [extendBusy, setExtendBusy] = useState(false);
  const [extendError, setExtendError] = useState<string | null>(null);
  const [extendSuccessBanner, setExtendSuccessBanner] = useState<string | null>(null);

  // File preview & editing state
  const [fileState, setFileState] = useState<{
    fileId: string;
    savedContent: string | null;
    draftContent: string | null;
    originalContent: string | null;
    sha256: string;
    version: number;
    loading: boolean;
    error: string | null;
  }>({
    fileId: '',
    savedContent: null,
    draftContent: null,
    originalContent: null,
    sha256: '',
    version: 1,
    loading: false,
    error: null,
  });

  const [paneMode, setPaneMode] = useState<FilePaneMode>('preview');
  const [diffTarget, setDiffTarget] = useState<DiffTarget>('draft-vs-saved');
  const [wordWrap, setWordWrap] = useState<boolean>(false);
  const [docResetGen, setDocResetGen] = useState<number>(0);
  const [historyState, setHistoryState] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });

  // Save & restore state
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflictState, setConflictState] = useState<FileConflictPayload | null>(null);
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [restoreLoading, setRestoreLoading] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [galleryView, setGalleryView] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [sharingImage, setSharingImage] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ziplink-sidebar-collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('ziplink-sidebar-width');
      return raw ? clampSidebarWidth(Number.parseInt(raw, 10)) : SIDEBAR_WIDTH_DEFAULT;
    } catch {
      return SIDEBAR_WIDTH_DEFAULT;
    }
  });
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);

  const previewSectionRef = useRef<HTMLElement>(null);
  const editorRef = useRef<CodeEditorHandle>(null);

  useEffect(() => {
    try {
      localStorage.setItem('ziplink-sidebar-collapsed', sidebarCollapsed ? '1' : '0');
    } catch {
      // Ignore storage failures
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    try {
      localStorage.setItem('ziplink-sidebar-width', String(sidebarWidth));
    } catch {
      // Ignore storage failures
    }
  }, [sidebarWidth]);

  const handleWidenToggle = useCallback(() => {
    setSidebarWidth((prev) =>
      prev < 400 ? SIDEBAR_WIDTH_WIDE : SIDEBAR_WIDTH_DEFAULT,
    );
  }, []);

  const handleSplitterPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.focus();
      const startX = e.clientX;
      const startWidth = sidebarWidth;
      setIsResizingSidebar(true);

      const handleMove = (moveEvent: PointerEvent) => {
        const delta = moveEvent.clientX - startX;
        setSidebarWidth(clampSidebarWidth(startWidth + delta));
      };

      const handleUp = () => {
        setIsResizingSidebar(false);
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
      };

      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
    },
    [sidebarWidth],
  );

  const handleSplitterKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSidebarWidth((w) => clampSidebarWidth(w - 24));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSidebarWidth((w) => clampSidebarWidth(w + 24));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setSidebarWidth(SIDEBAR_WIDTH_MIN);
      } else if (e.key === 'End') {
        e.preventDefault();
        setSidebarWidth(SIDEBAR_WIDTH_MAX);
      }
    },
    [],
  );

  const activeFile =
    selectedView.kind === 'file'
      ? share?.files.find((f) => f.id === selectedView.fileId) ?? null
      : null;

  const isDirty = useMemo(() => {
    if (selectedView.kind !== 'file') return false;
    if (fileState.fileId !== selectedView.fileId) return false;
    if (fileState.savedContent === null || fileState.draftContent === null) return false;
    return fileState.draftContent !== fileState.savedContent;
  }, [selectedView, fileState]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  // Warn browser tab close/refresh when unsaved edits exist
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const scrollPreviewOnMobile = () => {
    if (window.innerWidth < 1024) {
      previewSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Verify edit token against server
  const verifyEditToken = useCallback(
    async (candidateToken: string): Promise<boolean> => {
      if (!candidateToken.trim()) {
        setCanEdit(false);
        return false;
      }
      try {
        const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}/edit-auth`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${candidateToken.trim()}`,
          },
        });
        if (res.ok) {
          setEditToken(candidateToken.trim());
          setCanEdit(true);
          setEditAuthError(null);
          return true;
        }
        const errBody = await res.json().catch(() => null);
        setCanEdit(false);
        setEditAuthError(errBody?.error || 'Invalid owner edit token.');
        return false;
      } catch {
        setCanEdit(false);
        setEditAuthError('Could not verify edit token.');
        return false;
      }
    },
    [shareId],
  );

  // Sync initialEditToken changes from URL hash
  useEffect(() => {
    if (initialEditToken) {
      setEditToken(initialEditToken);
      void verifyEditToken(initialEditToken);
    } else {
      setEditToken('');
      setCanEdit(false);
      setEditAuthError(null);
    }
  }, [initialEditToken, verifyEditToken]);

  // Initial share metadata + context.md load
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setShare(null);
    setContextMd(null);
    setManifestJson(null);
    setSelectedView({ kind: 'context' });
    setPaneMode('preview');
    setSaveStatus('idle');
    setSaveError(null);
    setConflictState(null);

    const fetchShare = async () => {
      try {
        const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}`);
        if (!res.ok) {
          const errBody = await res.json().catch(() => null);
          if (!cancelled) {
            setLoadError({
              status: res.status,
              message:
                errBody?.error ||
                (res.status === 410
                  ? 'This share link has expired and its files were deleted.'
                  : 'This share link does not exist, was deleted, or has expired.'),
            });
          }
          return;
        }
        const data = (await res.json()) as PublicShareMetadata;
        if (!cancelled) {
          setShare(data);
          setLightboxIndex(null);
          const allRasterImages =
            data.files.length > 0 &&
            data.files.every((f) => SAFE_RASTER_IMAGE_EXT.test(f.relativePath));
          setGalleryView(allRasterImages);
          if (data.files.length === 1 && isPdfFilename(data.files[0].relativePath)) {
            setSelectedView({ kind: 'file', fileId: data.files[0].id });
          }
        }

        const ctxRes = await fetch(`/api/shares/${encodeURIComponent(shareId)}/context.md`);
        if (ctxRes.ok) {
          const ctxText = await ctxRes.text();
          if (!cancelled) setContextMd(ctxText);
        }
      } catch {
        if (!cancelled) {
          setLoadError({ status: 500, message: 'Failed to load share metadata.' });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void fetchShare();
    return () => {
      cancelled = true;
    };
  }, [shareId]);

  const loadContextMd = async (forceRefresh = false) => {
    if (!forceRefresh && contextMd !== null) return;
    try {
      const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}/context.md`);
      if (res.ok) {
        setContextMd(await res.text());
      }
    } catch {
      // handled gracefully
    }
  };

  const loadManifestJson = async (forceRefresh = false) => {
    if (!forceRefresh && manifestJson !== null) return;
    try {
      const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}/manifest.json`);
      if (res.ok) {
        setManifestJson(await res.text());
      }
    } catch {
      // handled gracefully
    }
  };

  const executeSelectContext = () => {
    setSelectedView({ kind: 'context' });
    setPaneMode('preview');
    setConflictState(null);
    setSaveError(null);
    scrollPreviewOnMobile();
    void loadContextMd();
  };

  const executeSelectManifest = () => {
    setSelectedView({ kind: 'manifest' });
    setPaneMode('preview');
    setConflictState(null);
    setSaveError(null);
    scrollPreviewOnMobile();
    void loadManifestJson();
  };

  const executeSelectFile = async (file: ShareFileEntry) => {
    setSelectedView({ kind: 'file', fileId: file.id });
    setPaneMode('preview');
    setSaveStatus('idle');
    setSaveError(null);
    setConflictState(null);
    scrollPreviewOnMobile();

    if (!file.isText) {
      setFileState({
        fileId: file.id,
        savedContent: null,
        draftContent: null,
        originalContent: null,
        sha256: file.sha256,
        version: file.version,
        loading: false,
        error: null,
      });
      return;
    }

    setFileState({
      fileId: file.id,
      savedContent: null,
      draftContent: null,
      originalContent: null,
      sha256: file.sha256,
      version: file.version,
      loading: true,
      error: null,
    });

    try {
      const res = await fetch(
        `/api/shares/${encodeURIComponent(shareId)}/files/${encodeURIComponent(file.id)}/preview`,
      );
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        setFileState((prev) => ({
          ...prev,
          loading: false,
          error: errBody?.error || 'Preview unavailable for this file.',
        }));
        return;
      }
      const data = (await res.json()) as FilePreviewPayload;
      setFileState({
        fileId: file.id,
        savedContent: data.content,
        draftContent: data.content,
        originalContent: data.isEdited ? null : data.content,
        sha256: data.sha256,
        version: data.version,
        loading: false,
        error: null,
      });
      setDocResetGen((g) => g + 1);
    } catch {
      setFileState((prev) => ({
        ...prev,
        loading: false,
        error: 'Failed to load file preview.',
      }));
    }
  };

  const ensureOriginalLoaded = async (fileId: string): Promise<string | null> => {
    if (fileState.fileId === fileId && fileState.originalContent !== null) {
      return fileState.originalContent;
    }
    try {
      const res = await fetch(
        `/api/shares/${encodeURIComponent(shareId)}/files/${encodeURIComponent(fileId)}/original`,
      );
      if (!res.ok) return null;
      const data = (await res.json()) as FileOriginalPayload;
      setFileState((prev) =>
        prev.fileId === fileId ? { ...prev, originalContent: data.content } : prev,
      );
      return data.content;
    } catch {
      return null;
    }
  };

  const handleSaveCurrentFile = useCallback(
    async (overrideExpected?: { sha256: string; version: number }): Promise<boolean> => {
      if (!canEdit || !activeFile || !activeFile.isText) return false;
      if (fileState.fileId !== activeFile.id || fileState.draftContent === null) return false;

      setSaveStatus('saving');
      setSaveError(null);

      const expectedSha256 = overrideExpected?.sha256 ?? fileState.sha256;
      const expectedVersion = overrideExpected?.version ?? fileState.version;

      try {
        const res = await fetch(
          `/api/shares/${encodeURIComponent(shareId)}/files/${encodeURIComponent(activeFile.id)}`,
          {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${editToken}`,
            },
            body: JSON.stringify({
              content: fileState.draftContent,
              expectedSha256,
              expectedVersion,
            }),
          },
        );

        if (res.status === 409) {
          const conflict = (await res.json()) as FileConflictPayload;
          setConflictState(conflict);
          setSaveStatus('error');
          setSaveError(conflict.error);
          return false;
        }

        const data = await res.json().catch(() => null);
        if (!res.ok || !data) {
          throw new Error(data?.error || `Save failed (${res.status}).`);
        }

        const saved = data as SaveFileResponse;
        setShare(saved.share);
        setConflictState(null);
        setFileState((prev) => ({
          ...prev,
          savedContent: saved.content,
          draftContent: saved.content,
          sha256: saved.file.sha256,
          version: saved.file.version,
        }));
        setSaveStatus('saved');
        setSaveError(null);

        // Keep generated outputs up to date
        setContextMd(null);
        setManifestJson(null);
        void loadContextMd(true);
        void loadManifestJson(true);

        return true;
      } catch (err) {
        setSaveStatus('error');
        setSaveError(err instanceof Error ? err.message : 'Failed to save changes.');
        return false;
      }
    },
    [canEdit, activeFile, fileState, shareId, editToken],
  );

  const handleDiscardChanges = () => {
    if (fileState.savedContent === null) return;
    setFileState((prev) => ({
      ...prev,
      draftContent: prev.savedContent,
    }));
    setDocResetGen((g) => g + 1);
    setConflictState(null);
    setSaveError(null);
    setSaveStatus('idle');
    if (paneMode === 'diff' && diffTarget === 'draft-vs-saved') {
      setPaneMode('preview');
    }
  };

  const handleOpenRestoreConfirm = async () => {
    if (!activeFile) return;
    await ensureOriginalLoaded(activeFile.id);
    setRestoreModalOpen(true);
  };

  const handleConfirmRestoreOriginal = async () => {
    if (!canEdit || !activeFile || restoreLoading) return;
    setRestoreLoading(true);
    setSaveError(null);

    try {
      const res = await fetch(
        `/api/shares/${encodeURIComponent(shareId)}/files/${encodeURIComponent(activeFile.id)}/restore`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${editToken}`,
          },
          body: JSON.stringify({
            expectedSha256: fileState.sha256,
            expectedVersion: fileState.version,
          }),
        },
      );

      if (res.status === 409) {
        const conflict = (await res.json()) as FileConflictPayload;
        setConflictState(conflict);
        setRestoreModalOpen(false);
        setSaveStatus('error');
        setSaveError(conflict.error);
        return;
      }

      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        throw new Error(data?.error || `Restore failed (${res.status}).`);
      }

      const restored = data as SaveFileResponse;
      setShare(restored.share);
      setConflictState(null);
      setRestoreModalOpen(false);
      setFileState((prev) => ({
        ...prev,
        savedContent: restored.content,
        draftContent: restored.content,
        originalContent: restored.content,
        sha256: restored.file.sha256,
        version: restored.file.version,
      }));
      setDocResetGen((g) => g + 1);
      setSaveStatus('saved');
      setPaneMode('preview');

      setContextMd(null);
      setManifestJson(null);
      void loadContextMd(true);
      void loadManifestJson(true);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to restore original file.');
      setRestoreModalOpen(false);
    } finally {
      setRestoreLoading(false);
    }
  };

  const runPendingAction = (action: PendingAction) => {
    switch (action.type) {
      case 'selectContext':
        executeSelectContext();
        break;
      case 'selectManifest':
        executeSelectManifest();
        break;
      case 'selectFile':
        void executeSelectFile(action.file);
        break;
      case 'openGallery':
        setGalleryView(true);
        break;
      case 'downloadZip':
        triggerUrlDownload(`/s/${encodeURIComponent(shareId)}/download.zip`);
        break;
      case 'downloadFile':
        triggerUrlDownload(
          `/s/${encodeURIComponent(shareId)}/files/${encodeURIComponent(action.file.id)}`,
        );
        break;
    }
  };

  const guardedAction = (action: PendingAction) => {
    if (isDirty) {
      setPendingAction(action);
      return;
    }
    runPendingAction(action);
  };

  const handleOpenDiffMode = async () => {
    if (!activeFile) return;
    if (isDirty) {
      setDiffTarget('draft-vs-saved');
    } else {
      await ensureOriginalLoaded(activeFile.id);
      setDiffTarget('saved-vs-original');
    }
    setPaneMode('diff');
  };

  const handleSwitchDiffTarget = async (next: DiffTarget) => {
    if (next === 'saved-vs-original' && activeFile) {
      await ensureOriginalLoaded(activeFile.id);
    }
    setDiffTarget(next);
  };

  const triggerCopy = async (id: string, text: string) => {
    const ok = await copyText(text);
    if (ok) {
      setCopiedId(id);
      setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 2000);
    }
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockInput.trim() || unlockChecking) return;
    setUnlockChecking(true);
    const ok = await verifyEditToken(unlockInput.trim());
    setUnlockChecking(false);
    if (ok) {
      window.history.replaceState(
        null,
        '',
        `/s/${encodeURIComponent(shareId)}#edit=${encodeURIComponent(unlockInput.trim())}`,
      );
      setUnlockModalOpen(false);
      setUnlockInput('');
    }
  };

  const handleOpenExtendModal = () => {
    const options = getExtendableExpiryOptions(share?.expiryOption);
    if (options.length === 0) return;
    setExtendTargetOption(options[0]);
    setExtendError(null);
    setExtendTokenInput('');
    setExtendModalOpen(true);
  };

  const handleExtendExpirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (extendBusy || !share) return;
    const tokenToUse = canEdit && editToken ? editToken : extendTokenInput.trim();
    if (!tokenToUse) {
      setExtendError('Please enter your private owner token.');
      return;
    }

    setExtendBusy(true);
    setExtendError(null);
    try {
      const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}/expiry`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenToUse}`,
        },
        body: JSON.stringify({ expiry: extendTargetOption }),
      });

      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.share) {
        throw new Error(body?.error || `Failed to extend expiry (${res.status}).`);
      }

      const updated = (body as ExtendExpiryResponse).share;
      setShare(updated);
      if (!canEdit) {
        setEditToken(tokenToUse);
        setCanEdit(true);
        setEditAuthError(null);
        window.history.replaceState(
          null,
          '',
          `/s/${encodeURIComponent(shareId)}#edit=${encodeURIComponent(tokenToUse)}`,
        );
      }
      setContextMd(null);
      setManifestJson(null);
      void loadContextMd(true);
      void loadManifestJson(true);

      setExtendModalOpen(false);
      setExtendTokenInput('');
      setExtendSuccessBanner(`Extended to ${getExpiryLabel(updated.expiryOption)}`);
    } catch (err) {
      setExtendError(err instanceof Error ? err.message : 'Could not extend share expiry.');
    } finally {
      setExtendBusy(false);
    }
  };

  const shareImages = useMemo(
    () => (share ? share.files.filter((f) => SAFE_RASTER_IMAGE_EXT.test(f.relativePath)) : []),
    [share],
  );

  useEffect(() => {
    if (lightboxIndex === null || shareImages.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setLightboxIndex((curr) =>
          curr === null ? null : (curr + 1) % shareImages.length,
        );
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((curr) =>
          curr === null ? null : (curr - 1 + shareImages.length) % shareImages.length,
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, shareImages.length]);

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading shared archive">
        <div className="flex h-20 items-center rounded-[16px] border border-[var(--line)] bg-[var(--surface)] px-6">
          <LoadingState label="Loading shared archive" />
        </div>
        <div className="flex min-h-[520px] flex-col overflow-hidden rounded-[20px] border border-[var(--line)] bg-[var(--surface)] lg:flex-row">
          <div className="h-56 animate-pulse border-b border-[var(--line)] bg-[var(--soft)] lg:h-auto lg:w-[300px] lg:border-b-0 lg:border-r" />
          <div className="flex-1 animate-pulse bg-[var(--surface)]" />
        </div>
      </div>
    );
  }

  if (loadError || !share) {
    const fallbackMessage =
      loadError?.status === 410
        ? 'This share link has expired and its files were deleted.'
        : loadError?.status === 404 && storageDriver === 'local'
          ? 'This share link does not exist, was deleted, or its temporary local server storage was reset after a container restart.'
          : loadError?.message || 'This share link could not be found.';

    return (
      <div className="mx-auto max-w-[540px] py-12 animate-ziplink-rise">
        <section className="rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-8 sm:p-10 text-center space-y-4 shadow-[var(--shadow)]">
          <span
            aria-hidden="true"
            className="mx-auto grid h-12 w-12 place-items-center rounded-[15px] bg-[var(--danger-soft)] text-[var(--danger)]"
          >
            <FileWarning className="h-6 w-6" />
          </span>
          <p className="font-mono text-[10px] font-medium tracking-[0.11em] text-[var(--danger)]">
            Share unavailable
          </p>
          <h1 className="text-[26px] font-semibold tracking-[-0.05em] text-[var(--ink)]">
            {loadError?.status === 410 ? 'This link has expired.' : 'This link is no longer available.'}
          </h1>
          <p className="mx-auto max-w-[420px] text-[13px] leading-relaxed text-[var(--muted)]">
            {loadError?.status === 404 && storageDriver === 'local'
              ? fallbackMessage
              : loadError?.message || fallbackMessage}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onNavigateHome}
              className="inline-flex min-h-[42px] items-center justify-center rounded-[11px] bg-[var(--green)] px-5 text-xs font-semibold text-[var(--page)] transition-colors hover:bg-[var(--green-hover)] focus-visible:outline-2 focus-visible:outline-[var(--green)]"
            >
              Create a new share
            </button>
          </div>
        </section>
      </div>
    );
  }

  const publicShareUrl = `${window.location.origin}/s/${encodeURIComponent(share.shareId)}`;
  const activeLanguage = activeFile ? detectLanguageFromPath(activeFile.relativePath) : null;
  const activeIsPdf = activeFile ? isPdfFilename(activeFile.relativePath) : false;
  const isMarkdownFile = activeLanguage?.id === 'markdown';
  const isJsonFile = activeLanguage?.id === 'json';
  const hasRichPreview = isMarkdownFile || isJsonFile;
  const isShowingCodeEditor = hasRichPreview
    ? paneMode === 'source' || paneMode === 'edit'
    : paneMode !== 'diff';
  const extendableOptions = getExtendableExpiryOptions(share.expiryOption);
  const isOverPreviewLimit = activeFile ? activeFile.sizeBytes > maxTextPreviewBytes : false;
  const canEditActiveFile = Boolean(
    canEdit && activeFile && activeFile.isText && !isOverPreviewLimit && !fileState.error,
  );
  const editedCount = share.files.filter((f) => f.isEdited).length;
  const isSinglePdfShare =
    share.files.length === 1 && isPdfFilename(share.files[0].relativePath);
  const isImageOnlyShare = shareImages.length > 0 && shareImages.length === share.files.length;
  const shareKind = detectShareKind(share.archiveName, share.files);

  const imagePreviewUrl = (fileId: string) =>
    `/api/shares/${encodeURIComponent(share.shareId)}/files/${encodeURIComponent(fileId)}/image`;

  const handleWebShareImage = async () => {
    if (lightboxIndex === null || !shareImages[lightboxIndex] || sharingImage) return;
    const imgEntry = shareImages[lightboxIndex];
    setSharingImage(true);
    try {
      const dlUrl = `/s/${encodeURIComponent(share.shareId)}/files/${encodeURIComponent(imgEntry.id)}`;
      if (!navigator.canShare) {
        triggerUrlDownload(dlUrl);
        return;
      }
      const response = await fetch(imagePreviewUrl(imgEntry.id));
      if (!response.ok) throw new Error('Image fetch failed');
      const blob = await response.blob();
      const fileObj = new File(
        [blob],
        imgEntry.relativePath.split('/').pop() || 'image.png',
        { type: blob.type },
      );
      if (navigator.canShare({ files: [fileObj] })) {
        await navigator.share({ title: share.archiveName, files: [fileObj] });
      } else {
        await triggerCopy('shareLink', publicShareUrl);
      }
    } catch {
      // User canceled native share or browser blocked Web Share API
    } finally {
      setSharingImage(false);
    }
  };

  return (
    <div className="space-y-7 animate-ziplink-rise">
      {/* Clean editorial share header directly on the page canvas */}
      <div className="space-y-4">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="space-y-1.5 min-w-0">
            <p className="font-mono text-[11px] font-medium tracking-[0.11em] text-[var(--green)]">
              {canEdit ? 'Owner workspace' : isImageOnlyShare ? 'Image collection' : 'Unlisted share'}
            </p>
            <h1
              className="text-[clamp(28px,3.8vw,42px)] font-semibold tracking-[-0.055em] leading-[1.1] text-[var(--ink)] break-all"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {share.archiveName}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] tabular-nums text-[var(--muted)]">
              <span>
                {share.totalFiles} {share.totalFiles === 1 ? 'file' : 'files'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(share.totalExtractedBytes)}</span>
              {!isSinglePdfShare && !isImageOnlyShare && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{share.contextIncludedCount} in context.md</span>
                </>
              )}
              {editedCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[var(--green)]">
                    {editedCount} edited
                  </span>
                </>
              )}
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span className="inline-flex items-center gap-1 font-sans font-semibold text-[var(--ink)]">
                {canEdit ? (
                  <>
                    <Pencil className="h-3 w-3 text-[var(--green)]" aria-hidden="true" />
                    Owner edit mode
                  </>
                ) : (
                  <>
                    <Lock className="h-3 w-3 text-[var(--muted)]" aria-hidden="true" />
                    Read-only share
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!canEdit && !isSinglePdfShare && !isImageOnlyShare && (
              <button
                type="button"
                onClick={() => {
                  setEditAuthError(null);
                  setUnlockModalOpen(true);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--line-strong)] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--green)]"
              >
                <KeyRound className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                <span>Unlock editing</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-[var(--blue-border)] bg-[var(--tint)] px-3.5 text-xs font-semibold text-[var(--blue-text)] transition-colors hover:border-[var(--blue)] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--green)]"
            >
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              <span>QR code</span>
            </button>
            <button
              type="button"
              onClick={() => void triggerCopy('shareLink', publicShareUrl)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--line-strong)] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--green)]"
            >
              {copiedId === 'shareLink' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
                  <span>Link copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                  <span>Copy share URL</span>
                </>
              )}
            </button>
            {!isImageOnlyShare && (
              <a
                href={`/s/${encodeURIComponent(share.shareId)}/context.md?download=1`}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--line-strong)] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--green)]"
              >
                <Download className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                <span>Download context.md</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => guardedAction({ type: 'downloadZip' })}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--green)] px-4 text-xs font-semibold text-[var(--page)] transition-colors hover:bg-[var(--green-hover)] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--green)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {editedCount > 0
                  ? 'Download edited ZIP'
                  : isImageOnlyShare
                    ? 'Download all ZIP'
                    : 'Download ZIP'}
              </span>
            </button>
          </div>
        </div>

        <ExpiryTimer
          variant="compact"
          expiresAt={share.expiresAt}
          expiresAtMs={share.expiresAtMs}
          createdAt={share.createdAt}
          expiryOption={share.expiryOption}
          serverNowMs={share.serverNowMs}
          onExpired={handleShareExpired}
          actionSlot={
            <div className="flex flex-wrap items-center gap-2">
              {extendSuccessBanner && (
                <span className="inline-flex items-center gap-1 rounded-[7px] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--green)]">
                  <Check className="h-3 w-3" aria-hidden="true" />
                  <span>{extendSuccessBanner}</span>
                </span>
              )}
              {extendableOptions.length > 0 && (
                <button
                  type="button"
                  data-testid="extend-expiry-button"
                  onClick={handleOpenExtendModal}
                  className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)] transition-colors hover:border-[var(--green)] hover:text-[var(--green)] focus-visible:outline-2 focus-visible:outline-[var(--green)]"
                >
                  <CalendarPlus className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
                  <span>Extend expiry</span>
                </button>
              )}
            </div>
          }
        />

        <AnimatePresence initial={false}>
          {editAuthError && !canEdit && (
            <motion.div
              key="edit-auth-error"
              role="alert"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="rounded-[11px] border border-[color-mix(in_srgb,var(--amber)_35%,var(--line))] bg-[var(--amber-soft)] px-4 py-2.5 text-xs text-[var(--ink)]"
            >
              {editAuthError} Opened in read-only mode.
            </motion.div>
          )}

          {share.sensitiveWarnings.length > 0 && (
            <motion.div
              key="sensitive-warning"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className="flex items-start gap-2.5 rounded-[11px] border border-[color-mix(in_srgb,var(--amber)_35%,var(--line))] bg-[var(--amber-soft)] px-4 py-2.5 text-xs text-[var(--ink)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--amber)]" aria-hidden="true" />
              <div>
                <span className="font-semibold">
                  Sensitive filename notice ({share.sensitiveWarnings.length}):
                </span>{' '}
                This archive contains filenames that often hold secrets (such as{' '}
                <code className="font-mono">{share.sensitiveWarnings[0].relativePath}</code>).
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* View switcher when archive/collection contains safe raster images */}
      {shareImages.length > 0 && (
        <div className="gallery-tabs">
          <button
            type="button"
            className={galleryView ? 'active' : undefined}
            onClick={() => guardedAction({ type: 'openGallery' })}
          >
            <Grid2X2 size={14} />
            <span>Image gallery ({shareImages.length})</span>
          </button>
          <button
            type="button"
            className={!galleryView ? 'active' : undefined}
            onClick={() => setGalleryView(false)}
          >
            <FolderTree size={14} />
            <span>File explorer</span>
          </button>
        </div>
      )}

      {galleryView && shareImages.length > 0 ? (
        <div className="gallery-grid">
          {shareImages.map((imgEntry, idx) => (
            <article className="gallery-card" key={imgEntry.id}>
              <button
                type="button"
                onClick={() => setLightboxIndex(idx)}
                aria-label={`View ${imgEntry.relativePath}`}
              >
                <img
                  src={imagePreviewUrl(imgEntry.id)}
                  alt={imgEntry.relativePath}
                  loading={idx > 2 ? 'lazy' : 'eager'}
                />
              </button>
              <div>
                <div className="min-w-0">
                  <h3>{imgEntry.relativePath}</h3>
                  <span className="image-size">{formatBytes(imgEntry.sizeBytes)}</span>
                </div>
                <a
                  href={`/s/${encodeURIComponent(share.shareId)}/files/${encodeURIComponent(imgEntry.id)}`}
                  download
                  aria-label={`Download ${imgEntry.relativePath}`}
                >
                  <Download size={16} />
                </a>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div
          data-testid="share-workspace-layout"
          data-sidebar-collapsed={sidebarCollapsed ? 'true' : 'false'}
          data-sidebar-width={sidebarWidth}
          className="flex min-h-[580px] flex-col overflow-hidden rounded-[20px] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow)] lg:flex-row lg:items-stretch"
        >
        <AnimatePresence initial={false}>
          {!sidebarCollapsed && (
            <motion.div
              key="share-sidebar-wrapper"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col lg:flex-row lg:items-stretch lg:shrink-0"
            >
              <div
                data-testid="share-sidebar-container"
                style={{ '--sidebar-w': `${sidebarWidth}px` } as React.CSSProperties}
                className="w-full border-b border-[var(--line)] lg:w-[var(--sidebar-w)] lg:shrink-0 lg:border-b-0"
              >
                <FileTree
                  files={share.files}
                  selectedView={selectedView}
                  dirtyFileId={isDirty && activeFile ? activeFile.id : null}
                  sidebarWidth={sidebarWidth}
                  onWidenToggle={handleWidenToggle}
                  onCollapseSidebar={() => setSidebarCollapsed(true)}
                  onSelectContext={() => guardedAction({ type: 'selectContext' })}
                  onSelectManifest={() => guardedAction({ type: 'selectManifest' })}
                  onSelectFile={(f) => guardedAction({ type: 'selectFile', file: f })}
                  onDownloadFile={(f) => guardedAction({ type: 'downloadFile', file: f })}
                />
              </div>

              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize files sidebar"
                aria-valuemin={SIDEBAR_WIDTH_MIN}
                aria-valuemax={SIDEBAR_WIDTH_MAX}
                aria-valuenow={sidebarWidth}
                tabIndex={0}
                title="Drag or use Left/Right arrow keys to resize files panel"
                onPointerDown={handleSplitterPointerDown}
                onKeyDown={handleSplitterKeyDown}
                onDoubleClick={handleWidenToggle}
                className="hidden lg:flex w-2.5 -mx-1 z-10 shrink-0 self-stretch cursor-col-resize items-center justify-center group focus-visible:outline-none"
              >
                <span
                  className={`h-full min-h-[280px] transition-colors ${
                    isResizingSidebar
                      ? 'w-[2px] bg-[var(--green)]'
                      : 'w-px bg-[var(--line)] group-hover:w-[2px] group-hover:bg-[var(--green)] group-focus-visible:w-[2px] group-focus-visible:bg-[var(--green)]'
                  }`}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <section
          ref={previewSectionRef}
          aria-label="Code viewer and editor"
          className="min-w-0 flex-1 flex flex-col bg-[var(--surface)]"
        >
          {selectedView.kind === 'context' && (
            <motion.div
              key="pane-context"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-1 flex-col"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  {sidebarCollapsed && (
                    <button
                      type="button"
                      onClick={() => setSidebarCollapsed(false)}
                      className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--green)]"
                    >
                      <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Show files ({share.files.length})</span>
                    </button>
                  )}
                  <div className="min-w-0">
                    <h2 className="font-mono text-sm font-semibold text-[var(--ink)]">
                      context.md
                    </h2>
                    <p className="text-xs text-[var(--muted)]">
                      Generated output (read-only) · Rebuilt automatically when saved files change
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="tablist"
                    aria-label="context.md view mode"
                    className="inline-flex items-center rounded-[10px] border border-[var(--line)] bg-[var(--soft)] p-0.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={contextViewMode === 'preview'}
                      onClick={() => setContextViewMode('preview')}
                      className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                        contextViewMode === 'preview'
                          ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                          : 'text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={contextViewMode === 'source'}
                      onClick={() => setContextViewMode('source')}
                      className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                        contextViewMode === 'source'
                          ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                          : 'text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Source</span>
                    </button>
                  </div>
                  {contextViewMode === 'source' && (
                    <button
                      type="button"
                      aria-pressed={wordWrap}
                      onClick={() => setWordWrap((w) => !w)}
                      className={`inline-flex items-center gap-1.5 rounded-[9px] border px-3 py-1.5 text-xs font-medium transition-colors ${
                        wordWrap
                          ? 'border-[var(--green)] bg-[var(--green-soft)] text-[var(--green)]'
                          : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--line-strong)]'
                      }`}
                    >
                      <WrapText className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{wordWrap ? 'Wrapped' : 'Wrap lines'}</span>
                    </button>
                  )}
                  {contextMd !== null && (
                    <button
                      type="button"
                      onClick={() => void triggerCopy('contextMd', contextMd)}
                      className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
                    >
                      {copiedId === 'contextMd' ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  )}
                  <a
                    href={`/s/${encodeURIComponent(share.shareId)}/context.md`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
                  >
                    <span>Raw URL</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              </div>
              {contextMd === null ? (
                <div className="p-8 text-sm text-[var(--muted)]">
                  <LoadingState label="Loading context.md" />
                </div>
              ) : contextViewMode === 'preview' ? (
                <MarkdownPreview
                  content={contextMd}
                  filePath="context.md"
                  shareId={share.shareId}
                  shareFiles={share.files}
                  onSelectShareFile={(f) => guardedAction({ type: 'selectFile', file: f })}
                  ariaLabel="Generated context.md rendered preview"
                />
              ) : (
                <CodeEditor
                  docKey={`context:${share.shareId}:${contextMd.length}`}
                  value={contextMd}
                  languageId="markdown"
                  readOnly={true}
                  wordWrap={wordWrap}
                  effectiveTheme={effectiveTheme}
                  ariaLabel="Generated context.md source"
                />
              )}
            </motion.div>
          )}

          {selectedView.kind === 'manifest' && (
            <motion.div
              key="pane-manifest"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-1 flex-col"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  {sidebarCollapsed && (
                    <button
                      type="button"
                      onClick={() => setSidebarCollapsed(false)}
                      className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--green)]"
                    >
                      <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Show files ({share.files.length})</span>
                    </button>
                  )}
                  <div className="min-w-0">
                    <h2 className="font-mono text-sm font-semibold text-[var(--ink)]">
                      manifest.json
                    </h2>
                    <p className="text-xs text-[var(--muted)]">
                      Generated output (read-only) · Index of files, sizes, hashes, and edit versions
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="tablist"
                    aria-label="manifest.json view mode"
                    className="inline-flex items-center rounded-[10px] border border-[var(--line)] bg-[var(--soft)] p-0.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={manifestViewMode === 'preview'}
                      onClick={() => setManifestViewMode('preview')}
                      className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                        manifestViewMode === 'preview'
                          ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                          : 'text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={manifestViewMode === 'source'}
                      onClick={() => setManifestViewMode('source')}
                      className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                        manifestViewMode === 'source'
                          ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                          : 'text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Source</span>
                    </button>
                  </div>
                  {manifestViewMode === 'source' && (
                    <button
                      type="button"
                      aria-pressed={wordWrap}
                      onClick={() => setWordWrap((w) => !w)}
                      className={`inline-flex items-center gap-1.5 rounded-[9px] border px-3 py-1.5 text-xs font-medium transition-colors ${
                        wordWrap
                          ? 'border-[var(--green)] bg-[var(--green-soft)] text-[var(--green)]'
                          : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--line-strong)]'
                      }`}
                    >
                      <WrapText className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{wordWrap ? 'Wrapped' : 'Wrap lines'}</span>
                    </button>
                  )}
                  {manifestJson !== null && (
                    <button
                      type="button"
                      onClick={() => void triggerCopy('manifestJson', manifestJson)}
                      className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
                    >
                      {copiedId === 'manifestJson' ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  )}
                  <a
                    href={`/s/${encodeURIComponent(share.shareId)}/manifest.json?download=1`}
                    className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download</span>
                  </a>
                </div>
              </div>
              {manifestJson === null ? (
                <div className="p-8 text-sm text-[var(--muted)]">
                  <LoadingState label="Loading manifest.json" />
                </div>
              ) : manifestViewMode === 'preview' ? (
                <JsonTreeView
                  content={manifestJson}
                  onSwitchToSource={() => setManifestViewMode('source')}
                  ariaLabel="Generated manifest.json collapsible tree"
                />
              ) : (
                <CodeEditor
                  docKey={`manifest:${share.shareId}:${manifestJson.length}`}
                  value={manifestJson}
                  languageId="json"
                  readOnly={true}
                  wordWrap={wordWrap}
                  effectiveTheme={effectiveTheme}
                  ariaLabel="Generated manifest.json source"
                />
              )}
            </motion.div>
          )}

          {selectedView.kind === 'file' && activeFile && (
            <motion.div
              key={`pane-file:${activeFile.id}`}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-1 flex-col"
            >
              {/* File header & metadata */}
              <div className="flex flex-col gap-3 border-b border-[var(--line)] px-5 py-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    {sidebarCollapsed && (
                      <button
                        type="button"
                        onClick={() => setSidebarCollapsed(false)}
                        className="mt-0.5 inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--green)]"
                      >
                        <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Show files ({share.files.length})</span>
                      </button>
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-mono text-sm font-semibold text-[var(--ink)] break-all">
                          {activeFile.relativePath}
                        </h2>
                        {isDirty && (
                          <span
                            data-testid="unsaved-indicator"
                            className="text-xs font-semibold text-[var(--amber)]"
                          >
                            · Unsaved changes
                          </span>
                        )}
                        {!isDirty && saveStatus === 'saved' && (
                          <span
                            data-testid="saved-indicator"
                            className="text-xs font-semibold text-[var(--green)]"
                          >
                            · Saved
                          </span>
                        )}
                        {saveStatus === 'saving' && (
                          <span className="text-xs font-semibold text-[var(--green)]">
                            · Saving...
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-xs font-mono tabular-nums text-[var(--muted)]">
                        <span>{activeIsPdf ? 'PDF document' : activeLanguage?.label ?? 'Plain Text'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatBytes(activeFile.sizeBytes)}</span>
                        <span aria-hidden="true">·</span>
                        <span>v{activeFile.version}</span>
                        {activeFile.isEdited && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[var(--green)]">
                              Modified from original
                            </span>
                          </>
                        )}
                        {!activeFile.isText && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{activeIsPdf ? 'Read-only PDF' : 'Binary / read-only'}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Primary file actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {activeFile.isText && !isOverPreviewLimit && fileState.savedContent !== null && (
                      <button
                        type="button"
                        onClick={() =>
                          void triggerCopy(
                            `file:${activeFile.id}`,
                            fileState.draftContent ?? fileState.savedContent ?? '',
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)] whitespace-nowrap"
                      >
                        {copiedId === `file:${activeFile.id}` ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => guardedAction({ type: 'downloadFile', file: activeFile })}
                      className="inline-flex items-center gap-1.5 rounded-[9px] bg-[var(--green)] px-3.5 py-1.5 text-xs font-semibold text-[var(--page)] hover:bg-[var(--green-hover)] whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download file</span>
                    </button>
                  </div>
                </div>

                {/* Editor / Viewer Toolbar */}
                {activeFile.isText && !isOverPreviewLimit && !fileState.loading && !fileState.error && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2.5">
                    {/* Left: Mode switch (Preview / Edit / Diff) + Wrap */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div
                        role="tablist"
                        aria-label="File view mode"
                        className="inline-flex items-center rounded-[10px] border border-[var(--line)] bg-[var(--soft)] p-0.5"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={paneMode === 'preview'}
                          onClick={() => setPaneMode('preview')}
                          className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--green)] ${
                            paneMode === 'preview'
                              ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                              : 'text-[var(--muted)] hover:text-[var(--ink)]'
                          }`}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Preview</span>
                        </button>

                        {hasRichPreview && (
                          <button
                            type="button"
                            role="tab"
                            aria-selected={paneMode === 'source'}
                            onClick={() => setPaneMode('source')}
                            className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--green)] ${
                              paneMode === 'source'
                                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                                : 'text-[var(--muted)] hover:text-[var(--ink)]'
                            }`}
                          >
                            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Source</span>
                          </button>
                        )}

                        {canEditActiveFile && (
                          <button
                            type="button"
                            role="tab"
                            aria-selected={paneMode === 'edit'}
                            onClick={() => {
                              setPaneMode('edit');
                              setTimeout(() => editorRef.current?.focus(), 0);
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--green)] ${
                              paneMode === 'edit'
                                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                                : 'text-[var(--muted)] hover:text-[var(--ink)]'
                            }`}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                        )}

                        {(isDirty || activeFile.isEdited) && (
                          <button
                            type="button"
                            role="tab"
                            aria-selected={paneMode === 'diff'}
                            onClick={() => void handleOpenDiffMode()}
                            className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--green)] ${
                              paneMode === 'diff'
                                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                                : 'text-[var(--muted)] hover:text-[var(--ink)]'
                            }`}
                          >
                            <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Diff</span>
                          </button>
                        )}
                      </div>

                      {isShowingCodeEditor && (
                        <button
                          type="button"
                          aria-pressed={wordWrap}
                          onClick={() => setWordWrap((w) => !w)}
                          className={`inline-flex items-center gap-1.5 rounded-[9px] border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                            wordWrap
                              ? 'border-[var(--green)] bg-[var(--green-soft)] text-[var(--green)]'
                              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--line-strong)]'
                          }`}
                        >
                          <WrapText className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{wordWrap ? 'Wrapped' : 'Wrap lines'}</span>
                        </button>
                      )}

                      {paneMode === 'edit' && canEditActiveFile && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Undo"
                            title="Undo"
                            disabled={!historyState.canUndo}
                            onClick={() => editorRef.current?.undo()}
                            className="inline-flex items-center gap-1 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--line-strong)] disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="hidden sm:inline">Undo</span>
                          </button>
                          <button
                            type="button"
                            aria-label="Redo"
                            title="Redo"
                            disabled={!historyState.canRedo}
                            onClick={() => editorRef.current?.redo()}
                            className="inline-flex items-center gap-1 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--line-strong)] disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="hidden sm:inline">Redo</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Right: Save, Discard, Restore actions */}
                    {canEditActiveFile && (
                      <div className="flex flex-wrap items-center gap-2">
                        {isDirty && (
                          <button
                            type="button"
                            onClick={handleDiscardChanges}
                            className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)] whitespace-nowrap"
                          >
                            <span>Discard unsaved changes</span>
                          </button>
                        )}

                        {activeFile.isEdited && (
                          <button
                            type="button"
                            onClick={() => void handleOpenRestoreConfirm()}
                            className="inline-flex items-center gap-1.5 rounded-[9px] border border-[color-mix(in_srgb,var(--amber)_40%,var(--line))] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--amber)] hover:bg-[var(--amber-soft)] whitespace-nowrap"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Restore original file</span>
                          </button>
                        )}

                        {(paneMode === 'edit' || isDirty) && (
                          <button
                            type="button"
                            disabled={!isDirty || saveStatus === 'saving'}
                            onClick={() => void handleSaveCurrentFile()}
                            className="inline-flex items-center gap-1.5 rounded-[9px] bg-[var(--green)] px-3.5 py-1.5 text-xs font-semibold text-[var(--page)] hover:bg-[var(--green-hover)] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                          >
                            <Save className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{saveStatus === 'saving' ? 'Saving...' : 'Save'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Active content safety notice (for non-PDF active web files) */}
              {activeFile.isActiveContent && !activeIsPdf && (
                <div className="flex items-center gap-2 border-b border-[var(--line)] bg-[var(--soft)] px-5 py-2.5 text-xs text-[var(--muted)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--green)] shrink-0" aria-hidden="true" />
                  <span>
                    Safe source view: active web content (HTML, JS, SVG, XML) is displayed strictly
                    as escaped, syntax-highlighted source text and never executed.
                  </span>
                </div>
              )}

              {/* Conflict banner */}
              {conflictState && (
                <div
                  role="alert"
                  className="border-b border-[color-mix(in_srgb,var(--danger)_30%,var(--line))] bg-[var(--danger-soft)] px-5 py-3.5 text-xs text-[var(--ink)] space-y-2.5"
                >
                  <div className="font-semibold flex items-center gap-2 text-[var(--danger)]">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      Version conflict (server is at v{conflictState.currentVersion}): {conflictState.error}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {conflictState.currentContent !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          setDiffTarget('draft-vs-conflict');
                          setPaneMode('diff');
                        }}
                        className="rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
                      >
                        Compare draft vs. server version
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (conflictState.currentContent !== null) {
                          setShare((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  files: prev.files.map((f) =>
                                    f.id === conflictState.currentFile.id
                                      ? conflictState.currentFile
                                      : f,
                                  ),
                                }
                              : prev,
                          );
                          setFileState((prev) => ({
                            ...prev,
                            savedContent: conflictState.currentContent,
                            draftContent: conflictState.currentContent,
                            sha256: conflictState.currentSha256,
                            version: conflictState.currentVersion,
                          }));
                          setDocResetGen((g) => g + 1);
                        }
                        setConflictState(null);
                        setSaveError(null);
                        setSaveStatus('idle');
                      }}
                      className="rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
                    >
                      Reload server version
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleSaveCurrentFile({
                          sha256: conflictState.currentSha256,
                          version: conflictState.currentVersion,
                        })
                      }
                      className="rounded-[9px] bg-[var(--danger)] px-3 py-1.5 font-semibold text-white hover:opacity-90"
                    >
                      Overwrite server with my draft
                    </button>
                  </div>
                </div>
              )}

              {/* Non-conflict save error banner */}
              {saveError && !conflictState && (
                <div
                  role="alert"
                  className="border-b border-[color-mix(in_srgb,var(--danger)_30%,var(--line))] bg-[var(--danger-soft)] px-5 py-3 text-xs text-[var(--danger)]"
                >
                  {saveError}
                </div>
              )}

              {/* Main body: PDF Reader / Binary / Oversized / Loading / Error / Diff / CodeEditor */}
              {!activeFile.isText && activeIsPdf ? (
                <PdfReader
                  shareId={share.shareId}
                  file={activeFile}
                  effectiveTheme={effectiveTheme}
                />
              ) : !activeFile.isText ? (
                <div className="flex flex-1 flex-col items-center justify-center p-10 text-center space-y-3">
                  <p className="max-w-[400px] text-sm leading-relaxed text-[var(--muted)]">
                    This file is binary or non-UTF-8 ({activeFile.omissionReason || 'binary file'})
                    and stays as a download. ZipLink never executes uploaded files in your browser.
                  </p>
                  <a
                    href={`/s/${encodeURIComponent(share.shareId)}/files/${encodeURIComponent(activeFile.id)}`}
                    className="inline-flex items-center gap-1.5 rounded-[10px] bg-[var(--green)] px-4 py-2 text-xs font-semibold text-[var(--page)] hover:bg-[var(--green-hover)]"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download {activeFile.relativePath.split('/').pop()}</span>
                  </a>
                </div>
              ) : fileState.loading ? (
                <div className="p-8 text-sm text-[var(--muted)]">
                  <LoadingState label="Loading file contents" />
                </div>
              ) : fileState.error || isOverPreviewLimit ? (
                <div className="p-8 text-sm text-[var(--muted)] space-y-3">
                  <p>
                    {fileState.error ||
                      `This file (${formatBytes(activeFile.sizeBytes)}) exceeds the ${formatBytes(maxTextPreviewBytes)} inline preview/editor limit and is read-only.`}
                  </p>
                  <a
                    href={`/s/${encodeURIComponent(share.shareId)}/files/${encodeURIComponent(activeFile.id)}`}
                    className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download file instead</span>
                  </a>
                </div>
              ) : (
                <>
                  <AnimatePresence initial={false}>
                    {paneMode === 'diff' && (
                      <motion.div
                        key="diff-viewer-pane"
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      >
                        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] bg-[var(--soft)] px-4 py-2 text-xs">
                          <span className="font-semibold text-[var(--muted)]">
                            Compare:
                          </span>
                          {isDirty && (
                            <button
                              type="button"
                              aria-pressed={diffTarget === 'draft-vs-saved'}
                              onClick={() => void handleSwitchDiffTarget('draft-vs-saved')}
                              className={`rounded-[8px] px-2.5 py-1 font-medium transition-colors ${
                                diffTarget === 'draft-vs-saved'
                                  ? 'bg-[var(--green)] text-[var(--page)]'
                                  : 'border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--line-strong)]'
                              }`}
                            >
                              Unsaved draft vs. Last saved
                            </button>
                          )}
                          {activeFile.isEdited && (
                            <button
                              type="button"
                              aria-pressed={diffTarget === 'saved-vs-original'}
                              onClick={() => void handleSwitchDiffTarget('saved-vs-original')}
                              className={`rounded-[8px] px-2.5 py-1 font-medium transition-colors ${
                                diffTarget === 'saved-vs-original'
                                  ? 'bg-[var(--green)] text-[var(--page)]'
                                  : 'border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--line-strong)]'
                              }`}
                            >
                              Last saved vs. Original upload
                            </button>
                          )}
                          {conflictState && conflictState.currentContent !== null && (
                            <button
                              type="button"
                              aria-pressed={diffTarget === 'draft-vs-conflict'}
                              onClick={() => void handleSwitchDiffTarget('draft-vs-conflict')}
                              className={`rounded-[8px] px-2.5 py-1 font-medium transition-colors ${
                                diffTarget === 'draft-vs-conflict'
                                  ? 'bg-[var(--danger)] text-white'
                                  : 'border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--line-strong)]'
                              }`}
                            >
                              Server v{conflictState.currentVersion} vs. My draft
                            </button>
                          )}
                        </div>

                        {diffTarget === 'draft-vs-saved' && (
                          <DiffViewer
                            leftLabel="Last saved"
                            rightLabel="Unsaved draft"
                            leftText={fileState.savedContent ?? ''}
                            rightText={fileState.draftContent ?? ''}
                          />
                        )}
                        {diffTarget === 'saved-vs-original' && (
                          <DiffViewer
                            leftLabel="Original upload"
                            rightLabel="Last saved"
                            leftText={fileState.originalContent ?? fileState.savedContent ?? ''}
                            rightText={fileState.savedContent ?? ''}
                          />
                        )}
                        {diffTarget === 'draft-vs-conflict' && conflictState && (
                          <DiffViewer
                            leftLabel={`Server v${conflictState.currentVersion}`}
                            rightLabel="My unsaved draft"
                            leftText={conflictState.currentContent ?? ''}
                            rightText={fileState.draftContent ?? ''}
                          />
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                  {paneMode === 'preview' && isMarkdownFile && (
                    <MarkdownPreview
                      content={fileState.draftContent ?? fileState.savedContent ?? ''}
                      filePath={activeFile.relativePath}
                      shareId={share.shareId}
                      shareFiles={share.files}
                      onSelectShareFile={(targetFile) =>
                        guardedAction({ type: 'selectFile', file: targetFile })
                      }
                      ariaLabel={`${activeFile.relativePath} rendered markdown preview`}
                    />
                  )}
                  {paneMode === 'preview' && isJsonFile && (
                    <JsonTreeView
                      content={fileState.draftContent ?? fileState.savedContent ?? ''}
                      onSwitchToSource={() => setPaneMode('source')}
                      ariaLabel={`${activeFile.relativePath} collapsible JSON tree`}
                    />
                  )}
                  <div className={isShowingCodeEditor ? 'block' : 'hidden'}>
                    <CodeEditor
                      ref={editorRef}
                      docKey={`${activeFile.id}:${docResetGen}`}
                      value={fileState.draftContent ?? ''}
                      languageId={activeLanguage?.id ?? 'plaintext'}
                      readOnly={paneMode !== 'edit' || !canEditActiveFile}
                      wordWrap={wordWrap}
                      effectiveTheme={effectiveTheme}
                      ariaLabel={`${activeFile.relativePath} code ${paneMode === 'edit' ? 'editor' : 'viewer'}`}
                      onChange={(nextDoc) => {
                        setFileState((prev) => ({ ...prev, draftContent: nextDoc }));
                        if (saveStatus === 'saved') setSaveStatus('idle');
                      }}
                      onSaveShortcut={() => {
                        if (paneMode === 'edit' && canEditActiveFile && isDirty) {
                          void handleSaveCurrentFile();
                        }
                      }}
                      onHistoryStateChange={setHistoryState}
                    />
                  </div>
                </>
              )}
            </motion.div>
          )}
        </section>
        </div>
      )}

      {/* Modal: Unsaved changes confirmation (switch file/view or download) */}
      <ModalDialog
        open={pendingAction !== null}
        title="Unsaved changes"
        onClose={() => setPendingAction(null)}
      >
        <div className="space-y-4 text-sm text-[var(--muted)]">
          <p>
            You have unsaved edits in{' '}
            <code className="font-mono text-xs font-semibold text-[var(--ink)]">
              {activeFile?.relativePath}
            </code>
            .{' '}
            {pendingAction?.type === 'downloadZip' || pendingAction?.type === 'downloadFile'
              ? 'Downloads serve the saved version on the server. Do you want to save your edits first, discard them, or cancel?'
              : 'Do you want to save your edits before leaving this file?'}
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              className="rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const act = pendingAction;
                setPendingAction(null);
                handleDiscardChanges();
                if (act) runPendingAction(act);
              }}
              className="rounded-[9px] border border-[color-mix(in_srgb,var(--amber)_40%,var(--line))] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--amber)] hover:bg-[var(--amber-soft)]"
            >
              {pendingAction?.type === 'downloadZip' || pendingAction?.type === 'downloadFile'
                ? 'Discard & download'
                : 'Discard & continue'}
            </button>
            {canEditActiveFile && (
              <button
                type="button"
                onClick={async () => {
                  const act = pendingAction;
                  const savedOk = await handleSaveCurrentFile();
                  if (savedOk) {
                    setPendingAction(null);
                    if (act) runPendingAction(act);
                  } else {
                    setPendingAction(null);
                  }
                }}
                className="rounded-[9px] bg-[var(--green)] px-3.5 py-2 text-xs font-semibold text-[var(--page)] hover:bg-[var(--green-hover)]"
              >
                {pendingAction?.type === 'downloadZip' || pendingAction?.type === 'downloadFile'
                  ? 'Save & download'
                  : 'Save & continue'}
              </button>
            )}
          </div>
        </div>
      </ModalDialog>

      {/* Modal: Restore original file confirmation with diff */}
      <ModalDialog
        open={restoreModalOpen}
        title={`Restore original ${activeFile?.relativePath ?? 'file'}?`}
        onClose={() => !restoreLoading && setRestoreModalOpen(false)}
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--muted)]">
            Restoring will replace the current saved file (and any unsaved draft) with the version
            originally uploaded in the ZIP. The changes shown below will be lost:
          </p>

          <div className="overflow-hidden rounded-[12px] border border-[var(--line)]">
            <DiffViewer
              leftLabel="Current draft/saved"
              rightLabel="Original upload"
              leftText={fileState.draftContent ?? fileState.savedContent ?? ''}
              rightText={fileState.originalContent ?? ''}
              maxHeightClass="max-h-72"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={restoreLoading}
              onClick={() => setRestoreModalOpen(false)}
              className="rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={restoreLoading}
              onClick={() => void handleConfirmRestoreOriginal()}
              className="inline-flex items-center gap-1.5 rounded-[9px] bg-[var(--danger)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{restoreLoading ? 'Restoring...' : 'Confirm restore original'}</span>
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Modal: Unlock owner editing via edit token */}
      <ModalDialog
        open={unlockModalOpen}
        title="Unlock owner editing"
        onClose={() => setUnlockModalOpen(false)}
      >
        <form onSubmit={(e) => void handleUnlockSubmit(e)} className="space-y-4">
          <p className="text-sm text-[var(--muted)]">
            Public share links are read-only. Paste the private owner edit token generated when this
            ZIP was uploaded to enable editing, diffing, and restoring.
          </p>
          <div className="space-y-1.5">
            <label
              htmlFor="owner-edit-token-input"
              className="block font-mono text-[10px] font-medium tracking-[0.09em] text-[var(--muted)]"
            >
              Owner edit token
            </label>
            <input
              id="owner-edit-token-input"
              type="password"
              required
              value={unlockInput}
              onChange={(e) => setUnlockInput(e.target.value)}
              placeholder="Paste private edit token"
              className="h-[42px] w-full rounded-[10px] border border-[var(--line)] bg-[var(--soft)] px-3 font-mono text-xs text-[var(--ink)] outline-none focus:border-[var(--green)]"
            />
          </div>
          {editAuthError && (
            <div
              role="alert"
              className="rounded-[10px] border border-[color-mix(in_srgb,var(--danger)_30%,var(--line))] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              {editAuthError}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setUnlockModalOpen(false)}
              className="rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={unlockChecking || !unlockInput.trim()}
              className="rounded-[9px] bg-[var(--green)] px-4 py-2 text-xs font-semibold text-[var(--page)] hover:bg-[var(--green-hover)] disabled:opacity-50"
            >
              {unlockChecking ? 'Verifying...' : 'Unlock editing'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Extend share expiry via owner token */}
      <ModalDialog
        open={extendModalOpen}
        title="Extend share expiry"
        onClose={() => !extendBusy && setExtendModalOpen(false)}
      >
        <form onSubmit={(e) => void handleExtendExpirySubmit(e)} className="space-y-4">
          <p className="text-sm text-[var(--muted)]">
            Extend how long <strong className="text-[var(--ink)]">{share.archiveName}</strong> stays
            active without re-uploading. Currently set to{' '}
            <strong className="text-[var(--ink)]">{getExpiryLabel(share.expiryOption)}</strong>{' '}
            (auto-deletes {formatUtcDate(share.expiresAt)}).
          </p>

          <div className="space-y-2">
            <span className="block font-mono text-[10px] font-medium tracking-[0.09em] text-[var(--muted)] uppercase">
              New expiration window
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              {extendableOptions.map((opt) => {
                const selected = extendTargetOption === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setExtendTargetOption(opt)}
                    className={`flex flex-col items-start gap-0.5 rounded-[11px] border p-3 text-left transition-colors ${
                      selected
                        ? 'border-[var(--green)] bg-[var(--green-soft)] text-[var(--ink)]'
                        : 'border-[var(--line)] bg-[var(--surface)] text-[var(--secondary)] hover:border-[var(--line-strong)]'
                    }`}
                  >
                    <span className="text-sm font-semibold text-[var(--ink)]">
                      {getExpiryLabel(opt)}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--muted)]">
                      {opt === '7d' ? 'Keep live for 1 week' : 'Keep live for 1 month'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {canEdit && editToken ? (
            <div className="flex items-center gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] px-3 py-2 text-xs text-[var(--secondary)]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--green)]" aria-hidden="true" />
              <span>Authenticated with owner token.</span>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label
                htmlFor="extend-expiry-owner-token"
                className="block font-mono text-[10px] font-medium tracking-[0.09em] text-[var(--muted)] uppercase"
              >
                Owner token
              </label>
              <input
                id="extend-expiry-owner-token"
                type="password"
                required
                value={extendTokenInput}
                onChange={(e) => setExtendTokenInput(e.target.value)}
                placeholder="Paste private owner edit token"
                className="h-[42px] w-full rounded-[10px] border border-[var(--line)] bg-[var(--soft)] px-3 font-mono text-xs text-[var(--ink)] outline-none focus:border-[var(--green)]"
              />
            </div>
          )}

          {extendError && (
            <div
              role="alert"
              className="rounded-[10px] border border-[color-mix(in_srgb,var(--danger)_30%,var(--line))] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              {extendError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={extendBusy}
              onClick={() => setExtendModalOpen(false)}
              className="rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={extendBusy || (!canEdit && !extendTokenInput.trim())}
              className="inline-flex items-center gap-1.5 rounded-[9px] bg-[var(--green)] px-4 py-2 text-xs font-semibold text-[var(--page)] hover:bg-[var(--green-hover)] disabled:opacity-50"
            >
              <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {extendBusy
                  ? 'Extending…'
                  : `Extend to ${getExpiryLabel(extendTargetOption)}`}
              </span>
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: QR code & share card for this ZIP / PDF / Image share */}
      <QrShareModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        shareUrl={publicShareUrl}
        archiveName={share.archiveName}
        totalFiles={share.totalFiles}
        totalBytes={share.totalExtractedBytes}
        kind={shareKind}
        expiresAt={share.expiresAt}
      />

      {/* Modal: Image gallery lightbox */}
      <ModalDialog
        open={lightboxIndex !== null && Boolean(shareImages[lightboxIndex])}
        title={
          lightboxIndex !== null && shareImages[lightboxIndex]
            ? shareImages[lightboxIndex].relativePath
            : 'Image preview'
        }
        onClose={() => setLightboxIndex(null)}
        maxWidthClass="max-w-3xl"
      >
        {lightboxIndex !== null && shareImages[lightboxIndex] && (
          <div>
            <p className="eyebrow">IMAGE PREVIEW</p>
            <img
              className="lightbox-image"
              src={imagePreviewUrl(shareImages[lightboxIndex].id)}
              alt={shareImages[lightboxIndex].relativePath}
            />
            <div className="lightbox-controls">
              <div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Previous image"
                  onClick={() =>
                    setLightboxIndex((lightboxIndex - 1 + shareImages.length) % shareImages.length)
                  }
                >
                  <ChevronLeft size={16} />
                </button>
                <span>
                  {lightboxIndex + 1} / {shareImages.length}
                </span>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Next image"
                  onClick={() => setLightboxIndex((lightboxIndex + 1) % shareImages.length)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
              <div>
                <a
                  className="secondary-button !min-h-[34px] !px-3 !text-xs"
                  href={`/s/${encodeURIComponent(share.shareId)}/files/${encodeURIComponent(
                    shareImages[lightboxIndex].id,
                  )}`}
                  download
                >
                  <Download size={14} />
                  <span>Download</span>
                </a>
                <button
                  type="button"
                  className="secondary-button !min-h-[34px] !px-3 !text-xs"
                  disabled={sharingImage}
                  onClick={() => void handleWebShareImage()}
                >
                  <Share2 size={14} />
                  <span>Share image</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </ModalDialog>

      <div aria-live="polite" className="sr-only">
        {copiedId ? 'Copied to clipboard.' : ''}
      </div>
    </div>
  );
};
