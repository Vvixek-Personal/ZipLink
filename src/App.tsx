import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Cloud,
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
  Link2,
  Loader2,
  LockKeyhole,
  Monitor,
  Moon,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Sun,
  Upload,
  X,
} from "lucide-react";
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
import { ErrorBoundary } from "./components/ErrorBoundary";
import {
  collectDroppedFiles,
  copyText,
  createCloudShare,
  exampleFiles,
  fetchCloudShareMeta,
  formatBytes,
  importGitHub,
  openCloudShare,
  prepareFiles,
  timeLeft,
} from "./lib/shares";
import { saveShareCardPng } from "./utils/qrShare";
import type { CloudShareRecord, DialogKind, WorkspaceFile } from "./types";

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

function formatFriendlyError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : String(error || "");
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === "string") {
      if (parsed.error.includes("Missing or insufficient permissions")) {
        return "Cloud sharing permissions are unavailable right now. Make sure Firestore rules are deployed for this project.";
      }
      return parsed.error;
    }
  } catch {
    // Not a JSON FirestoreErrorInfo payload
  }
  return raw;
}

function AppContent() {
  const [page, setPage] = useState<
    "workspace" | "viewer" | "success" | "loading" | "error"
  >(() => (extractRouteShareId() ? "loading" : "workspace"));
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
    if (record.isPasswordProtected && !secret) {
      setLockedShare(record);
      setUnlockPassword("");
      setUnlockError("");
      setPage("workspace");
      return;
    }
    try {
      setBusyLabel("Loading cloud share...");
      const files = await openCloudShare({
        record,
        password: secret,
        onProgress: setBusyLabel,
      });
      setViewer({
        files,
        title: record.name,
        share: record,
        password: secret,
      });
      setPage("viewer");
      setLockedShare(null);
      if (
        updateLocation &&
        window.location.pathname !== `/s/${record.shareId}`
      ) {
        window.history.pushState(
          {},
          "",
          `/s/${encodeURIComponent(record.shareId)}`,
        );
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      const msg = formatFriendlyError(error, "Could not open this cloud share.");
      if (record.isPasswordProtected) {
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
        setPage("workspace");
        return;
      }
      setPage("loading");
      setBusyLabel("Connecting to cloud share...");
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
          `${prepared.files.length === 1 ? "Your file is" : `${prepared.files.length} files are`} ready. Create a cloud link when you're ready.`,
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
          notify("Repository link added. Ready to import when you are.");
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
        "Cloud upload failed. Please try again.",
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
      title: "a-fresh-start.zip",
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

  const ThemeIcon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;
  const searchActions = [
    {
      name: "Create a new cloud share",
      detail: "Upload files or import a GitHub repository",
      icon: CloudUpload,
      action: () => {
        if (goHome()) setTimeout(() => fileInput.current?.click(), 60);
      },
    },
    {
      name: "Image gallery",
      detail: "A clean gallery link for your images",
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
      name: "Explore an example project",
      detail: "Browse, edit, and share code",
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
            <button className="nav-active" onClick={goHome}>
              <FolderClosed size={15} />
              Workspace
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
                  CLOUD FILE SHARING
                </div>
                <h1>
                  One drop. <span>One cloud link.</span>
                </h1>
                <p>
                  Share ZIP archives, folders, PDFs, and images online. Opens on
                  any device and any network.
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
                        <h2>Create a cloud share</h2>
                        <p>Upload once. Share across every device and network.</p>
                      </div>
                      <span className={`ready-status ${busy ? "working" : ""}`}>
                        <i />
                        {busy
                          ? "Uploading"
                          : selected.length
                            ? "Files ready"
                            : "Cloud ready"}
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
                                    ? "Your file is ready"
                                    : `${selected.length} files, ready to upload`}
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
                                    ? "A little closer. Drop them here."
                                    : "Drop your files. We will host them."}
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
                                label={busyLabel || "Uploading to cloud..."}
                              />
                              <span>
                                Syncing your files to cloud storage.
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
                          <h3>A whole project. One cloud link.</h3>
                          <p>
                            Import a public repository and publish an instant
                            share link with QR code.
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
                        <p>Encrypted before reaching the cloud.</p>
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
                          <strong>A quick check before you share.</strong>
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
                          ? busyLabel || "Uploading to cloud..."
                          : "Create cloud share link"}
                      </span>
                      {!busy && <ArrowRight size={17} />}
                    </button>
                  </div>
                  <div className="upload-panel-footer">
                    <span>
                      <Globe size={13} />
                      Cloud-hosted. Accessible from any device.
                    </span>
                    <button type="button" onClick={() => setDialog("limits")}>
                      Upload limits
                      <ArrowUpRight size={12} />
                    </button>
                  </div>
                </form>
                <div className="upload-bottom-note">
                  <span>Less sending. More sharing.</span>
                  <button onClick={openExample}>
                    Take a look around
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
                    <h2>Sharing toolkit</h2>
                    <span>3 tools</span>
                  </div>
                  <p className="toolkit-intro">
                    A few good tools. A smoother cloud handoff.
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
                          Your images. A beautiful, browsable gallery.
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
                        <span>One place to read and share documents.</span>
                      </span>
                      <ChevronRight size={16} className="tool-arrow" />
                    </button>
                    <button className="tool-row" onClick={openExample}>
                      <span className="tool-icon blue">
                        <Code2 size={21} strokeWidth={1.7} />
                      </span>
                      <span className="tool-copy">
                        <strong>Code explorer</strong>
                        <span>Browse, edit, and share your projects.</span>
                      </span>
                      <ChevronRight size={16} className="tool-arrow" />
                    </button>
                  </div>
                  <div className="toolkit-note">
                    <QrCode size={18} />
                    <span>
                      QR codes for every ZIP, PDF, and gallery.
                      <br />
                      <small>Scan from any phone or network to open.</small>
                    </span>
                    <button
                      aria-label="Learn about cloud sharing"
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
                      PRIVATE BY DESIGN
                    </span>
                    <strong>
                      Unlisted cloud links.
                      <br />
                      Your peace of mind.
                    </strong>
                    <span>
                      No accounts. No public directories.
                      <br />
                      Encrypted cloud handoffs on your terms.
                    </span>
                  </div>
                  <LockArt />
                  <ArrowUpRight className="privacy-arrow" size={15} />
                </button>
              </motion.aside>
            </div>
          </div>
        )}

        {page === "viewer" && viewer && (
          <WorkspaceViewer
            key={viewer.share?.shareId || viewer.title}
            initialFiles={viewer.files}
            title={viewer.title}
            example={viewer.example}
            protectedShare={!!viewer.share?.isPasswordProtected}
            sharing={busy}
            onDirtyChange={setViewerDirty}
            onBack={goHome}
            onNotify={notify}
            onQr={viewer.share ? () => openQr(viewer.share!) : undefined}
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
                  formatFriendlyError(error, "Could not create cloud share."),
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
                READY FOR ANY DEVICE & NETWORK
              </div>
              <h1>
                Good things. <span>Shared online.</span>
              </h1>
              <p>Your cloud link and QR code are live and ready to share.</p>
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
              <h2>Your cloud link is ready.</h2>
              <p className="success-filename">
                {success.name}
                <span className="text-dot" />
                {success.fileCount} file{success.fileCount === 1 ? "" : "s"}
                <span className="text-dot" />
                {formatBytes(success.totalSizeBytes)}
              </p>
              <div className="success-link">
                <Link2 size={18} />
                <input
                  aria-label="Your cloud share link"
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
                      notify(
                        "Cloud link copied. Open it on any device or network.",
                      );
                    } catch (error) {
                      notify((error as Error).message, true);
                    }
                  }}
                >
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  {copied ? "Copied" : "Copy link"}
                </button>
              </div>
              <div className="share-link-explanation">
                <span>
                  <Cloud size={16} />
                </span>
                <div>
                  <strong>Hosted in the cloud. No local-only limits.</strong>
                  <p>
                    Anyone with this link or QR code can open and download these
                    files from any browser, phone, or network until it expires.
                  </p>
                </div>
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
                <button onClick={() => setDialog("privacy")}>
                  Privacy details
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
                />
              </div>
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
              label={busyLabel || "Opening your cloud handoff."}
            />
            <h1>Opening your cloud handoff.</h1>
            <p>Fetching your files from the cloud.</p>
          </div>
        )}
        {page === "error" && (
          <div className="page-message">
            <span className="page-message-icon">
              <Link2 size={29} />
            </span>
            <h1>This link needs a fresh start.</h1>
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
            <span>Cloud file handoffs.</span>
          </div>
          <div className="footer-links">
            <span>Accessible from any device and network.</span>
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
        title="Cloud sharing, without the friction."
        subtitle="No accounts. No local-only browser locks. Just a link."
        onClose={() => setDialog(null)}
      >
        <div className="how-steps">
          {[
            {
              number: "01",
              Icon: CloudUpload,
              title: "Drop something good.",
              text: "Choose files, a folder, a ZIP, a PDF, images, or import a public GitHub repository.",
            },
            {
              number: "02",
              Icon: Link2,
              title: "Hosted online automatically.",
              text: "Set an expiration and optional password. Your archive is uploaded to Cloud Firestore.",
            },
            {
              number: "03",
              Icon: Globe,
              title: "Open from any device.",
              text: "Copy the link or scan the QR code from any phone, laptop, or network to browse and download.",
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
            Every share gets a dedicated cloud URL and scannable QR code — even
            large ZIP archives up to 50 MB.
          </p>
        </div>
        <button
          className="primary-button modal-full-button"
          onClick={() => {
            setDialog(null);
            if (page !== "workspace") goHome();
          }}
        >
          Make your first cloud handoff
          <ArrowRight size={16} />
        </button>
      </Modal>

      <Modal
        open={dialog === "privacy"}
        title="Your files. Your peace of mind."
        subtitle="How ZipLink handles your cloud handoffs."
        onClose={() => setDialog(null)}
      >
        <div className="privacy-details">
          <div>
            <Cloud size={20} />
            <div>
              <h3>Unlisted cloud storage.</h3>
              <p>
                Shares are uploaded to Cloud Firestore under a 24-character
                random ID. Directory listing is blocked at the database rules
                level — nobody can browse or discover your link.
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
        title="Room for the good stuff."
        subtitle="Generous enough for a handoff. Thoughtful enough to stay fast."
        onClose={() => setDialog(null)}
      >
        <div className="limits-table">
          {[
            ["Files per share", "500 files"],
            ["Cloud upload limit", "50 MB compressed"],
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
            All file types can be stored. Code, Markdown, images, and PDFs have
            focused previews. Every share includes a short cloud link and QR code.
          </p>
        </div>
      </Modal>

      <Modal
        open={dialog === "images"}
        title="Every image deserves a good home."
        subtitle="A clean, scrollable gallery. Shared in the cloud."
        onClose={() => setDialog(null)}
      >
        <button
          className="tool-upload-zone image-upload-zone"
          onClick={() => imageInput.current?.click()}
        >
          <span>
            <ImageIcon size={34} strokeWidth={1.3} />
          </span>
          <strong>A little collection. A lovely gallery.</strong>
          <p>Choose your images to create a cloud gallery link.</p>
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
        title="A little more room for your documents."
        subtitle="A focused reader. Hosted online. One simple handoff."
        onClose={() => setDialog(null)}
      >
        <button
          className="tool-upload-zone pdf-upload-zone"
          onClick={() => pdfInput.current?.click()}
        >
          <span>
            <FileText size={34} strokeWidth={1.3} />
          </span>
          <strong>Give your PDF a place to land.</strong>
          <p>
            Read, zoom, search, and download from any device or browser.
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
        title="Scan from any device."
        subtitle={qrTarget?.name || "Your cloud share, ready to scan."}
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
                Scan with any phone camera to open this cloud share from any
                network.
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
        title="A shortcut to the good stuff."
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
            {searchTerm ? "MATCHING RESULTS" : "JUMP RIGHT IN"}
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
        title="A little privacy goes a long way."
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
            Open cloud share
            <ArrowRight size={16} />
          </button>
          <p className="modal-small-note">
            Decrypted locally in your browser using the sender's password.
          </p>
        </form>
      </Modal>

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
