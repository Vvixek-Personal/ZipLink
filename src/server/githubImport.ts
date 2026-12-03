import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseGitHubRepository } from '../shared/github.ts';
import { formatBytes } from '../shared/zipSecurity.ts';
import { ZipExtractionError } from './zipExtractor.ts';

export async function downloadGitHubRepository(
  url: string,
  destination: string,
  maxBytes: number,
  fetcher: typeof fetch = fetch,
): Promise<{ archiveName: string; size: number }> {
  const repository = parseGitHubRepository(url);
  if (!repository) {
    throw new ZipExtractionError('Paste a public repository URL such as https://github.com/owner/repo.');
  }
  const { owner, repo } = repository;
  const signal = AbortSignal.timeout(90_000);
  try {
    // HEAD resolves the repository's default branch, including repositories not using main.
    // Never follow redirects to arbitrary user-controlled hosts.
    const response = await fetcher(`https://codeload.github.com/${owner}/${repo}/zip/HEAD`, {
      signal,
      redirect: 'error',
      headers: { 'User-Agent': 'ZipLink', Accept: 'application/zip' },
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 404) throw new ZipExtractionError('Repository not found. Check the URL and make sure the repository is public.', 404);
      if (response.status === 429 || response.status === 403) throw new ZipExtractionError('GitHub is limiting requests. Please try again later.', 429);
      throw new ZipExtractionError('GitHub could not provide this repository. Please try again.', 502);
    }
    if (Number(response.headers.get('content-length')) > maxBytes) {
      await response.body?.cancel();
      throw new ZipExtractionError(`Repository archive exceeds the ${formatBytes(maxBytes)} download limit.`, 413);
    }
    if (!response.body) throw new ZipExtractionError('GitHub returned an empty archive.', 502);
    let size = 0;
    const limiter = new Transform({
      transform(chunk, _encoding, callback) {
        size += chunk.length;
        callback(size > maxBytes
          ? new ZipExtractionError(`Repository archive exceeds the ${formatBytes(maxBytes)} download limit.`, 413)
          : null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body as any), limiter, fs.createWriteStream(destination, { flags: 'wx' }), { signal });
    return { archiveName: `${repo}.zip`, size };
  } catch (error) {
    await fsp.unlink(destination).catch(() => undefined);
    if (error instanceof ZipExtractionError) throw error;
    if (signal.aborted) throw new ZipExtractionError('GitHub import timed out. Try a smaller repository or upload a ZIP instead.', 504);
    throw new ZipExtractionError('Unable to download from GitHub. Please try again or upload a ZIP instead.', 502);
  }
}
