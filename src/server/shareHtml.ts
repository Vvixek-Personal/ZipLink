import type { PublicShareMetadata } from '../shared/types.ts';
import { formatBytes } from '../shared/zipSecurity.ts';
import { isPdfFilename } from '../shared/pdfUtils.ts';
import { computeExpiryCountdown, resolveShareTimestamps } from '../shared/expiryTimer.ts';

export const DEFAULT_MAX_INLINE_SSR_CONTEXT_CHARS = 200_000;

export const DEFAULT_SSR_HTML_SHELL = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ZipLink</title>
    <meta name="description" content="ZipLink expiring archive share" />
    <meta property="og:title" content="ZipLink" />
    <meta property="og:description" content="ZipLink expiring archive share" />
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function wantsPlainMarkdown(req: {
  query?: Record<string, unknown>;
  headers?: { accept?: string | string[] };
}): boolean {
  const format = typeof req.query?.format === 'string' ? req.query.format.trim().toLowerCase() : '';
  const raw = typeof req.query?.raw === 'string' ? req.query.raw.trim().toLowerCase() : '';
  if (format === 'md' || format === 'markdown' || format === 'text' || raw === '1' || raw === 'true') {
    return true;
  }

  const acceptHeaderRaw = req.headers?.accept;
  const accept = (Array.isArray(acceptHeaderRaw) ? acceptHeaderRaw.join(',') : acceptHeaderRaw || '').toLowerCase();
  if (!accept) return false;

  const asksMarkdown = accept.includes('text/markdown') || accept.includes('text/plain');
  const asksHtml = accept.includes('text/html') || accept.includes('application/xhtml+xml');
  return asksMarkdown && !asksHtml;
}

function describeFileKind(entry: PublicShareMetadata['files'][number]): string {
  if (isPdfFilename(entry.relativePath)) return 'PDF';
  if (entry.isText) return entry.isEdited ? 'Text (edited)' : 'Text';
  return 'Binary';
}

export function buildShareMarkdownDocument(params: {
  share: PublicShareMetadata;
  baseUrl: string;
  contextMd: string | null;
}): string {
  const { share, baseUrl, contextMd } = params;
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const id = encodeURIComponent(share.shareId);
  const shareUrl = `${cleanBase}/s/${id}`;
  const contextUrl = `${shareUrl}/context.md`;
  const manifestUrl = `${shareUrl}/manifest.json`;
  const llmsUrl = `${shareUrl}/llms.txt`;
  const zipUrl = `${shareUrl}/download.zip`;

  const timestamps = resolveShareTimestamps(share);
  const countdown = computeExpiryCountdown({
    expiresAtMs: timestamps.expiresAtMs,
    totalDurationMs: timestamps.totalDurationMs,
  });

  const lines: string[] = [
    `# ${share.archiveName}`,
    ``,
    `> Read-only ZipLink share · ${share.totalFiles} ${share.totalFiles === 1 ? 'file' : 'files'} · ${formatBytes(share.totalExtractedBytes)} · Active (${countdown.formattedSummary}) · Expires ${share.expiresAt}`,
    ``,
    `## Endpoints`,
    `- Share page: ${shareUrl}`,
    `- Full context.md: ${contextUrl}`,
    `- Manifest JSON: ${manifestUrl}`,
    `- AI index (llms.txt): ${llmsUrl}`,
    `- Download ZIP: ${zipUrl}`,
    ``,
    `## Files (${share.files.length})`,
  ];

  for (const file of share.files) {
    const fileUrl = `${shareUrl}/files/${encodeURIComponent(file.id)}`;
    lines.push(
      `- \`${file.relativePath}\` (${describeFileKind(file)}, ${formatBytes(file.sizeBytes)}) — ${fileUrl}`,
    );
  }

  if (share.sensitiveWarnings.length > 0) {
    lines.push(``);
    lines.push(
      `> Sensitive filename notice: ${share.sensitiveWarnings.length} file(s) matched common secret filename patterns (first: ${share.sensitiveWarnings[0].relativePath}).`,
    );
  }

  lines.push(``);
  if (contextMd && contextMd.trim().length > 0) {
    lines.push(`---`);
    lines.push(``);
    lines.push(contextMd);
  } else {
    lines.push(
      `No inline text context.md entries are present (for example, a binary or PDF-only share). Download individual files from the links above.`,
    );
  }

  return lines.join('\n');
}

export function renderShareSsrBody(params: {
  share: PublicShareMetadata;
  baseUrl: string;
  contextMd: string | null;
  maxInlineContextChars?: number;
}): string {
  const {
    share,
    baseUrl,
    contextMd,
    maxInlineContextChars = DEFAULT_MAX_INLINE_SSR_CONTEXT_CHARS,
  } = params;
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const id = encodeURIComponent(share.shareId);
  const sharePath = `/s/${id}`;

  const safeArchiveName = escapeHtml(share.archiveName);
  const safeExpires = escapeHtml(share.expiresAt);
  const safeCreated = escapeHtml(share.createdAt);

  const fileRows = share.files
    .map((file) => {
      const fileHref = `${cleanBase}${sharePath}/files/${encodeURIComponent(file.id)}`;
      return `<tr>
        <td style="padding:6px 10px;border-bottom:1px solid #dce4dc;font-family:monospace;font-size:13px;">${escapeHtml(file.relativePath)}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #dce4dc;font-size:13px;">${escapeHtml(describeFileKind(file))}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #dce4dc;font-family:monospace;font-size:13px;">${escapeHtml(formatBytes(file.sizeBytes))}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #dce4dc;font-size:13px;"><a href="${escapeHtml(fileHref)}">Download</a></td>
      </tr>`;
    })
    .join('\n');

  const rawContext = contextMd ?? '';
  const wasTruncated = rawContext.length > maxInlineContextChars;
  const displayContext = wasTruncated ? rawContext.slice(0, maxInlineContextChars) : rawContext;

  const warningHtml =
    share.sensitiveWarnings.length > 0
      ? `<p role="note"><strong>Sensitive filename notice (${share.sensitiveWarnings.length}):</strong> This archive contains filenames such as <code>${escapeHtml(share.sensitiveWarnings[0].relativePath)}</code>.</p>`
      : '';

  const contextHtml = displayContext
    ? `<section aria-label="context.md">
        <h2>context.md</h2>
        ${
          wasTruncated
            ? `<p>Showing first ${maxInlineContextChars.toLocaleString('en-US')} characters. <a href="${escapeHtml(`${cleanBase}${sharePath}/context.md`)}">Open complete context.md</a>.</p>`
            : ''
        }
        <pre style="white-space:pre-wrap;word-break:break-word;background:#fcfdf9;border:1px solid #dce4dc;padding:16px;border-radius:12px;overflow:auto;"><code>${escapeHtml(displayContext)}</code></pre>
      </section>`
    : `<section aria-label="Archive summary">
        <p>This share does not contain inline text entries in <code>context.md</code> (for example, a PDF or binary archive). Use the file download links above.</p>
      </section>`;

  const timestamps = resolveShareTimestamps(share);
  const countdown = computeExpiryCountdown({
    expiresAtMs: timestamps.expiresAtMs,
    totalDurationMs: timestamps.totalDurationMs,
  });

  return `<main class="mx-auto max-w-5xl px-4 py-8 space-y-6" data-ziplink-ssr="share">
    <header class="space-y-2 border-b pb-4" style="border-color:#dce4dc;">
      <p><a href="/">ZipLink</a> · Read-only shared archive</p>
      <h1>${safeArchiveName}</h1>
      <p>${share.totalFiles} ${share.totalFiles === 1 ? 'file' : 'files'} · ${escapeHtml(formatBytes(share.totalExtractedBytes))} · Active (${escapeHtml(countdown.formattedSummary)}) · Created ${safeCreated} · Expires ${safeExpires}</p>
      ${warningHtml}
      <nav aria-label="Machine-readable and download links" class="flex flex-wrap gap-4">
        <a href="${escapeHtml(`${cleanBase}${sharePath}/context.md`)}">context.md</a>
        <a href="${escapeHtml(`${cleanBase}${sharePath}/manifest.json`)}">manifest.json</a>
        <a href="${escapeHtml(`${cleanBase}${sharePath}/llms.txt`)}">llms.txt</a>
        <a href="${escapeHtml(`${cleanBase}${sharePath}.md`)}">Markdown view</a>
        <a href="${escapeHtml(`${cleanBase}${sharePath}/download.zip`)}">Download ZIP</a>
      </nav>
    </header>
    <section aria-label="Files">
      <h2>Files (${share.files.length})</h2>
      <table style="width:100%;border-collapse:collapse;text-align:left;">
        <thead>
          <tr>
            <th style="padding:6px 10px;border-bottom:1px solid #c5d2c7;">Path</th>
            <th style="padding:6px 10px;border-bottom:1px solid #c5d2c7;">Type</th>
            <th style="padding:6px 10px;border-bottom:1px solid #c5d2c7;">Size</th>
            <th style="padding:6px 10px;border-bottom:1px solid #c5d2c7;">File link</th>
          </tr>
        </thead>
        <tbody>
          ${fileRows}
        </tbody>
      </table>
    </section>
    ${contextHtml}
  </main>`;
}

export function renderShareErrorSsrBody(params: {
  statusCode: 404 | 410;
  title: string;
  message: string;
}): string {
  return `<main class="mx-auto max-w-xl px-4 py-12 space-y-4" data-ziplink-ssr="error" data-status="${params.statusCode}">
    <p><a href="/">ZipLink</a></p>
    <h1>${escapeHtml(params.title)}</h1>
    <p>${escapeHtml(params.message)}</p>
    <p><a href="/">Create a new share on ZipLink</a></p>
  </main>`;
}

export function renderShareLockedSsrBody(params: {
  shareId: string;
  expiresAt: string;
}): string {
  return `<main class="mx-auto max-w-xl px-4 py-12 space-y-4" data-ziplink-ssr="locked" data-share-id="${escapeHtml(params.shareId)}">
    <p><a href="/">ZipLink</a> · Password-protected share</p>
    <h1>Password required</h1>
    <p>This ZipLink share is protected with a password. Open this link in a browser and enter the password to inspect or download files.</p>
    <p>Expires ${escapeHtml(params.expiresAt)}.</p>
  </main>`;
}

export function injectSsrIntoIndexTemplate(
  templateHtml: string,
  params: {
    title: string;
    description: string;
    rootHtml: string;
    alternateMdUrl?: string;
    includeRobotsNoindex?: boolean;
  },
): string {
  const safeTitle = escapeHtml(params.title);
  const safeDescription = escapeHtml(params.description);

  let html = templateHtml;

  html = html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${safeTitle}</title>`);
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta name="description" content="${safeDescription}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta property="og:title" content="${safeTitle}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta property="og:description" content="${safeDescription}" />`,
  );

  const extraHeadTags: string[] = [];
  if (params.includeRobotsNoindex && !/<meta\s+name="robots"/i.test(html)) {
    extraHeadTags.push(`<meta name="robots" content="noindex" />`);
  }
  if (params.alternateMdUrl) {
    extraHeadTags.push(
      `<link rel="alternate" type="text/markdown" href="${escapeHtml(params.alternateMdUrl)}" />`,
    );
  }
  if (extraHeadTags.length > 0) {
    html = html.replace(/<\/head>/i, () => `    ${extraHeadTags.join('\n    ')}\n  </head>`);
  }

  if (/<div\s+id="root"><\/div>/i.test(html)) {
    html = html.replace(/<div\s+id="root"><\/div>/i, () => `<div id="root">${params.rootHtml}</div>`);
  } else {
    html = html.replace(/<\/body>/i, () => `<div id="root">${params.rootHtml}</div>\n</body>`);
  }

  return html;
}
