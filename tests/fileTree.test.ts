import test from 'node:test';
import assert from 'node:assert/strict';
import type { ShareFileEntry } from '../src/shared/types.ts';
import {
  buildFileTree,
  clampSidebarWidth,
  collectAllFolderPaths,
  filterShareFiles,
  SIDEBAR_WIDTH_MAX,
  SIDEBAR_WIDTH_MIN,
} from '../src/utils/fileTree.ts';

function makeEntry(
  id: string,
  relativePath: string,
  sizeBytes: number,
  options: { isText?: boolean; isEdited?: boolean } = {},
): ShareFileEntry {
  return {
    id,
    relativePath,
    sizeBytes,
    sha256: `sha-${id}`,
    originalSizeBytes: sizeBytes,
    originalSha256: `sha-${id}`,
    version: options.isEdited ? 2 : 1,
    isEdited: Boolean(options.isEdited),
    lastModifiedAt: null,
    isText: options.isText ?? true,
    isActiveContent: false,
    includedInContextMd: true,
    omissionReason: null,
  };
}

test('clampSidebarWidth bounds sidebar width within safe range', () => {
  assert.equal(clampSidebarWidth(100), SIDEBAR_WIDTH_MIN);
  assert.equal(clampSidebarWidth(900), SIDEBAR_WIDTH_MAX);
  assert.equal(clampSidebarWidth(415.6), 416);
  assert.equal(clampSidebarWidth(Number.NaN), 300);
});

test('buildFileTree sorts by name or size and collectAllFolderPaths lists every folder', () => {
  const files = [
    makeEntry('1', 'src/small.ts', 50),
    makeEntry('2', 'src/utils/large.ts', 1200),
    makeEntry('3', 'docs/guide.pdf', 5000, { isText: false }),
    makeEntry('4', 'README.md', 200),
  ];

  const byName = buildFileTree(files, 'name');
  assert.deepEqual(
    byName.map((n) => n.name),
    ['docs', 'src', 'README.md'],
  );

  const bySize = buildFileTree(files, 'size');
  assert.deepEqual(
    bySize.map((n) => n.name),
    ['docs', 'src', 'README.md'],
  );
  const srcFolder = bySize.find((n) => n.kind === 'folder' && n.name === 'src');
  assert(srcFolder && srcFolder.kind === 'folder');
  // Nested folder 'utils' (1200B) sorts ahead of sibling file 'small.ts' (50B)
  assert.deepEqual(
    srcFolder.children.map((c) => c.name),
    ['utils', 'small.ts'],
  );

  const folderPaths = collectAllFolderPaths(byName);
  assert.deepEqual(folderPaths, ['docs', 'src', 'src/utils']);
});

test('filterShareFiles filters by search query, text, pdf, and edited/dirty status', () => {
  const files = [
    makeEntry('1', 'src/app.ts', 120, { isText: true, isEdited: false }),
    makeEntry('2', 'src/dirty.ts', 150, { isText: true, isEdited: false }),
    makeEntry('3', 'src/saved-edit.ts', 180, { isText: true, isEdited: true }),
    makeEntry('4', 'manual.pdf', 3000, { isText: false }),
  ];

  assert.deepEqual(
    filterShareFiles(files, { query: 'src/', typeFilter: 'all' }).map((f) => f.id),
    ['1', '2', '3'],
  );
  assert.deepEqual(
    filterShareFiles(files, { query: '', typeFilter: 'pdf' }).map((f) => f.id),
    ['4'],
  );
  assert.deepEqual(
    filterShareFiles(files, { query: '', typeFilter: 'text' }).map((f) => f.id),
    ['1', '2', '3'],
  );
  assert.deepEqual(
    filterShareFiles(files, { query: '', typeFilter: 'edited', dirtyFileId: '2' }).map((f) => f.id),
    ['2', '3'],
  );
});
