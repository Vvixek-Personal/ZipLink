import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyMarkdownHref,
  parseMarkdown,
  resolveShareRelativePath,
} from '../src/shared/markdownParser.ts';
import {
  appendJsonPath,
  collectAllExpandablePaths,
  collectDefaultExpandedPaths,
  findJsonSearchMatches,
  parseJsonForTree,
} from '../src/shared/jsonTree.ts';

test('parseMarkdown parses headings, GFM tables, task lists, code blocks, and inline formatting', () => {
  const md = [
    '# Project Overview',
    '',
    'Welcome to **ZipLink** with `inline code`, *italics*, ~~strikethrough~~, and [Docs](./docs/setup.md).',
    '',
    '- [x] Markdown preview',
    '- [ ] JSON tree view',
    '',
    '| Feature | Status | Score |',
    '| :--- | :---: | ---: |',
    '| Preview | Ready | 100 |',
    '',
    '```ts',
    'export const ok = true;',
    '```',
  ].join('\n');

  const blocks = parseMarkdown(md);
  assert.equal(blocks[0]?.type, 'heading');
  if (blocks[0]?.type === 'heading') {
    assert.equal(blocks[0].level, 1);
    assert.equal(blocks[0].id, 'project-overview');
  }

  const listBlock = blocks.find((b) => b.type === 'list');
  assert(listBlock && listBlock.type === 'list');
  assert.equal(listBlock.items.length, 2);
  assert.equal(listBlock.items[0].checked, true);
  assert.equal(listBlock.items[1].checked, false);

  const tableBlock = blocks.find((b) => b.type === 'table');
  assert(tableBlock && tableBlock.type === 'table');
  assert.deepEqual(tableBlock.alignments, ['left', 'center', 'right']);
  assert.equal(tableBlock.rows.length, 1);

  const codeBlock = blocks.find((b) => b.type === 'code');
  assert(codeBlock && codeBlock.type === 'code');
  assert.equal(codeBlock.language, 'ts');
  assert.equal(codeBlock.code, 'export const ok = true;');
});

test('classifyMarkdownHref blocks dangerous URI schemes and allows safe external, anchor, and relative links', () => {
  assert.deepEqual(classifyMarkdownHref('javascript:alert(1)'), {
    kind: 'unsafe',
  });
  assert.deepEqual(classifyMarkdownHref('  JaVaScRiPt:alert(1) '), {
    kind: 'unsafe',
  });
  assert.deepEqual(classifyMarkdownHref('data:text/html,<script>alert(1)</script>'), {
    kind: 'unsafe',
  });
  assert.deepEqual(classifyMarkdownHref('https://github.com/example/repo'), {
    kind: 'external',
    href: 'https://github.com/example/repo',
  });
  assert.deepEqual(classifyMarkdownHref('#installation'), {
    kind: 'anchor',
    href: '#installation',
  });
  assert.deepEqual(classifyMarkdownHref('./docs/guide.md#usage'), {
    kind: 'relative',
    path: './docs/guide.md',
    anchor: '#usage',
  });
});

test('resolveShareRelativePath resolves intra-share paths and blocks root traversal', () => {
  assert.equal(resolveShareRelativePath('docs/README.md', './setup.md'), 'docs/setup.md');
  assert.equal(
    resolveShareRelativePath('docs/guides/intro.md', '../../assets/logo.png'),
    'assets/logo.png',
  );
  assert.equal(resolveShareRelativePath('README.md', 'src/index.ts'), 'src/index.ts');
  assert.equal(resolveShareRelativePath('docs/README.md', '../../outside.txt'), null);
});

test('parseJsonForTree supports standard JSON and JSONC comments/trailing commas and reports invalid syntax', () => {
  const jsonc = `{
    // Application configuration
    "name": "ziplink",
    "features": ["markdown", "json-tree",],
    /* Nested limits */
    "limits": {
      "maxFiles": 500,
    },
  }`;

  const okResult = parseJsonForTree(jsonc);
  assert.equal(okResult.ok, true);
  if (okResult.ok) {
    assert.equal(okResult.dialect, 'jsonc');
    const defaultOpen = collectDefaultExpandedPaths(okResult.data, okResult.containerCount);
    assert(defaultOpen.has('$'));
    assert(defaultOpen.has('$.features'));
    assert(defaultOpen.has('$.limits'));

    const allOpen = collectAllExpandablePaths(okResult.data);
    assert.equal(allOpen.size, 3);

    const search = findJsonSearchMatches(okResult.data, 'maxfiles');
    assert(search.matchedNodePaths.has('$.limits.maxFiles'));
    assert(search.ancestorContainerPaths.has('$'));
    assert(search.ancestorContainerPaths.has('$.limits'));
  }

  assert.equal(appendJsonPath('$', 'simpleKey'), '$.simpleKey');
  assert.equal(appendJsonPath('$', 'weird.key name'), '$["weird.key name"]');
  assert.equal(appendJsonPath('$.items', 3), '$.items[3]');

  const broken = parseJsonForTree('{\n  "unclosed": [1, 2\n}');
  assert.equal(broken.ok, false);
});
