import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildShareMarkdownDocument,
  DEFAULT_SSR_HTML_SHELL,
  escapeHtml,
  injectSsrIntoIndexTemplate,
  renderShareErrorSsrBody,
  renderShareSsrBody,
  wantsPlainMarkdown,
} from '../src/server/shareHtml.ts';
import type { PublicShareMetadata } from '../src/shared/types.ts';

function makeSampleShare(): PublicShareMetadata {
  return {
    shareId: 'abc12345_xyz',
    archiveName: 'repo<script>alert(1)</script>.zip',
    createdAt: '2026-12-01T10:00:00.000Z',
    expiresAt: '2026-12-08T10:00:00.000Z',
    expiresAtMs: Date.UTC(2026, 11, 8, 10, 0, 0),
    expiryOption: '7d',
    totalFiles: 2,
    totalExtractedBytes: 120,
    contextIncludedCount: 2,
    contextOmittedCount: 0,
    sensitiveWarnings: [],
    files: [
      {
        id: 'file-1',
        relativePath: 'src/index.ts',
        sizeBytes: 60,
        sha256: 'aaa',
        originalSizeBytes: 60,
        originalSha256: 'aaa',
        version: 1,
        isEdited: false,
        lastModifiedAt: null,
        isText: true,
        isActiveContent: false,
        includedInContextMd: true,
        omissionReason: null,
      },
      {
        id: 'file-2',
        relativePath: 'public/<img onerror=alert(2)>.html',
        sizeBytes: 60,
        sha256: 'bbb',
        originalSizeBytes: 60,
        originalSha256: 'bbb',
        version: 1,
        isEdited: false,
        lastModifiedAt: null,
        isText: true,
        isActiveContent: true,
        includedInContextMd: true,
        omissionReason: null,
      },
    ],
  };
}

test('escapeHtml neutralizes HTML tags and quotes', () => {
  assert.equal(
    escapeHtml('<script>"alert(\'x\')&</script>'),
    '&lt;script&gt;&quot;alert(&#39;x&#39;)&amp;&lt;/script&gt;',
  );
});

test('wantsPlainMarkdown distinguishes AI markdown fetchers from browser HTML requests', () => {
  assert.equal(
    wantsPlainMarkdown({
      headers: { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
    }),
    false,
  );
  assert.equal(
    wantsPlainMarkdown({ headers: { accept: 'text/markdown, text/plain;q=0.9' } }),
    true,
  );
  assert.equal(wantsPlainMarkdown({ headers: { accept: 'text/plain' } }), true);
  assert.equal(wantsPlainMarkdown({ query: { format: 'md' } }), true);
  assert.equal(wantsPlainMarkdown({ query: { raw: '1' } }), true);
});

test('renderShareSsrBody renders readable escaped HTML and prevents XSS or replacement-pattern bugs', () => {
  const share = makeSampleShare();
  const contextMd = '# Context\n\nconst price = "$$100 & $1";\n<script>alert(3)</script>';

  const body = renderShareSsrBody({
    share,
    baseUrl: 'https://ziplink.example',
    contextMd,
  });

  assert.match(body, /repo&lt;script&gt;alert\(1\)&lt;\/script&gt;\.zip/);
  assert.match(body, /public\/&lt;img onerror=alert\(2\)&gt;\.html/);
  assert.match(body, /&lt;script&gt;alert\(3\)&lt;\/script&gt;/);
  assert.equal(body.includes('<script>alert'), false);
  assert.equal(body.includes('<img onerror'), false);

  const fullHtml = injectSsrIntoIndexTemplate(DEFAULT_SSR_HTML_SHELL, {
    title: `${share.archiveName} — ZipLink Share`,
    description: 'Read-only share',
    rootHtml: body,
    alternateMdUrl: 'https://ziplink.example/s/abc12345_xyz.md',
    includeRobotsNoindex: true,
  });

  // Verify $$100 & $1 did not get mangled by String.prototype.replace
  assert.ok(fullHtml.includes('$$100 &amp; $1'));
  assert.ok(fullHtml.includes('<meta name="robots" content="noindex" />'));
  assert.ok(fullHtml.includes('type="text/markdown"'));
});

test('buildShareMarkdownDocument and renderShareErrorSsrBody generate structured readable outputs', () => {
  const share = makeSampleShare();
  const md = buildShareMarkdownDocument({
    share,
    baseUrl: 'https://ziplink.example',
    contextMd: '## src/index.ts\nconsole.log(1);',
  });
  assert.ok(md.includes('https://ziplink.example/s/abc12345_xyz/context.md'));
  assert.ok(md.includes('https://ziplink.example/s/abc12345_xyz/llms.txt'));
  assert.ok(md.includes('src/index.ts'));
  assert.ok(md.includes('console.log(1);'));

  const errHtml = renderShareErrorSsrBody({
    statusCode: 410,
    title: 'Share link expired',
    message: 'This share expired.',
  });
  assert.ok(errHtml.includes('Share link expired'));
  assert.ok(errHtml.includes('data-status="410"'));
});
