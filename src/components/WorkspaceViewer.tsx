import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowDownToLine,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  File,
  FileCode2,
  FileJson2,
  FileText,
  Folder,
  GalleryHorizontalEnd,
  GitCompareArrows,
  Image as ImageIcon,
  Link2,
  Loader2,
  LockKeyhole,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  WrapText,
} from "./Icons";
import { ExpiryTimer } from "./ExpiryTimer";
import Markdown from "react-markdown";
import hljs from "highlight.js/lib/core";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import json from "highlight.js/lib/languages/json";
import css from "highlight.js/lib/languages/css";
import xml from "highlight.js/lib/languages/xml";
import python from "highlight.js/lib/languages/python";
import bash from "highlight.js/lib/languages/bash";
import markdown from "highlight.js/lib/languages/markdown";
import {
  copyText,
  downloadBlob,
  formatBytes,
  generateContext,
  isTextFile,
  zipFiles,
} from "../lib/shares";
import type { CloudShareRecord, WorkspaceFile } from "../types";

for (const [name, definition] of Object.entries({
  javascript,
  typescript,
  json,
  css,
  xml,
  python,
  bash,
  markdown,
}))
  hljs.registerLanguage(name, definition);

type HljsNode = string | { kind?: string; scope?: string; children?: HljsNode[] };

function renderHljsNodes(nodes: HljsNode[], keyPrefix = "h"): React.ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    if (typeof node === "string") {
      return node;
    }
    const scope = node.scope || node.kind;
    const className = scope
      ? scope
          .split(".")
          .filter(Boolean)
          .map((part) => `hljs-${part}`)
          .join(" ")
      : undefined;
    const children = node.children ? renderHljsNodes(node.children, key) : null;
    return className ? (
      <span key={key} className={className}>
        {children}
      </span>
    ) : (
      <span key={key}>{children}</span>
    );
  });
}

function FileIcon({ path, size = 16 }: { path: string; size?: number }) {
  if (/\.(png|jpe?g|webp|gif|avif)$/i.test(path))
    return <ImageIcon size={size} className="file-icon-image" />;
  if (/\.json$/i.test(path))
    return <FileJson2 size={size} className="file-icon-json" />;
  if (/\.(tsx?|jsx?|css|py|html)$/i.test(path))
    return <FileCode2 size={size} className="file-icon-code" />;
  return <FileText size={size} className="file-icon-text" />;
}

type Tree = { folders: Record<string, Tree>; files: WorkspaceFile[] };
function makeTree(files: WorkspaceFile[]) {
  const root: Tree = { folders: Object.create(null), files: [] };
  for (const file of files) {
    const parts = file.path.split("/");
    let node = root;
    for (const part of parts.slice(0, -1))
      node = node.folders[part] ??= { folders: Object.create(null), files: [] };
    node.files.push(file);
  }
  return root;
}

function TreeView({
  tree,
  active,
  onSelect,
  depth = 0,
}: {
  tree: Tree;
  active: string;
  onSelect: (path: string) => void;
  depth?: number;
}) {
  return (
    <>
      {Object.entries(tree.folders).map(([name, node]) => (
        <details className="tree-folder" key={name} open>
          <summary style={{ paddingLeft: 16 + depth * 14 }}>
            <ChevronRight className="folder-chevron" size={13} />
            <Folder size={15} />
            <span>{name}</span>
          </summary>
          <TreeView
            tree={node}
            active={active}
            onSelect={onSelect}
            depth={depth + 1}
          />
        </details>
      ))}
      {tree.files.map((file) => (
        <button
          key={file.path}
          className={`tree-file ${active === file.path ? "active" : ""}`}
          style={{ paddingLeft: 31 + depth * 14 }}
          onClick={() => onSelect(file.path)}
          title={file.path}
        >
          <FileIcon path={file.path} />
          <span>{file.path.split("/").pop()}</span>
          {file.edited && <i className="edited-dot" />}
        </button>
      ))}
    </>
  );
}

function useBlobUrl(blob?: Blob) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) {
      setUrl("");
      return;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

function GalleryImage({
  file,
  onClick,
}: {
  file: WorkspaceFile;
  onClick: () => void;
}) {
  const url = useBlobUrl(file.blob);
  return (
    <button className="gallery-item" onClick={onClick}>
      <img src={url} alt={file.path} loading="lazy" />
      <span>
        {file.path.split("/").pop()}
        <small>{formatBytes(file.blob.size)}</small>
      </span>
    </button>
  );
}

export function WorkspaceViewer({
  initialFiles,
  title,
  example = false,
  protectedShare = false,
  sharing = false,
  share = null,
  onBack,
  onNotify,
  onShare,
  onQr,
  onOpenDetails,
  onDirtyChange,
}: {
  initialFiles: WorkspaceFile[];
  title: string;
  example?: boolean;
  protectedShare?: boolean;
  sharing?: boolean;
  share?: CloudShareRecord | null;
  onDirtyChange: (dirty: boolean) => void;
  onBack: () => void;
  onNotify: (message: string, error?: boolean) => void;
  onShare: (files: WorkspaceFile[]) => void;
  onQr?: () => void;
  onOpenDetails?: () => void;
}) {
  const [files, setFiles] = useState(initialFiles);
  const [selected, setSelected] = useState(
    initialFiles.find((file) => /(^|\/)readme\.md$/i.test(file.path))?.path ||
      initialFiles[0]?.path ||
      "",
  );
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"preview" | "edit" | "diff">("preview");
  const [documentTab, setDocumentTab] = useState<
    "files" | "context" | "manifest"
  >("files");
  const [text, setText] = useState("");
  const [draft, setDraft] = useState("");
  const [original, setOriginal] = useState("");
  const [context, setContext] = useState("");
  const [wrap, setWrap] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sidebar, setSidebar] = useState(true);
  const fileSearch = useRef<HTMLInputElement>(null);
  const imageFiles = files.filter((file) =>
    /\.(png|jpe?g|gif|webp|avif)$/i.test(file.path),
  );
  const [gallery, setGallery] = useState(
    imageFiles.length === files.length && files.length > 1,
  );
  const active = files.find((file) => file.path === selected);
  const blobUrl = useBlobUrl(active?.blob);
  const textFile =
    !!active && isTextFile(active.path) && active.blob.size <= 512 * 1024;
  const dirty = draft !== text && mode === "edit";
  const originalLines = useMemo(() => original.split("\n"), [original]);
  const textLines = useMemo(() => text.split("\n"), [text]);

  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      const editing = (event.target as HTMLElement).matches(
        'input, textarea, [contenteditable="true"]',
      );
      if (
        (!editing && event.key === "/") ||
        ((event.metaKey || event.ctrlKey) && event.key === "p")
      ) {
        event.preventDefault();
        setSidebar(true);
        requestAnimationFrame(() => fileSearch.current?.focus());
      }
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);
  useEffect(() => {
    let cancelled = false;
    if (active && textFile)
      Promise.all([active.blob.text(), active.original.text()]).then(
        ([value, initial]) => {
          if (!cancelled) {
            setText(value);
            setDraft(value);
            setOriginal(initial);
          }
        },
      );
    else {
      setText("");
      setDraft("");
    }
    return () => {
      cancelled = true;
    };
  }, [active, textFile]);
  useEffect(() => {
    let cancelled = false;
    generateContext(files, title).then((value) => {
      if (!cancelled) setContext(value);
    });
    return () => {
      cancelled = true;
    };
  }, [files, title]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = async () => {
    if (!active || !dirty || saving) return;
    setSaving(true);
    const blob = new Blob([draft], { type: "text/plain" });
    const next = files.map((file) =>
      file.path === selected
        ? { ...file, blob, edited: draft !== original }
        : file,
    );
    try {
      setFiles(next);
      setText(draft);
      onNotify("Changes staged. Click Share updated link to publish a new share.");
    } catch (error) {
      onNotify((error as Error).message, true);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "s") {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const confirmLeave = () =>
    !dirty || window.confirm("Discard your unsaved changes?");
  const selectFile = (path: string) => {
    if (!confirmLeave()) return;
    setSelected(path);
    setDocumentTab("files");
    setMode("preview");
    setGallery(false);
  };
  const manifest = useMemo(
    () =>
      JSON.stringify(
        {
          generatedBy: "ZipLink",
          name: title,
          fileCount: files.length,
          files: files.map((file) => ({
            path: file.path,
            size: file.blob.size,
            edited: !!file.edited,
            textPreviewAvailable:
              isTextFile(file.path) && file.blob.size < 512 * 1024,
          })),
        },
        null,
        2,
      ),
    [files, title],
  );
  const displayText =
    documentTab === "context"
      ? context
      : documentTab === "manifest"
        ? manifest
        : text;
  const displayPath =
    documentTab === "context"
      ? "context.md"
      : documentTab === "manifest"
        ? "manifest.json"
        : selected;
  const highlightedNodes = useMemo(() => {
    const ext = displayPath.split(".").pop() || "";
    const language = (
      {
        ts: "typescript",
        tsx: "typescript",
        js: "javascript",
        jsx: "javascript",
        json: "json",
        css: "css",
        html: "xml",
        svg: "xml",
        py: "python",
        sh: "bash",
        md: "markdown",
      } as Record<string, string>
    )[ext];
    if (!language) return displayText;
    const result = hljs.highlight(displayText, { language }) as unknown as {
      _emitter?: { rootNode?: { children?: HljsNode[] } };
    };
    const children = result._emitter?.rootNode?.children;
    return children ? renderHljsNodes(children) : displayText;
  }, [displayText, displayPath]);
  const filteredTree = useMemo(
    () =>
      makeTree(
        files.filter((file) =>
          file.path.toLowerCase().includes(query.toLowerCase()),
        ),
      ),
    [files, query],
  );
  const downloadCurrent = () =>
    documentTab === "files" && active
      ? downloadBlob(active.blob, active.path.split("/").pop() || "file")
      : downloadBlob(
          new Blob([displayText], { type: "text/plain" }),
          displayPath,
        );
  const notifyCopy = async () => {
    try {
      await copyText(displayText);
      onNotify("File contents copied.");
    } catch (error) {
      onNotify((error as Error).message, true);
    }
  };

  return (
    <motion.div
      className="viewer-page content-width"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="breadcrumbs">
        <button onClick={onBack}>
          <ArrowLeft size={14} />
          Workspace
        </button>
        <span>/</span>
        <span>{title}</span>
      </div>
      <div className="viewer-page-heading">
        <div className="viewer-title">
          <span className="viewer-title-icon">
            <Folder size={24} />
          </span>
          <div>
            <div className="viewer-title-line">
              <h1>{title}</h1>
              {example && (
                <span className="example-label">Example workspace</span>
              )}
              {protectedShare && <LockKeyhole size={16} />}
            </div>
            <p>
              {files.length} file{files.length === 1 ? "" : "s"}
              <span className="text-dot" />
              {formatBytes(
                files.reduce((sum, file) => sum + file.blob.size, 0),
              )}
            </p>
          </div>
        </div>
        <div className="viewer-page-actions">
          {onOpenDetails && (
            <button
              className="secondary-button"
              onClick={onOpenDetails}
              type="button"
            >
              <SlidersHorizontal size={15} />
              <span>Details & token</span>
            </button>
          )}
          {onQr && (
            <button
              className="secondary-button"
              onClick={onQr}
              type="button"
            >
              <QrCode size={15} />
              <span>QR code</span>
            </button>
          )}
          <button
            className="secondary-button"
            onClick={async () => {
              try {
                downloadBlob(
                  await zipFiles(files),
                  title.endsWith(".zip") ? title : `${title}.zip`,
                );
              } catch (error) {
                onNotify((error as Error).message, true);
              }
            }}
          >
            <Download size={15} />
            <span>Download ZIP</span>
          </button>
          <button
            className="primary-button"
            disabled={sharing}
            onClick={() => {
              if (confirmLeave()) onShare(files);
            }}
          >
            {sharing ? (
              <Loader2 size={16} className="spin" />
            ) : (
              <Link2 size={16} />
            )}
            <span>
              {sharing
                ? "Uploading..."
                : files.some((file) => file.edited)
                  ? "Share updated link"
                  : "Share workspace"}
            </span>
          </button>
        </div>
      </div>

      {share && !example && (
        <div className="mb-5">
          <ExpiryTimer
            variant="compact"
            expiresAt={new Date(share.expiresAtMs).toISOString()}
            expiresAtMs={share.expiresAtMs}
            createdAt={new Date(share.createdAtMs).toISOString()}
            expiryOption={share.expiryOption}
            actionSlot={
              onOpenDetails ? (
                <button
                  type="button"
                  onClick={onOpenDetails}
                  className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--line-strong)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--blue-text)] hover:border-[var(--blue)]"
                >
                  <span>Extend / Token</span>
                </button>
              ) : undefined
            }
          />
        </div>
      )}

      <div className={`file-workspace ${sidebar ? "" : "sidebar-hidden"}`}>
        {sidebar && (
          <aside className="file-sidebar">
            <div className="explorer-heading">
              <span>EXPLORER</span>
              <span>{files.length}</span>
            </div>
            <div className="file-search">
              <Search size={14} />
              <input
                ref={fileSearch}
                aria-label="Search files"
                placeholder="Find a file..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <kbd>/</kbd>
            </div>
            <div className="file-tree">
              <TreeView
                tree={filteredTree}
                active={documentTab === "files" ? selected : ""}
                onSelect={selectFile}
              />
              {!Object.keys(filteredTree.folders).length &&
                !filteredTree.files.length && (
                  <p className="no-files">No files match your search.</p>
                )}
            </div>
            <div className="explorer-exports">
              <span>GENERATED FOR YOU</span>
              <button
                className={documentTab === "context" ? "active" : ""}
                onClick={() => {
                  if (confirmLeave()) {
                    setDocumentTab("context");
                    setGallery(false);
                  }
                }}
              >
                <FileText size={15} />
                context.md
                <ArrowDownToLine size={12} />
              </button>
              <button
                className={documentTab === "manifest" ? "active" : ""}
                onClick={() => {
                  if (confirmLeave()) {
                    setDocumentTab("manifest");
                    setGallery(false);
                  }
                }}
              >
                <FileJson2 size={15} />
                manifest.json
                <ArrowDownToLine size={12} />
              </button>
            </div>
            <div className="explorer-note">
              <LockKeyhole size={12} />
              Sandboxed preview
            </div>
          </aside>
        )}

        <section className="file-main">
          <div className="file-toolbar">
            <div className="file-breadcrumb">
              <button
                className="icon-button"
                aria-label={
                  sidebar ? "Hide file explorer" : "Show file explorer"
                }
                onClick={() => setSidebar(!sidebar)}
              >
                {sidebar ? (
                  <PanelLeftClose size={16} />
                ) : (
                  <PanelLeftOpen size={16} />
                )}
              </button>
              <span className="toolbar-divider" />
              <FileIcon path={displayPath} />
              <span>{gallery ? "Image gallery" : displayPath}</span>
              {dirty && <i className="edited-dot" />}
            </div>
            <div className="file-toolbar-actions">
              {imageFiles.length > 1 && (
                <button
                  className={`icon-button ${gallery ? "is-active" : ""}`}
                  title="Image gallery"
                  aria-label="Image gallery"
                  onClick={() => {
                    if (confirmLeave()) {
                      setGallery(!gallery);
                      setDocumentTab("files");
                    }
                  }}
                >
                  <GalleryHorizontalEnd size={16} />
                </button>
              )}
              {(textFile || documentTab !== "files") && (
                <>
                  <button
                    className={`icon-button ${wrap ? "is-active" : ""}`}
                    onClick={() => setWrap(!wrap)}
                    aria-label="Toggle word wrap"
                    title="Toggle word wrap"
                  >
                    <WrapText size={16} />
                  </button>
                  <button
                    className="icon-button"
                    onClick={notifyCopy}
                    aria-label="Copy file contents"
                    title="Copy file contents"
                  >
                    <Copy size={15} />
                  </button>
                </>
              )}
              <button
                className="icon-button"
                onClick={downloadCurrent}
                aria-label="Download current file"
                title="Download current file"
              >
                <Download size={16} />
              </button>
            </div>
          </div>

          {!gallery && (textFile || documentTab !== "files") && (
            <div className="editor-subbar">
              <div className="editor-tabs">
                <button
                  className={
                    mode === "preview" || documentTab !== "files"
                      ? "active"
                      : ""
                  }
                  onClick={() => {
                    if (confirmLeave()) setMode("preview");
                  }}
                >
                  <Code2 size={13} />
                  {displayPath.endsWith(".md") ? "Preview" : "Source"}
                </button>
                {documentTab === "files" && (
                  <>
                    <button
                      className={mode === "edit" ? "active" : ""}
                      onClick={() => setMode("edit")}
                    >
                      Edit file
                    </button>
                    <button
                      className={mode === "diff" ? "active" : ""}
                      onClick={() => {
                        if (confirmLeave()) setMode("diff");
                      }}
                    >
                      <GitCompareArrows size={13} />
                      Changes
                    </button>
                  </>
                )}
              </div>
              {mode === "edit" && documentTab === "files" ? (
                <button
                  className="small-save"
                  disabled={!dirty || saving}
                  onClick={save}
                >
                  {saving ? (
                    <Loader2 size={13} className="spin" />
                  ) : (
                    <Save size={13} />
                  )}
                  Save<span>Ctrl S</span>
                </button>
              ) : (
                <span className="read-only-label">
                  {documentTab !== "files" ? "Auto-generated" : "Preview mode"}
                  <ChevronDown size={12} />
                </span>
              )}
            </div>
          )}

          <div className={`file-content ${gallery ? "gallery-content" : ""}`}>
            {gallery ? (
              <div className="image-gallery">
                {imageFiles.map((file) => (
                  <GalleryImage
                    key={file.path}
                    file={file}
                    onClick={() => selectFile(file.path)}
                  />
                ))}
              </div>
            ) : mode === "edit" && documentTab === "files" && textFile ? (
              <textarea
                className={`code-editor ${wrap ? "wrap" : ""}`}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                spellCheck={false}
                aria-label={`Edit ${selected}`}
                onKeyDown={(event) => {
                  if (event.key === "Tab") {
                    event.preventDefault();
                    const start = event.currentTarget.selectionStart;
                    const end = event.currentTarget.selectionEnd;
                    setDraft(draft.slice(0, start) + "  " + draft.slice(end));
                    const target = event.currentTarget;
                    requestAnimationFrame(() => {
                      target.selectionStart = target.selectionEnd = start + 2;
                    });
                  }
                }}
              />
            ) : mode === "diff" && documentTab === "files" && textFile ? (
              <div className="diff-view">
                <div className="diff-heading">
                  <span>Changes from original</span>
                  {active?.edited && (
                    <button
                      onClick={() => {
                        if (
                          !window.confirm(
                            "Restore this file to the original upload?",
                          )
                        )
                          return;
                        const next = files.map((file) =>
                          file.path === selected
                            ? { ...file, blob: file.original, edited: false }
                            : file,
                        );
                        setFiles(next);
                        onNotify("Original file restored in workspace.");
                      }}
                    >
                      <RotateCcw size={13} />
                      Restore original
                    </button>
                  )}
                </div>
                {text === original ? (
                  <div className="file-empty-state">
                    <Check size={30} />
                    <h3>No changes yet</h3>
                    <p>
                      This file matches the original upload. Edit the file to
                      compare changes here.
                    </p>
                  </div>
                ) : (
                  Array.from(
                    {
                      length: Math.max(textLines.length, originalLines.length),
                    },
                    (_, i) => {
                      const before = originalLines[i];
                      const after = textLines[i];
                      return (
                        <div key={i}>
                          {before === after ? (
                            <pre>
                              <span>{i + 1}</span> {after}
                            </pre>
                          ) : (
                            <>
                              {before !== undefined && (
                                <pre className="diff-removed">
                                  <span>{i + 1}</span>- {before}
                                </pre>
                              )}
                              {after !== undefined && (
                                <pre className="diff-added">
                                  <span>{i + 1}</span>+ {after}
                                </pre>
                              )}
                            </>
                          )}
                        </div>
                      );
                    },
                  )
                )}
              </div>
            ) : textFile || documentTab !== "files" ? (
              displayPath.endsWith(".md") ? (
                <article className="markdown-preview">
                  <Markdown>{displayText}</Markdown>
                </article>
              ) : (
                <div className={`source-view ${wrap ? "wrap" : ""}`}>
                  <div className="line-numbers" aria-hidden="true">
                    {displayText.split("\n").map((_, i) => (
                      <div key={i}>{i + 1}</div>
                    ))}
                  </div>
                  <pre>
                    <code className="hljs">{highlightedNodes}</code>
                  </pre>
                </div>
              )
            ) : active && /\.(png|jpe?g|webp|gif|avif)$/i.test(active.path) ? (
              <div className="single-image">
                <img src={blobUrl} alt={active.path} />
              </div>
            ) : active && /\.pdf$/i.test(active.path) ? (
              <object
                className="pdf-reader"
                data={blobUrl}
                type="application/pdf"
                aria-label={`PDF reader: ${active.path}`}
              >
                <div className="file-empty-state">
                  <FileText size={35} />
                  <h3>PDF ready to download</h3>
                  <p>Your browser does not support inline PDF viewing.</p>
                  <button className="primary-button" onClick={downloadCurrent}>
                    Download PDF
                    <Download size={15} />
                  </button>
                </div>
              </object>
            ) : (
              <div className="file-empty-state">
                <File size={35} />
                <h3>
                  {active
                    ? "Preview unavailable"
                    : "No file selected"}
                </h3>
                <p>
                  {active
                    ? "A preview is not available for this file type. Download the original to open it."
                    : "Choose a file from the explorer to get started."}
                </p>
                {active && (
                  <button
                    className="secondary-button"
                    onClick={downloadCurrent}
                  >
                    <Download size={15} />
                    Download file
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="editor-status">
            <span>
              {gallery
                ? `${imageFiles.length} images`
                : displayPath.split(".").pop()?.toUpperCase()}
              <span className="text-dot" />
              {textFile || documentTab !== "files"
                ? `${displayText.split("\n").length} lines`
                : active
                  ? formatBytes(active.blob.size)
                  : ""}
              <span className="text-dot" />
              UTF-8
            </span>
            <span>
              <i className={dirty ? "status-dot amber" : "status-dot"} />
              {dirty ? "Unsaved changes" : "All changes saved"}
            </span>
          </div>
        </section>
      </div>
      <div className="viewer-bottom-note">
        <LockKeyhole size={13} />
        <span>
          Files are previewed safely. Uploaded HTML and scripts are never
          executed.
        </span>
        <button
          onClick={() => {
            downloadBlob(
              new Blob([context], { type: "text/markdown" }),
              "context.md",
            );
            onNotify("Your context file is ready to download.");
          }}
        >
          Export context.md
          <Download size={12} />
        </button>
      </div>
    </motion.div>
  );
}

