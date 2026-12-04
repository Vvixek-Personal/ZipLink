import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clipLineMatchSnippet,
  searchLinesInText,
  searchShareTextEntries,
} from '../src/shared/contentSearch.ts';
import {
  applySmartTrimSelection,
  countTrimmableSelected,
  estimateTokensFromBytes,
  estimateTokensFromText,
  formatTokenCount,
  getInitialContextSelectionIds,
  getSmartTrimReason,
  shouldSmartTrimExclude,
  summarizeTokenBudget,
} from '../src/shared/contextTokens.ts';
import { buildContextMarkdown } from '../src/shared/contextBuilder.ts';
import {
  createShareAccessToken,
  hashSharePassword,
  validateSharePasswordInput,
  verifyShareAccessToken,
  verifySharePassword,
} from '../src/server/shareAuth.ts';
import type { ShareFileEntry } from '../src/shared/types.ts';

function makeFileEntry(overrides: Partial<ShareFileEntry> & { id: string; relativePath: string }): ShareFileEntry {
  return {
    sizeBytes: 400,
    sha256: 'abc',
    originalSizeBytes: 400,
    originalSha256: 'abc',
    version: 1,
    isEdited: false,
    lastModifiedAt: null,
    isText: true,
    isActiveContent: false,
    includedInContextMd: true,
    omissionReason: null,
    ...overrides,
  };
}

test('searchLinesInText and clipLineMatchSnippet locate exact lines and preserve offsets', () => {
  const content = [
    'const alpha = 1;',
    'const targetToken = "findMe";',
    'const beta = "FINDME";',
  ].join('\n');

  const insensitive = searchLinesInText({
    file: { id: 'f1', relativePath: 'src/index.ts' },
    content,
    query: 'findMe',
    caseSensitive: false,
  });
  assert.equal(insensitive.length, 2);
  assert.equal(insensitive[0].lineNumber, 2);
  assert.equal(insensitive[0].lineText.slice(insensitive[0].matchStart, insensitive[0].matchEnd), 'findMe');
  assert.equal(insensitive[1].lineNumber, 3);
  assert.equal(insensitive[1].lineText.slice(insensitive[1].matchStart, insensitive[1].matchEnd), 'FINDME');

  const sensitive = searchLinesInText({
    file: { id: 'f1', relativePath: 'src/index.ts' },
    content,
    query: 'findMe',
    caseSensitive: true,
  });
  assert.equal(sensitive.length, 1);
  assert.equal(sensitive[0].lineNumber, 2);

  const longLine = `${'x'.repeat(140)}TARGET_TOKEN${'y'.repeat(140)}`;
  const clipped = clipLineMatchSnippet(longLine, 140, 'TARGET_TOKEN'.length, 80);
  assert.ok(clipped.lineText.startsWith('…'));
  assert.ok(clipped.lineText.endsWith('…'));
  assert.equal(clipped.lineText.slice(clipped.matchStart, clipped.matchEnd), 'TARGET_TOKEN');
});

test('searchShareTextEntries searches only text files, respects ordering, and enforces maxTotalMatches', () => {
  const fA = makeFileEntry({ id: 'a', relativePath: 'b/second.ts', isText: true });
  const fB = makeFileEntry({ id: 'b', relativePath: 'a/first.ts', isText: true });
  const fBin = makeFileEntry({ id: 'bin', relativePath: 'assets/logo.png', isText: false });

  const result = searchShareTextEntries({
    entries: [
      { file: fA, content: 'line1\nmatchHere\nmatchHere2\nmatchHere3' },
      { file: fB, content: 'matchHere in first\nmatchHere line 2' },
      { file: fBin, content: 'matchHere should be ignored' },
    ],
    query: 'matchHere',
    maxMatchesPerFile: 2,
    maxTotalMatches: 3,
  });

  assert.equal(result.searchedFileCount, 2);
  assert.equal(result.totalMatches, 3);
  assert.equal(result.truncated, true);
  assert.equal(result.matches[0].relativePath, 'a/first.ts');
  assert.equal(result.matches[2].relativePath, 'b/second.ts');
});

test('token estimation, formatting, smart trim, and budget summary work accurately', () => {
  assert.equal(estimateTokensFromBytes(0), 0);
  assert.equal(estimateTokensFromBytes(400), 100);
  assert.equal(estimateTokensFromText('12345'), 2);
  assert.equal(formatTokenCount(0), '0');
  assert.equal(formatTokenCount(850), '850');
  assert.equal(formatTokenCount(1460), '1.5k');
  assert.equal(formatTokenCount(82_400), '82k');
  assert.equal(formatTokenCount(1_250_000), '1.3M');

  const srcFile = makeFileEntry({ id: 'src', relativePath: 'src/app.ts', approxTokens: 20_000, sizeBytes: 80_000 });
  const modFile = makeFileEntry({ id: 'mod', relativePath: 'node_modules/pkg/index.js', approxTokens: 10_000, sizeBytes: 40_000 });
  const lockFile = makeFileEntry({ id: 'lock', relativePath: 'package-lock.json', approxTokens: 8_000, sizeBytes: 32_000 });
  const yarnFile = makeFileEntry({ id: 'yarn', relativePath: 'apps/web/yarn.lock', approxTokens: 2_000, sizeBytes: 8_000 });
  const pngFile = makeFileEntry({ id: 'png', relativePath: 'logo.png', isText: false, approxTokens: 0, sizeBytes: 1024 });

  assert.equal(getSmartTrimReason(srcFile), null);
  assert.equal(getSmartTrimReason(modFile), 'node_modules');
  assert.equal(getSmartTrimReason(lockFile), 'lockfile');
  assert.equal(getSmartTrimReason(yarnFile), 'lockfile');
  assert.equal(getSmartTrimReason(pngFile), 'binary');
  assert.equal(shouldSmartTrimExclude(srcFile), false);
  assert.equal(shouldSmartTrimExclude(modFile), true);

  const files = [srcFile, modFile, lockFile, yarnFile, pngFile];
  const initialSelected = getInitialContextSelectionIds(files);
  assert.equal(initialSelected.size, 4);
  assert.equal(initialSelected.has('png'), false);

  const trimmable = countTrimmableSelected(files, initialSelected);
  assert.deepEqual(trimmable, { count: 3, tokens: 20_000 });

  const trimmed = applySmartTrimSelection(files, initialSelected);
  assert.equal(trimmed.removedCount, 3);
  assert.equal(trimmed.savedTokens, 20_000);
  assert.deepEqual([...trimmed.nextSelectedIds], ['src']);

  const overBudget = summarizeTokenBudget({
    files,
    selectedIds: initialSelected,
    budgetTokens: 32_000,
  });
  assert.equal(overBudget.selectedTokens, 40_000);
  assert.equal(overBudget.isOverBudget, true);
  assert.equal(overBudget.isNearLimit, false);
  assert.equal(overBudget.overByTokens, 8_000);

  const nearLimit = summarizeTokenBudget({
    files: [makeFileEntry({ id: 'big', relativePath: 'big.ts', approxTokens: 28_000 })],
    selectedIds: new Set(['big']),
    budgetTokens: 32_000,
  });
  assert.equal(nearLimit.isOverBudget, false);
  assert.equal(nearLimit.isNearLimit, true);
});

test('buildContextMarkdown respects selectedFileIds and lists deselected text files as omitted', () => {
  const f1 = makeFileEntry({ id: 'f1', relativePath: 'src/keep.ts' });
  const f2 = makeFileEntry({ id: 'f2', relativePath: 'node_modules/drop.js' });
  const f3 = makeFileEntry({ id: 'f3', relativePath: 'img/pic.png', isText: false });

  const res = buildContextMarkdown({
    shareId: 'share_123',
    archiveName: 'demo.zip',
    createdAt: '2026-12-03T00:00:00.000Z',
    expiresAt: '2026-12-10T00:00:00.000Z',
    maxContextBytes: 512 * 1024,
    selectedFileIds: new Set(['f1']),
    entries: [
      { file: f1, textContent: 'export const keep = true;' },
      { file: f2, textContent: null },
      { file: f3, textContent: null },
    ],
  });

  assert.equal(res.includedCount, 1);
  assert.equal(res.omittedCount, 2);
  assert.ok(res.totalTokens > 0);
  assert.match(res.contextMd, /### src\/keep\.ts/);
  assert.doesNotMatch(res.contextMd, /### node_modules\/drop\.js/);
  assert.match(res.contextMd, /`node_modules\/drop\.js` \([^)]+\) — excluded by selection/);
  assert.match(res.contextMd, /`img\/pic\.png` \([^)]+\) — binary or non-UTF-8 file/);
});

test('share password hashing and signed access tokens enforce validation, expiry, and shareId binding', async () => {
  assert.deepEqual(validateSharePasswordInput(undefined), { provided: false, password: null });
  assert.deepEqual(validateSharePasswordInput(''), { provided: false, password: null });
  assert.ok(validateSharePasswordInput(123).error);
  assert.ok(validateSharePasswordInput('x'.repeat(129)).error);
  assert.deepEqual(validateSharePasswordInput('hunter2'), { provided: true, password: 'hunter2' });

  const hash = await hashSharePassword('correct-horse-battery-staple');
  assert.match(hash, /^scrypt\$[0-9a-f]+\$[0-9a-f]+$/);
  assert.equal(await verifySharePassword('correct-horse-battery-staple', hash), true);
  assert.equal(await verifySharePassword('wrong-password', hash), false);
  assert.equal(await verifySharePassword('', hash), false);

  const nowMs = Date.UTC(2026, 11, 3, 12, 0, 0);
  const { token, tokenExpiresAtMs } = createShareAccessToken({
    shareId: 'shareA',
    passwordHash: hash,
    signingSecret: 'secret-signing-key-test',
    nowMs,
    expiresAtMs: nowMs + 24 * 60 * 60 * 1000,
  });
  assert.ok(tokenExpiresAtMs > nowMs);

  assert.equal(
    verifyShareAccessToken({
      token,
      shareId: 'shareA',
      passwordHash: hash,
      signingSecret: 'secret-signing-key-test',
      nowMs: nowMs + 60_000,
    }),
    true,
  );

  // Wrong shareId rejected
  assert.equal(
    verifyShareAccessToken({
      token,
      shareId: 'shareB',
      passwordHash: hash,
      signingSecret: 'secret-signing-key-test',
      nowMs: nowMs + 60_000,
    }),
    false,
  );

  // Wrong signing secret rejected
  assert.equal(
    verifyShareAccessToken({
      token,
      shareId: 'shareA',
      passwordHash: hash,
      signingSecret: 'different-secret',
      nowMs: nowMs + 60_000,
    }),
    false,
  );

  // Expired token rejected
  assert.equal(
    verifyShareAccessToken({
      token,
      shareId: 'shareA',
      passwordHash: hash,
      signingSecret: 'secret-signing-key-test',
      nowMs: tokenExpiresAtMs + 1,
    }),
    false,
  );
});
