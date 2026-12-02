import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpDown,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Download,
  File,
  FileCode2,
  FileText,
  Folder,
  PanelLeftClose,
  Search,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ShareFileEntry } from '../shared/types.ts';
import { formatBytes } from '../shared/zipSecurity.ts';
import { isPdfFilename } from '../shared/pdfUtils.ts';
import {
  buildFileTree,
  collectAllFolderPaths,
  filterShareFiles,
  type FileSortMode,
  type FileTreeNode,
  type FileTypeFilter,
} from '../utils/fileTree.ts';

interface FileTreeProps {
  files: ShareFileEntry[];
  selectedView: { kind: 'context' } | { kind: 'manifest' } | { kind: 'file'; fileId: string };
  dirtyFileId?: string | null;
  sidebarWidth: number;
  onWidenToggle: () => void;
  onCollapseSidebar: () => void;
  onSelectContext: () => void;
  onSelectManifest: () => void;
  onSelectFile: (file: ShareFileEntry) => void;
  onDownloadFile: (file: ShareFileEntry) => void;
}

export const FileTree: React.FC<FileTreeProps> = ({
  files,
  selectedView,
  dirtyFileId,
  sidebarWidth,
  onWidenToggle,
  onCollapseSidebar,
  onSelectContext,
  onSelectManifest,
  onSelectFile,
  onDownloadFile,
}) => {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<FileTypeFilter>('all');
  const [sortMode, setSortMode] = useState<FileSortMode>('name');
  const [collapsedPaths, setCollapsedPaths] = useState<Set<string>>(() => new Set());
  const [copiedPathId, setCopiedPathId] = useState<string | null>(null);

  const hasPdfs = useMemo(() => files.some((f) => isPdfFilename(f.relativePath)), [files]);
  const hasTextFiles = useMemo(() => files.some((f) => f.isText), [files]);
  const hasEdited = useMemo(
    () => files.some((f) => f.isEdited || f.id === dirtyFileId),
    [files, dirtyFileId],
  );

  const effectiveTypeFilter: FileTypeFilter =
    (typeFilter === 'pdf' && !hasPdfs) ||
    (typeFilter === 'text' && !hasTextFiles) ||
    (typeFilter === 'edited' && !hasEdited)
      ? 'all'
      : typeFilter;

  const filteredFiles = useMemo(
    () =>
      filterShareFiles(files, {
        query,
        typeFilter: effectiveTypeFilter,
        dirtyFileId,
      }),
    [files, query, effectiveTypeFilter, dirtyFileId],
  );

  const treeNodes = useMemo(
    () => buildFileTree(filteredFiles, sortMode),
    [filteredFiles, sortMode],
  );

  const allFolderPaths = useMemo(() => collectAllFolderPaths(treeNodes), [treeNodes]);
  const allFoldersCollapsed =
    allFolderPaths.length > 0 && allFolderPaths.every((p) => collapsedPaths.has(p));

  const totalBytes = useMemo(
    () => files.reduce((sum, f) => sum + f.sizeBytes, 0),
    [files],
  );
  const filteredBytes = useMemo(
    () => filteredFiles.reduce((sum, f) => sum + f.sizeBytes, 0),
    [filteredFiles],
  );

  const isWide = sidebarWidth >= 400;

  const toggleFolder = (folderPath: string) => {
    setCollapsedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) {
        next.delete(folderPath);
      } else {
        next.add(folderPath);
      }
      return next;
    });
  };

  const handleExpandAllFolders = () => {
    setCollapsedPaths(new Set());
  };

  const handleCollapseAllFolders = () => {
    setCollapsedPaths(new Set(allFolderPaths));
  };

  const handleCopyPath = async (file: ShareFileEntry) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(file.relativePath);
      } else {
        const el = document.createElement('textarea');
        el.value = file.relativePath;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopiedPathId(file.id);
      setTimeout(() => setCopiedPathId((curr) => (curr === file.id ? null : curr)), 1800);
    } catch {
      // Ignore clipboard failures silently
    }
  };

  const renderFileIcon = (entry: ShareFileEntry) => {
    if (isPdfFilename(entry.relativePath)) {
      return (
        <BookOpen className="h-4 w-4 shrink-0 text-[var(--danger)]" aria-hidden="true" />
      );
    }
    if (!entry.isText) {
      return <File className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />;
    }
    if (entry.isActiveContent) {
      return <FileCode2 className="h-4 w-4 shrink-0 text-[var(--green)]" aria-hidden="true" />;
    }
    return <FileText className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />;
  };

  const renderNode = (node: FileTreeNode, depth: number) => {
    const paddingLeft = 10 + depth * 15;

    if (node.kind === 'folder') {
      const isExpanded = query.trim().length > 0 || !collapsedPaths.has(node.path);
      return (
        <li key={`folder:${node.path}`}>
          <button
            type="button"
            onClick={() => toggleFolder(node.path)}
            aria-expanded={isExpanded}
            title={node.path}
            style={{ paddingLeft: `${paddingLeft}px` }}
            className="flex w-full items-center justify-between gap-2 rounded-[8px] py-1.5 pr-2.5 text-left text-xs font-medium text-[var(--ink)] transition-colors hover:bg-[color-mix(in_srgb,var(--line)_50%,transparent)] focus-visible:outline-2 focus-visible:outline-[var(--green)]"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
              )}
              <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
              <span className="truncate">{node.name}</span>
            </span>
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--muted)]">
              {node.fileCount}
            </span>
          </button>
          <AnimatePresence initial={false}>
            {isExpanded && (
              <motion.ul
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                className="mt-0.5 space-y-0.5"
              >
                {node.children.map((child) => renderNode(child, depth + 1))}
              </motion.ul>
            )}
          </AnimatePresence>
        </li>
      );
    }

    const isSelected = selectedView.kind === 'file' && selectedView.fileId === node.entry.id;
    const isDirty = dirtyFileId === node.entry.id;
    const isPdf = isPdfFilename(node.entry.relativePath);
    const isPathCopied = copiedPathId === node.entry.id;

    return (
      <li key={`file:${node.entry.id}`}>
        <div
          className={`group flex items-center rounded-[8px] transition-colors ${
            isSelected
              ? 'bg-[var(--green-soft)] text-[var(--green)]'
              : 'text-[var(--muted)] hover:bg-[color-mix(in_srgb,var(--line)_45%,transparent)] hover:text-[var(--ink)]'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectFile(node.entry)}
            aria-current={isSelected ? 'true' : undefined}
            aria-label={isPdf ? `Open PDF ${node.name}` : undefined}
            title={node.entry.relativePath}
            style={{ paddingLeft: `${paddingLeft + 14}px` }}
            className={`flex min-w-0 flex-1 items-center justify-between gap-2 py-1.5 text-left text-xs focus-visible:outline-2 focus-visible:outline-[var(--green)] ${
              isSelected || isPathCopied
                ? 'pr-1'
                : 'pr-2.5 group-hover:pr-1 group-focus-within:pr-1'
            } ${isSelected ? 'font-semibold' : ''}`}
          >
            <span className="flex min-w-0 items-center gap-2">
              {renderFileIcon(node.entry)}
              <span className="truncate">{node.name}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] tabular-nums">
              {isPdf ? (
                <span className="font-sans text-[11px] font-semibold text-[var(--danger)] whitespace-nowrap">
                  Open PDF
                </span>
              ) : isDirty ? (
                <span
                  className="font-semibold text-[var(--amber)] whitespace-nowrap"
                  title="Unsaved changes"
                >
                  Unsaved
                </span>
              ) : node.entry.isEdited ? (
                <span
                  className="font-semibold text-[var(--green)] whitespace-nowrap"
                  title="Edited and saved"
                >
                  Edited
                </span>
              ) : null}
              <span className="text-[var(--muted)]">{formatBytes(node.entry.sizeBytes)}</span>
            </span>
          </button>

          <div
            className={`flex shrink-0 items-center gap-0.5 transition-opacity ${
              isSelected || isPathCopied
                ? 'w-auto pr-1.5 opacity-95'
                : 'w-0 overflow-hidden pr-0 opacity-0 group-hover:w-auto group-hover:overflow-visible group-hover:pr-1.5 group-hover:opacity-100 group-focus-within:w-auto group-focus-within:overflow-visible group-focus-within:pr-1.5 group-focus-within:opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={() => void handleCopyPath(node.entry)}
              aria-label={`Copy path ${node.entry.relativePath}`}
              title={isPathCopied ? 'Path copied' : `Copy path: ${node.entry.relativePath}`}
              className="rounded-[6px] p-1 text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)] focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[var(--green)]"
            >
              {isPathCopied ? (
                <Check className="h-3.5 w-3.5 text-[var(--green)]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onDownloadFile(node.entry)}
              aria-label={`Download ${node.entry.relativePath}`}
              title={`Download ${node.name}`}
              className="rounded-[6px] p-1 text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)] focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[var(--green)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </li>
    );
  };

  return (
    <aside
      aria-label="Share archive files"
      className="flex h-full flex-col bg-[color-mix(in_srgb,var(--soft)_82%,var(--surface))]"
    >
      {/* Explorer header */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3.5 py-3">
        <div className="min-w-0">
          <div className="font-mono text-[9px] font-medium tracking-[0.11em] text-[var(--muted)] uppercase">
            Archive
          </div>
          <div className="flex items-center gap-1.5 text-[14px] font-semibold tracking-[-0.03em] text-[var(--ink)]">
            <span className="truncate">Contents</span>
            <span className="font-mono text-xs font-normal tabular-nums text-[var(--muted)]">
              ({files.length})
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {allFolderPaths.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleExpandAllFolders}
                disabled={collapsedPaths.size === 0}
                aria-label="Expand all folders"
                title="Expand all folders"
                className="rounded-[8px] p-1.5 text-[var(--muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[var(--green)]"
              >
                <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleCollapseAllFolders}
                disabled={allFoldersCollapsed}
                aria-label="Collapse all folders"
                title="Collapse all folders"
                className="rounded-[8px] p-1.5 text-[var(--muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[var(--green)]"
              >
                <ChevronsDownUp className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onWidenToggle}
            aria-label={isWide ? 'Reset file panel width' : 'Widen file panel'}
            aria-pressed={isWide}
            title={isWide ? 'Reset width (300px)' : 'Widen file panel (460px)'}
            className={`hidden lg:inline-flex items-center gap-1 rounded-[8px] px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--green)] ${
              isWide
                ? 'bg-[var(--green-soft)] text-[var(--green)]'
                : 'text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]'
            }`}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isWide ? 'Narrow' : 'Widen'}</span>
          </button>

          <button
            type="button"
            onClick={onCollapseSidebar}
            aria-label="Collapse files panel"
            title="Collapse files panel"
            className="rounded-[8px] p-1.5 text-[var(--muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-[var(--green)]"
          >
            <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Pinned generated outputs + Search & Filter */}
      <div className="border-b border-[var(--line)] p-3 space-y-2.5">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onSelectContext}
            aria-current={selectedView.kind === 'context' ? 'page' : undefined}
            className={`flex items-center gap-1.5 rounded-[9px] px-2.5 py-2 text-left font-mono text-[11px] font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--green)] ${
              selectedView.kind === 'context'
                ? 'bg-[var(--green-soft)] text-[var(--green)]'
                : 'border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--line-strong)]'
            }`}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">context.md</span>
          </button>
          <button
            type="button"
            onClick={onSelectManifest}
            aria-current={selectedView.kind === 'manifest' ? 'page' : undefined}
            className={`flex items-center gap-1.5 rounded-[9px] px-2.5 py-2 text-left font-mono text-[11px] font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--green)] ${
              selectedView.kind === 'manifest'
                ? 'bg-[var(--green-soft)] text-[var(--green)]'
                : 'border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--line-strong)]'
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">manifest.json</span>
          </button>
        </div>

        <label htmlFor="file-tree-filter" className="sr-only">
          Filter files by path
        </label>
        <div className="relative flex h-9 items-center rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-2.5 focus-within:border-[var(--green)]">
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
          <input
            id="file-tree-filter"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a file"
            className="min-w-0 flex-1 bg-transparent pl-2 pr-6 text-xs text-[var(--ink)] placeholder:text-[var(--muted)] outline-none"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear file filter"
              title="Clear filter"
              className="absolute right-1.5 rounded-[6px] p-1 text-[var(--muted)] hover:text-[var(--ink)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-1.5">
          <div
            role="group"
            aria-label="Filter files by kind"
            className="inline-flex items-center gap-0.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] p-0.5"
          >
            <button
              type="button"
              aria-pressed={effectiveTypeFilter === 'all'}
              onClick={() => setTypeFilter('all')}
              className={`rounded-[7px] px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                effectiveTypeFilter === 'all'
                  ? 'bg-[var(--green-soft)] text-[var(--green)]'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              All
            </button>
            {hasTextFiles && (
              <button
                type="button"
                aria-pressed={effectiveTypeFilter === 'text'}
                onClick={() => setTypeFilter('text')}
                className={`rounded-[7px] px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  effectiveTypeFilter === 'text'
                    ? 'bg-[var(--green-soft)] text-[var(--green)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                Text
              </button>
            )}
            {hasPdfs && (
              <button
                type="button"
                aria-pressed={effectiveTypeFilter === 'pdf'}
                onClick={() => setTypeFilter('pdf')}
                className={`rounded-[7px] px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  effectiveTypeFilter === 'pdf'
                    ? 'bg-[var(--green-soft)] text-[var(--green)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                PDF
              </button>
            )}
            {hasEdited && (
              <button
                type="button"
                aria-pressed={effectiveTypeFilter === 'edited'}
                onClick={() => setTypeFilter('edited')}
                className={`rounded-[7px] px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  effectiveTypeFilter === 'edited'
                    ? 'bg-[var(--green-soft)] text-[var(--green)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                Edited
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setSortMode((prev) => (prev === 'name' ? 'size' : 'name'))}
            aria-label={`Sort files (currently by ${sortMode})`}
            title={
              sortMode === 'name'
                ? 'Sorted by name — click to sort by size'
                : 'Sorted by size — click to sort by name'
            }
            className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-2 py-1 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--line-strong)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--green)]"
          >
            <ArrowUpDown className="h-3 w-3 text-[var(--muted)]" aria-hidden="true" />
            <span>{sortMode === 'name' ? 'Name' : 'Size'}</span>
          </button>
        </div>
      </div>

      {/* Tree rows */}
      <div className="max-h-[340px] lg:max-h-[560px] flex-1 overflow-y-auto px-2 py-2">
        {treeNodes.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-[var(--muted)] space-y-2">
            <p>
              {query.trim()
                ? `No files match "${query}".`
                : 'No files match the selected filter.'}
            </p>
            {(query.trim() || effectiveTypeFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setTypeFilter('all');
                }}
                className="text-xs font-semibold text-[var(--green)] hover:underline"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <ul className="space-y-0.5">{treeNodes.map((node) => renderNode(node, 0))}</ul>
        )}
      </div>

      {/* Summary footer */}
      <div className="flex items-center justify-between gap-2 border-t border-[var(--line)] px-3.5 py-2.5 font-mono text-[11px] tabular-nums text-[var(--muted)]">
        <span>
          {filteredFiles.length === files.length
            ? `${files.length} ${files.length === 1 ? 'file' : 'files'}`
            : `${filteredFiles.length} of ${files.length} files`}
        </span>
        <span>
          {filteredFiles.length === files.length
            ? formatBytes(totalBytes)
            : formatBytes(filteredBytes)}
        </span>
      </div>
    </aside>
  );
};
