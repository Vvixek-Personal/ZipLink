import { zipSync } from 'fflate';
import type { SensitiveFileWarning } from '../shared/types.ts';
import {
  detectSensitiveFilenames,
  sanitizeArchiveFilename,
  validateArchiveEntryPath,
} from '../shared/zipSecurity.ts';
import { SAFE_RASTER_IMAGE_EXT } from './qrShare.ts';

export interface RelativeDropEntry {
  relativePath: string;
  file: File;
}

export type UploadSelectionKind =
  | 'single-zip'
  | 'single-pdf'
  | 'image-gallery'
  | 'bundle-zip'
  | 'invalid-images-only';

export function normalizeDropFilePath(rawRelativePath: string, fallbackName: string): string | null {
  const candidate = (rawRelativePath || fallbackName || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (!candidate) return null;

  const segments = candidate
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '.');
  if (segments.length === 0) return null;

  const joined = segments.join('/');
  const check = validateArchiveEntryPath(joined);
  if (check.valid && !check.isDirectory && check.normalizedPath) {
    return check.normalizedPath;
  }

  // Fallback to sanitized basename if parent segments had disallowed quirks
  const last = segments[segments.length - 1];
  const fallbackCheck = validateArchiveEntryPath(last);
  if (fallbackCheck.valid && !fallbackCheck.isDirectory && fallbackCheck.normalizedPath) {
    return fallbackCheck.normalizedPath;
  }
  return null;
}

export function classifyUploadSelection(params: {
  entries: Array<{ relativePath: string; file: File }>;
  fromDirectory?: boolean;
  imagesOnly?: boolean;
}): UploadSelectionKind {
  const { entries, fromDirectory = false, imagesOnly = false } = params;
  if (entries.length === 0) return 'invalid-images-only';

  const allRasterImages = entries.every((e) => SAFE_RASTER_IMAGE_EXT.test(e.file.name));
  const hasNestedPaths =
    fromDirectory || entries.some((e) => e.relativePath.includes('/'));

  if (imagesOnly) {
    return allRasterImages ? 'image-gallery' : 'invalid-images-only';
  }

  if (!hasNestedPaths && entries.length === 1) {
    const lower = entries[0].file.name.toLowerCase();
    if (lower.endsWith('.zip')) return 'single-zip';
    if (lower.endsWith('.pdf')) return 'single-pdf';
  }

  if (!hasNestedPaths && allRasterImages) {
    return 'image-gallery';
  }

  return 'bundle-zip';
}

function dedupeArchivePath(candidate: string, seen: Set<string>): string {
  if (!seen.has(candidate)) {
    seen.add(candidate);
    return candidate;
  }
  const slashIdx = candidate.lastIndexOf('/');
  const dir = slashIdx >= 0 ? candidate.slice(0, slashIdx + 1) : '';
  const base = slashIdx >= 0 ? candidate.slice(slashIdx + 1) : candidate;
  const dotIdx = base.lastIndexOf('.');
  const stem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
  const ext = dotIdx > 0 ? base.slice(dotIdx) : '';

  let suffix = 2;
  let next = `${dir}${stem} (${suffix})${ext}`;
  while (seen.has(next)) {
    suffix++;
    next = `${dir}${stem} (${suffix})${ext}`;
  }
  seen.add(next);
  return next;
}

export function deriveBundleZipFilename(
  normalizedPaths: string[],
  explicitArchiveName?: string,
): string {
  if (explicitArchiveName && explicitArchiveName.trim()) {
    const cleaned = sanitizeArchiveFilename(explicitArchiveName.trim());
    return cleaned.toLowerCase().endsWith('.zip') ? cleaned : `${cleaned}.zip`;
  }

  if (normalizedPaths.length === 1) {
    const single = normalizedPaths[0].split('/').pop() || 'shared-file';
    const stem = single.replace(/\.[^.]+$/, '') || single;
    return `${sanitizeArchiveFilename(stem)}.zip`;
  }

  const firstSegments = new Set(
    normalizedPaths.map((p) => (p.includes('/') ? p.split('/')[0] : '')),
  );
  if (firstSegments.size === 1) {
    const onlyRoot = Array.from(firstSegments)[0];
    if (onlyRoot) {
      return `${sanitizeArchiveFilename(onlyRoot)}.zip`;
    }
  }

  return `shared-files-${normalizedPaths.length}.zip`;
}

export async function packageFilesToZipArchive(params: {
  entries: RelativeDropEntry[];
  archiveName?: string;
  maxEntryCount: number;
  maxExtractedBytes: number;
  maxCompressedBytes: number;
}): Promise<{
  zipFile: File;
  entryCount: number;
  normalizedPaths: string[];
  sensitiveWarnings: SensitiveFileWarning[];
}> {
  const { entries, archiveName, maxEntryCount, maxExtractedBytes, maxCompressedBytes } = params;

  if (entries.length === 0) {
    throw new Error('No readable files were found in that selection.');
  }
  if (entries.length > maxEntryCount) {
    throw new Error(`A share can contain up to ${maxEntryCount} files (found ${entries.length}).`);
  }

  const totalRawBytes = entries.reduce((sum, entry) => sum + entry.file.size, 0);
  if (totalRawBytes > maxExtractedBytes) {
    throw new Error(
      `Selected files exceed the extracted archive budget (${Math.round(maxExtractedBytes / (1024 * 1024))} MB max).`,
    );
  }

  const zipMap: Record<string, Uint8Array> = {};
  const seen = new Set<string>();
  const normalizedPaths: string[] = [];

  for (const item of entries) {
    const normalized = normalizeDropFilePath(item.relativePath, item.file.name);
    if (!normalized) {
      throw new Error(`Unsupported or unsafe filename: "${item.relativePath || item.file.name}".`);
    }
    const uniquePath = dedupeArchivePath(normalized, seen);
    normalizedPaths.push(uniquePath);

    const bytes = new Uint8Array(await item.file.arrayBuffer());
    zipMap[uniquePath] = bytes;
  }

  const zipped = zipSync(zipMap, { level: 6 });
  if (zipped.byteLength > maxCompressedBytes) {
    throw new Error(
      `Packaged ZIP exceeds the ${Math.round(maxCompressedBytes / (1024 * 1024))} MB upload limit.`,
    );
  }

  const outFilename = deriveBundleZipFilename(normalizedPaths, archiveName);
  const zippedCopy = new Uint8Array(zipped.byteLength);
  zippedCopy.set(zipped);
  const zipFile = new File([zippedCopy.buffer], outFilename, {
    type: 'application/zip',
    lastModified: Date.now(),
  });

  return {
    zipFile,
    entryCount: normalizedPaths.length,
    normalizedPaths,
    sensitiveWarnings: detectSensitiveFilenames(normalizedPaths),
  };
}

// Browser-only FileSystemEntry recursive reader for folder drag-and-drop
interface WebkitEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath?: string;
  file?: (success: (file: File) => void, error?: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: WebkitEntryLike[]) => void,
      error?: (err: unknown) => void,
    ) => void;
  };
}

function readAllDirectoryEntries(entry: WebkitEntryLike): Promise<WebkitEntryLike[]> {
  return new Promise((resolve, reject) => {
    if (!entry.createReader) {
      resolve([]);
      return;
    }
    const reader = entry.createReader();
    const collected: WebkitEntryLike[] = [];
    const readBatch = () => {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(collected);
          } else {
            collected.push(...batch);
            readBatch();
          }
        },
        (err) => reject(err),
      );
    };
    readBatch();
  });
}

function readEntryFile(entry: WebkitEntryLike): Promise<File> {
  return new Promise((resolve, reject) => {
    if (!entry.file) {
      reject(new Error(`Cannot read file entry: ${entry.name}`));
      return;
    }
    entry.file(resolve, reject);
  });
}

async function traverseWebkitEntry(
  entry: WebkitEntryLike,
  prefix: string,
  out: RelativeDropEntry[],
  maxCollectCount: number,
): Promise<void> {
  if (out.length > maxCollectCount) return;

  if (entry.isFile) {
    const file = await readEntryFile(entry);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    out.push({ relativePath: rel, file });
    return;
  }

  if (entry.isDirectory) {
    const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    const children = await readAllDirectoryEntries(entry);
    for (const child of children) {
      await traverseWebkitEntry(child, nextPrefix, out, maxCollectCount);
      if (out.length > maxCollectCount) break;
    }
  }
}

export async function collectFilesFromDataTransfer(
  dataTransfer: DataTransfer,
  maxCollectCount = 2000,
): Promise<{ entries: RelativeDropEntry[]; hasDirectory: boolean }> {
  const items = Array.from(dataTransfer.items ?? []);
  const webkitEntries = items
    .map((item) => {
      const fn = (item as DataTransferItem & { webkitGetAsEntry?: () => WebkitEntryLike | null })
        .webkitGetAsEntry;
      return typeof fn === 'function' ? fn.call(item) : null;
    })
    .filter((entry): entry is WebkitEntryLike => entry !== null);

  if (webkitEntries.length > 0) {
    const hasDirectory = webkitEntries.some((entry) => entry.isDirectory);
    const collected: RelativeDropEntry[] = [];
    for (const entry of webkitEntries) {
      await traverseWebkitEntry(entry, '', collected, maxCollectCount);
      if (collected.length > maxCollectCount) break;
    }
    if (collected.length > 0) {
      return { entries: collected, hasDirectory };
    }
  }

  const droppedFiles = Array.from(dataTransfer.files ?? []);
  return {
    entries: droppedFiles.map((file) => {
      const webkitRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
      return {
        relativePath: webkitRel || file.name,
        file,
      };
    }),
    hasDirectory: droppedFiles.some((file) =>
      Boolean((file as File & { webkitRelativePath?: string }).webkitRelativePath),
    ),
  };
}

export function mapInputFilesToEntries(fileList: File[]): {
  entries: RelativeDropEntry[];
  hasDirectory: boolean;
} {
  let hasDirectory = false;
  const entries = fileList.map((file) => {
    const webkitRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    if (webkitRel && webkitRel.includes('/')) {
      hasDirectory = true;
    }
    return {
      relativePath: webkitRel || file.name,
      file,
    };
  });
  return { entries, hasDirectory };
}
