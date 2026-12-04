import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync } from 'fflate';
import {
  isSafeExternalImageSrc,
  isSafeMarkdownHref,
  parseMarkdownBlocks,
  parseMarkdownInline,
} from '../src/utils/markdownParser.ts';
import {
  collectAllExpandableJsonPaths,
  collectExpandableJsonPaths,
  matchesJsonFilter,
  parseJsonDocument,
} from '../src/utils/jsonTree.ts';
import {
  classifyUploadSelection,
  deriveBundleZipFilename,
  normalizeDropFilePath,
  packageFilesToZipArchive,
} from '../src/utils/browserZip.ts';
import { computeExtendedExpiry } from '../src/shared/zipSecurity.ts';

test('Markdown parser parses headings, tables, lists, blockquotes, and fences safely', () => {
  const md = [
    '# Project Guide',
    '',
    'Welcome to **ZipLink** (`v2`) with ~~old~~ *new* formatting.',
    '',
    '- [x] Task done',
    '- [ ] Task todo',
    '',
    '> Important note inside quote',
    '',
    '| Name | Status |',
    '| :--- | ---: |',
    '| api.ts | Ready |',
    '',
    '```ts',
    'export const ok = true;',
    '```',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'list');
  if (blocks[2].type === 'list') {
    assert.equal(blocks[2].items[0].checked, true);
    assert.equal(blocks[2].items[1].checked, false);
  }
  assert.equal(blocks[3].type, 'blockquote');
  assert.equal(blocks[4].type, 'table');
  if (blocks[4].type === 'table') {
    assert.equal(blocks[4].alignments[1], 'right');
    assert.equal(blocks[4].rows.length, 1);
  }
  assert.equal(blocks[5].type, 'code');
  if (blocks[5].type === 'code') {
    assert.equal(blocks[5].language, 'ts');
    assert.match(blocks[5].code, /export const ok = true;/);
  }
});

test('Markdown link and image sanitization blocks javascript, vbscript, and data URLs', () => {
  assert.equal(isSafeMarkdownHref('https://example.com/docs'), true);
  assert.equal(isSafeMarkdownHref('#section-1'), true);
  assert.equal(isSafeMarkdownHref('./src/index.ts'), true);
  assert.equal(isSafeMarkdownHref('javascript:alert(1)'), false);
  assert.equal(isSafeMarkdownHref('  java\nscript:alert(1)'), false);
  assert.equal(isSafeMarkdownHref('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeMarkdownHref('//evil.example.com/phish'), false);

  assert.equal(isSafeExternalImageSrc('https://cdn.example.com/pic.png'), true);
  assert.equal(isSafeExternalImageSrc('javascript:alert(1)'), false);
  assert.equal(isSafeExternalImageSrc('data:image/svg+xml,<svg onload=alert(1)>'), false);

  const inline = parseMarkdownInline('[Click](javascript:alert(1)) and ![x](https://example.com/a.png)');
  const linkNode = inline.find((n) => n.type === 'link');
  assert.ok(linkNode && linkNode.type === 'link');
  assert.equal(linkNode.isSafe, false);

  const imgNode = inline.find((n) => n.type === 'image');
  assert.ok(imgNode && imgNode.type === 'image');
  assert.equal(imgNode.isSafeExternal, true);
});

test('JSON tree helpers compute stats, expandable paths, filters, and handle malformed JSON', () => {
  const valid = parseJsonDocument(
    JSON.stringify({
      name: 'demo',
      nested: { deep: { secretToken: 42 }, flags: [true, false] },
    }),
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.stats.rootKind, 'object');
    assert.equal(valid.stats.topLevelCount, 2);
    assert.ok(valid.stats.maxDepth >= 3);

    const shallow = collectExpandableJsonPaths(valid.value, 1);
    assert.equal(shallow.has('$'), true);
    assert.equal(shallow.has('$.nested'), true);
    assert.equal(shallow.has('$.nested.deep'), false);

    const all = collectAllExpandableJsonPaths(valid.value);
    assert.equal(all.has('$.nested.deep'), true);
    assert.equal(matchesJsonFilter(valid.value, null, '42'), true);
    assert.equal(matchesJsonFilter(valid.value, null, 'missing-term'), false);
  }

  const invalid = parseJsonDocument('{ invalid: }');
  assert.equal(invalid.ok, false);
});

test('Browser ZIP helpers normalize paths, classify selections, and pack folders cleanly', async () => {
  assert.equal(normalizeDropFilePath('///my-app/src/index.ts', 'index.ts'), 'my-app/src/index.ts');
  assert.equal(normalizeDropFilePath('../evil.txt', 'evil.txt'), 'evil.txt');

  const png = new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: 'image/png' });
  const tsFile = new File(['export const x = 1;\n'], 'index.ts', { type: 'text/plain' });
  const mdFile = new File(['# Docs\n'], 'README.md', { type: 'text/markdown' });
  const envFile = new File(['API_KEY=secret\n'], '.env', { type: 'text/plain' });

  assert.equal(
    classifyUploadSelection({
      entries: [{ relativePath: 'photo.png', file: png }],
      fromDirectory: false,
      imagesOnly: false,
    }),
    'image-gallery',
  );
  assert.equal(
    classifyUploadSelection({
      entries: [
        { relativePath: 'my-proj/src/index.ts', file: tsFile },
        { relativePath: 'my-proj/README.md', file: mdFile },
      ],
      fromDirectory: true,
      imagesOnly: false,
    }),
    'bundle-zip',
  );

  assert.equal(
    deriveBundleZipFilename(['my-proj/src/index.ts', 'my-proj/README.md']),
    'my-proj.zip',
  );

  const packaged = await packageFilesToZipArchive({
    entries: [
      { relativePath: 'my-proj/src/index.ts', file: tsFile },
      { relativePath: 'my-proj/README.md', file: mdFile },
      { relativePath: 'my-proj/.env', file: envFile },
    ],
    maxEntryCount: 50,
    maxExtractedBytes: 1024 * 1024,
    maxCompressedBytes: 1024 * 1024,
  });

  assert.equal(packaged.zipFile.name, 'my-proj.zip');
  assert.equal(packaged.entryCount, 3);
  assert.equal(packaged.sensitiveWarnings.length, 1);

  const unzipped = unzipSync(new Uint8Array(await packaged.zipFile.arrayBuffer()));
  assert.deepEqual(Object.keys(unzipped).sort(), [
    'my-proj/.env',
    'my-proj/README.md',
    'my-proj/src/index.ts',
  ]);
  assert.equal(new TextDecoder().decode(unzipped['my-proj/README.md']), '# Docs\n');
});

test('computeExtendedExpiry upgrades expiration window without ever shortening active links', () => {
  const now = 1_700_000_000_000;
  const h24 = now + 24 * 60 * 60 * 1000;

  const to7d = computeExtendedExpiry({
    currentExpiresAtMs: h24,
    currentOption: '24h',
    targetOption: '7d',
    nowMs: now + 60_000,
  });
  assert.equal(to7d.extended, true);
  assert.equal(to7d.expiryOption, '7d');
  assert.ok(to7d.expiresAtMs > h24);

  const to30d = computeExtendedExpiry({
    currentExpiresAtMs: to7d.expiresAtMs,
    currentOption: '7d',
    targetOption: '30d',
    nowMs: now + 60_000,
  });
  assert.equal(to30d.extended, true);
  assert.equal(to30d.expiryOption, '30d');
  assert.ok(to30d.expiresAtMs > to7d.expiresAtMs);

  // Attempting shorter option than active deadline does not shrink expiry
  const shorterAttempt = computeExtendedExpiry({
    currentExpiresAtMs: to30d.expiresAtMs,
    currentOption: '30d',
    targetOption: '24h',
    nowMs: now + 60_000,
  });
  assert.equal(shorterAttempt.extended, false);
  assert.equal(shorterAttempt.expiresAtMs, to30d.expiresAtMs);
  assert.equal(shorterAttempt.expiryOption, '30d');
});
