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
  FileCode,
  FileText,
  Folder,
  PanelLeftClose,
  Search,
  X,
} from 'lucide-react';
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
        <BookOpen
          className="h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400"
          aria-hidden="true"
        />
      );
    }
    if (!entry.isText) {
      return (
        <File className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" aria-hidden="true" />
      );
    }
    if (entry.isActiveContent) {
      return (
        <FileCode
          className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400"
          aria-hidden="true"
        />
      );
    }
    return (
      <FileText
        className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400"
        aria-hidden="true"
      />
    );
  };

  const renderNode = (node: FileTreeNode, depth: number) => {
    const paddingLeft = 12 + depth * 16;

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
            className="flex w-full items-center justify-between gap-2 py-2 pr-3 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/80 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <span className="flex min-w-0 items-center gap-2">
              {isExpanded ? (
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500"
                  aria-hidden="true"
                />
              ) : (
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500"
                  aria-hidden="true"
                />
              )}
              <Folder
                className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
              <span className="truncate">{node.name}</span>
            </span>
            <span className="shrink-0 font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
              {node.fileCount}
            </span>
          </button>
          {isExpanded && (
            <ul className="space-y-0.5">
              {node.children.map((child) => renderNode(child, depth + 1))}
            </ul>
          )}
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
          className={`group flex items-center transition-colors ${
            isSelected
              ? 'bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200'
              : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/80'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectFile(node.entry)}
            aria-current={isSelected ? 'true' : undefined}
            aria-label={isPdf ? `Open PDF ${node.name}` : undefined}
            title={node.entry.relativePath}
            style={{ paddingLeft: `${paddingLeft + 16}px` }}
            className={`flex min-w-0 flex-1 items-center justify-between gap-2 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-blue-600 ${
              isSelected || isPathCopied
                ? 'pr-1'
                : 'pr-3 group-hover:pr-1 group-focus-within:pr-1'
            } ${isSelected ? 'font-medium' : ''}`}
          >
            <span className="flex min-w-0 items-center gap-2">
              {renderFileIcon(node.entry)}
              <span className="truncate">{node.name}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
              {isPdf ? (
                <span className="font-sans font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
                  Open PDF
                </span>
              ) : isDirty ? (
                <span
                  className="font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap"
                  title="Unsaved changes"
                >
                  Unsaved
                </span>
              ) : node.entry.isEdited ? (
                <span
                  className="font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap"
                  title="Edited and saved"
                >
                  Edited
                </span>
              ) : null}
              <span className="text-slate-500 dark:text-slate-400">
                {formatBytes(node.entry.sizeBytes)}
              </span>
            </span>
          </button>

          <div
            className={`flex shrink-0 items-center gap-0.5 transition-opacity ${
              isSelected || isPathCopied
                ? 'w-auto pr-2 opacity-90'
                : 'w-0 overflow-hidden pr-0 opacity-0 group-hover:w-auto group-hover:overflow-visible group-hover:pr-2 group-hover:opacity-100 group-focus-within:w-auto group-focus-within:overflow-visible group-focus-within:pr-2 group-focus-within:opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={() => void handleCopyPath(node.entry)}
              aria-label={`Copy path ${node.entry.relativePath}`}
              title={isPathCopied ? 'Path copied' : `Copy path: ${node.entry.relativePath}`}
              className="rounded p-1 text-slate-500 hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              {isPathCopied ? (
                <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onDownloadFile(node.entry)}
              aria-label={`Download ${node.entry.relativePath}`}
              title={`Download ${node.name}`}
              className="rounded p-1 text-slate-500 hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-blue-600"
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
      className="flex flex-col border border-slate-200 bg-white rounded-xl overflow-hidden dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Explorer header with folder expand/collapse, widen, and collapse panel controls */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
          <span className="truncate">Explorer</span>
          <span className="font-mono font-normal tabular-nums text-slate-500 dark:text-slate-400">
            ({files.length})
          </span>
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
                className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleCollapseAllFolders}
                disabled={allFoldersCollapsed}
                aria-label="Collapse all folders"
                title="Collapse all folders"
                className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"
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
            className={`hidden lg:inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
              isWide
                ? 'bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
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
            className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="border-b border-slate-200 p-3 space-y-2 dark:border-slate-800">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
          <span>Generated outputs</span>
          <span className="font-normal text-slate-500 dark:text-slate-400">Auto-updated</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onSelectContext}
            aria-current={selectedView.kind === 'context' ? 'page' : undefined}
            className={`rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-600 ${
              selectedView.kind === 'context'
                ? 'bg-blue-700 text-white dark:bg-blue-600'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            context.md
          </button>
          <button
            type="button"
            onClick={onSelectManifest}
            aria-current={selectedView.kind === 'manifest' ? 'page' : undefined}
            className={`rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-600 ${
              selectedView.kind === 'manifest'
                ? 'bg-blue-700 text-white dark:bg-blue-600'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            manifest.json
          </button>
        </div>
      </div>

      {/* Search, type filter & sort controls */}
      <div className="border-b border-slate-200 p-3 space-y-2 dark:border-slate-800">
        <label htmlFor="file-tree-filter" className="sr-only">
          Filter files by path
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
          <input
            id="file-tree-filter"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter files..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear file filter"
              title="Clear filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-1.5">
          <div
            role="group"
            aria-label="Filter files by kind"
            className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
          >
            <button
              type="button"
              aria-pressed={effectiveTypeFilter === 'all'}
              onClick={() => setTypeFilter('all')}
              className={`rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                effectiveTypeFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              All
            </button>
            {hasTextFiles && (
              <button
                type="button"
                aria-pressed={effectiveTypeFilter === 'text'}
                onClick={() => setTypeFilter('text')}
                className={`rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  effectiveTypeFilter === 'text'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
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
                className={`rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  effectiveTypeFilter === 'pdf'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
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
                className={`rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  effectiveTypeFilter === 'edited'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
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
            title={sortMode === 'name' ? 'Sorted by name — click to sort by size' : 'Sorted by size — click to sort by name'}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
            <span>{sortMode === 'name' ? 'Name' : 'Size'}</span>
          </button>
        </div>
      </div>

      <div className="max-h-[540px] overflow-y-auto py-1">
        {treeNodes.length === 0 ? (
          <div className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400 space-y-2">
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
                className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <ul className="space-y-0.5">{treeNodes.map((node) => renderNode(node, 0))}</ul>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 text-xs font-mono tabular-nums text-slate-500 dark:border-slate-800 dark:text-slate-400">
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
