import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseGitHubRepository } from '../src/shared/github.ts';
import { downloadGitHubRepository } from '../src/server/githubImport.ts';

test('GitHub URL parser accepts repository links and rejects unsafe hosts and subpages', () => {
  for (const url of ['https://github.com/owner/my.repo', ' https://github.com/owner/my.repo.git/ ', 'https://github.com/owner/my.repo?tab=readme-ov-file#readme']) {
    assert.deepEqual(parseGitHubRepository(url), { owner: 'owner', repo: 'my.repo' });
  }
  for (const url of ['', 'github.com/a/b', 'http://github.com/a/b', 'https://github.com.evil.com/a/b', 'https://github.com@evil.com/a/b', 'https://user@github.com/a/b', 'https://github.com:8080/a/b', 'https://github.com/a', 'https://github.com/a/b/issues', 'https://github.com/a/b/tree/main', 'https://github.com/a/%2e%2e', 'file:///a/b']) {
    assert.equal(parseGitHubRepository(url), null, url);
  }
});

test('GitHub downloader streams bytes to disk with a fixed, non-redirecting URL', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ziplink-github-'));
  try {
    const file = path.join(dir, 'archive.zip');
    const result = await downloadGitHubRepository('https://github.com/owner/project', file, 100, async (url, init) => {
      assert.equal(url, 'https://codeload.github.com/owner/project/zip/HEAD');
      assert.equal(init?.redirect, 'error');
      assert.ok(init?.signal);
      return new Response('archive bytes');
    });
    assert.deepEqual(result, { archiveName: 'project.zip', size: 13 });
    assert.equal(await fs.readFile(file, 'utf8'), 'archive bytes');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('GitHub downloader bounds declared and streamed sizes and cleans up partial downloads', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ziplink-github-'));
  try {
    for (const headers of [new Headers({ 'content-length': '100' }), new Headers()]) {
      const file = path.join(dir, 'archive.zip');
      await assert.rejects(downloadGitHubRepository('https://github.com/owner/project', file, 4,
        async () => new Response('too many bytes', { headers })), { statusCode: 413 });
      await assert.rejects(fs.stat(file), { code: 'ENOENT' });
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('GitHub downloader returns actionable errors for unavailable repositories and network failures', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ziplink-github-'));
  try {
    for (const [upstream, expected] of [[404, 404], [403, 429], [429, 429], [500, 502]]) {
      await assert.rejects(downloadGitHubRepository('https://github.com/owner/project', path.join(dir, 'archive.zip'), 100,
        async () => new Response(null, { status: upstream })), { statusCode: expected });
    }
    await assert.rejects(downloadGitHubRepository('https://github.com/owner/project', path.join(dir, 'archive.zip'), 100,
      async () => { throw new Error('network down'); }), { statusCode: 502 });
    assert.deepEqual(await fs.readdir(dir), []);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
