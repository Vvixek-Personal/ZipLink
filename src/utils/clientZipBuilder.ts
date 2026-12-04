import { zipSync, type Zippable } from 'fflate';
import type { SensitiveFileWarning } from '../shared/types.ts';
import {
  detectSensitiveFilenames,
  formatBytes,
  getLowerExtension,
  sanitizeArchiveFilename,
  validateArchiveEntryPath,
} from '../shared/zipSecurity.ts';
import { inspectZipFileInBrowser } from '../shared/zipInspect.ts';
import { hasPdfMagicHeader, isPdfFilename } from '../shared/pdfUtils.ts';
import { SAFE_RASTER_IMAGE_EXT } from './qrShare.ts';

export interface CollectedUploadItem {
  file: File;
  relativePath: string;
  fromDirectory: boolean;
}

export interface FileSystemEntryLike {
  readonly isFile: boolean;
  readonly isDirectory: boolean;
  readonly name: string;
  readonly fullPath?: string;
}

export interface FileSystemFileEntryLike extends FileSystemEntryLike {
  readonly isFile: true;
  file: (
    successCallback: (file: File) => void,
    errorCallback?: (err: unknown) => void,
  ) => void;
}

export interface FileSystemDirectoryReaderLike {
  readEntries: (
    successCallback: (entries: FileSystemEntryLike[]) => void,
    errorCallback?: (err: unknown) => void,
  ) => void;
}

export interface FileSystemDirectoryEntryLike extends FileSystemEntryLike {
  readonly isDirectory: true;
  createReader: () => FileSystemDirectoryReaderLike;
}

export interface CapturedDropData {
  entries: FileSystemEntryLike[];
  fallbackFiles: File[];
  hadDirectoryEntry: boolean;
}

export interface ResolvedDropCollection {
  items: CollectedUploadItem[];
  ignoredCount: number;
  hadDirectory: boolean;
}

export interface PreparedUploadResult {
  kind: 'archive' | 'images';
  files: File[];
  fileCount: number;
  sensitiveWarnings: SensitiveFileWarning[];
  bundledInBrowser: boolean;
  sourceLabel: string | null;
  bundledPaths?: string[];
  ignoredCount: number;
}

const IGNORED_JUNK_FILENAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);
const IGNORED_DIRECTORY_NAMES = new Set(['.git', 'node_modules']);

const PRECOMPRESSED_EXTENSIONS = new Set([
  '.zip',
  '.gz',
  '.tgz',
  '.bz2',
  '.xz',
  '.7z',
  '.rar',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.avif',
  '.mp3',
  '.mp4',
  '.webm',
  '.mov',
  '.woff',
  '.woff2',
]);

function shouldIgnoreSegment(segment: string, isLastSegment: boolean): boolean {
  const lower = segment.toLowerCase();
  if (isLastSegment && IGNORED_JUNK_FILENAMES.has(lower)) {
    return true;
  }
  if (!isLastSegment && IGNORED_DIRECTORY_NAMES.has(lower)) {
    return true;
  }
  return false;
}

function shouldIgnoreRelativePath(rawPath: string): boolean {
  const parts = rawPath.replace(/\\/g, '/').split('/').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    if (shouldIgnoreSegment(parts[i], i === parts.length - 1)) {
      return true;
    }
  }
  return false;
}

/**
 * Must be called synchronously inside the `drop` event handler before any `await`,
 * because browsers clear `DataTransferItemList` once the event handler yields.
 */
export function captureDroppedItemsSync(
  dataTransfer: DataTransfer | null | undefined,
): CapturedDropData {
  if (!dataTransfer) {
    return { entries: [], fallbackFiles: [], hadDirectoryEntry: false };
  }

  const fallbackFiles = Array.from(dataTransfer.files ?? []);
  const entries: FileSystemEntryLike[] = [];
  let hadDirectoryEntry = false;

  if (dataTransfer.items && dataTransfer.items.length > 0) {
    for (let i = 0; i < dataTransfer.items.length; i++) {
      const item = dataTransfer.items[i] as DataTransferItem & {
        webkitGetAsEntry?: () => FileSystemEntryLike | null;
      };
      if (item.kind !== 'file') continue;
      if (typeof item.webkitGetAsEntry === 'function') {
        const entry = item.webkitGetAsEntry();
        if (entry) {
          if (entry.isDirectory) hadDirectoryEntry = true;
          entries.push(entry);
        }
      }
    }
  }

  return { entries, fallbackFiles, hadDirectoryEntry };
}

async function readAllDirectoryEntries(
  reader: FileSystemDirectoryReaderLike,
): Promise<FileSystemEntryLike[]> {
  const all: FileSystemEntryLike[] = [];
  while (true) {
    const batch = await new Promise<FileSystemEntryLike[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (!batch || batch.length === 0) {
      break;
    }
    all.push(...batch);
  }
  all.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return all;
}

function readEntryFile(entry: FileSystemFileEntryLike): Promise<File> {
  return new Promise<File>((resolve, reject) => {
    entry.file(resolve, reject);
  });
}

export async function resolveDroppedItems(
  captured: CapturedDropData,
  maxEntryCount: number = 500,
): Promise<ResolvedDropCollection> {
  if (captured.entries.length === 0) {
    const converted = collectItemsFromFileList(captured.fallbackFiles, false);
    return {
      items: converted.items,
      ignoredCount: converted.ignoredCount,
      hadDirectory: converted.hadDirectory,
    };
  }

  const items: CollectedUploadItem[] = [];
  let ignoredCount = 0;
  let hadDirectory = captured.hadDirectoryEntry;

  const walkEntry = async (
    entry: FileSystemEntryLike,
    parentPath: string,
    insideDirectory: boolean,
  ): Promise<void> => {
    const name = entry.name?.trim();
    if (!name) return;

    if (entry.isDirectory) {
      hadDirectory = true;
      if (IGNORED_DIRECTORY_NAMES.has(name.toLowerCase())) {
        ignoredCount++;
        return;
      }
      const dirEntry = entry as FileSystemDirectoryEntryLike;
      const children = await readAllDirectoryEntries(dirEntry.createReader());
      const nextPrefix = parentPath ? `${parentPath}/${name}` : name;
      for (const child of children) {
        await walkEntry(child, nextPrefix, true);
      }
      return;
    }

    if (entry.isFile) {
      if (insideDirectory && IGNORED_JUNK_FILENAMES.has(name.toLowerCase())) {
        ignoredCount++;
        return;
      }
      if (items.length >= maxEntryCount + 1) {
        throw new Error(`A share can contain up to ${maxEntryCount} files.`);
      }
      const file = await readEntryFile(entry as FileSystemFileEntryLike);
      const relPath = parentPath ? `${parentPath}/${name}` : file.name || name;
      items.push({
        file,
        relativePath: relPath,
        fromDirectory: insideDirectory,
      });
    }
  };

  for (const rootEntry of captured.entries) {
    await walkEntry(rootEntry, '', false);
  }

  return {
    items,
    ignoredCount,
    hadDirectory,
  };
}

export function collectItemsFromFileList(
  files: File[],
  forceDirectoryMode: boolean = false,
): ResolvedDropCollection {
  const items: CollectedUploadItem[] = [];
  let ignoredCount = 0;
  let hadDirectory = forceDirectoryMode;

  for (const file of files) {
    const webkitRel = (
      file as File & { webkitRelativePath?: string }
    ).webkitRelativePath?.trim();

    if (webkitRel) {
      hadDirectory = true;
      if (shouldIgnoreRelativePath(webkitRel)) {
        ignoredCount++;
        continue;
      }
      items.push({
        file,
        relativePath: webkitRel.replace(/\\/g, '/').replace(/^\/+/, ''),
        fromDirectory: true,
      });
    } else {
      if (forceDirectoryMode && IGNORED_JUNK_FILENAMES.has(file.name.toLowerCase())) {
        ignoredCount++;
        continue;
      }
      items.push({
        file,
        relativePath: file.name,
        fromDirectory: forceDirectoryMode,
      });
    }
  }

  return { items, ignoredCount, hadDirectory };
}

function disambiguateEntryPath(normalizedPath: string, seen: Set<string>): string {
  if (!seen.has(normalizedPath)) {
    seen.add(normalizedPath);
    return normalizedPath;
  }

  const slashIdx = normalizedPath.lastIndexOf('/');
  const dir = slashIdx >= 0 ? normalizedPath.slice(0, slashIdx + 1) : '';
  const base = slashIdx >= 0 ? normalizedPath.slice(slashIdx + 1) : normalizedPath;
  const dotIdx = base.lastIndexOf('.');
  const stem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
  const ext = dotIdx > 0 ? base.slice(dotIdx) : '';

  let suffix = 2;
  while (true) {
    const candidate = `${dir}${stem}-${suffix}${ext}`;
    if (!seen.has(candidate)) {
      seen.add(candidate);
      return candidate;
    }
    suffix++;
  }
}

function deriveArchiveNameAndPaths(items: CollectedUploadItem[]): {
  archiveName: string;
  entryPaths: string[];
  sourceLabel: string;
} {
  // Check if all items come from a single shared top-level directory (e.g. dropped folder "my-app/")
  const allFromDir = items.length > 0 && items.every((i) => i.fromDirectory && i.relativePath.includes('/'));
  let sharedRootFolder: string | null = null;

  if (allFromDir) {
    const firstRoot = items[0].relativePath.split('/')[0];
    if (firstRoot && items.every((i) => i.relativePath.startsWith(`${firstRoot}/`))) {
      sharedRootFolder = firstRoot;
    }
  }

  const rawAdjustedPaths = sharedRootFolder
    ? items.map((i) => i.relativePath.slice(sharedRootFolder.length + 1))
    : items.map((i) => i.relativePath);

  const seenPaths = new Set<string>();
  const entryPaths: string[] = [];

  for (const raw of rawAdjustedPaths) {
    const cleaned = raw.replace(/\\/g, '/').replace(/^(?:\.\/|\/)+/, '');
    const check = validateArchiveEntryPath(cleaned);
    if (!check.valid || !check.normalizedPath || check.isDirectory) {
      throw new Error(
        check.reason || `Unsupported file path "${raw}". Rename the file and try again.`,
      );
    }
    entryPaths.push(disambiguateEntryPath(check.normalizedPath, seenPaths));
  }

  let archiveBase: string;
  let sourceLabel: string;

  if (sharedRootFolder) {
    archiveBase = sanitizeArchiveFilename(sharedRootFolder).replace(/\.zip$/i, '');
    sourceLabel = `Folder "${sharedRootFolder}"`;
  } else if (items.some((i) => i.fromDirectory)) {
    const firstSeg = items[0].relativePath.split('/')[0] || 'workspace';
    archiveBase = `${sanitizeArchiveFilename(firstSeg).replace(/\.[^.]+$/, '')}-bundle`;
    sourceLabel = `${items.length} files (multi-item drop)`;
  } else if (items.length === 1) {
    const singleStem = sanitizeArchiveFilename(items[0].file.name).replace(/\.[^.]+$/, '') || 'file';
    archiveBase = singleStem;
    sourceLabel = items[0].file.name;
  } else {
    const firstStem =
      sanitizeArchiveFilename(items[0].file.name).replace(/\.[^.]+$/, '') || 'files';
    archiveBase = `${firstStem}-bundle`;
    sourceLabel = `${items.length} files zipped in browser`;
  }

  const archiveName = sanitizeArchiveFilename(
    archiveBase.toLowerCase().endsWith('.zip') ? archiveBase : `${archiveBase}.zip`,
  );

  return { archiveName, entryPaths, sourceLabel };
}

export async function buildZipArchiveInBrowser(
  items: CollectedUploadItem[],
  limits: {
    maxCompressedBytes: number;
    maxExtractedBytes: number;
    maxEntryCount: number;
  },
): Promise<{
  zipFile: File;
  entryPaths: string[];
  sensitiveWarnings: SensitiveFileWarning[];
  sourceLabel: string;
}> {
  if (items.length === 0) {
    throw new Error('No shareable files were found in the selection.');
  }
  if (items.length > limits.maxEntryCount) {
    throw new Error(`A share can contain up to ${limits.maxEntryCount} files.`);
  }

  const totalUncompressed = items.reduce((sum, item) => sum + item.file.size, 0);
  if (totalUncompressed > limits.maxExtractedBytes) {
    throw new Error(
      `Selected files (${formatBytes(totalUncompressed)}) exceed the ${formatBytes(limits.maxExtractedBytes)} extracted size limit.`,
    );
  }

  const { archiveName, entryPaths, sourceLabel } = deriveArchiveNameAndPaths(items);

  const zippable: Zippable = {};
  for (let idx = 0; idx < items.length; idx++) {
    const file = items[idx].file;
    const entryPath = entryPaths[idx];
    const bytes = new Uint8Array(await file.arrayBuffer());
    const ext = getLowerExtension(entryPath);
    const level = PRECOMPRESSED_EXTENSIONS.has(ext) ? 0 : 6;
    zippable[entryPath] = [bytes, { level }];
  }

  const zippedBytes = zipSync(zippable, { level: 6 });
  if (zippedBytes.byteLength > limits.maxCompressedBytes) {
    throw new Error(
      `Generated ZIP (${formatBytes(zippedBytes.byteLength)}) exceeds the ${formatBytes(limits.maxCompressedBytes)} upload limit.`,
    );
  }

  // Copy into a clean ArrayBuffer so File constructor works across all TS DOM/Node libs
  const cleanBuffer = new Uint8Array(zippedBytes.byteLength);
  cleanBuffer.set(zippedBytes);

  const zipFile = new File([cleanBuffer], archiveName, {
    type: 'application/zip',
  });

  const sensitiveWarnings = detectSensitiveFilenames(entryPaths);

  return {
    zipFile,
    entryPaths,
    sensitiveWarnings,
    sourceLabel,
  };
}

export async function prepareClientUploadSelection(params: {
  collection: ResolvedDropCollection;
  imagesOnly?: boolean;
  maxCompressedBytes: number;
  maxExtractedBytes: number;
  maxEntryCount: number;
}): Promise<PreparedUploadResult> {
  const {
    collection,
    imagesOnly = false,
    maxCompressedBytes,
    maxExtractedBytes,
    maxEntryCount,
  } = params;
  const { items, ignoredCount, hadDirectory } = collection;
  const maxLabel = formatBytes(maxCompressedBytes).replace('.0 MB', ' MB');

  if (items.length === 0) {
    if (hadDirectory) {
      throw new Error(
        ignoredCount > 0
          ? 'This folder only contained ignored files (such as node_modules, .git, or .DS_Store).'
          : 'This folder is empty. Choose a folder containing at least one file.',
      );
    }
    throw new Error('Choose at least one file or folder to share.');
  }

  const allRasterImages = items.every((i) => SAFE_RASTER_IMAGE_EXT.test(i.file.name));

  // Dedicated Image Share dialog mode
  if (imagesOnly) {
    if (!allRasterImages) {
      throw new Error('Choose PNG, JPG, WebP, or GIF images for your gallery.');
    }
    if (items.length > 30 || items.reduce((s, i) => s + i.file.size, 0) > maxCompressedBytes) {
      throw new Error(`Keep the total under ${maxLabel}, with no more than 30 images.`);
    }
    if (items.some((i) => i.file.size === 0)) {
      throw new Error('This file is empty. Please choose a different image.');
    }
    return {
      kind: 'images',
      files: items.map((i) => i.file),
      fileCount: items.length,
      sensitiveWarnings: [],
      bundledInBrowser: false,
      sourceLabel: null,
      ignoredCount,
    };
  }

  const isSingleLooseFile = items.length === 1 && !hadDirectory && !items[0].fromDirectory;

  // 1. Direct single .zip upload
  if (isSingleLooseFile && /\.zip$/i.test(items[0].file.name)) {
    const zipFile = items[0].file;
    if (zipFile.size === 0) {
      throw new Error('This ZIP file is empty. Please choose a different file.');
    }
    if (zipFile.size > maxCompressedBytes) {
      throw new Error(`Keep the archive under ${maxLabel}.`);
    }
    const check = await inspectZipFileInBrowser(zipFile);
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
    return {
      kind: 'archive',
      files: [zipFile],
      fileCount: check.fileCount,
      sensitiveWarnings: check.sensitiveWarnings,
      bundledInBrowser: false,
      sourceLabel: null,
      ignoredCount: 0,
    };
  }

  // 2. Direct single .pdf upload
  if (isSingleLooseFile && isPdfFilename(items[0].file.name)) {
    const pdfFile = items[0].file;
    if (pdfFile.size === 0) {
      throw new Error('This PDF file is empty. Please choose a different file.');
    }
    if (pdfFile.size > maxCompressedBytes) {
      throw new Error(`Keep the PDF under ${maxLabel}.`);
    }
    const headBytes = new Uint8Array(await pdfFile.slice(0, 1024).arrayBuffer());
    if (!hasPdfMagicHeader(headBytes)) {
      throw new Error('This .pdf file does not begin with a valid %PDF- signature.');
    }
    return {
      kind: 'archive',
      files: [pdfFile],
      fileCount: 1,
      sensitiveWarnings: [],
      bundledInBrowser: false,
      sourceLabel: null,
      ignoredCount: 0,
    };
  }

  // 3. Direct flat raster image gallery (1..30 loose images, not dropped as a folder)
  if (!hadDirectory && allRasterImages && items.length <= 30) {
    const totalImgBytes = items.reduce((s, i) => s + i.file.size, 0);
    if (totalImgBytes > maxCompressedBytes) {
      throw new Error(`Keep the total under ${maxLabel}, with no more than 30 images.`);
    }
    if (items.some((i) => i.file.size === 0)) {
      throw new Error('Empty image files cannot be shared.');
    }
    return {
      kind: 'images',
      files: items.map((i) => i.file),
      fileCount: items.length,
      sensitiveWarnings: [],
      bundledInBrowser: false,
      sourceLabel: null,
      ignoredCount: 0,
    };
  }

  // 4. Folder drop/pick, multi-file selection, >30 images, or single code/text/document file:
  //    Build a standard ZIP archive right in the browser!
  if (isSingleLooseFile && items[0].file.size === 0 && !items[0].file.type && !items[0].file.name.includes('.')) {
    throw new Error('This file or folder is empty. Drop a folder containing at least one file.');
  }

  const built = await buildZipArchiveInBrowser(items, {
    maxCompressedBytes,
    maxExtractedBytes,
    maxEntryCount,
  });

  return {
    kind: 'archive',
    files: [built.zipFile],
    fileCount: built.entryPaths.length,
    sensitiveWarnings: built.sensitiveWarnings,
    bundledInBrowser: true,
    sourceLabel: built.sourceLabel,
    bundledPaths: built.entryPaths,
    ignoredCount,
  };
}
