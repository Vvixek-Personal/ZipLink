import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { createZipLinkApp } from '../src/server/app.ts';

interface StartedServer {
  baseUrl: string;
  dataDir: string;
  close: () => Promise<void>;
  setNow: (ms: number) => void;
  purgeExpired: () => Promise<number>;
}

async function startTestServer(
  configOverrides: Record<string, unknown> = {},
  githubFetch?: typeof fetch,
): Promise<StartedServer> {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ziplink-test-data-'));
  let currentNow = Date.UTC(2026, 10, 21, 12, 0, 0);

  const { app, storage } = await createZipLinkApp({
    config: { dataDir, ...configOverrides },
    disableRateLimit: true,
    githubFetch,
    now: () => currentNow,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    dataDir,
    setNow: (ms: number) => {
      currentNow = ms;
    },
    purgeExpired: () => storage.purgeExpiredShares(currentNow),
    close: async () => {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
      await fs.rm(dataDir, { recursive: true, force: true });
    },
  };
}

async function uploadZip(
  baseUrl: string,
  zipBytes: Uint8Array,
  filename = 'test.zip',
  expiry = '7d',
): Promise<globalThis.Response> {
  const form = new FormData();
  form.append('archive', new Blob([Buffer.from(zipBytes)], { type: 'application/zip' }), filename);
  form.append('expiry', expiry);
  return fetch(`${baseUrl}/api/shares`, { method: 'POST', body: form });
}

function replaceAsciiInBuffer(buf: Uint8Array, search: string, replace: string): Uint8Array {
  assert.equal(search.length, replace.length, 'Search and replace must have equal byte length');
  const out = new Uint8Array(buf);
  const sBytes = strToU8(search);
  const rBytes = strToU8(replace);
  for (let i = 0; i <= out.length - sBytes.length; i++) {
    let match = true;
    for (let j = 0; j < sBytes.length; j++) {
      if (out[i + j] !== sBytes[j]) {
        match = false;
        break;
      }
    }
    if (match) {
      out.set(rBytes, i);
    }
  }
  return out;
}

test('Valid ZIP upload extracts files, generates context.md & manifest.json, enforces safe headers, and handles nested zips safely', async () => {
  const srv = await startTestServer();
  try {
    const innerZip = zipSync({ 'inner-secret.txt': strToU8('should not be extracted') });
    const xssHtml = '<!doctype html><html><body><script>alert("xss")</script></body></html>';
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);

    const outerZip = zipSync({
      'src/app.ts': strToU8('export const greeting = "hello ziplink";\n'),
      'public/xss.html': strToU8(xssHtml),
      'assets/logo.png': pngBytes,
      'nested.zip': innerZip,
    });

    const res = await uploadZip(srv.baseUrl, outerZip, 'sample-repo.zip', '7d');
    assert.equal(res.status, 201);
    const created = (await res.json()) as {
      shareId: string;
      deleteToken: string;
      editToken: string;
      editUrl: string;
      totalFiles: number;
      contextIncludedCount: number;
      contextOmittedCount: number;
    };

    assert.equal(created.totalFiles, 4);
    assert.equal(created.contextIncludedCount, 2);
    assert.equal(created.contextOmittedCount, 2);
    assert.ok(created.deleteToken.length >= 20);
    assert.ok(created.editToken.length >= 20);
    assert.notEqual(created.editToken, created.deleteToken);
    assert.ok(created.editUrl.includes(`#edit=${encodeURIComponent(created.editToken)}`));

    // Fetch public share metadata
    const metaRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`);
    assert.equal(metaRes.status, 200);
    assert.match(metaRes.headers.get('x-robots-tag') || '', /noindex/);
    const meta = (await metaRes.json()) as {
      deleteTokenHash?: string;
      editTokenHash?: string;
      files: Array<{ id: string; relativePath: string; isText: boolean; isActiveContent: boolean }>;
    };
    assert.equal(meta.deleteTokenHash, undefined, 'deleteTokenHash must never be exposed');
    assert.equal(meta.editTokenHash, undefined, 'editTokenHash must never be exposed');
    assert.equal(meta.files.some((f) => f.relativePath.includes('inner-secret.txt')), false);

    // Verify context.md and manifest.json
    const ctxRes = await fetch(`${srv.baseUrl}/s/${created.shareId}/context.md`);
    assert.equal(ctxRes.status, 200);
    assert.match(ctxRes.headers.get('x-content-type-options') || '', /nosniff/);
    const ctxText = await ctxRes.text();
    assert.match(ctxText, /### src\/app\.ts/);
    assert.match(ctxText, /### public\/xss\.html/);
    assert.match(ctxText, /`assets\/logo\.png`/);
    assert.match(ctxText, /`nested\.zip` \([^)]+\) — nested archive \(not extracted\)/);

    const manifestRes = await fetch(`${srv.baseUrl}/s/${created.shareId}/manifest.json`);
    assert.equal(manifestRes.status, 200);
    const manifest = (await manifestRes.json()) as { totalFiles: number };
    assert.equal(manifest.totalFiles, 4);

    // Verify active HTML file is served safely as attachment download + sandbox CSP, and previewed via JSON text
    const xssEntry = meta.files.find((f) => f.relativePath === 'public/xss.html');
    assert(xssEntry);
    assert.equal(xssEntry.isActiveContent, true);

    const downloadRes = await fetch(`${srv.baseUrl}/s/${created.shareId}/files/${xssEntry.id}`);
    assert.equal(downloadRes.status, 200);
    assert.equal(downloadRes.headers.get('content-type'), 'application/octet-stream');
    assert.match(downloadRes.headers.get('content-disposition') || '', /^attachment;/);
    assert.match(downloadRes.headers.get('content-security-policy') || '', /sandbox/);
    assert.equal(downloadRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(await downloadRes.text(), xssHtml);

    const previewRes = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/files/${xssEntry.id}/preview`,
    );
    assert.equal(previewRes.status, 200);
    assert.match(previewRes.headers.get('content-type') || '', /application\/json/);
    const previewJson = (await previewRes.json()) as { content: string };
    assert.equal(previewJson.content, xssHtml);
  } finally {
    await srv.close();
  }
});

test('Owner editing enforces edit token auth, persists saves across reloads, updates context.md/manifest.json, detects conflicts, downloads edited file/ZIP, and restores original', async () => {
  const srv = await startTestServer();
  try {
    const originalTs = 'export const version = 1;\n';
    const originalHtml = '<div><script>alert("initial")</script></div>\n';
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    const archive = zipSync({
      'src/index.ts': strToU8(originalTs),
      'public/page.html': strToU8(originalHtml),
      'assets/icon.png': pngBytes,
    });

    const uploadRes = await uploadZip(srv.baseUrl, archive, 'editable.zip', '7d');
    assert.equal(uploadRes.status, 201);
    const created = (await uploadRes.json()) as {
      shareId: string;
      editToken: string;
      deleteToken: string;
    };

    const metaRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`);
    const meta = (await metaRes.json()) as {
      files: Array<{
        id: string;
        relativePath: string;
        sha256: string;
        originalSha256: string;
        version: number;
        isEdited: boolean;
      }>;
    };

    const tsFile = meta.files.find((f) => f.relativePath === 'src/index.ts')!;
    const htmlFile = meta.files.find((f) => f.relativePath === 'public/page.html')!;
    const pngFile = meta.files.find((f) => f.relativePath === 'assets/icon.png')!;

    // 1. Unauthorized edit attempts (missing token -> 401; shareId or deleteToken -> 403)
    const noAuthPut = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/files/${tsFile.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'hacked' }),
    });
    assert.equal(noAuthPut.status, 401);

    const shareIdAsTokenPut = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/files/${tsFile.id}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${created.shareId}`,
        },
        body: JSON.stringify({ content: 'hacked' }),
      },
    );
    assert.equal(shareIdAsTokenPut.status, 403);

    const deleteTokenAsEditPut = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/files/${tsFile.id}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${created.deleteToken}`,
        },
        body: JSON.stringify({ content: 'hacked' }),
      },
    );
    assert.equal(deleteTokenAsEditPut.status, 403);

    // Binary file edit is rejected even with valid edit token
    const binaryEditRes = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/files/${pngFile.id}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${created.editToken}`,
        },
        body: JSON.stringify({ content: 'not binary' }),
      },
    );
    assert.equal(binaryEditRes.status, 415);

    // 2. Authorized edit succeeds and increments version
    const editedTsV2 = 'export const version = 2;\nexport const edited = true;\n';
    const saveRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/files/${tsFile.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${created.editToken}`,
      },
      body: JSON.stringify({
        content: editedTsV2,
        expectedSha256: tsFile.sha256,
        expectedVersion: tsFile.version,
      }),
    });
    assert.equal(saveRes.status, 200);
    const savedPayload = (await saveRes.json()) as {
      file: { sha256: string; originalSha256: string; version: number; isEdited: boolean };
      content: string;
    };
    assert.equal(savedPayload.content, editedTsV2);
    assert.equal(savedPayload.file.version, 2);
    assert.equal(savedPayload.file.isEdited, true);
    assert.equal(savedPayload.file.originalSha256, tsFile.originalSha256);

    // 3. Re-fetching preview (simulating refresh/reopen) returns persisted edited content
    const previewAfterSave = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/files/${tsFile.id}/preview`,
    );
    assert.equal(previewAfterSave.status, 200);
    const previewJson = (await previewAfterSave.json()) as { content: string; version: number };
    assert.equal(previewJson.content, editedTsV2);
    assert.equal(previewJson.version, 2);

    // context.md and manifest.json reflect the saved edit
    const updatedContext = await (
      await fetch(`${srv.baseUrl}/s/${created.shareId}/context.md`)
    ).text();
    assert.ok(updatedContext.includes('export const version = 2;'));
    const updatedManifest = (await (
      await fetch(`${srv.baseUrl}/s/${created.shareId}/manifest.json`)
    ).json()) as { files: Array<{ relativePath: string; isEdited: boolean; version: number }> };
    const tsManifest = updatedManifest.files.find((f) => f.relativePath === 'src/index.ts')!;
    assert.equal(tsManifest.isEdited, true);
    assert.equal(tsManifest.version, 2);

    // 4. Conflicting save using stale sha256/version returns 409 Conflict without overwriting
    const conflictRes = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/files/${tsFile.id}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${created.editToken}`,
        },
        body: JSON.stringify({
          content: 'stale overwrite attempt',
          expectedSha256: tsFile.sha256,
          expectedVersion: tsFile.version,
        }),
      },
    );
    assert.equal(conflictRes.status, 409);
    const conflictBody = (await conflictRes.json()) as {
      conflict: boolean;
      currentVersion: number;
      currentSha256: string;
      currentContent: string;
    };
    assert.equal(conflictBody.conflict, true);
    assert.equal(conflictBody.currentVersion, 2);
    assert.equal(conflictBody.currentSha256, savedPayload.file.sha256);
    assert.equal(conflictBody.currentContent, editedTsV2);

    // 5. Edited HTML remains safely escaped/sandboxed on preview & download
    const editedHtml = '<section><script>alert("edited-xss")</script></section>\n';
    const saveHtmlRes = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/files/${htmlFile.id}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${created.editToken}`,
        },
        body: JSON.stringify({
          content: editedHtml,
          expectedSha256: htmlFile.sha256,
          expectedVersion: htmlFile.version,
        }),
      },
    );
    assert.equal(saveHtmlRes.status, 200);

    const dlEditedHtml = await fetch(`${srv.baseUrl}/s/${created.shareId}/files/${htmlFile.id}`);
    assert.equal(dlEditedHtml.headers.get('content-type'), 'application/octet-stream');
    assert.match(dlEditedHtml.headers.get('content-security-policy') || '', /sandbox/);
    assert.equal(await dlEditedHtml.text(), editedHtml);

    // 6. Download edited single file & download edited ZIP
    const dlEditedTs = await fetch(`${srv.baseUrl}/s/${created.shareId}/files/${tsFile.id}`);
    assert.equal(dlEditedTs.status, 200);
    assert.equal(await dlEditedTs.text(), editedTsV2);

    const zipDownloadRes = await fetch(`${srv.baseUrl}/s/${created.shareId}/download.zip`);
    assert.equal(zipDownloadRes.status, 200);
    assert.equal(zipDownloadRes.headers.get('content-type'), 'application/zip');
    assert.match(zipDownloadRes.headers.get('content-disposition') || '', /editable-edited\.zip/);
    const downloadedZipBytes = new Uint8Array(await zipDownloadRes.arrayBuffer());
    const unpacked = unzipSync(downloadedZipBytes);
    assert.equal(strFromU8(unpacked['src/index.ts']), editedTsV2);
    assert.equal(strFromU8(unpacked['public/page.html']), editedHtml);
    assert.deepEqual(unpacked['assets/icon.png'], pngBytes);

    // 7. Original content endpoint still returns initial uploaded file, and Restore Original works
    const origFetch = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/files/${tsFile.id}/original`,
    );
    assert.equal(origFetch.status, 200);
    const origPayload = (await origFetch.json()) as { content: string; sha256: string };
    assert.equal(origPayload.content, originalTs);
    assert.equal(origPayload.sha256, tsFile.originalSha256);

    // Unauthorized restore -> 401
    const unauthRestore = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/files/${tsFile.id}/restore`,
      { method: 'POST' },
    );
    assert.equal(unauthRestore.status, 401);

    // Authorized restore -> 200, restores original content & resets isEdited = false
    const restoreRes = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/files/${tsFile.id}/restore`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${created.editToken}`,
        },
        body: JSON.stringify({
          expectedSha256: savedPayload.file.sha256,
          expectedVersion: savedPayload.file.version,
        }),
      },
    );
    assert.equal(restoreRes.status, 200);
    const restoredPayload = (await restoreRes.json()) as {
      file: { isEdited: boolean; sha256: string; version: number };
      content: string;
    };
    assert.equal(restoredPayload.content, originalTs);
    assert.equal(restoredPayload.file.isEdited, false);
    assert.equal(restoredPayload.file.sha256, tsFile.originalSha256);
    assert.equal(restoredPayload.file.version, 3);
  } finally {
    await srv.close();
  }
});

test('Malformed ZIP is rejected with 400', async () => {
  const srv = await startTestServer();
  try {
    const corrupt = strToU8('not-a-zip-file-at-all-1234567890');
    const res = await uploadZip(srv.baseUrl, corrupt, 'corrupt.zip');
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string };
    assert.match(body.error, /valid|ZIP/i);
  } finally {
    await srv.close();
  }
});

test('Path traversal ZIP entry is rejected with 400 and nothing is stored', async () => {
  const srv = await startTestServer();
  try {
    const cleanZip = zipSync({ 'aa/bb/evil.txt': strToU8('pwned') });
    const traversalZip = replaceAsciiInBuffer(cleanZip, 'aa/bb/evil.txt', '../../evil.txt');

    const res = await uploadZip(srv.baseUrl, traversalZip, 'traversal.zip');
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string };
    assert.match(body.error, /traversal/i);

    const shareFiles = await fs.readdir(path.join(srv.dataDir, 'shares'));
    assert.equal(shareFiles.length, 0);
  } finally {
    await srv.close();
  }
});

test('Symlink and encrypted ZIP entries are rejected with 400', async () => {
  const srv = await startTestServer();
  try {
    const symlinkZip = zipSync({ 'link.txt': strToU8('/etc/passwd') });
    const view1 = new DataView(symlinkZip.buffer, symlinkZip.byteOffset, symlinkZip.byteLength);
    for (let i = 0; i <= symlinkZip.length - 46; i++) {
      if (view1.getUint32(i, true) === 0x02014b50) {
        view1.setUint16(i + 4, (3 << 8) | 20, true);
        view1.setUint32(i + 38, (0o120777 << 16) >>> 0, true);
      }
    }
    const symRes = await uploadZip(srv.baseUrl, symlinkZip, 'symlink.zip');
    assert.equal(symRes.status, 400);
    const symBody = (await symRes.json()) as { error: string };
    assert.match(symBody.error, /symbolic link/i);

    const encZip = zipSync({ 'secret.txt': strToU8('cipher') });
    const view2 = new DataView(encZip.buffer, encZip.byteOffset, encZip.byteLength);
    for (let i = 0; i <= encZip.length - 46; i++) {
      if (view2.getUint32(i, true) === 0x04034b50) {
        view2.setUint16(i + 6, view2.getUint16(i + 6, true) | 0x01, true);
      }
      if (view2.getUint32(i, true) === 0x02014b50) {
        view2.setUint16(i + 8, view2.getUint16(i + 8, true) | 0x01, true);
      }
    }
    const encRes = await uploadZip(srv.baseUrl, encZip, 'encrypted.zip');
    assert.equal(encRes.status, 400);
    const encBody = (await encRes.json()) as { error: string };
    assert.match(encBody.error, /encrypted/i);
  } finally {
    await srv.close();
  }
});

test('Compressed size, extracted size, and entry count limits are enforced', async () => {
  const srv = await startTestServer({
    maxCompressedBytes: 2048,
    maxExtractedBytes: 4096,
    maxEntryCount: 3,
  });
  try {
    const tooManyEntries = zipSync({
      'a.txt': strToU8('1'),
      'b.txt': strToU8('2'),
      'c.txt': strToU8('3'),
      'd.txt': strToU8('4'),
    });
    const countRes = await uploadZip(srv.baseUrl, tooManyEntries, 'many.zip');
    assert.equal(countRes.status, 413);

    const zipBombLike = zipSync({
      'big.txt': strToU8('A'.repeat(16384)),
    });
    assert.ok(zipBombLike.length < 2048);
    const extractRes = await uploadZip(srv.baseUrl, zipBombLike, 'bomb.zip');
    assert.equal(extractRes.status, 413);

    const incompressible = new Uint8Array(3000);
    for (let i = 0; i < incompressible.length; i++) {
      incompressible[i] = (i * 73 + 19) & 0xff;
    }
    const oversizedCompressed = zipSync({ 'random.bin': incompressible }, { level: 0 });
    assert.ok(oversizedCompressed.length > 2048);
    const uploadRes = await uploadZip(srv.baseUrl, oversizedCompressed, 'large.zip');
    assert.equal(uploadRes.status, 413);
  } finally {
    await srv.close();
  }
});

test('Expiry enforcement and scheduled cleanup remove expired shares, edits, and originals from storage', async () => {
  const srv = await startTestServer();
  try {
    const startMs = Date.UTC(2026, 10, 21, 12, 0, 0);
    srv.setNow(startMs);

    const archive = zipSync({ 'hello.txt': strToU8('temporary content') });
    const res = await uploadZip(srv.baseUrl, archive, 'expiring.zip', '24h');
    assert.equal(res.status, 201);
    const created = (await res.json()) as { shareId: string; editToken: string };

    // Perform an edit so originals/ directory is created too
    const meta = (await (
      await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`)
    ).json()) as { files: Array<{ id: string }> };
    const editRes = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/files/${meta.files[0].id}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${created.editToken}`,
        },
        body: JSON.stringify({ content: 'edited temporary content' }),
      },
    );
    assert.equal(editRes.status, 200);

    // Still accessible at +23h
    srv.setNow(startMs + 23 * 60 * 60 * 1000);
    const okRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`);
    assert.equal(okRes.status, 200);

    // Advance past 24h -> purgeExpired deletes share, edits, and originals
    srv.setNow(startMs + 25 * 60 * 60 * 1000);
    const purgedCount = await srv.purgeExpired();
    assert.equal(purgedCount, 1);

    const goneRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`);
    assert.equal(goneRes.status, 404);

    const blobDirs = await fs.readdir(path.join(srv.dataDir, 'blobs'));
    assert.equal(blobDirs.length, 0);
  } finally {
    await srv.close();
  }
});

test('Deletion requires valid token and immediately stops share links from working', async () => {
  const srv = await startTestServer();
  try {
    const archive = zipSync({ 'notes.txt': strToU8('delete me soon') });
    const res = await uploadZip(srv.baseUrl, archive, 'delete-test.zip', '7d');
    assert.equal(res.status, 201);
    const created = (await res.json()) as { shareId: string; deleteToken: string };

    const noTokRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`, {
      method: 'DELETE',
    });
    assert.equal(noTokRes.status, 401);

    const badTokRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`, {
      method: 'DELETE',
      headers: { 'X-Delete-Token': 'wrong-token-value-1234567890' },
    });
    assert.equal(badTokRes.status, 403);

    const delRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`, {
      method: 'DELETE',
      headers: { 'X-Delete-Token': created.deleteToken },
    });
    assert.equal(delRes.status, 200);

    const afterShare = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`);
    assert.equal(afterShare.status, 404);

    const afterContext = await fetch(`${srv.baseUrl}/s/${created.shareId}/context.md`);
    assert.equal(afterContext.status, 404);
  } finally {
    await srv.close();
  }
});

test('Single PDF upload creates read-only share, rejects fake PDFs, serves bundled /ocr-assets, and enforces safe attachment headers', async () => {
  const srv = await startTestServer();
  try {
    // 1. Fake .pdf missing %PDF- header is rejected cleanly
    const fakeForm = new FormData();
    fakeForm.append(
      'archive',
      new Blob([Buffer.from('<html><script>alert(1)</script></html>')], { type: 'application/pdf' }),
      'evil.pdf',
    );
    const fakeRes = await fetch(`${srv.baseUrl}/api/shares`, { method: 'POST', body: fakeForm });
    assert.equal(fakeRes.status, 400);
    const fakeErr = (await fakeRes.json()) as { error: string };
    assert.match(fakeErr.error, /%PDF-/);

    // 2. Valid single PDF upload -> 201
    const samplePdfBytes = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
      'latin1',
    );
    const pdfForm = new FormData();
    pdfForm.append('archive', new Blob([samplePdfBytes], { type: 'application/pdf' }), 'manual.pdf');
    pdfForm.append('expiry', '24h');
    const upRes = await fetch(`${srv.baseUrl}/api/shares`, { method: 'POST', body: pdfForm });
    assert.equal(upRes.status, 201);
    const created = (await upRes.json()) as {
      shareId: string;
      editToken: string;
      deleteToken: string;
      totalFiles: number;
      archiveName: string;
    };
    assert.equal(created.totalFiles, 1);
    assert.equal(created.archiveName, 'manual.pdf');

    const meta = (await (
      await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`)
    ).json()) as {
      files: Array<{ id: string; relativePath: string; isText: boolean; omissionReason: string | null }>;
    };
    assert.equal(meta.files.length, 1);
    assert.equal(meta.files[0].relativePath, 'manual.pdf');
    assert.equal(meta.files[0].isText, false);
    assert.match(meta.files[0].omissionReason || '', /PDF document/i);

    // 3. Raw PDF endpoint stays locked down (attachment + nosniff + sandbox CSP, never inline active execution)
    const rawRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/files/${meta.files[0].id}`);
    assert.equal(rawRes.status, 200);
    assert.equal(rawRes.headers.get('content-type'), 'application/octet-stream');
    assert.match(rawRes.headers.get('content-disposition') || '', /^attachment;/);
    assert.match(rawRes.headers.get('content-security-policy') || '', /sandbox/);
    assert.equal(rawRes.headers.get('x-content-type-options'), 'nosniff');

    // 4. PDF cannot be edited even with owner edit token (415 read-only)
    const editRes = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/files/${meta.files[0].id}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${created.editToken}`,
        },
        body: JSON.stringify({ content: 'overwrite pdf' }),
      },
    );
    assert.equal(editRes.status, 415);

    // 5. Local OCR runtime & English language data are served from same-origin /ocr-assets
    const workerRes = await fetch(`${srv.baseUrl}/ocr-assets/worker.min.js`);
    assert.equal(workerRes.status, 200);
    const engRes = await fetch(`${srv.baseUrl}/ocr-assets/tessdata/eng.traineddata.gz`);
    assert.equal(engRes.status, 200);
  } finally {
    await srv.close();
  }
});

test('Shared link /s/:shareId returns SSR HTML for non-JS AI fetchers, supports Markdown/llms.txt/robots.txt, escapes XSS, and returns 404/410 on missing/expired shares', async () => {
  const srv = await startTestServer();
  try {
    const startMs = Date.UTC(2026, 10, 21, 12, 0, 0);
    srv.setNow(startMs);

    // 1. /robots.txt allows /s/ and disallows /api/ and /delete/
    const robotsRes = await fetch(`${srv.baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    assert.match(robotsRes.headers.get('content-type') || '', /text\/plain/);
    const robotsTxt = await robotsRes.text();
    assert.match(robotsTxt, /Allow:\s*\/s\//);
    assert.match(robotsTxt, /Disallow:\s*\/api\//);
    assert.match(robotsTxt, /Disallow:\s*\/delete\//);

    // 2. Upload archive including potentially unsafe HTML filename/content
    const archive = zipSync({
      'src/main.ts': strToU8('export const aiVisible = "hello-from-ssr";\n'),
      'public/evil<script>test.html': strToU8('<script>window.__xss=1</script>'),
    });
    const upRes = await uploadZip(srv.baseUrl, archive, 'ssr-archive.zip', '24h');
    assert.equal(upRes.status, 201);
    const created = (await upRes.json()) as { shareId: string };

    // 3. Direct GET /s/:shareId (default browser/crawler HTML) returns readable SSR HTML inside #root
    const ssrRes = await fetch(`${srv.baseUrl}/s/${created.shareId}`);
    assert.equal(ssrRes.status, 200);
    assert.match(ssrRes.headers.get('content-type') || '', /text\/html/);
    assert.equal(ssrRes.headers.get('access-control-allow-origin'), '*');
    assert.match(ssrRes.headers.get('x-robots-tag') || '', /noindex/);
    const ssrHtml = await ssrRes.text();
    assert.ok(ssrHtml.includes('ssr-archive.zip'));
    assert.ok(ssrHtml.includes('src/main.ts'));
    assert.ok(ssrHtml.includes('hello-from-ssr'));
    assert.ok(ssrHtml.includes(`/s/${created.shareId}/context.md`));
    assert.equal(ssrHtml.includes('<script>window.__xss'), false);
    assert.equal(ssrHtml.includes('<script>test.html'), false);

    // 4. AI-friendly Markdown & llms.txt endpoints + Accept: text/markdown negotiation
    const mdAcceptRes = await fetch(`${srv.baseUrl}/s/${created.shareId}`, {
      headers: { Accept: 'text/markdown, text/plain;q=0.9' },
    });
    assert.equal(mdAcceptRes.status, 200);
    assert.match(mdAcceptRes.headers.get('content-type') || '', /text\/markdown/);
    const mdAcceptBody = await mdAcceptRes.text();
    assert.ok(mdAcceptBody.includes('# ssr-archive.zip'));
    assert.ok(mdAcceptBody.includes('hello-from-ssr'));

    const dotMdRes = await fetch(`${srv.baseUrl}/s/${created.shareId}.md`);
    assert.equal(dotMdRes.status, 200);
    assert.match(dotMdRes.headers.get('content-type') || '', /text\/markdown/);
    assert.ok((await dotMdRes.text()).includes('hello-from-ssr'));

    const llmsRes = await fetch(`${srv.baseUrl}/s/${created.shareId}/llms.txt`);
    assert.equal(llmsRes.status, 200);
    assert.match(llmsRes.headers.get('content-type') || '', /text\/markdown/);
    assert.ok((await llmsRes.text()).includes('hello-from-ssr'));

    // 5. Missing share returns 404 HTML page (not empty 200 SPA shell)
    const missingRes = await fetch(`${srv.baseUrl}/s/missing_share_id_1234`);
    assert.equal(missingRes.status, 404);
    assert.match(missingRes.headers.get('content-type') || '', /text\/html/);
    assert.match(await missingRes.text(), /Share link unavailable/);

    // 6. Expired share returns 410 HTML page AND subsequent API hydration call still returns 410
    srv.setNow(startMs + 25 * 60 * 60 * 1000);
    const expiredRes = await fetch(`${srv.baseUrl}/s/${created.shareId}`);
    assert.equal(expiredRes.status, 410);
    assert.match(expiredRes.headers.get('content-type') || '', /text\/html/);
    assert.match(await expiredRes.text(), /Share link expired/);

    const followUpApiRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`);
    assert.equal(followUpApiRes.status, 410);
  } finally {
    await srv.close();
  }
});

test('Upload and metadata include server clock sync fields, legacy records recover expiresAtMs, and purge never deletes unreadable shares', async () => {
  const srv = await startTestServer();
  try {
    const startMs = Date.UTC(2026, 11, 2, 12, 0, 0);
    srv.setNow(startMs);

    const archive = zipSync({ 'notes.txt': strToU8('clock sync test') });
    const uploadRes = await uploadZip(srv.baseUrl, archive, 'timer.zip', '30d');
    assert.equal(uploadRes.status, 201);
    const created = (await uploadRes.json()) as {
      shareId: string;
      createdAt?: string;
      expiresAtMs?: number;
      serverNowMs?: number;
      expiryOption: string;
    };
    assert.equal(created.expiryOption, '30d');
    assert.equal(created.serverNowMs, startMs);
    assert.equal(created.expiresAtMs, startMs + 30 * 24 * 60 * 60 * 1000);
    assert.ok(created.createdAt);

    // Simulate a share JSON missing numeric expiresAtMs (reconstructed from expiresAt)
    const metaPath = path.join(srv.dataDir, 'shares', `${created.shareId}.json`);
    const rawObj = JSON.parse(await fs.readFile(metaPath, 'utf8')) as Record<string, unknown>;
    delete rawObj.expiresAtMs;
    await fs.writeFile(metaPath, JSON.stringify(rawObj, null, 2), 'utf8');

    // Write a transiently unreadable/corrupt dummy .json file alongside it
    const corruptId = 'CorruptShare_123456';
    const corruptPath = path.join(srv.dataDir, 'shares', `${corruptId}.json`);
    await fs.writeFile(corruptPath, '{partial json', 'utf8');

    // Purge at +1 day must NOT delete either the valid 30d share or the transiently unreadable JSON
    srv.setNow(startMs + 24 * 60 * 60 * 1000);
    const purged = await srv.purgeExpired();
    assert.equal(purged, 0);

    const stillActive = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`);
    assert.equal(stillActive.status, 200);
    const metaBody = (await stillActive.json()) as {
      expiresAtMs: number;
      serverNowMs: number;
    };
    assert.equal(metaBody.expiresAtMs, startMs + 30 * 24 * 60 * 60 * 1000);
    assert.equal(metaBody.serverNowMs, startMs + 24 * 60 * 60 * 1000);

    // Corrupt file was untouched by purgeExpiredShares
    const corruptStillThere = await fs.readFile(corruptPath, 'utf8');
    assert.equal(corruptStillThere, '{partial json');
  } finally {
    await srv.close();
  }
});

test('loadConfig auto-selects gcs driver when gcsBucket is set unless local is explicitly forced', async () => {
  const { loadConfig } = await import('../src/server/config.ts');
  const prevDriver = process.env.STORAGE_DRIVER;
  const prevBucket = process.env.GCS_BUCKET;
  try {
    delete process.env.STORAGE_DRIVER;
    process.env.GCS_BUCKET = 'ziplink-prod-bucket';
    assert.equal(loadConfig().storageDriver, 'gcs');

    process.env.STORAGE_DRIVER = 'local';
    assert.equal(loadConfig().storageDriver, 'local');
  } finally {
    if (prevDriver === undefined) delete process.env.STORAGE_DRIVER;
    else process.env.STORAGE_DRIVER = prevDriver;
    if (prevBucket === undefined) delete process.env.GCS_BUCKET;
    else process.env.GCS_BUCKET = prevBucket;
  }
});

test('loadConfig keeps dev server on port 3000 when proxy PORT=8080 is present in non-production', async () => {
  const { loadConfig } = await import('../src/server/config.ts');
  const env = process.env as Record<string, string | undefined>;
  const prevPort = env.PORT;
  const prevNodeEnv = env.NODE_ENV;
  try {
    env.NODE_ENV = 'development';
    env.PORT = '8080';
    assert.equal(loadConfig().port, 3000);
    assert.equal(loadConfig({ port: 4123 }).port, 4123);

    env.PORT = '3099';
    assert.equal(loadConfig().port, 3099);

    env.NODE_ENV = 'production';
    env.PORT = '8080';
    assert.equal(loadConfig().port, 8080);
  } finally {
    if (prevPort === undefined) delete env.PORT;
    else env.PORT = prevPort;
    if (prevNodeEnv === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = prevNodeEnv;
  }
});

test('async route errors return safe 500 JSON instead of crashing the Express server', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ziplink-err-test-'));
  const failingStorage = {
    driverName: 'local' as const,
    init: async () => undefined,
    saveShare: async () => undefined,
    getShare: async () => {
      throw new Error('simulated storage outage');
    },
    getFileStream: async () => null,
    getFileBytes: async () => null,
    getTextFileContent: async () => null,
    getOriginalTextFileContent: async () => null,
    updateTextFile: async () => undefined,
    restoreOriginalFile: async () => null,
    updateShareMetadata: async () => undefined,
    getContextMd: async () => null,
    getManifestJson: async () => null,
    deleteShare: async () => false,
    purgeExpiredShares: async () => 0,
  };

  const { app } = await createZipLinkApp({
    config: { dataDir: tmpDir },
    storage: failingStorage,
    disableRateLimit: true,
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const res = await fetch(`${baseUrl}/api/shares/validShareId123`);
    assert.equal(res.status, 500);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, 'An unexpected server error occurred.');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Multi-image upload serves safe raster image previews, rejects fake/SVG images, and strips private tokens from QR URLs', async () => {
  const srv = await startTestServer();
  const { sanitizePublicShareUrl, detectShareKind } = await import('../src/utils/qrShare.ts');
  try {
    // 1. SVG / active web image is rejected from image collection uploads
    const svgForm = new FormData();
    svgForm.append(
      'images',
      new Blob([Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')], {
        type: 'image/svg+xml',
      }),
      'icon.svg',
    );
    const svgRes = await fetch(`${srv.baseUrl}/api/shares`, { method: 'POST', body: svgForm });
    assert.equal(svgRes.status, 400);

    // 2. Spoofed .png missing PNG magic header is rejected
    const fakePngForm = new FormData();
    fakePngForm.append(
      'images',
      new Blob([Buffer.from('not really a png')], { type: 'image/png' }),
      'fake.png',
    );
    const fakePngRes = await fetch(`${srv.baseUrl}/api/shares`, { method: 'POST', body: fakePngForm });
    assert.equal(fakePngRes.status, 400);

    // 3. Valid PNG + JPEG multi-image upload succeeds
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const validJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

    const imgForm = new FormData();
    imgForm.append('images', new Blob([validPng], { type: 'image/png' }), 'photo.png');
    imgForm.append('images', new Blob([validJpg], { type: 'image/jpeg' }), 'photo.jpg');
    imgForm.append('expiry', '7d');

    const upRes = await fetch(`${srv.baseUrl}/api/shares`, { method: 'POST', body: imgForm });
    assert.equal(upRes.status, 201);
    const created = (await upRes.json()) as {
      shareId: string;
      shareUrl: string;
      editUrl: string;
      deleteUrl: string;
      archiveName: string;
      totalFiles: number;
    };
    assert.equal(created.totalFiles, 2);
    assert.equal(created.archiveName, 'photo collection');
    assert.equal(detectShareKind(created.archiveName), 'image');

    const meta = (await (
      await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`)
    ).json()) as {
      files: Array<{ id: string; relativePath: string }>;
    };
    assert.equal(meta.files.length, 2);

    const pngEntry = meta.files.find((f) => f.relativePath === 'photo.png');
    assert.ok(pngEntry);

    const previewRes = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/files/${pngEntry.id}/image`,
    );
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.headers.get('content-type'), 'image/png');
    assert.equal(previewRes.headers.get('x-content-type-options'), 'nosniff');
    assert.match(previewRes.headers.get('content-security-policy') || '', /sandbox/);

    // 4. QR URL sanitization strips #edit= tokens and rejects /delete/ links
    assert.equal(sanitizePublicShareUrl(created.editUrl), created.shareUrl);
    assert.equal(sanitizePublicShareUrl(created.deleteUrl), '');
    assert.equal(detectShareKind('release.zip'), 'archive');
  } finally {
    await srv.close();
  }
});




test('GitHub repository import creates a full share using the default-branch archive', async () => {
  const prevAppUrl = process.env.APP_URL;
  delete process.env.APP_URL;
  let requests = 0;
  const githubFetch: typeof fetch = async (url, init) => {
    requests++;
    assert.equal(url, 'https://codeload.github.com/example/project/zip/HEAD');
    assert.equal(init?.redirect, 'error');
    return new Response(Buffer.from(zipSync({
      'project-main/README.md': strToU8('# Imported repository'),
      'project-main/src/index.ts': strToU8('export const imported = true;'),
    })));
  };
  const srv = await startTestServer({}, githubFetch);
  try {
    const response = await fetch(`${srv.baseUrl}/api/shares/github`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://github.com/example/project.git', expiry: '24h' }),
    });
    assert.equal(response.status, 201);
    const share = await response.json();
    assert.equal(share.totalFiles, 2);
    assert.equal(share.archiveName, 'project.zip');
    assert.equal(share.expiryOption, '24h');
    assert.equal(share.shareUrl, `${srv.baseUrl}/s/${share.shareId}`);
    assert.match(share.contextMd, /Imported repository/);
    assert.ok(share.editToken);
    assert.ok(share.deleteToken);
    const metadata = await (await fetch(`${srv.baseUrl}/api/shares/${share.shareId}`)).json();
    assert.equal(metadata.totalFiles, 2);
    assert.equal(metadata.editTokenHash, undefined);
    const page = await fetch(share.shareUrl);
    assert.equal(page.status, 200);

    for (const url of ['https://example.com/repo', 'http://github.com/example/project', 'https://github.com/example/project/tree/main']) {
      const invalid = await fetch(`${srv.baseUrl}/api/shares/github`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }),
      });
      assert.equal(invalid.status, 400);
    }
    assert.equal(requests, 1, 'Invalid URLs must not trigger network requests');
  } finally {
    await srv.close();
    if (prevAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prevAppUrl;
  }
});

test('GitHub imports enforce existing extraction limits and reject corrupt archives', async () => {
  for (const [bytes, config, status] of [
    [Buffer.from('not a zip'), {}, 400],
    [Buffer.from(zipSync({ 'repo/a.txt': strToU8('a'), 'repo/b.txt': strToU8('b') })), { maxEntryCount: 1 }, 413],
  ] as const) {
    const srv = await startTestServer(config, async () => new Response(bytes));
    try {
      const response = await fetch(`${srv.baseUrl}/api/shares/github`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://github.com/example/project' }),
      });
      assert.equal(response.status, status);
      assert.equal((await fs.readdir(path.join(srv.dataDir, 'shares'))).length, 0);
    } finally {
      await srv.close();
    }
  }
});

test('Cross-file content search and selective context.md generation work accurately across archive files', async () => {
  const srv = await startTestServer();
  try {
    const archive = zipSync({
      'src/app.ts': strToU8('import { helper } from "./utils";\nconst MAGIC_KEY = "alpha";\nexport function run() { return helper(MAGIC_KEY); }\n'),
      'src/utils.ts': strToU8('export function helper(val: string) {\n  return val + "_magic_key";\n}\n'),
      'node_modules/pkg/index.js': strToU8('module.exports = { MAGIC_KEY: "noise" };\n'),
      'package-lock.json': strToU8('{"name":"demo","lockfileVersion":3}\n'),
      'assets/icon.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    });

    const uploadRes = await uploadZip(srv.baseUrl, archive, 'searchable.zip', '7d');
    assert.equal(uploadRes.status, 201);
    const created = (await uploadRes.json()) as { shareId: string };

    const metaRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`);
    const meta = (await metaRes.json()) as {
      files: Array<{ id: string; relativePath: string; isText: boolean; approxTokens?: number }>;
    };

    const appFile = meta.files.find((f) => f.relativePath === 'src/app.ts')!;
    const utilsFile = meta.files.find((f) => f.relativePath === 'src/utils.ts')!;
    assert.ok((appFile.approxTokens ?? 0) > 0);

    // 1. Empty / missing search query returns 400
    const emptySearchRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/search?q=%20%20`);
    assert.equal(emptySearchRes.status, 400);

    // 2. Case-insensitive cross-file search returns matches in all text files with line numbers
    const searchRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/search?q=magic_key`);
    assert.equal(searchRes.status, 200);
    const searchJson = (await searchRes.json()) as {
      totalMatches: number;
      searchedFileCount: number;
      matches: Array<{ relativePath: string; lineNumber: number; lineText: string }>;
    };
    assert.equal(searchJson.searchedFileCount, 4);
    assert.equal(searchJson.totalMatches, 4);
    assert.ok(searchJson.matches.some((m) => m.relativePath === 'src/app.ts' && m.lineNumber === 2));
    assert.ok(searchJson.matches.some((m) => m.relativePath === 'src/utils.ts' && m.lineNumber === 2));
    assert.ok(searchJson.matches.some((m) => m.relativePath === 'node_modules/pkg/index.js' && m.lineNumber === 1));

    // 3. Case-sensitive search narrows to exact uppercase MAGIC_KEY
    const sensitiveRes = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/search?q=MAGIC_KEY&caseSensitive=1`,
    );
    assert.equal(sensitiveRes.status, 200);
    const sensitiveJson = (await sensitiveRes.json()) as { totalMatches: number };
    assert.equal(sensitiveJson.totalMatches, 3);

    // 4. Selective context.md excludes unselected files without exposing node_modules/lockfiles
    const invalidSelRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/context.md`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileIds: 'not-an-array' }),
    });
    assert.equal(invalidSelRes.status, 400);

    const selectiveRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/context.md`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileIds: [appFile.id, utilsFile.id] }),
    });
    assert.equal(selectiveRes.status, 200);
    const selectiveJson = (await selectiveRes.json()) as {
      contextMd: string;
      includedCount: number;
      omittedCount: number;
      totalTokens: number;
    };
    assert.equal(selectiveJson.includedCount, 2);
    assert.equal(selectiveJson.omittedCount, 3);
    assert.ok(selectiveJson.totalTokens > 0);
    assert.match(selectiveJson.contextMd, /### src\/app\.ts/);
    assert.match(selectiveJson.contextMd, /### src\/utils\.ts/);
    assert.doesNotMatch(selectiveJson.contextMd, /### node_modules\/pkg\/index\.js/);
    assert.match(selectiveJson.contextMd, /`package-lock\.json` \([^)]+\) — excluded by selection/);
  } finally {
    await srv.close();
  }
});

test('Password-protected shares require unlock before reading/searching/editing and support signed access tokens', async () => {
  const githubFetch: typeof fetch = async () =>
    new Response(
      Buffer.from(
        zipSync({
          'repo-main/secret.txt': strToU8('github secret payload'),
        }),
      ),
    );
  const srv = await startTestServer({ }, githubFetch);
  try {
    // 1. Overly long password is rejected cleanly
    const tooLongForm = new FormData();
    tooLongForm.append(
      'archive',
      new Blob([Buffer.from(zipSync({ 'a.txt': strToU8('ok') }))], { type: 'application/zip' }),
      'too-long.zip',
    );
    tooLongForm.append('password', 'p'.repeat(129));
    const tooLongRes = await fetch(`${srv.baseUrl}/api/shares`, { method: 'POST', body: tooLongForm });
    assert.equal(tooLongRes.status, 400);

    // 2. Upload password-protected ZIP share
    const secretArchive = zipSync({
      'vault/secret-notes.txt': strToU8('CLASSIFIED_TOKEN_99\nline two'),
    });
    const form = new FormData();
    form.append('archive', new Blob([Buffer.from(secretArchive)], { type: 'application/zip' }), 'private-vault.zip');
    form.append('expiry', '7d');
    form.append('password', 'TopSecret!42');

    const upRes = await fetch(`${srv.baseUrl}/api/shares`, { method: 'POST', body: form });
    assert.equal(upRes.status, 201);
    const created = (await upRes.json()) as {
      shareId: string;
      editToken: string;
      isPasswordProtected?: boolean;
      passwordHash?: string;
    };
    assert.equal(created.isPasswordProtected, true);
    assert.equal(created.passwordHash, undefined);

    // 3. Unauthenticated metadata, search, context, SSR HTML, and .md endpoints do not leak filenames/content
    const lockedMetaRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`);
    assert.equal(lockedMetaRes.status, 401);
    const lockedMeta = (await lockedMetaRes.json()) as { requiresPassword?: boolean; archiveName?: string };
    assert.equal(lockedMeta.requiresPassword, true);
    assert.equal(lockedMeta.archiveName, undefined);

    assert.equal((await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/search?q=CLASSIFIED`)).status, 401);
    assert.equal((await fetch(`${srv.baseUrl}/s/${created.shareId}/context.md`)).status, 401);
    assert.equal((await fetch(`${srv.baseUrl}/s/${created.shareId}/download.zip`)).status, 401);
    assert.equal((await fetch(`${srv.baseUrl}/s/${created.shareId}.md`)).status, 401);

    const lockedSsrRes = await fetch(`${srv.baseUrl}/s/${created.shareId}`);
    assert.equal(lockedSsrRes.status, 200);
    const lockedSsrHtml = await lockedSsrRes.text();
    assert.match(lockedSsrHtml, /Password-protected share/);
    assert.equal(lockedSsrHtml.includes('private-vault.zip'), false);
    assert.equal(lockedSsrHtml.includes('CLASSIFIED_TOKEN_99'), false);

    // 4. Owner edit token alone does not bypass password gate on edit-auth
    const editOnlyRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/edit-auth`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${created.editToken}` },
    });
    assert.equal(editOnlyRes.status, 401);

    // 5. Wrong password fails with 401; valid password returns signed accessToken + metadata
    const wrongUnlock = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong-password' }),
    });
    assert.equal(wrongUnlock.status, 401);

    const unlockRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'TopSecret!42' }),
    });
    assert.equal(unlockRes.status, 200);
    const unlocked = (await unlockRes.json()) as {
      unlocked: boolean;
      accessToken: string;
      share: { archiveName: string; files: Array<{ id: string; relativePath: string }> };
    };
    assert.equal(unlocked.unlocked, true);
    assert.ok(unlocked.accessToken.includes('.'));
    assert.equal(unlocked.share.archiveName, 'private-vault.zip');
    const fileId = unlocked.share.files[0].id;

    // 6. X-Share-Token authorizes read, search, selective context.md, ZIP download, and combined owner edit
    const authHeaders = { 'X-Share-Token': unlocked.accessToken };
    assert.equal((await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`, { headers: authHeaders })).status, 200);

    const searchAuthed = await fetch(
      `${srv.baseUrl}/api/shares/${created.shareId}/search?q=CLASSIFIED_TOKEN_99`,
      { headers: authHeaders },
    );
    assert.equal(searchAuthed.status, 200);
    assert.equal(((await searchAuthed.json()) as { totalMatches: number }).totalMatches, 1);

    const selectiveAuthed = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/context.md`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileIds: [fileId] }),
    });
    assert.equal(selectiveAuthed.status, 200);
    assert.match(((await selectiveAuthed.json()) as { contextMd: string }).contextMd, /CLASSIFIED_TOKEN_99/);

    const zipAuthed = await fetch(`${srv.baseUrl}/s/${created.shareId}/download.zip`, { headers: authHeaders });
    assert.equal(zipAuthed.status, 200);

    const editAuthed = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/files/${fileId}`, {
      method: 'PUT',
      headers: {
        ...authHeaders,
        Authorization: `Bearer ${created.editToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ content: 'UPDATED_CLASSIFIED_TOKEN' }),
    });
    assert.equal(editAuthed.status, 200);

    // 7. GitHub import also supports optional password protection
    const ghRes = await fetch(`${srv.baseUrl}/api/shares/github`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://github.com/example/project', password: 'gh-lock-99' }),
    });
    assert.equal(ghRes.status, 201);
    const ghCreated = (await ghRes.json()) as { shareId: string; isPasswordProtected?: boolean };
    assert.equal(ghCreated.isPasswordProtected, true);
    assert.equal((await fetch(`${srv.baseUrl}/api/shares/${ghCreated.shareId}`)).status, 401);
  } finally {
    await srv.close();
  }
});

test('POST /api/shares/:shareId/expiry extends active share expiry with owner token without re-uploading', async () => {
  const srv = await startTestServer();
  try {
    const startMs = Date.UTC(2026, 11, 3, 10, 0, 0);
    srv.setNow(startMs);

    const archive = zipSync({
      'README.md': strToU8('# Extend Expiry Demo\n\nSafe documentation.'),
      'config.json': strToU8('{"env":"prod","retries":3}'),
    });

    const uploadRes = await uploadZip(srv.baseUrl, archive, 'extend-demo.zip', '24h');
    assert.equal(uploadRes.status, 201);
    const created = (await uploadRes.json()) as {
      shareId: string;
      editToken: string;
      expiresAt: string;
      expiresAtMs: number;
      expiryOption: string;
    };
    assert.equal(created.expiryOption, '24h');

    // 1. Missing or invalid owner edit token is rejected without wildcard CORS
    const noAuthRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/expiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiry: '7d' }),
    });
    assert.equal(noAuthRes.status, 401);
    assert.equal(noAuthRes.headers.get('access-control-allow-origin'), null);

    const badAuthRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/expiry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid-owner-token-123456',
      },
      body: JSON.stringify({ expiry: '7d' }),
    });
    assert.equal(badAuthRes.status, 403);

    // 2. Invalid expiry window rejected with 400
    const badWindowRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/expiry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${created.editToken}`,
      },
      body: JSON.stringify({ expiry: '90d' }),
    });
    assert.equal(badWindowRes.status, 400);

    // 3. Owner extends 24h -> 7d at +2 hours
    const extendNow = startMs + 2 * 60 * 60 * 1000;
    srv.setNow(extendNow);
    const ext7Res = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/expiry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${created.editToken}`,
      },
      body: JSON.stringify({ expiry: '7d' }),
    });
    assert.equal(ext7Res.status, 200);
    assert.equal(ext7Res.headers.get('access-control-allow-origin'), null);
    const ext7 = (await ext7Res.json()) as {
      share: { expiryOption: string; expiresAt: string; expiresAtMs: number };
      contextMd: string;
      manifestJson: string;
    };
    assert.equal(ext7.share.expiryOption, '7d');
    assert.equal(ext7.share.expiresAtMs, extendNow + 7 * 24 * 60 * 60 * 1000);
    assert.ok(ext7.contextMd.includes(ext7.share.expiresAt));
    assert.equal(JSON.parse(ext7.manifestJson).expiresAt, ext7.share.expiresAt);

    // 4. Attempting to shrink active 7d share back to 24h is rejected
    const shrinkRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/expiry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${created.editToken}`,
      },
      body: JSON.stringify({ expiry: '24h' }),
    });
    assert.equal(shrinkRes.status, 400);

    // 5. Advance past original 24h deadline (+25h): purge does NOT delete extended share
    srv.setNow(startMs + 25 * 60 * 60 * 1000);
    assert.equal(await srv.purgeExpired(), 0);
    const aliveRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}`);
    assert.equal(aliveRes.status, 200);

    // 6. Owner extends 7d -> 30d
    const ext30Res = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/expiry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${created.editToken}`,
      },
      body: JSON.stringify({ expiry: '30d' }),
    });
    assert.equal(ext30Res.status, 200);
    const ext30 = (await ext30Res.json()) as { share: { expiryOption: string } };
    assert.equal(ext30.share.expiryOption, '30d');

    // 7. Once 30d deadline passes, extending fails with 410
    srv.setNow(startMs + 32 * 24 * 60 * 60 * 1000);
    const expiredExtRes = await fetch(`${srv.baseUrl}/api/shares/${created.shareId}/expiry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${created.editToken}`,
      },
      body: JSON.stringify({ expiry: '30d' }),
    });
    assert.equal(expiredExtRes.status, 410);
  } finally {
    await srv.close();
  }
});

test('createZipLinkApp defaults to cloud-client mode without starting server GCS cleanup when local dataDir is omitted', async () => {
  const { app, config, isCloudClientMode } = await createZipLinkApp({
    config: { storageDriver: 'local' },
    disableRateLimit: true,
  });

  assert.equal(isCloudClientMode, true);
  assert.equal(config.storageDriver, 'local');

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { storageDriver: string };
    assert.equal(health.storageDriver, 'firestore-client');

    const ctxRes = await fetch(`${baseUrl}/s/abcdefghijklmnop1234/context.md`);
    assert.equal(ctxRes.status, 501);

    const apiShareRes = await fetch(`${baseUrl}/api/shares/abcdefghijklmnop1234`);
    assert.equal(apiShareRes.status, 501);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});

