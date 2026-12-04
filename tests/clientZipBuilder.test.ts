import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import {
  collectItemsFromFileList,
  prepareClientUploadSelection,
  resolveDroppedItems,
  type CapturedDropData,
  type FileSystemDirectoryEntryLike,
  type FileSystemEntryLike,
  type FileSystemFileEntryLike,
} from '../src/utils/clientZipBuilder.ts';

function makeFile(name: string, content: string | Uint8Array, type = 'text/plain'): File {
  const part = typeof content === 'string' ? content : Buffer.from(content);
  return new File([part], name, { type });
}

function mockFileEntry(name: string, content: string): FileSystemFileEntryLike {
  return {
    isFile: true,
    isDirectory: false,
    name,
    file: (cb) => cb(makeFile(name, content)),
  };
}

function mockDirEntry(name: string, children: FileSystemEntryLike[]): FileSystemDirectoryEntryLike {
  return {
    isFile: false,
    isDirectory: true,
    name,
    createReader: () => {
      let readOnce = false;
      return {
        readEntries: (cb) => {
          if (readOnce) {
            cb([]);
          } else {
            readOnce = true;
            cb(children);
          }
        },
      };
    },
  };
}

const DEFAULT_LIMITS = {
  maxCompressedBytes: 50 * 1024 * 1024,
  maxExtractedBytes: 200 * 1024 * 1024,
  maxEntryCount: 500,
};

test('prepareClientUploadSelection bundles multiple loose files into a valid ZIP and detects sensitive filenames', async () => {
  const collection = collectItemsFromFileList([
    makeFile('README.md', '# Hello ZipLink\n'),
    makeFile('package.json', '{"name":"demo","version":"1.0.0"}'),
    makeFile('.env', 'SECRET_TOKEN=123'),
  ]);

  const prepared = await prepareClientUploadSelection({
    collection,
    ...DEFAULT_LIMITS,
  });

  assert.equal(prepared.kind, 'archive');
  assert.equal(prepared.bundledInBrowser, true);
  assert.equal(prepared.fileCount, 3);
  assert.equal(prepared.files.length, 1);
  assert.match(prepared.files[0].name, /\.zip$/i);
  assert.equal(prepared.sensitiveWarnings.length, 1);
  assert.equal(prepared.sensitiveWarnings[0].relativePath, '.env');

  const archiveBytes = new Uint8Array(await prepared.files[0].arrayBuffer());
  const extracted = unzipSync(archiveBytes);
  assert.equal(strFromU8(extracted['README.md']), '# Hello ZipLink\n');
  assert.equal(strFromU8(extracted['package.json']), '{"name":"demo","version":"1.0.0"}');
  assert.equal(strFromU8(extracted['.env']), 'SECRET_TOKEN=123');
});

test('resolveDroppedItems recursively walks dropped folders, skips .git/node_modules/.DS_Store, and strips shared root directory', async () => {
  const rootDir = mockDirEntry('my-service', [
    mockFileEntry('.DS_Store', 'junk'),
    mockDirEntry('node_modules', [mockFileEntry('pkg.js', 'ignored')]),
    mockDirEntry('.git', [mockFileEntry('HEAD', 'ref: refs/heads/main')]),
    mockFileEntry('README.md', '# Service'),
    mockDirEntry('src', [
      mockFileEntry('index.ts', 'export const port = 3000;\n'),
      mockFileEntry('.gitkeep', ''),
    ]),
  ]);

  const captured: CapturedDropData = {
    entries: [rootDir],
    fallbackFiles: [],
    hadDirectoryEntry: true,
  };

  const resolved = await resolveDroppedItems(captured);
  assert.equal(resolved.hadDirectory, true);
  assert.equal(resolved.items.length, 3);
  assert(resolved.ignoredCount >= 3);

  const prepared = await prepareClientUploadSelection({
    collection: resolved,
    ...DEFAULT_LIMITS,
  });

  assert.equal(prepared.bundledInBrowser, true);
  assert.equal(prepared.files[0].name, 'my-service.zip');
  assert.deepEqual(prepared.bundledPaths, ['README.md', 'src/.gitkeep', 'src/index.ts']);

  const extracted = unzipSync(new Uint8Array(await prepared.files[0].arrayBuffer()));
  assert.equal(strFromU8(extracted['README.md']), '# Service');
  assert.equal(strFromU8(extracted['src/index.ts']), 'export const port = 3000;\n');
  assert.equal(extracted['src/.gitkeep'].byteLength, 0);
});

test('prepareClientUploadSelection bundles a single standalone code/markdown/json file while keeping single PDF and image galleries direct', async () => {
  // Single .md file -> auto-bundled into README.zip
  const singleMd = await prepareClientUploadSelection({
    collection: collectItemsFromFileList([makeFile('README.md', '# Standalone Doc')]),
    ...DEFAULT_LIMITS,
  });
  assert.equal(singleMd.kind, 'archive');
  assert.equal(singleMd.bundledInBrowser, true);
  assert.equal(singleMd.files[0].name, 'README.zip');

  // Direct raster image gallery
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const imgs = await prepareClientUploadSelection({
    collection: collectItemsFromFileList([
      makeFile('shot1.png', pngHeader, 'image/png'),
      makeFile('shot2.png', pngHeader, 'image/png'),
    ]),
    ...DEFAULT_LIMITS,
  });
  assert.equal(imgs.kind, 'images');
  assert.equal(imgs.bundledInBrowser, false);
  assert.equal(imgs.files.length, 2);

  // Direct single valid PDF
  const pdfFile = makeFile('spec.pdf', '%PDF-1.7\n1 0 obj\n<<>>\nendobj\n', 'application/pdf');
  const pdfPrepared = await prepareClientUploadSelection({
    collection: collectItemsFromFileList([pdfFile]),
    ...DEFAULT_LIMITS,
  });
  assert.equal(pdfPrepared.kind, 'archive');
  assert.equal(pdfPrepared.bundledInBrowser, false);
  assert.equal(pdfPrepared.files[0].name, 'spec.pdf');
});
