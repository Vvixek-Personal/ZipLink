import type { ShareFileEntry } from '../shared/types.ts';
import { isPdfFilename } from '../shared/pdfUtils.ts';

export type FileSortMode = 'name' | 'size';
export type FileTypeFilter = 'all' | 'text' | 'pdf' | 'edited';

export const SIDEBAR_WIDTH_MIN = 240;
export const SIDEBAR_WIDTH_DEFAULT = 300;
export const SIDEBAR_WIDTH_WIDE = 460;
export const SIDEBAR_WIDTH_MAX = 560;

export function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) return SIDEBAR_WIDTH_DEFAULT;
  return Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, Math.round(width)));
}

export interface FileTreeFolderNode {
  kind: 'folder';
  name: string;
  path: string;
  children: FileTreeNode[];
  fileCount: number;
  totalBytes: number;
}

export interface FileTreeFileNode {
  kind: 'file';
  name: string;
  path: string;
  entry: ShareFileEntry;
}

export type FileTreeNode = FileTreeFolderNode | FileTreeFileNode;

export function filterShareFiles(
  files: ShareFileEntry[],
  options: {
    query: string;
    typeFilter: FileTypeFilter;
    dirtyFileId?: string | null;
  },
): ShareFileEntry[] {
  const trimmed = options.query.trim().toLowerCase();

  return files.filter((entry) => {
    if (options.typeFilter === 'text' && !entry.isText) return false;
    if (options.typeFilter === 'pdf' && !isPdfFilename(entry.relativePath)) return false;
    if (
      options.typeFilter === 'edited' &&
      !entry.isEdited &&
      entry.id !== options.dirtyFileId
    ) {
      return false;
    }

    if (trimmed && !entry.relativePath.toLowerCase().includes(trimmed)) {
      return false;
    }

    return true;
  });
}

export function buildFileTree(
  files: ShareFileEntry[],
  sortMode: FileSortMode = 'name',
): FileTreeNode[] {
  const root: FileTreeFolderNode = {
    kind: 'folder',
    name: '',
    path: '',
    children: [],
    fileCount: 0,
    totalBytes: 0,
  };

  const folderMap = new Map<string, FileTreeFolderNode>();
  folderMap.set('', root);

  for (const entry of files) {
    const parts = entry.relativePath.split('/');
    let currentPath = '';
    let parent = root;

    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      let folder = folderMap.get(currentPath);
      if (!folder) {
        folder = {
          kind: 'folder',
          name: part,
          path: currentPath,
          children: [],
          fileCount: 0,
          totalBytes: 0,
        };
        folderMap.set(currentPath, folder);
        parent.children.push(folder);
      }
      folder.fileCount++;
      folder.totalBytes += entry.sizeBytes;
      parent = folder;
    }

    root.fileCount++;
    root.totalBytes += entry.sizeBytes;

    parent.children.push({
      kind: 'file',
      name: parts[parts.length - 1],
      path: entry.relativePath,
      entry,
    });
  }

  const getNodeSize = (node: FileTreeNode): number =>
    node.kind === 'folder' ? node.totalBytes : node.entry.sizeBytes;

  const sortNodes = (nodes: FileTreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.kind !== b.kind) {
        return a.kind === 'folder' ? -1 : 1;
      }
      if (sortMode === 'size') {
        const diff = getNodeSize(b) - getNodeSize(a);
        if (diff !== 0) return diff;
      }
      return a.name.localeCompare(b.name, 'en');
    });
    for (const node of nodes) {
      if (node.kind === 'folder') {
        sortNodes(node.children);
      }
    }
  };

  sortNodes(root.children);
  return root.children;
}

export function collectAllFolderPaths(nodes: FileTreeNode[]): string[] {
  const paths: string[] = [];
  const walk = (items: FileTreeNode[]) => {
    for (const node of items) {
      if (node.kind === 'folder') {
        paths.push(node.path);
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return paths;
}

export function buildSuggestedPrompt(contextUrl: string, archiveName: string): string {
  return [
    `Please review the extracted files from "${archiveName}" using this context.md URL:`,
    contextUrl,
    ``,
    `Summarize the project structure, highlight key entry points, and answer questions using only the files listed in context.md.`,
  ].join('\n');
}

export function formatUtcDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
