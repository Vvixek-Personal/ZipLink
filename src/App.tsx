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
  Grid2X2,
  HardDrive,
  Image as ImageIcon,
  Info,
  Link2,
  Loader2,
  LockKeyhole,
  Monitor,
  Moon,
  MoreHorizontal,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Github } from "./components/GithubIcon";
import QRCode from "qrcode";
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
import {
  collectDroppedFiles,
  copyText,
  createShare,
  deleteShare,
  exampleFiles,
  formatBytes,
  getShareUrl,
  getShares,
  importGitHub,
  openShare,
  prepareFiles,
  readLocationShare,
  timeLeft,
  unpackZip,
  updateShare,
} from "./lib/shares";
import type { ExpiryOption } from "./shared/types";
import type { DialogKind, ShareRecord, WorkspaceFile } from "./types";

type Theme = "light" | "dark" | "system";
type ViewerState = {
  files: WorkspaceFile[];
  title: string;
  share?: ShareRecord;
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

function AppContent() {
  const [page, setPage] = useState<
    "workspace" | "viewer" | "success" | "loading" | "error"
  >(() =>
    new URLSearchParams(window.location.search).has("share") ||
    /^\/s\/[^/]+/.test(window.location.pathname)
      ? "loading"
      : "workspace",
  );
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
  const [shares, setShares] = useState<ShareRecord[]>([]);
  const [recentQuery, setRecentQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [viewerDirty, setViewerDirty] = useState(false);
  const [success, setSuccess] = useState<ShareRecord | null>(null);
  const [shareUrl, setShareUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    error?: boolean;
  } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [lockedShare, setLockedShare] = useState<ShareRecord | null>(null);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [unlockError, setUnlockError] = useState("");
  const [qrTarget, setQrTarget] = useState<ShareRecord | null>(null);
  const [qrImage, setQrImage] = useState("");
  const [qrError, setQrError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ShareRecord | null>(null);
  const [rowMenu, setRowMenu] = useState<string | null>(null);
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
  const refreshShares = () =>
    getShares()
      .then(setShares)
      .catch((error) => notify(error.message, true));
  const basePath = () =>
    window.location.pathname.startsWith("/s/") ? "/" : window.location.pathname;
  const goHome = () => {
    if (
      viewerDirty &&
      !window.confirm("Discard your unsaved changes and leave this workspace?")
    )
      return false;
    setViewerDirty(false);
    setPage("workspace");
    setDialog(null);
    setSuccess(null);
    setRowMenu(null);
    window.history.pushState({}, "", basePath());
    window.scrollTo({ top: 0, behavior: "smooth" });
    return true;
  };
  const goToRecents = () => {
    if (page !== "workspace" && !goHome()) return;
    setTimeout(
      () =>
        document
          .getElementById("recent-shares")
          ?.scrollIntoView({ behavior: "smooth", block: "center" }),
      80,
    );
  };

  const showRecord = async (
    record: ShareRecord,
    secret = "",
    updateLocation = true,
  ) => {
    if (
      viewerDirty &&
      !window.confirm("Discard your unsaved changes and open another share?")
    )
      return;
    if (record.expiresAt <= Date.now()) {
      notify("This share has expired. Create a fresh share to continue.", true);
      return;
    }
    if (record.protection && !secret) {
      setLockedShare(record);
      setUnlockPassword("");
      setUnlockError("");
      return;
    }
    try {
      const files = await openShare(record, secret);
      setViewer({ files, title: record.name, share: record, password: secret });
      setPage("viewer");
      setLockedShare(null);
      setRowMenu(null);
      if (
        updateLocation &&
        new URLSearchParams(window.location.search).get("share") !== record.id
      )
        window.history.pushState(
          {},
          "",
          `${window.location.pathname}?share=${record.id}`,
        );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      if (record.protection) setUnlockError((error as Error).message);
      else notify((error as Error).message, true);
    }
  };

  useEffect(() => {
    void refreshShares();
    const loadRoute = async () => {
      const serverShareMatch = window.location.pathname.match(/^\/s\/([^/]+)/);
      const hasQueryShare = new URLSearchParams(window.location.search).has("share");
      if (!hasQueryShare && !serverShareMatch) {
        setPage("workspace");
        return;
      }
      setPage("loading");
      try {
        if (hasQueryShare) {
          const record = await readLocationShare();
          if (record) {
            if (record.expiresAt < Date.now())
              throw new Error(
                "This share has expired. Ask the sender for a fresh link.",
              );
            if (record.protection) {
              setLockedShare(record);
              setPage("workspace");
            } else {
              const files = await openShare(record);
              setViewer({ files, title: record.name, share: record });
              setPage("viewer");
            }
          }
          return;
        }
        if (serverShareMatch) {
          const shareId = decodeURIComponent(serverShareMatch[1]);
          const metaRes = await fetch(`/api/shares/${encodeURIComponent(shareId)}`);
          if (!metaRes.ok) {
            const payload = await metaRes.json().catch(() => null);
            throw new Error(
              payload?.error || "This share link is unavailable or has expired.",
            );
          }
          const meta = await metaRes.json();
          const zipRes = await fetch(`/api/shares/${encodeURIComponent(shareId)}/download.zip`);
          if (!zipRes.ok) {
            throw new Error("Could not load files for this share.");
          }
          const zipBlob = await zipRes.blob();
          const files = await unpackZip(zipBlob);
          setViewer({ files, title: meta.archiveName || `${shareId}.zip` });
          setPage("viewer");
        }
      } catch (error) {
        setRouteError((error as Error).message);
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
        setRowMenu(null);
      }
    };
    const onClick = (event: MouseEvent) => {
      if (!themeRef.current?.contains(event.target as Node))
        setThemeMenu(false);
      if (!(event.target as HTMLElement).closest(".row-menu-wrap"))
        setRowMenu(null);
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
    getShareUrl(qrTarget)
      .then(async (url) => {
        if (!qrTarget.portable)
          throw new Error(
            "This share is stored on this device only. Download the ZIP to send it to someone else.",
          );
        if (url.length > 2200)
          throw new Error(
            "This share contains more data than a QR code can hold. Copy its portable link instead; it includes all of your files.",
          );
        const image = await QRCode.toDataURL(url, {
          width: 300,
          margin: 2,
          color: { dark: "#192c56", light: "#ffffff" },
          errorCorrectionLevel: "M",
        });
        if (!cancelled) setQrImage(image);
      })
      .catch((error) => {
        if (!cancelled) setQrError(error.message);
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
      if (!prepared.length)
        throw new Error("This archive is empty. Add a file and try again.");
      setSelected(prepared);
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
      if (kind)
        notify(
          `${prepared.length === 1 ? "Your file is" : `${prepared.length} files are`} ready. Create a link when you're ready.`,
        );
    } catch (error) {
      setFormError((error as Error).message);
      notify((error as Error).message, true);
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
      )
        return;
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
    expiration: number,
    secret: string,
  ) => {
    setBusyLabel(
      secret ? "Encrypting your files..." : "Preparing your handoff...",
    );
    const record = await createShare(files, name, expiration, secret);
    const url = await getShareUrl(record);
    setSuccess(record);
    setShareUrl(url);
    setCopied(false);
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
    await refreshShares();
    window.history.pushState({}, "", window.location.pathname);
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
        );
      } else
        await finishShare(
          selected,
          selectionName,
          days,
          passwordEnabled ? password : "",
        );
    } catch (error) {
      setFormError((error as Error).message);
    } finally {
      operation.current = false;
      setBusy(false);
    }
  };

  const openExample = () => {
    if (
      viewerDirty &&
      !window.confirm("Discard your unsaved changes and open the example?")
    )
      return;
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
  const copyRecord = async (record: ShareRecord) => {
    try {
      await copyText(await getShareUrl(record));
      notify(
        record.portable
          ? "Portable link copied. Your files travel with the link."
          : "Local link copied. This link opens only on this device.",
      );
    } catch (error) {
      notify((error as Error).message, true);
    }
  };
  const openQr = (record: ShareRecord) => {
    setQrTarget(record);
    setDialog("qr");
  };
  const filteredShares = shares.filter((share) =>
    share.name.toLowerCase().includes(recentQuery.toLowerCase()),
  );
  const visibleShares = showAll ? filteredShares : filteredShares.slice(0, 3);
  const ThemeIcon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;
  const searchActions = [
    {
      name: "Create a new share",
      detail: "Upload files or import a repository",
      icon: CloudUpload,
      action: () => {
        if (goHome()) setTimeout(() => fileInput.current?.click(), 60);
      },
    },
    {
      name: "Image gallery",
      detail: "A beautiful home for your images",
      icon: ImageIcon,
      action: () => setDialog("images"),
    },
    {
      name: "PDF workspace",
      detail: "Open and share a document",
      icon: FileText,
      action: () => setDialog("pdf"),
    },
    {
      name: "Explore an example project",
      detail: "Browse, edit, and export code",
      icon: Code2,
      action: openExample,
    },
    ...shares.map((share) => ({
      name: share.name,
      detail: `${share.fileCount} file${share.fileCount === 1 ? "" : "s"} - ${timeLeft(share.expiresAt)}`,
      icon: FileArchive,
      action: () => void showRecord(share),
    })),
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
            href={window.location.pathname}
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
            <button onClick={goToRecents}>Recent shares</button>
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
                  YOUR SHARING WORKSPACE
                </div>
                <h1>
                  One drop. <span>One link.</span>
                </h1>
                <p>
                  Good things are meant to be shared. Files, projects, and
                  everything in between.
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
                        <h2>Create a share</h2>
                        <p>A small upload. A world of possibilities.</p>
                      </div>
                      <span className={`ready-status ${busy ? "working" : ""}`}>
                        <i />
                        {busy
                          ? "Working"
                          : selected.length
                            ? "Files ready"
                            : "Ready when you are"}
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
                                setFormError(error.message);
                                notify(error.message, true);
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
                                    : `${selected.length} files, ready to go`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelected([]);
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
                                      onClick={() =>
                                        setSelected(
                                          selected.filter(
                                            (_, i) => i !== index,
                                          ),
                                        )
                                      }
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
                                    : "Drop your files. We will do the rest."}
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
                                label={busyLabel || "Preparing your handoff..."}
                              />
                              <span>
                                Keeping every file in its right place.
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
                          <h3>A whole project. One simple link.</h3>
                          <p>
                            Import a public repository, with its structure
                            intact.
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
                        <p>A little extra peace of mind.</p>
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
                          ? busyLabel || "Preparing your share..."
                          : "Create share link"}
                      </span>
                      {!busy && <ArrowRight size={17} />}
                    </button>
                  </div>
                  <div className="upload-panel-footer">
                    <span>
                      <ShieldCheck size={13} />
                      Unlisted by default. Yours to control.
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
                    A few good tools. A smoother handoff.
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
                        <span>Browse, edit, and export your projects.</span>
                      </span>
                      <ChevronRight size={16} className="tool-arrow" />
                    </button>
                  </div>
                  <div className="toolkit-note">
                    <QrCode size={18} />
                    <span>
                      One link. Ready for the next person.
                      <br />
                      <small>Small files travel right inside your link.</small>
                    </span>
                    <button
                      aria-label="Learn about portable sharing"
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
                      Your files.
                      <br />
                      Your peace of mind.
                    </strong>
                    <span>
                      No accounts. No public directories.
                      <br />
                      Just a link, and a little more control.
                    </span>
                  </div>
                  <LockArt />
                  <ArrowUpRight className="privacy-arrow" size={15} />
                </button>
              </motion.aside>
            </div>

            <motion.section
              className="recent-section"
              id="recent-shares"
              {...rise}
              transition={{ ...rise.transition, delay: 0.22 }}
            >
              <div className="recent-heading">
                <div>
                  <h2>
                    Recent shares
                    <span className="recent-count">
                      {shares.length.toString().padStart(2, "0")}
                    </span>
                  </h2>
                  <p>Pick up where you left off.</p>
                </div>
                <div className="recent-actions">
                  {shares.length > 0 && (
                    <div className="recent-search">
                      <Search size={13} />
                      <input
                        aria-label="Search recent shares"
                        placeholder="Find a share..."
                        value={recentQuery}
                        onChange={(event) => setRecentQuery(event.target.value)}
                      />
                    </div>
                  )}
                  {shares.length > 3 ? (
                    <button
                      className="text-button"
                      onClick={() => setShowAll(!showAll)}
                    >
                      {showAll ? "Show less" : "View all"}
                      <ArrowRight size={13} />
                    </button>
                  ) : (
                    <span className="device-note">
                      <Monitor size={12} />
                      Stored on this device
                    </span>
                  )}
                </div>
              </div>
              {shares.length === 0 ? (
                <div className="empty-recents">
                  <span className="empty-recents-icon">
                    <FolderOpen size={25} strokeWidth={1.3} />
                  </span>
                  <div>
                    <strong>A clean slate. A fresh start.</strong>
                    <p>Your shared files will find a home right here.</p>
                  </div>
                  <button onClick={openExample}>
                    Explore an example
                    <ArrowUpRight size={14} />
                  </button>
                </div>
              ) : (
                <div className="recent-table">
                  <div className="recent-table-heading">
                    <span>NAME</span>
                    <span>LINK TYPE</span>
                    <span>EXPIRES</span>
                    <span />
                  </div>
                  {visibleShares.map((share) => (
                    <div
                      className={`recent-row ${share.expiresAt < Date.now() ? "expired" : ""}`}
                      key={share.id}
                    >
                      <button
                        className="recent-file"
                        onClick={() => void showRecord(share)}
                      >
                        <span className={`recent-file-icon ${share.kind}`}>
                          {share.kind === "images" ? (
                            <ImageIcon size={20} />
                          ) : share.kind === "document" ? (
                            <FileText size={20} />
                          ) : (
                            <FileArchive size={20} />
                          )}
                        </span>
                        <span>
                          <strong>
                            {share.name}
                            {share.protection && <LockKeyhole size={11} />}
                          </strong>
                          <small>
                            {share.fileCount} file
                            {share.fileCount !== 1 ? "s" : ""}
                            <i />
                            {formatBytes(share.size)}
                            <i />
                            {Date.now() - share.createdAt < 60000
                              ? "Just now"
                              : new Date(share.createdAt).toLocaleDateString(
                                  undefined,
                                  { month: "short", day: "numeric" },
                                )}
                          </small>
                        </span>
                      </button>
                      <span
                        className={`link-type ${share.portable ? "portable" : ""}`}
                      >
                        <i />
                        {share.portable ? "Portable link" : "This device"}
                      </span>
                      <span className="expiry-cell">
                        <Clock3 size={12} />
                        {timeLeft(share.expiresAt)}
                      </span>
                      <div className="recent-row-actions">
                        <button
                          className="icon-button"
                          aria-label={`Copy link for ${share.name}`}
                          title="Copy link"
                          onClick={() => void copyRecord(share)}
                        >
                          <Link2 size={15} />
                        </button>
                        <button
                          className="icon-button"
                          aria-label={`QR code for ${share.name}`}
                          title="Show QR code"
                          onClick={() => openQr(share)}
                        >
                          <QrCode size={15} />
                        </button>
                        <div className="row-menu-wrap">
                          <button
                            className="icon-button"
                            aria-label={`More actions for ${share.name}`}
                            aria-expanded={rowMenu === share.id}
                            onClick={() =>
                              setRowMenu(rowMenu === share.id ? null : share.id)
                            }
                          >
                            <MoreHorizontal size={17} />
                          </button>
                          {rowMenu === share.id && (
                            <div className="row-menu">
                              <button
                                onClick={() => {
                                  void showRecord(share);
                                  setRowMenu(null);
                                }}
                              >
                                <FolderOpen size={14} />
                                Open workspace
                              </button>
                              <button
                                className="danger"
                                onClick={() => {
                                  setDeleteTarget(share);
                                  setRowMenu(null);
                                }}
                              >
                                <Trash2 size={14} />
                                Remove from device
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                  {visibleShares.length === 0 && (
                    <p className="no-share-results">
                      No shares match "{recentQuery}".
                    </p>
                  )}
                </div>
              )}
            </motion.section>
          </div>
        )}

        {page === "viewer" && viewer && (
          <WorkspaceViewer
            key={viewer.share?.id || viewer.title}
            initialFiles={viewer.files}
            title={viewer.title}
            example={viewer.example}
            protectedShare={!!viewer.share?.protection}
            sharing={busy}
            onDirtyChange={setViewerDirty}
            onBack={goHome}
            onNotify={notify}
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
                notify((error as Error).message, true);
              } finally {
                operation.current = false;
                setBusy(false);
              }
            }}
            onPersist={
              viewer.share
                ? async (files) => {
                    const record = await updateShare(
                      viewer.share!,
                      files,
                      viewer.password,
                    );
                    setViewer((previous) =>
                      previous
                        ? { ...previous, files, share: record }
                        : previous,
                    );
                    await refreshShares();
                  }
                : undefined
            }
          />
        )}

        {page === "success" && success && (
          <motion.section className="success-page content-width" {...rise}>
            <div className="success-top">
              <div className="eyebrow">
                <i />
                READY FOR THE NEXT HANDOFF
              </div>
              <h1>
                Good things. <span>Shared simply.</span>
              </h1>
              <p>The files are ready. The next move is yours.</p>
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
              <h2>Your link is ready.</h2>
              <p className="success-filename">
                {success.name}
                <span className="text-dot" />
                {success.fileCount} file{success.fileCount === 1 ? "" : "s"}
                <span className="text-dot" />
                {formatBytes(success.size)}
              </p>
              <div className="success-link">
                <Link2 size={18} />
                <input
                  aria-label="Your share link"
                  value={shareUrl}
                  readOnly
                  onClick={(event) => event.currentTarget.select()}
                />
                <button
                  className="primary-button"
                  onClick={async () => {
                    try {
                      await copyText(shareUrl);
                      setCopied(true);
                      notify(
                        "Link copied. Your next handoff is one paste away.",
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
              <div
                className={`share-link-explanation ${success.portable ? "" : "local-only"}`}
              >
                <span>
                  {success.portable ? (
                    <Link2 size={16} />
                  ) : (
                    <HardDrive size={16} />
                  )}
                </span>
                <div>
                  <strong>
                    {success.portable
                      ? "A portable link. No hosting required."
                      : "Saved on this device."}
                  </strong>
                  <p>
                    {success.portable
                      ? "Your files are included in this link. Anyone with the full link can open this snapshot in another browser."
                      : "This share is too large for a portable link. Its local link opens only in this browser. Download the ZIP to send your files."}
                  </p>
                </div>
              </div>
              <div className="success-details">
                <span>
                  <Clock3 size={14} />
                  {timeLeft(success.expiresAt)}
                </span>
                <span>
                  {success.protection ? (
                    <LockKeyhole size={14} />
                  ) : (
                    <ShieldCheck size={14} />
                  )}
                  {success.protection ? "Password protected" : "No password"}
                </span>
                <button onClick={() => setDialog("privacy")}>
                  Privacy details
                  <ArrowUpRight size={11} />
                </button>
              </div>
              <div className="mt-4 text-left">
                <ExpiryTimer
                  variant="card"
                  expiresAt={new Date(success.expiresAt).toISOString()}
                  expiresAtMs={success.expiresAt}
                  createdAt={new Date(success.createdAt).toISOString()}
                  expiryOption={
                    (Math.round((success.expiresAt - success.createdAt) / 86400000) <= 1
                      ? "24h"
                      : Math.round((success.expiresAt - success.createdAt) / 86400000) >= 30
                        ? "30d"
                        : "7d") as ExpiryOption
                  }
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
            <LoadingState variant="Orbit" label="Opening your handoff." />
            <h1>Opening your handoff.</h1>
            <p>Getting every file in its right place.</p>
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
            <span>A lighter file handoff.</span>
          </div>
          <div className="footer-links">
            <span>Made for the way you share.</span>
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
        title="A lighter way to hand things over."
        subtitle="No accounts. No complicated setup. Just the good stuff."
        onClose={() => setDialog(null)}
      >
        <div className="how-steps">
          {[
            {
              number: "01",
              Icon: CloudUpload,
              title: "Drop something good.",
              text: "Choose files, a folder, a ZIP, or a PDF. You can also import a public GitHub repository.",
            },
            {
              number: "02",
              Icon: Link2,
              title: "Make it yours.",
              text: "Set an expiration, add an optional password, and create your share. Small shares travel inside the link itself.",
            },
            {
              number: "03",
              Icon: FolderOpen,
              title: "Pass it on.",
              text: "Copy the full link. The next person can browse files, preview images and documents, or download everything.",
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
            This is a local-first workspace. Shares larger than 600 KB
            compressed stay on this device. Portable links are snapshots, not
            live hosted pages.
          </p>
        </div>
        <button
          className="primary-button modal-full-button"
          onClick={() => {
            setDialog(null);
            if (page !== "workspace") goHome();
          }}
        >
          Make your first handoff
          <ArrowRight size={16} />
        </button>
      </Modal>

      <Modal
        open={dialog === "privacy"}
        title="Your files. Your peace of mind."
        subtitle="A little clarity about what happens to your files."
        onClose={() => setDialog(null)}
      >
        <div className="privacy-details">
          <div>
            <ShieldCheck size={20} />
            <div>
              <h3>Local first. Always transparent.</h3>
              <p>
                Files are processed on your device and saved in this browser's
                local storage. There is no connected upload server, account,
                analytics, or public directory.
              </p>
            </div>
          </div>
          <div>
            <Link2 size={20} />
            <div>
              <h3>Small files travel with the link.</h3>
              <p>
                For shares up to 600 KB compressed, the full portable link
                contains a snapshot of your files. Anyone who has that link can
                read it. Larger shares work only on the device that created
                them.
              </p>
            </div>
          </div>
          <div>
            <LockKeyhole size={20} />
            <div>
              <h3>A real lock, when you need it.</h3>
              <p>
                Password-protected shares use AES-256-GCM encryption with a
                PBKDF2-derived key in your browser. Keep the password safe: it
                cannot be recovered.
              </p>
            </div>
          </div>
          <div>
            <Clock3 size={20} />
            <div>
              <h3>Expiration, with honest limits.</h3>
              <p>
                ZipLink stops opening an expired share. Because portable links
                contain the data, expiration and removal cannot revoke copies
                already sent or downloaded. Do not share sensitive files with
                untrusted people.
              </p>
            </div>
          </div>
        </div>
        <div className="info-note">
          <Info size={16} />
          <p>
            Uploaded code is never executed. Filename warnings are not antivirus
            or a complete secrets scan. GitHub imports contact GitHub directly.
          </p>
        </div>
      </Modal>

      <Modal
        open={dialog === "limits"}
        title="Room for the good stuff."
        subtitle="Generous enough for a handoff. Thoughtful enough to stay safe."
        onClose={() => setDialog(null)}
      >
        <div className="limits-table">
          {[
            ["Files per share", "500 files"],
            ["Total selected size", "50 MB"],
            ["Extracted ZIP size", "150 MB"],
            ["Portable link size", "600 KB compressed"],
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
            focused previews. ZIP archives are checked for unsafe paths; nested
            archives are not automatically extracted.
          </p>
        </div>
        <p className="modal-small-note">
          QR codes support only very small portable shares. For larger files,
          copy the full portable link or send a downloaded ZIP.
        </p>
      </Modal>

      <Modal
        open={dialog === "images"}
        title="Every image deserves a good home."
        subtitle="A clean, scrollable gallery. All in one share."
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
          <p>Choose your images to get started.</p>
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
        subtitle="A focused reader. The original file. One simple handoff."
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
            Read, zoom, search, and download with your browser's PDF reader.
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
        title="A small code. An easy handoff."
        subtitle={qrTarget?.name || "Your portable share, ready to scan."}
        onClose={() => setDialog(null)}
      >
        <div className="qr-content">
          {qrImage ? (
            <>
              <div className="qr-image">
                <img src={qrImage} alt={`QR code to open ${qrTarget?.name}`} />
              </div>
              <p>Scan with a camera to open this portable share.</p>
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
                Download QR code
              </button>
            </>
          ) : qrError ? (
            <>
              <span className="qr-unavailable">
                <QrCode size={38} strokeWidth={1.2} />
              </span>
              <h3>A little too much for a little code.</h3>
              <p>{qrError}</p>
              <button
                className="primary-button"
                onClick={() => qrTarget && void copyRecord(qrTarget)}
              >
                <Copy size={15} />
                Copy share link
              </button>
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
            placeholder="Find a tool, a file, a handoff..."
            aria-label="Search tools and shares"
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
            await showRecord(lockedShare, unlockPassword);
            setBusy(false);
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
            Passwords are checked on your device and are never sent to a server.
          </p>
        </form>
      </Modal>

      <Modal
        open={!!deleteTarget}
        title="Make a little room?"
        subtitle="Remove this share from this browser's storage."
        onClose={() => setDeleteTarget(null)}
      >
        <div className="delete-share-info">
          <FileArchive size={24} />
          <div>
            <strong>{deleteTarget?.name}</strong>
            <span>
              {deleteTarget?.fileCount} file
              {deleteTarget?.fileCount === 1 ? "" : "s"}.{" "}
              {formatBytes(deleteTarget?.size || 0)}.
            </span>
          </div>
        </div>
        <p className="delete-explanation">
          This removes the local copy and its history. Portable links already
          sent to other people and downloaded files will still exist.
        </p>
        <div className="modal-actions">
          <button
            className="secondary-button"
            onClick={() => setDeleteTarget(null)}
          >
            Keep it here
          </button>
          <button
            className="danger-button"
            onClick={async () => {
              if (!deleteTarget) return;
              try {
                await deleteShare(deleteTarget.id);
                setDeleteTarget(null);
                await refreshShares();
                notify("Share removed from this device.");
              } catch (error) {
                notify((error as Error).message, true);
              }
            }}
          >
            <Trash2 size={14} />
            Remove share
          </button>
        </div>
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
    <MotionConfig reducedMotion="user">
      <AppContent />
    </MotionConfig>
  );
}

