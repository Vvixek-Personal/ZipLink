import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  CloudUpload,
  Code2,
  Command,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  FileText,
  FolderClosed,
  FolderOpen,
  FolderPlus,
  Globe,
  Grid2X2,
  Image as ImageIcon,
  Info,
  KeyRound,
  Link2,
  Loader2,
  LockKeyhole,
  Monitor,
  Moon,
  Plus,
  QrCode,
  Radio,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Upload,
  X,
} from "./components/Icons";
import QRCode from "qrcode";
import { Github } from "./components/GithubIcon";
import {
  BrandMark,
  FlightArt,
  FolderArt,
  LockArt,
} from "./components/Illustrations";
import { Modal } from "./components/Modal";
import LoadingState from "./components/LoadingState";
import { ShineBorder } from "./components/ShineBorder";
import { ExpiryTimer } from "./components/ExpiryTimer";
import { WorkspaceViewer } from "./components/WorkspaceViewer";
import { LiveSharesView } from "./components/LiveSharesView";
import { ShareDetailsModal } from "./components/ShareDetailsModal";
import { ErrorBoundary } from "./components/ErrorBoundary";
import {
  formatShareErrorMessage,
  getLiveShareState,
  isFirestoreQuotaExceeded,
  loadLiveShares,
  mergeRemoteShareMeta,
  removeLiveShareEntry,
  saveLiveShares,
  shouldSyncLiveShareEntry,
  updateLiveShareOwnerToken,
  upsertLiveShare,
} from "./lib/liveShares";
import {
  collectDroppedFiles,
  computeTokenFingerprint,
  copyText,
  createCloudShare,
  exampleFiles,
  extendCloudShareExpiry,
  fetchCloudShareMeta,
  formatBytes,
  importGitHub,
  openCloudShare,
  prepareFiles,
  revokeCloudShare,
  timeLeft,
} from "./lib/shares";
import { saveShareCardPng } from "./utils/qrShare";
import type {
  CloudShareRecord,
  DialogKind,
  LiveShareEntry,
  WorkspaceFile,
} from "./types";

type Theme = "light" | "dark" | "system";
type ViewerState = {
  files: WorkspaceFile[];
  title: string;
  share?: CloudShareRecord;
  password?: string;
  example?: boolean;
};

const rise = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: {
    duration: 0.45,
    ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
  },
};

function extractRouteShareId(): string | null {
  const pathMatch = window.location.pathname.match(/^\/s\/([^/]+)/);
  if (pathMatch) {
    return decodeURIComponent(pathMatch[1]);
  }
  const queryId = new URLSearchParams(window.location.search).get("share");
  return queryId ? queryId.trim() : null;
}

function isLiveRoute(): boolean {
  return window.location.pathname === "/live";
}

function formatFriendlyError(error: unknown, fallback: string): string {
  return formatShareErrorMessage(error, fallback);
}

function AppContent() {
  const [page, setPage] = useState<
    "workspace" | "live" | "viewer" | "success" | "loading" | "error"
  >(() => {
    if (extractRouteShareId()) return "loading";
    if (isLiveRoute()) return "live";
    return "workspace";
  });
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem("ziplink-theme");
      return saved === "dark" || saved === "system" ? saved : "light";
    } catch {
      return "light";
    }
  });
  const [themeMenu, setThemeMenu] = useState(false);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [tab, setTab] = useState<"files" | "github">("files");
  const [githubUrl, setGithubUrl] = useState("");
  const [selected, setSelected] = useState<WorkspaceFile[]>([]);
  const [rawZipBlob, setRawZipBlob] = useState<Blob | undefined>(undefined);
  const [selectionName, setSelectionName] = useState("");
  const [days, setDays] = useState(7);
  const [passwordEnabled, setPasswordEnabled] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [sensitiveApproved, setSensitiveApproved] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [formError, setFormError] = useState("");
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [viewerDirty, setViewerDirty] = useState(false);
  const [success, setSuccess] = useState<CloudShareRecord | null>(null);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    error?: boolean;
  } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [lockedShare, setLockedShare] = useState<CloudShareRecord | null>(null);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [unlockError, setUnlockError] = useState("");
  const [qrTarget, setQrTarget] = useState<CloudShareRecord | null>(null);
  const [qrImage, setQrImage] = useState("");
  const [qrError, setQrError] = useState("");
  const [routeError, setRouteError] = useState("");
  const [liveShares, setLiveShares] = useState<LiveShareEntry[]>(() =>
    loadLiveShares(),
  );
  const [liveSyncing, setLiveSyncing] = useState(false);
  const [liveBusyId, setLiveBusyId] = useState<string | null>(null);
  const [detailsTarget, setDetailsTarget] = useState<
    LiveShareEntry | CloudShareRecord | null
  >(null);
  const [detailsBusy, setDetailsBusy] = useState(false);
  const [successTokenVisible, setSuccessTokenVisible] = useState(false);
  const [successExtending, setSuccessExtending] = useState(false);
  const liveSharesRef = useRef(liveShares);
  liveSharesRef.current = liveShares;
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const pdfInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const themeRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragDepth = useRef(0);
  const operation = useRef(false);

  const notify = (message: string, error = false) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ message, error });
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  };

  useEffect(() => {
    saveLiveShares(liveShares);
  }, [liveShares]);

  const refreshLiveShares = async (force = false) => {
    const current = liveSharesRef.current;
    if (!current.length || liveSyncing) return;
    const nowMs = Date.now();
    const targets = current.filter((entry) =>
      shouldSyncLiveShareEntry(entry, { force, nowMs }),
    );
    if (!targets.length) return;

    const targetIds = new Set(targets.map((entry) => entry.shareId));
    setLiveSyncing(true);
    let quotaHit = false;
    try {
      const refreshedById = new Map<string, LiveShareEntry>();
      await Promise.all(
        targets.map(async (entry) => {
          try {
            const remote = await fetchCloudShareMeta(entry.shareId, {
              allowExpired: true,
              fromServer: force,
            });
            refreshedById.set(entry.shareId, mergeRemoteShareMeta(entry, remote));
          } catch (error) {
            if (isFirestoreQuotaExceeded(error)) {
              quotaHit = true;
            }
            const msg = error instanceof Error ? error.message : "";
            const isMissing = /does not exist|not valid/i.test(msg);
            refreshedById.set(
              entry.shareId,
              mergeRemoteShareMeta(entry, null, isMissing ? "missing" : "stale"),
            );
          }
        }),
      );
      const updated = liveSharesRef.current.map((entry) =>
        targetIds.has(entry.shareId) ? refreshedById.get(entry.shareId) || entry : entry,
      );
      setLiveShares(updated);
      setDetailsTarget((prev) =>
        prev
          ? updated.find((item) => item.shareId === prev.shareId) || prev
          : null,
      );
      if (force && quotaHit) {
        notify(formatFriendlyError(new Error("resource-exhausted"), "Quota limit reached."), true);
      }
    } finally {
      setLiveSyncing(false);
    }
  };

  const goHome = () => {
    if (
      viewerDirty &&
      !window.confirm("Discard your unsaved changes and leave this workspace?")
    ) {
      return false;
    }
    setViewerDirty(false);
    setPage("workspace");
    setDialog(null);
    setSuccess(null);
    setLockedShare(null);
    window.history.pushState({}, "", "/");
    window.scrollTo({ top: 0, behavior: "smooth" });
    return true;
  };

  const goLive = () => {
    if (
      viewerDirty &&
      !window.confirm("Discard your unsaved changes and view Live Shares?")
    ) {
      return false;
    }
    setViewerDirty(false);
    setPage("live");
    setDialog(null);
    setSuccess(null);
    setLockedShare(null);
    if (window.location.pathname !== "/live") {
      window.history.pushState({}, "", "/live");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
    void refreshLiveShares();
    return true;
  };

  const openCloudRecord = async (
    record: CloudShareRecord,
    secret = "",
    updateLocation = true,
  ) => {
    if (
      viewerDirty &&
      !window.confirm("Discard your unsaved changes and open this share?")
    ) {
      return;
    }
    if (record.expiresAtMs <= Date.now()) {
      throw new Error(
        "This share link has expired. Ask the sender for a fresh link.",
      );
    }
    const stored = liveSharesRef.current.find(
      (item) => item.shareId === record.shareId,
    );
    const enrichedRecord: CloudShareRecord = {
      ...record,
      ownerToken: record.ownerToken || stored?.ownerToken,
      ownerTokenFingerprint:
        record.ownerTokenFingerprint || stored?.ownerTokenFingerprint,
    };
    if (enrichedRecord.isPasswordProtected && !secret) {
      setLockedShare(enrichedRecord);
      setUnlockPassword("");
      setUnlockError("");
      setPage("workspace");
      return;
    }
    try {
      setBusyLabel("Loading share...");
      const files = await openCloudShare({
        record: enrichedRecord,
        password: secret,
        onProgress: setBusyLabel,
      });
      setLiveShares((prev) =>
        prev.some((item) => item.shareId === enrichedRecord.shareId)
          ? upsertLiveShare(prev, enrichedRecord)
          : prev,
      );
      setViewer({
        files,
        title: enrichedRecord.name,
        share: enrichedRecord,
        password: secret,
      });
      setPage("viewer");
      setLockedShare(null);
      if (
        updateLocation &&
        window.location.pathname !== `/s/${enrichedRecord.shareId}`
      ) {
        window.history.pushState(
          {},
          "",
          `/s/${encodeURIComponent(enrichedRecord.shareId)}`,
        );
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      const msg = formatFriendlyError(error, "Could not open this share.");
      if (enrichedRecord.isPasswordProtected) {
        setUnlockError(msg);
      } else {
        throw new Error(msg);
      }
    }
  };

  useEffect(() => {
    const loadRoute = async () => {
      const shareId = extractRouteShareId();
      if (!shareId) {
        setPage(isLiveRoute() ? "live" : "workspace");
        return;
      }
      setPage("loading");
      setBusyLabel("Loading share...");
      try {
        const record = await fetchCloudShareMeta(shareId);
        await openCloudRecord(record, "", false);
      } catch (error) {
        setRouteError(
          formatFriendlyError(
            error,
            "This share link is unavailable or has expired.",
          ),
        );
        setPage("error");
      }
    };
    void loadRoute();
    if (liveSharesRef.current.length) {
      void refreshLiveShares();
    }
    window.addEventListener("popstate", loadRoute);
    return () => {
      window.removeEventListener("popstate", loadRoute);
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      document.documentElement.classList.toggle(
        "dark",
        theme === "dark" || (theme === "system" && media.matches),
      );
    apply();
    try {
      localStorage.setItem("ziplink-theme", theme);
    } catch {
      /* Theme still works if browser storage is disabled. */
    }
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((value) => !value);
      }
      if (event.key === "Escape") {
        setThemeMenu(false);
      }
    };
    const onClick = (event: MouseEvent) => {
      if (!themeRef.current?.contains(event.target as Node)) {
        setThemeMenu(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", onClick);
    };
  }, []);

  useEffect(() => {
    if (searchOpen) {
      setSearchTerm("");
      setTimeout(() => searchInput.current?.focus(), 80);
    }
  }, [searchOpen]);

  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timeout);
  }, [copied]);

  useEffect(() => {
    if (dialog !== "qr" || !qrTarget) return;
    let cancelled = false;
    setQrImage("");
    setQrError("");
    QRCode.toDataURL(qrTarget.shareUrl, {
      width: 320,
      margin: 2,
      color: { dark: "#192c56", light: "#ffffff" },
      errorCorrectionLevel: "M",
    })
      .then((image) => {
        if (!cancelled) setQrImage(image);
      })
      .catch((error) => {
        if (!cancelled) {
          setQrError(
            error instanceof Error
              ? error.message
              : "Could not generate QR code.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [dialog, qrTarget]);

  const sensitiveFiles = selected.filter((file) =>
    /(^|\/)(\.env(?:\..*)?|id_rsa|credentials[^/]*|.*\.(pem|key))$/i.test(
      file.path,
    ),
  );

  const handleSelection = async (
    list: FileList | File[] | null,
    kind?: "images" | "pdf",
  ) => {
    if (!list?.length || operation.current) return;
    const files = Array.from(list);
    if (
      kind === "images" &&
      files.some((file) => !/\.(png|jpe?g|webp|gif|avif)$/i.test(file.name))
    ) {
      notify("Choose PNG, JPG, WebP, GIF, or AVIF images.", true);
      return;
    }
    if (kind === "pdf" && files.some((file) => !/\.pdf$/i.test(file.name))) {
      notify("Choose a PDF document to continue.", true);
      return;
    }
    operation.current = true;
    setBusy(true);
    setBusyLabel("Checking your files...");
    setFormError("");
    try {
      const prepared = await prepareFiles(files);
      if (!prepared.files.length) {
        throw new Error("This archive is empty. Add a file and try again.");
      }
      setSelected(prepared.files);
      setRawZipBlob(prepared.rawZipBlob);
      setTab("files");
      setSensitiveApproved(false);
      const folderName = files[0].webkitRelativePath?.split("/")[0];
      setSelectionName(
        folderName
          ? `${folderName}.zip`
          : files.length === 1
            ? files[0].name
            : kind === "images"
              ? `Image collection (${files.length})`
              : `${files[0].name.replace(/\.[^.]+$/, "")} and ${files.length - 1} more`,
      );
      setDialog(null);
      if (page !== "workspace") goHome();
      if (kind) {
        notify(
          `${prepared.files.length === 1 ? "File is" : `${prepared.files.length} files are`} ready to share.`,
        );
      }
    } catch (error) {
      const msg = formatFriendlyError(error, "Could not prepare selected files.");
      setFormError(msg);
      notify(msg, true);
    } finally {
      operation.current = false;
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
      if (folderInput.current) folderInput.current.value = "";
      if (imageInput.current) imageInput.current.value = "";
      if (pdfInput.current) pdfInput.current.value = "";
    }
  };

  useEffect(() => {
    if (page !== "workspace" || busy || dialog || searchOpen) return;
    const onPaste = (event: ClipboardEvent) => {
      if (
        (event.target as HTMLElement).matches(
          'input, textarea, [contenteditable="true"]',
        )
      ) {
        return;
      }
      if (event.clipboardData?.files.length) {
        event.preventDefault();
        void handleSelection(event.clipboardData.files);
      } else {
        const pasted = event.clipboardData?.getData("text/plain").trim() || "";
        if (/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/.test(pasted)) {
          setGithubUrl(pasted);
          setTab("github");
          setFormError("");
          notify("Repository URL added.");
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [page, busy, dialog, searchOpen]);

  const finishShare = async (
    files: WorkspaceFile[],
    name: string,
    expirationDays: number,
    secret: string,
    existingZipBlob?: Blob,
  ) => {
    const record = await createCloudShare({
      files,
      name,
      days: expirationDays,
      password: secret,
      rawZipBlob: existingZipBlob,
      onProgress: setBusyLabel,
    });
    setLiveShares((prev) =>
      upsertLiveShare(prev, record, { ownerToken: record.ownerToken }),
    );
    setSuccessTokenVisible(false);
    setSuccess(record);
    setCopied(false);
    setViewerDirty(false);
    setViewer({
      files: files.map((file) => ({
        ...file,
        original: file.blob,
        edited: false,
      })),
      title: name,
      share: record,
      password: secret,
    });
    setPage("success");
    window.history.pushState({}, "", `/s/${encodeURIComponent(record.shareId)}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (operation.current) return;
    setFormError("");
    if (passwordEnabled && password.length < 6) {
      setFormError("Use a password with at least 6 characters.");
      return;
    }
    if (tab === "files" && !selected.length) {
      fileInput.current?.click();
      return;
    }
    if (tab === "files" && sensitiveFiles.length && !sensitiveApproved) {
      setFormError("Review the sensitive filename warning before sharing.");
      return;
    }
    operation.current = true;
    setBusy(true);
    try {
      if (tab === "github") {
        const result = await importGitHub(githubUrl, setBusyLabel);
        await finishShare(
          result.files,
          result.name,
          days,
          passwordEnabled ? password : "",
          result.rawZipBlob,
        );
      } else {
        await finishShare(
          selected,
          selectionName,
          days,
          passwordEnabled ? password : "",
          rawZipBlob,
        );
      }
    } catch (error) {
      const msg = formatFriendlyError(
        error,
        "Upload failed. Please try again.",
      );
      setFormError(msg);
      notify(msg, true);
    } finally {
      operation.current = false;
      setBusy(false);
    }
  };

  const openExample = () => {
    if (
      viewerDirty &&
      !window.confirm("Discard your unsaved changes and open the example?")
    ) {
      return;
    }
    setViewerDirty(false);
    setViewer({
      files: exampleFiles(),
      title: "ziplink-example.zip",
      example: true,
    });
    setPage("viewer");
    setDialog(null);
    setSearchOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openQr = (record: CloudShareRecord) => {
    setQrTarget(record);
    setDialog("qr");
  };

  const openDetailsModal = (share: CloudShareRecord | LiveShareEntry) => {
    const stored = liveSharesRef.current.find(
      (item) => item.shareId === share.shareId,
    );
    setDetailsTarget(stored || share);
    setDialog("details");
  };

  const handleCopyMessage = async (text: string, label: string) => {
    try {
      await copyText(text);
      notify(`${label} copied to clipboard.`);
    } catch (error) {
      notify(formatFriendlyError(error, "Could not copy to clipboard."), true);
    }
  };

  const handleExtendShare = async (
    targetShare: CloudShareRecord,
    opts: { addDays?: number; setDays?: number },
  ) => {
    const stored = liveSharesRef.current.find(
      (item) => item.shareId === targetShare.shareId,
    );
    const ownerToken = targetShare.ownerToken || stored?.ownerToken;
    if (!ownerToken || ownerToken.trim().length < 16) {
      notify(
        "Add the editing token in Details to extend this share.",
        true,
      );
      openDetailsModal(targetShare);
      return;
    }
    setLiveBusyId(targetShare.shareId);
    setDetailsBusy(true);
    setSuccessExtending(true);
    try {
      const result = await extendCloudShareExpiry({
        shareId: targetShare.shareId,
        ownerToken,
        currentExpiresAtMs: targetShare.expiresAtMs,
        addDays: opts.addDays,
        setDays: opts.setDays,
      });
      setLiveShares((prev) =>
        upsertLiveShare(prev, result.record, {
          ownerToken: result.record.ownerToken,
          replacedShareId:
            result.mode === "republished" ? result.previousShareId : undefined,
        }),
      );
      setSuccess((prev) =>
        prev &&
        (prev.shareId === targetShare.shareId ||
          (result.mode === "republished" &&
            prev.shareId === result.previousShareId))
          ? result.record
          : prev,
      );
      setViewer((prev) =>
        prev?.share &&
        (prev.share.shareId === targetShare.shareId ||
          (result.mode === "republished" &&
            prev.share.shareId === result.previousShareId))
          ? { ...prev, share: result.record }
          : prev,
      );
      setDetailsTarget((prev) =>
        prev &&
        (prev.shareId === targetShare.shareId ||
          (result.mode === "republished" &&
            prev.shareId === result.previousShareId))
          ? {
              ...result.record,
              savedAtMs: Date.now(),
              lastSyncedAtMs: Date.now(),
              syncStatus: "synced",
            }
          : prev,
      );
      if (result.mode === "republished" && page === "success") {
        window.history.replaceState(
          {},
          "",
          `/s/${encodeURIComponent(result.record.shareId)}`,
        );
      }
      notify(
        result.mode === "republished"
          ? "Extended with a refreshed link and editing token."
          : "Share expiration extended.",
      );
    } catch (error) {
      notify(
        formatFriendlyError(error, "Could not extend this share."),
        true,
      );
    } finally {
      setLiveBusyId(null);
      setDetailsBusy(false);
      setSuccessExtending(false);
    }
  };

  const handleRevokeShare = async (targetShare: CloudShareRecord) => {
    const stored = liveSharesRef.current.find(
      (item) => item.shareId === targetShare.shareId,
    );
    const ownerToken = targetShare.ownerToken || stored?.ownerToken;
    if (!ownerToken || ownerToken.trim().length < 16) {
      notify("An editing token is required to revoke this share.", true);
      return;
    }
    setLiveBusyId(targetShare.shareId);
    setDetailsBusy(true);
    try {
      const revokedRecord = await revokeCloudShare({
        shareId: targetShare.shareId,
        ownerToken,
      });
      setLiveShares((prev) =>
        prev.map((item) =>
          item.shareId === revokedRecord.shareId
            ? {
                ...item,
                ...revokedRecord,
                syncStatus: "revoked",
                lastSyncedAtMs: Date.now(),
              }
            : item,
        ),
      );
      setDetailsTarget((prev) =>
        prev && prev.shareId === revokedRecord.shareId
          ? {
              ...prev,
              ...revokedRecord,
              syncStatus: "revoked",
              lastSyncedAtMs: Date.now(),
            }
          : prev,
      );
      setSuccess((prev) =>
        prev && prev.shareId === revokedRecord.shareId ? revokedRecord : prev,
      );
      setViewer((prev) =>
        prev?.share && prev.share.shareId === revokedRecord.shareId
          ? { ...prev, share: revokedRecord }
          : prev,
      );
      notify("Share revoked immediately.");
    } catch (error) {
      notify(
        formatFriendlyError(error, "Could not revoke this share."),
        true,
      );
    } finally {
      setLiveBusyId(null);
      setDetailsBusy(false);
    }
  };

  const handleSaveToken = async (shareId: string, token: string) => {
    const clean = token.trim();
    if (clean.length < 16) {
      notify("Editing tokens are at least 16 characters.", true);
      return;
    }
    const fingerprint = await computeTokenFingerprint(clean);
    setLiveShares((prev) => {
      if (prev.some((item) => item.shareId === shareId)) {
        return updateLiveShareOwnerToken(prev, shareId, clean, fingerprint);
      }
      if (detailsTarget && detailsTarget.shareId === shareId) {
        return upsertLiveShare(
          prev,
          { ...detailsTarget, ownerToken: clean, ownerTokenFingerprint: fingerprint },
          { ownerToken: clean },
        );
      }
      return prev;
    });
    setDetailsTarget((prev) =>
      prev && prev.shareId === shareId
        ? { ...prev, ownerToken: clean, ownerTokenFingerprint: fingerprint }
        : prev,
    );
    setSuccess((prev) =>
      prev && prev.shareId === shareId
        ? { ...prev, ownerToken: clean, ownerTokenFingerprint: fingerprint }
        : prev,
    );
    setViewer((prev) =>
      prev?.share && prev.share.shareId === shareId
        ? {
            ...prev,
            share: {
              ...prev.share,
              ownerToken: clean,
              ownerTokenFingerprint: fingerprint,
            },
          }
        : prev,
    );
    notify("Editing token saved to this browser.");
  };

  const handleTrackExisting = async (shareId: string, ownerToken?: string) => {
    const remote = await fetchCloudShareMeta(shareId, { allowExpired: true });
    const cleanToken = ownerToken?.trim() || "";
    const fingerprint =
      cleanToken.length >= 16
        ? await computeTokenFingerprint(cleanToken)
        : undefined;
    const enriched: CloudShareRecord = {
      ...remote,
      ownerToken: cleanToken || undefined,
      ownerTokenFingerprint: fingerprint,
    };
    setLiveShares((prev) =>
      upsertLiveShare(prev, enriched, { ownerToken: cleanToken || undefined }),
    );
    notify(`Added "${remote.name}" to Live Shares.`);
  };

  const handleRemoveLiveShare = (shareId: string) => {
    setLiveShares((prev) => removeLiveShareEntry(prev, shareId));
    if (detailsTarget?.shareId === shareId) {
      setDetailsTarget(null);
      setDialog(null);
    }
    notify("Removed from Live Shares list.");
  };

  const handleOpenLiveShare = async (entry: LiveShareEntry) => {
    try {
      await openCloudRecord(entry);
    } catch (error) {
      notify(
        formatFriendlyError(error, "Could not open this share."),
        true,
      );
    }
  };

  const activeLiveCount = liveShares.filter((entry) => {
    const state = getLiveShareState(entry);
    return state === "active" || state === "expiring-soon";
  }).length;

  const ThemeIcon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;
  const searchActions = [
    {
      name: "Live shares",
      detail: "View active shares, copy editing tokens, and extend expiry",
      icon: Radio,
      action: () => {
        goLive();
      },
    },
    {
      name: "New share",
      detail: "Upload files or import a GitHub repository",
      icon: CloudUpload,
      action: () => {
        if (goHome()) setTimeout(() => fileInput.current?.click(), 60);
      },
    },
    {
      name: "Image gallery",
      detail: "Create a browsable gallery link from images",
      icon: ImageIcon,
      action: () => setDialog("images"),
    },
    {
      name: "PDF workspace",
      detail: "Share and inspect a PDF document",
      icon: FileText,
      action: () => setDialog("pdf"),
    },
    {
      name: "Example workspace",
      detail: "Browse, edit, and export a sample project",
      icon: Code2,
      action: openExample,
    },
  ].filter((action) =>
    `${action.name} ${action.detail}`
      .toLowerCase()
      .includes(searchTerm.toLowerCase()),
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner content-width">
          <a
            href="/"
            className="brand"
            onClick={(event) => {
              event.preventDefault();
              goHome();
            }}
            aria-label="ZipLink home"
          >
            <BrandMark />
            <span>
              ZipLink<span className="brand-period">.</span>
            </span>
          </a>
          <span className="brand-divider" />
          <nav className="primary-nav" aria-label="Primary navigation">
            <button
              className={page !== "live" ? "nav-active" : ""}
              onClick={goHome}
            >
              <FolderClosed size={15} />
              Workspace
            </button>
            <button
              className={page === "live" ? "nav-active" : ""}
              onClick={goLive}
            >
              <Radio size={15} />
              Live shares
              {activeLiveCount > 0 && (
                <span className="ml-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--blue)] px-1.5 text-[10.5px] font-bold leading-none text-white">
                  {activeLiveCount}
                </span>
              )}
            </button>
          </nav>
          <div className="topbar-actions">
            <button
              className="quick-search"
              onClick={() => setSearchOpen(true)}
              aria-label="Search workspace"
            >
              <Search size={16} />
              <kbd>
                <Command size={10} /> K
              </kbd>
            </button>
            <span className="action-divider" />
            <button className="help-link" onClick={() => setDialog("how")}>
              <CircleHelp size={15} />
              <span>How it works</span>
            </button>
            <div className="theme-control" ref={themeRef}>
              <button
                className={`theme-trigger ${themeMenu ? "is-active" : ""}`}
                onClick={() => setThemeMenu(!themeMenu)}
                aria-label="Change color theme"
                aria-expanded={themeMenu}
              >
                <ThemeIcon size={16} />
                <ChevronDown size={11} />
              </button>
              <AnimatePresence>
                {themeMenu && (
                  <motion.div
                    className="theme-menu"
                    initial={{ opacity: 0, y: -5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -5 }}
                  >
                    {(
                      [
                        { value: "light", label: "Light", Icon: Sun },
                        { value: "dark", label: "Dark", Icon: Moon },
                        { value: "system", label: "System", Icon: Monitor },
                      ] as const
                    ).map(({ value, label, Icon }) => (
                      <button
                        key={value}
                        className={theme === value ? "selected" : ""}
                        onClick={() => {
                          setTheme(value);
                          setThemeMenu(false);
                        }}
                      >
                        <Icon size={15} />
                        <span>{label}</span>
                        {theme === value && <Check size={14} />}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </header>

      <main>
        {page === "workspace" && (
          <div className="workspace-page content-width">
            <motion.section className="workspace-hero" {...rise}>
              <div className="hero-text">
                <div className="eyebrow">
                  <i />
                  ZIP & FILE SHARING
                </div>
                <h1>
                  One drop. <span>One link.</span>
                </h1>
                <p>
                  Share ZIP archives, folders, PDFs, and images with an expiring
                  link and QR code.
                </p>
              </div>
              <FlightArt />
            </motion.section>

            <div className="studio-grid">
              <motion.div
                className="upload-column"
                {...rise}
                transition={{ ...rise.transition, delay: 0.08 }}
              >
                <form className="upload-panel" onSubmit={handleSubmit}>
                  <ShineBorder
                    shineColor={["#3868ef", "#86a4ff", "#4e9479"]}
                    borderWidth={1.25}
                    duration={14}
                  />
                  <div className="upload-panel-body">
                    <div className="panel-heading">
                      <span className="heading-icon">
                        <CloudUpload size={22} strokeWidth={1.7} />
                      </span>
                      <div>
                        <h2>New share</h2>
                        <p>Upload files or import a public GitHub repository.</p>
                      </div>
                      <span className={`ready-status ${busy ? "working" : ""}`}>
                        <i />
                        {busy
                          ? "Uploading"
                          : selected.length
                            ? "Files ready"
                            : "Ready"}
                      </span>
                    </div>

                    <div
                      className="upload-tabs"
                      role="tablist"
                      aria-label="Upload method"
                    >
                      <button
                        type="button"
                        role="tab"
                        disabled={busy}
                        aria-selected={tab === "files"}
                        className={tab === "files" ? "active" : ""}
                        onClick={() => {
                          setTab("files");
                          setFormError("");
                        }}
                      >
                        <Upload size={15} />
                        Upload files
                        {tab === "files" && (
                          <motion.span
                            className="tab-underline"
                            layoutId="upload-tab"
                          />
                        )}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        disabled={busy}
                        aria-selected={tab === "github"}
                        className={tab === "github" ? "active" : ""}
                        onClick={() => {
                          setTab("github");
                          setFormError("");
                        }}
                      >
                        <Github size={15} />
                        Import from GitHub
                        {tab === "github" && (
                          <motion.span
                            className="tab-underline"
                            layoutId="upload-tab"
                          />
                        )}
                      </button>
                      <span className="tab-side-note">No account needed</span>
                    </div>

                    <AnimatePresence mode="wait" initial={false}>
                      {tab === "files" ? (
                        <motion.div
                          key="files"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.15 }}
                          className={`dropzone ${dragging ? "is-dragging" : ""} ${selected.length ? "has-files" : ""} ${busy ? "is-busy" : ""}`}
                          onDragEnter={(event) => {
                            event.preventDefault();
                            dragDepth.current++;
                            setDragging(true);
                          }}
                          onDragOver={(event) => event.preventDefault()}
                          onDragLeave={(event) => {
                            event.preventDefault();
                            dragDepth.current--;
                            if (dragDepth.current <= 0) setDragging(false);
                          }}
                          onDrop={(event) => {
                            event.preventDefault();
                            dragDepth.current = 0;
                            setDragging(false);
                            void collectDroppedFiles(event.dataTransfer)
                              .then((files) => handleSelection(files))
                              .catch((error) => {
                                const msg = formatFriendlyError(
                                  error,
                                  "Could not read dropped files.",
                                );
                                setFormError(msg);
                                notify(msg, true);
                              });
                          }}
                        >
                          {selected.length ? (
                            <div className="selected-files">
                              <div className="selection-heading">
                                <span>
                                  <Check size={15} />
                                  {selected.length === 1
                                    ? "1 file selected"
                                    : `${selected.length} files selected`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelected([]);
                                    setRawZipBlob(undefined);
                                    setFormError("");
                                  }}
                                  disabled={busy}
                                >
                                  Clear all
                                  <X size={12} />
                                </button>
                              </div>
                              <div className="selected-file-list">
                                {selected.slice(0, 3).map((file, index) => (
                                  <div
                                    className="selected-file"
                                    key={`${file.path}-${index}`}
                                  >
                                    <span className="selected-file-icon">
                                      {/\.(png|jpe?g|webp|gif|avif)$/i.test(
                                        file.path,
                                      ) ? (
                                        <ImageIcon size={19} />
                                      ) : /\.pdf$/i.test(file.path) ? (
                                        <FileText size={19} />
                                      ) : (
                                        <FileArchive size={19} />
                                      )}
                                    </span>
                                    <span className="selected-file-name">
                                      {file.path}
                                    </span>
                                    <span>{formatBytes(file.blob.size)}</span>
                                    <button
                                      type="button"
                                      className="icon-button"
                                      disabled={busy}
                                      aria-label={`Remove ${file.path}`}
                                      onClick={() => {
                                        setRawZipBlob(undefined);
                                        setSelected(
                                          selected.filter(
                                            (_, i) => i !== index,
                                          ),
                                        );
                                      }}
                                    >
                                      <X size={14} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                              <div className="selection-bottom">
                                <span>
                                  {selected.length > 3
                                    ? `+ ${selected.length - 3} more files`
                                    : `${formatBytes(selected.reduce((sum, file) => sum + file.blob.size, 0))} in total`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => fileInput.current?.click()}
                                  disabled={busy}
                                >
                                  <Plus size={13} />
                                  Choose different files
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="dropzone-pick"
                                onClick={() => fileInput.current?.click()}
                                disabled={busy}
                                aria-label="Choose files to share"
                              >
                                <FolderArt />
                                <strong>
                                  {dragging
                                    ? "Drop files to add them"
                                    : "Drop ZIP, PDF, folders, or images"}
                                </strong>
                              </button>
                              <div className="browse-line">
                                <span>or</span>
                                <button
                                  type="button"
                                  onClick={() => fileInput.current?.click()}
                                  disabled={busy}
                                >
                                  browse files
                                </button>
                                <span className="browse-dot" />
                                <button
                                  type="button"
                                  onClick={() => folderInput.current?.click()}
                                  disabled={busy}
                                >
                                  <FolderPlus size={13} />
                                  browse folder
                                </button>
                              </div>
                              <p className="file-types">
                                ZIP, PDF, images, or any files
                                <span />
                                Up to 50 MB
                              </p>
                            </>
                          )}
                          {busy && (
                            <div className="dropzone-loading">
                              <LoadingState
                                variant={
                                  busyLabel.toLowerCase().includes("checking")
                                    ? "Drive"
                                    : "Surfer"
                                }
                                label={busyLabel || "Uploading..."}
                              />
                              <span>
                                Preparing and uploading files.
                              </span>
                            </div>
                          )}
                        </motion.div>
                      ) : (
                        <motion.div
                          key="github"
                          className="github-panel"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.15 }}
                        >
                          <span className="github-large-icon">
                            <Github size={30} strokeWidth={1.4} />
                          </span>
                          <h3>Import a GitHub repository</h3>
                          <p>
                            Fetch a public repository into an expiring share link
                            with QR code.
                          </p>
                          <label htmlFor="github-url">
                            GitHub repository URL
                          </label>
                          <div className="github-input">
                            <Github size={16} />
                            <input
                              id="github-url"
                              type="url"
                              placeholder="https://github.com/owner/repository"
                              value={githubUrl}
                              onChange={(event) =>
                                setGithubUrl(event.target.value)
                              }
                              disabled={busy}
                              required
                            />
                          </div>
                          <span className="github-hint">
                            Public repositories only. Up to 500 files and 50 MB.
                          </span>
                          {busy && (
                            <div className="github-progress">
                              <LoadingState
                                variant="Surfer"
                                label={busyLabel || "Importing repository..."}
                              />
                            </div>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="share-options">
                      <div className="expiry-option">
                        <label htmlFor="link-expiration">
                          Link expiration
                          <button
                            type="button"
                            aria-label="About link expiration"
                            onClick={() => setDialog("limits")}
                          >
                            <Info size={12} />
                          </button>
                        </label>
                        <div className="select-wrap">
                          <Clock3 size={14} />
                          <select
                            id="link-expiration"
                            value={days}
                            onChange={(event) =>
                              setDays(Number(event.target.value))
                            }
                            disabled={busy}
                          >
                            <option value={1}>24 hours</option>
                            <option value={7}>7 days</option>
                            <option value={30}>30 days</option>
                          </select>
                          <ChevronDown size={13} />
                        </div>
                      </div>
                      <div className="password-option">
                        <div>
                          <label htmlFor="password-toggle">
                            <LockKeyhole size={13} />
                            Password protection
                          </label>
                          <button
                            id="password-toggle"
                            type="button"
                            className={`toggle ${passwordEnabled ? "on" : ""}`}
                            role="switch"
                            aria-checked={passwordEnabled}
                            aria-label="Password protection"
                            onClick={() => setPasswordEnabled(!passwordEnabled)}
                            disabled={busy}
                          >
                            <span />
                          </button>
                        </div>
                        <p>Encrypted in your browser before upload.</p>
                      </div>
                    </div>
                    <AnimatePresence>
                      {passwordEnabled && (
                        <motion.div
                          className="password-input-wrap"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                        >
                          <div className="password-input">
                            <LockKeyhole size={15} />
                            <input
                              aria-label="Share password"
                              type={passwordVisible ? "text" : "password"}
                              value={password}
                              onChange={(event) =>
                                setPassword(event.target.value)
                              }
                              placeholder="Set a password (at least 6 characters)"
                              autoComplete="new-password"
                              disabled={busy}
                            />
                            <button
                              type="button"
                              className="icon-button"
                              onClick={() =>
                                setPasswordVisible(!passwordVisible)
                              }
                              aria-label={
                                passwordVisible
                                  ? "Hide password"
                                  : "Show password"
                              }
                            >
                              {passwordVisible ? (
                                <EyeOff size={15} />
                              ) : (
                                <Eye size={15} />
                              )}
                            </button>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                    {!!sensitiveFiles.length && tab === "files" && (
                      <div className="sensitive-warning">
                        <ShieldCheck size={16} />
                        <div>
                          <strong>Sensitive filenames detected</strong>
                          <p>
                            {sensitiveFiles.length} filename
                            {sensitiveFiles.length > 1 ? "s" : ""} may contain
                            secrets. This is a filename check, not a full
                            security scan.
                          </p>
                          <label>
                            <input
                              type="checkbox"
                              checked={sensitiveApproved}
                              onChange={(event) =>
                                setSensitiveApproved(event.target.checked)
                              }
                            />
                            I have reviewed these files.
                          </label>
                        </div>
                      </div>
                    )}
                    {formError && (
                      <div className="form-error" role="alert">
                        <Info size={14} />
                        <span>{formError}</span>
                      </div>
                    )}
                    <button
                      className="primary-button create-share-button"
                      type="submit"
                      disabled={busy}
                    >
                      {busy ? (
                        <Loader2 size={17} className="spin" />
                      ) : (
                        <Link2 size={17} />
                      )}
                      <span>
                        {busy
                          ? busyLabel || "Uploading..."
                          : "Create share link"}
                      </span>
                      {!busy && <ArrowRight size={17} />}
                    </button>
                  </div>
                  <div className="upload-panel-footer">
                    <span>
                      <Globe size={13} />
                      Expiring links with optional password protection
                    </span>
                    <button type="button" onClick={() => setDialog("limits")}>
                      Upload limits
                      <ArrowUpRight size={12} />
                    </button>
                  </div>
                </form>
                <div className="upload-bottom-note">
                  <span>Want to test the viewer first?</span>
                  <button onClick={openExample}>
                    Open example workspace
                    <ArrowUpRight size={12} />
                  </button>
                </div>
              </motion.div>

              <motion.aside
                className="tool-column"
                {...rise}
                transition={{ ...rise.transition, delay: 0.15 }}
              >
                <section className="toolkit-panel">
                  <div className="toolkit-heading">
                    <Grid2X2 size={17} />
                    <h2>Toolkit</h2>
                    <span>3 tools</span>
                  </div>
                  <p className="toolkit-intro">
                    Focused viewers for images, PDFs, and source code.
                  </p>
                  <div className="tool-list">
                    <button
                      className="tool-row"
                      onClick={() => setDialog("images")}
                    >
                      <span className="tool-icon violet">
                        <ImageIcon size={21} strokeWidth={1.7} />
                      </span>
                      <span className="tool-copy">
                        <strong>
                          Image gallery<span className="new-label">NEW</span>
                        </strong>
                        <span>
                          Browsable grid for multi-image shares.
                        </span>
                      </span>
                      <ChevronRight size={16} className="tool-arrow" />
                    </button>
                    <button
                      className="tool-row"
                      onClick={() => setDialog("pdf")}
                    >
                      <span className="tool-icon peach">
                        <FileText size={21} strokeWidth={1.7} />
                      </span>
                      <span className="tool-copy">
                        <strong>PDF workspace</strong>
                        <span>Inline reader with zoom and search.</span>
                      </span>
                      <ChevronRight size={16} className="tool-arrow" />
                    </button>
                    <button className="tool-row" onClick={openExample}>
                      <span className="tool-icon blue">
                        <Code2 size={21} strokeWidth={1.7} />
                      </span>
                      <span className="tool-copy">
                        <strong>Code explorer</strong>
                        <span>Inspect, edit, and diff text files.</span>
                      </span>
                      <ChevronRight size={16} className="tool-arrow" />
                    </button>
                  </div>
                  <div className="toolkit-note">
                    <QrCode size={18} />
                    <span>
                      QR codes for every ZIP, PDF, and gallery.
                      <br />
                      <small>Scan to open on any screen.</small>
                    </span>
                    <button
                      aria-label="How ZipLink works"
                      onClick={() => setDialog("how")}
                    >
                      <ArrowUpRight size={15} />
                    </button>
                  </div>
                </section>
                <button
                  className="privacy-panel"
                  onClick={() => setDialog("privacy")}
                >
                  <div className="privacy-copy">
                    <span className="privacy-eyebrow">
                      <i />
                      PRIVATE BY DEFAULT
                    </span>
                    <strong>
                      Unlisted links.
                      <br />
                      Auto-expiring shares.
                    </strong>
                    <span>
                      No accounts or public directories.
                      <br />
                      Optional client-side encryption.
                    </span>
                  </div>
                  <LockArt />
                  <ArrowUpRight className="privacy-arrow" size={15} />
                </button>
              </motion.aside>
            </div>
          </div>
        )}

        {page === "live" && (
          <LiveSharesView
            shares={liveShares}
            syncing={liveSyncing}
            busyShareId={liveBusyId}
            onRefresh={() => refreshLiveShares(true)}
            onNewShare={goHome}
            onOpenShare={(entry) => void handleOpenLiveShare(entry)}
            onOpenQr={openQr}
            onOpenDetails={openDetailsModal}
            onExtend={handleExtendShare}
            onCopy={(text, label) => void handleCopyMessage(text, label)}
            onRemove={handleRemoveLiveShare}
            onTrackExisting={handleTrackExisting}
          />
        )}

        {page === "viewer" && viewer && (
          <WorkspaceViewer
            key={viewer.share?.shareId || viewer.title}
            initialFiles={viewer.files}
            title={viewer.title}
            example={viewer.example}
            protectedShare={!!viewer.share?.isPasswordProtected}
            sharing={busy}
            share={viewer.share || null}
            onDirtyChange={setViewerDirty}
            onBack={goHome}
            onNotify={notify}
            onQr={viewer.share ? () => openQr(viewer.share!) : undefined}
            onOpenDetails={
              viewer.share ? () => openDetailsModal(viewer.share!) : undefined
            }
            onShare={async (files) => {
              if (operation.current) return;
              operation.current = true;
              setBusy(true);
              try {
                await finishShare(
                  files,
                  viewer.title,
                  7,
                  viewer.password || "",
                );
              } catch (error) {
                notify(
                  formatFriendlyError(error, "Could not create share."),
                  true,
                );
              } finally {
                operation.current = false;
                setBusy(false);
              }
            }}
          />
        )}

        {page === "success" && success && (
          <motion.section className="success-page content-width" {...rise}>
            <div className="success-top">
              <div className="eyebrow">
                <i />
                SHARE CREATED
              </div>
              <h1>
                Your link is <span>ready.</span>
              </h1>
              <p>Copy the URL or scan the QR code to share these files.</p>
            </div>
            <div className="success-panel">
              <ShineBorder
                shineColor={["#3868ef", "#4e9479", "#86a4ff"]}
                borderWidth={1.25}
                duration={14}
              />
              <span className="success-check">
                <Check size={25} strokeWidth={2} />
              </span>
              <h2>Share link ready</h2>
              <p className="success-filename">
                {success.name}
                <span className="text-dot" />
                {success.fileCount} file{success.fileCount === 1 ? "" : "s"}
                <span className="text-dot" />
                {formatBytes(success.totalSizeBytes)}
              </p>
              <div className="success-link mb-5">
                <Link2 size={18} />
                <input
                  aria-label="Share link"
                  value={success.shareUrl}
                  readOnly
                  onClick={(event) => event.currentTarget.select()}
                />
                <button
                  className="primary-button"
                  onClick={async () => {
                    try {
                      await copyText(success.shareUrl);
                      setCopied(true);
                      notify("Link copied to clipboard.");
                    } catch (error) {
                      notify((error as Error).message, true);
                    }
                  }}
                >
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  {copied ? "Copied" : "Copy link"}
                </button>
              </div>
              <div className="success-details">
                <span>
                  <Clock3 size={14} />
                  {timeLeft(success.expiresAtMs)}
                </span>
                <span>
                  {success.isPasswordProtected ? (
                    <LockKeyhole size={14} />
                  ) : (
                    <ShieldCheck size={14} />
                  )}
                  {success.isPasswordProtected
                    ? "Password protected"
                    : "No password"}
                </span>
                <button onClick={() => openDetailsModal(success)}>
                  Advanced details
                  <ArrowUpRight size={11} />
                </button>
              </div>
              <div className="mt-4 text-left">
                <ExpiryTimer
                  variant="card"
                  expiresAt={new Date(success.expiresAtMs).toISOString()}
                  expiresAtMs={success.expiresAtMs}
                  createdAt={new Date(success.createdAtMs).toISOString()}
                  expiryOption={success.expiryOption}
                  actionSlot={
                    success.ownerToken && (
                      <button
                        type="button"
                        disabled={successExtending}
                        onClick={() =>
                          void handleExtendShare(success, { addDays: 7 })
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--soft)] px-2.5 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--blue)] hover:text-[var(--blue-text)] disabled:opacity-50"
                      >
                        {successExtending ? (
                          <Loader2 size={13} className="spin" />
                        ) : (
                          <CalendarPlus size={13} />
                        )}
                        Extend +7d
                      </button>
                    )
                  }
                />
              </div>
              {success.ownerToken && (
                <div className="mt-3 rounded-[11px] border border-[var(--line)] bg-[var(--soft)] p-3 text-left">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                      <KeyRound size={13} className="text-[var(--blue)]" />
                      Editing token
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSuccessTokenVisible((v) => !v)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--secondary)] hover:text-[var(--ink)]"
                      >
                        {successTokenVisible ? (
                          <EyeOff size={12} />
                        ) : (
                          <Eye size={12} />
                        )}
                        {successTokenVisible ? "Hide" : "Reveal"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyMessage(
                            success.ownerToken!,
                            "Editing token",
                          )
                        }
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--blue)] hover:text-[var(--blue-text)]"
                      >
                        <Copy size={12} />
                        Copy token
                      </button>
                    </div>
                  </div>
                  <code className="mt-2 block break-all rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--ink)]">
                    {successTokenVisible
                      ? success.ownerToken
                      : `${success.ownerToken.slice(0, 12)}••••••••••••••••${success.ownerToken.slice(-4)}`}
                  </code>
                  <p className="mt-1.5 text-[11px] text-[var(--muted)]">
                    Saved automatically in Live Shares so you can manage, copy,
                    or extend this share after closing this page.
                  </p>
                </div>
              )}
              <div className="success-actions">
                <button
                  className="primary-button"
                  onClick={() => setPage("viewer")}
                >
                  <FolderOpen size={16} />
                  Open workspace
                  <ArrowRight size={16} />
                </button>
                <button
                  className="secondary-button"
                  onClick={() => openQr(success)}
                >
                  <QrCode size={16} />
                  QR code
                </button>
                <button
                  className="secondary-button"
                  onClick={() => openDetailsModal(success)}
                >
                  <SlidersHorizontal size={15} />
                  Details & token
                </button>
                <button className="secondary-button" onClick={goLive}>
                  <Radio size={15} />
                  Live shares
                </button>
              </div>
            </div>
            <button
              className="text-button another-upload"
              onClick={() => {
                setSelected([]);
                setRawZipBlob(undefined);
                setPassword("");
                setPasswordEnabled(false);
                setFormError("");
                goHome();
              }}
            >
              <Plus size={15} />
              Share something else
            </button>
          </motion.section>
        )}

        {page === "loading" && (
          <div className="page-message">
            <LoadingState
              variant="Orbit"
              label={busyLabel || "Opening share..."}
            />
            <h1>Opening share</h1>
            <p>Downloading and unpacking files.</p>
          </div>
        )}
        {page === "error" && (
          <div className="page-message">
            <span className="page-message-icon">
              <Link2 size={29} />
            </span>
            <h1>Link unavailable</h1>
            <p>{routeError}</p>
            <button className="primary-button" onClick={goHome}>
              Back to workspace
              <ArrowRight size={15} />
            </button>
          </div>
        )}
      </main>

      <footer className="footer">
        <div className="content-width footer-inner">
          <div className="footer-brand">
            <BrandMark small />
            <strong>ZipLink</strong>
            <span className="footer-brand-divider" />
            <span>Temporary archive & file sharing.</span>
          </div>
          <div className="footer-links">
            <span>Unlisted expiring links.</span>
            <button onClick={() => setDialog("privacy")}>
              Privacy
              <ArrowUpRight size={11} />
            </button>
            <button onClick={() => setDialog("limits")}>
              Limits
              <ArrowUpRight size={11} />
            </button>
          </div>
        </div>
      </footer>

      <input
        ref={fileInput}
        type="file"
        multiple
        className="hidden-input"
        aria-label="Upload files"
        onChange={(event) => void handleSelection(event.target.files)}
      />
      <input
        ref={folderInput}
        type="file"
        multiple
        className="hidden-input"
        aria-label="Upload folder"
        {...{ webkitdirectory: "", directory: "" }}
        onChange={(event) => void handleSelection(event.target.files)}
      />
      <input
        ref={imageInput}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        className="hidden-input"
        aria-label="Upload images"
        onChange={(event) => void handleSelection(event.target.files, "images")}
      />
      <input
        ref={pdfInput}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden-input"
        aria-label="Upload PDF"
        onChange={(event) => void handleSelection(event.target.files, "pdf")}
      />

      <Modal
        open={dialog === "how"}
        title="How ZipLink works"
        subtitle="Upload files, set an expiry, and share a link or QR code."
        onClose={() => setDialog(null)}
      >
        <div className="how-steps">
          {[
            {
              number: "01",
              Icon: CloudUpload,
              title: "Select files or a repo.",
              text: "Upload files, folders, ZIPs, PDFs, images, or import a public GitHub repository.",
            },
            {
              number: "02",
              Icon: Link2,
              title: "Configure expiry and lock.",
              text: "Choose a 24-hour, 7-day, or 30-day lifetime and optional password encryption.",
            },
            {
              number: "03",
              Icon: Globe,
              title: "Share link or QR code.",
              text: "Copy the unlisted URL or scan the QR code to browse and download files.",
            },
          ].map((step) => (
            <div className="how-step" key={step.number}>
              <span className="step-number">{step.number}</span>
              <span className="step-icon">
                <step.Icon size={20} />
              </span>
              <div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="info-note">
          <Info size={16} />
          <p>
            Every share includes an unlisted URL and scannable QR code for
            archives up to 50 MB.
          </p>
        </div>
        <button
          className="primary-button modal-full-button"
          onClick={() => {
            setDialog(null);
            if (page !== "workspace") goHome();
          }}
        >
          Start sharing
          <ArrowRight size={16} />
        </button>
      </Modal>

      <Modal
        open={dialog === "privacy"}
        title="Privacy & security"
        subtitle="How ZipLink protects uploaded files."
        onClose={() => setDialog(null)}
      >
        <div className="privacy-details">
          <div>
            <Link2 size={20} />
            <div>
              <h3>Unlisted random links.</h3>
              <p>
                Shares use a 24-character random ID with directory listing
                disabled, so links cannot be browsed or enumerated.
              </p>
            </div>
          </div>
          <div>
            <LockKeyhole size={20} />
            <div>
              <h3>Client-side encryption when you want it.</h3>
              <p>
                Password-protected shares are encrypted in your browser using
                AES-256-GCM and a PBKDF2-derived key before upload. Your
                password is never stored or transmitted.
              </p>
            </div>
          </div>
          <div>
            <Clock3 size={20} />
            <div>
              <h3>Automatic link expiration.</h3>
              <p>
                Expired links are blocked from opening or downloading chunks.
                Choose 24 hours, 7 days, or 30 days on every upload.
              </p>
            </div>
          </div>
        </div>
        <div className="info-note">
          <Info size={16} />
          <p>
            Uploaded code is never executed. Filename warnings are not antivirus
            or a complete secrets scan.
          </p>
        </div>
      </Modal>

      <Modal
        open={dialog === "limits"}
        title="Upload limits"
        subtitle="File counts, archive sizes, and retention windows."
        onClose={() => setDialog(null)}
      >
        <div className="limits-table">
          {[
            ["Files per share", "500 files"],
            ["Upload limit", "50 MB compressed"],
            ["Extracted ZIP limit", "150 MB"],
            ["Text preview & context budget", "512 KB"],
            ["Link expiration", "24 hours, 7 or 30 days"],
          ].map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
        <div className="info-note">
          <ShieldCheck size={17} />
          <p>
            All file types can be stored. Code, Markdown, images, and PDFs
            support inline previews.
          </p>
        </div>
      </Modal>

      <Modal
        open={dialog === "images"}
        title="Image gallery"
        subtitle="Bundle images into a single browsable link."
        onClose={() => setDialog(null)}
      >
        <button
          className="tool-upload-zone image-upload-zone"
          onClick={() => imageInput.current?.click()}
        >
          <span>
            <ImageIcon size={34} strokeWidth={1.3} />
          </span>
          <strong>Select images to share</strong>
          <p>Create a multi-image gallery link.</p>
          <span className="secondary-button">
            <Plus size={14} />
            Choose images
          </span>
          <small>PNG, JPG, WebP, GIF, AVIF. Up to 50 MB total.</small>
        </button>
        <div className="tool-modal-note">
          <ShieldCheck size={14} />
          <span>Original quality, original files. Nothing gets resized.</span>
        </div>
      </Modal>

      <Modal
        open={dialog === "pdf"}
        title="PDF workspace"
        subtitle="Share a document with an inline reader."
        onClose={() => setDialog(null)}
      >
        <button
          className="tool-upload-zone pdf-upload-zone"
          onClick={() => pdfInput.current?.click()}
        >
          <span>
            <FileText size={34} strokeWidth={1.3} />
          </span>
          <strong>Select a PDF to share</strong>
          <p>
            View, zoom, search, and download in the browser.
          </p>
          <span className="secondary-button">
            <Plus size={14} />
            Choose a PDF
          </span>
          <small>PDF documents up to 50 MB.</small>
        </button>
        <div className="tool-modal-note">
          <LockKeyhole size={14} />
          <span>
            Your document stays unchanged. Passwords on the original PDF stay
            intact.
          </span>
        </div>
      </Modal>

      <Modal
        open={dialog === "qr"}
        title="QR code"
        subtitle={qrTarget?.name || "Scan to open share"}
        onClose={() => setDialog(null)}
      >
        <div className="qr-content">
          {qrImage ? (
            <>
              <div className="qr-image">
                <img
                  src={qrImage}
                  alt={`QR code to open ${qrTarget?.name}`}
                />
              </div>
              <p>
                Scan with a phone camera to open this share link.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  className="primary-button"
                  onClick={() => {
                    const a = document.createElement("a");
                    a.href = qrImage;
                    a.download = "ziplink-qr.png";
                    a.click();
                  }}
                >
                  <Download size={15} />
                  Download QR
                </button>
                {qrTarget && (
                  <button
                    className="secondary-button"
                    onClick={() => {
                      void saveShareCardPng({
                        shareUrl: qrTarget.shareUrl,
                        archiveName: qrTarget.name,
                        totalFiles: qrTarget.fileCount,
                        kind: qrTarget.kind === "images" ? "image" : qrTarget.kind,
                        expiresAt: new Date(qrTarget.expiresAtMs).toISOString(),
                      }).catch((err) =>
                        notify((err as Error).message, true),
                      );
                    }}
                  >
                    <ImageIcon size={15} />
                    Share card PNG
                  </button>
                )}
              </div>
            </>
          ) : qrError ? (
            <>
              <span className="qr-unavailable">
                <QrCode size={38} strokeWidth={1.2} />
              </span>
              <h3>Could not generate QR code.</h3>
              <p>{qrError}</p>
            </>
          ) : (
            <LoadingState variant="Dots" label="Generating QR code" />
          )}
        </div>
      </Modal>

      <Modal
        open={searchOpen}
        title="Quick actions"
        onClose={() => setSearchOpen(false)}
      >
        <div className="command-search">
          <Search size={19} />
          <input
            ref={searchInput}
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Find a tool or action..."
            aria-label="Search tools"
          />
          <kbd>ESC</kbd>
        </div>
        <div className="search-results">
          <span className="search-results-label">
            {searchTerm ? "MATCHING RESULTS" : "ACTIONS"}
          </span>
          {searchActions.map((action, index) => (
            <button
              key={`${action.name}-${index}`}
              onClick={() => {
                setSearchOpen(false);
                action.action();
              }}
            >
              <span>
                <action.icon size={19} />
              </span>
              <span>
                <strong>{action.name}</strong>
                <small>{action.detail}</small>
              </span>
              <ArrowUpRight size={15} />
            </button>
          ))}
          {!searchActions.length && (
            <p className="search-empty">No matches yet. Try another word.</p>
          )}
        </div>
      </Modal>

      <Modal
        open={!!lockedShare}
        title="Password required"
        subtitle={`${lockedShare?.name || "This share"} is password protected.`}
        onClose={() => {
          setLockedShare(null);
          if (page === "loading") goHome();
        }}
      >
        <form
          className="unlock-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!lockedShare || busy) return;
            setBusy(true);
            setUnlockError("");
            try {
              await openCloudRecord(lockedShare, unlockPassword, false);
            } catch (error) {
              setUnlockError(
                formatFriendlyError(error, "Could not unlock this share."),
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <span className="unlock-icon">
            <LockKeyhole size={29} />
          </span>
          <label htmlFor="unlock-password">Share password</label>
          <input
            id="unlock-password"
            type="password"
            value={unlockPassword}
            onChange={(event) => setUnlockPassword(event.target.value)}
            placeholder="The password from your sender"
            required
            autoComplete="current-password"
          />
          {unlockError && (
            <p className="form-error" role="alert">
              {unlockError}
            </p>
          )}
          <button className="primary-button modal-full-button" disabled={busy}>
            {busy ? (
              <Loader2 className="spin" size={16} />
            ) : (
              <LockKeyhole size={16} />
            )}
            Open share
            <ArrowRight size={16} />
          </button>
          <p className="modal-small-note">
            Decrypted locally in your browser using the sender's password.
          </p>
        </form>
      </Modal>

      <ShareDetailsModal
        open={dialog === "details"}
        share={detailsTarget}
        busy={detailsBusy}
        onClose={() => setDialog(null)}
        onCopy={(text, label) => void handleCopyMessage(text, label)}
        onOpenWorkspace={(target) => {
          setDialog(null);
          void handleOpenLiveShare({
            ...target,
            savedAtMs: Date.now(),
            lastSyncedAtMs: Date.now(),
            syncStatus: "synced",
          });
        }}
        onOpenQr={(target) => {
          openQr(target);
        }}
        onExtend={handleExtendShare}
        onRevoke={handleRevokeShare}
        onSaveToken={handleSaveToken}
      />

      <AnimatePresence>
        {toast && (
          <motion.div
            className={`toast ${toast.error ? "toast-error" : ""}`}
            role="status"
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10 }}
          >
            <span>
              {toast.error ? <Info size={17} /> : <Check size={17} />}
            </span>
            <p>{toast.message}</p>
            <button
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <AppContent />
      </MotionConfig>
    </ErrorBoundary>
  );
}
