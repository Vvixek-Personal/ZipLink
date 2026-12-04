export type MarkdownInlineNode =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: MarkdownInlineNode[] }
  | { type: 'em'; children: MarkdownInlineNode[] }
  | { type: 'strike'; children: MarkdownInlineNode[] }
  | { type: 'code'; text: string }
  | { type: 'link'; label: MarkdownInlineNode[]; href: string; isSafe: boolean }
  | { type: 'image'; alt: string; src: string; isSafeExternal: boolean };

export type MarkdownBlockNode =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; id: string; children: MarkdownInlineNode[] }
  | { type: 'paragraph'; children: MarkdownInlineNode[] }
  | { type: 'code'; language: string; code: string }
  | { type: 'blockquote'; blocks: MarkdownBlockNode[] }
  | {
      type: 'list';
      ordered: boolean;
      start: number;
      items: Array<{ checked: boolean | null; children: MarkdownInlineNode[]; subBlocks?: MarkdownBlockNode[] }>;
    }
  | {
      type: 'table';
      headers: MarkdownInlineNode[][];
      alignments: Array<'left' | 'center' | 'right' | null>;
      rows: MarkdownInlineNode[][][];
    }
  | { type: 'hr' };

export function slugifyHeading(text: string): string {
  const base = text
    .toLowerCase()
    .trim()
    .replace(/[`*_~()[\]{}<>!@#$%^&+=|\\:;"',.?/]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'section';
}

export function isSafeMarkdownHref(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  // Strip ASCII control chars & surrounding whitespace used in obfuscation bypasses
  const cleaned = rawUrl.replace(/[\x00-\x20\x7f]+/g, '').trim();
  if (!cleaned) return false;

  if (
    cleaned.startsWith('#') ||
    cleaned.startsWith('/') ||
    cleaned.startsWith('./') ||
    cleaned.startsWith('../')
  ) {
    // Disallow protocol-relative URLs like //evil.example
    if (cleaned.startsWith('//')) return false;
    return true;
  }

  // Check if URL has a scheme (`scheme:`) before any `/` `?` `#`
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(cleaned);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    return scheme === 'https' || scheme === 'http' || scheme === 'mailto';
  }

  // Bare relative path without colon (e.g. `docs/README.md`)
  return true;
}

export function isSafeExternalImageSrc(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const cleaned = rawUrl.replace(/[\x00-\x20\x7f]+/g, '').trim();
  if (!cleaned) return false;
  return /^https?:\/\//i.test(cleaned);
}

export function extractInlinePlainText(nodes: MarkdownInlineNode[]): string {
  return nodes
    .map((n) => {
      switch (n.type) {
        case 'text':
        case 'code':
          return n.text;
        case 'strong':
        case 'em':
        case 'strike':
          return extractInlinePlainText(n.children);
        case 'link':
          return extractInlinePlainText(n.label);
        case 'image':
          return n.alt;
      }
    })
    .join('');
}

export function parseMarkdownInline(input: string, depth = 0): MarkdownInlineNode[] {
  if (!input || depth > 8) {
    return input ? [{ type: 'text', text: input }] : [];
  }

  const nodes: MarkdownInlineNode[] = [];
  let i = 0;

  const pushText = (chunk: string) => {
    if (!chunk) return;
    const last = nodes[nodes.length - 1];
    if (last && last.type === 'text') {
      last.text += chunk;
    } else {
      nodes.push({ type: 'text', text: chunk });
    }
  };

  while (i < input.length) {
    const ch = input[i];

    // Escaped character
    if (ch === '\\' && i + 1 < input.length && /[\\`*_{}[\]()#+\-.!~|]/.test(input[i + 1])) {
      pushText(input[i + 1]);
      i += 2;
      continue;
    }

    // Inline code span (`...` or ``...``)
    if (ch === '`') {
      let tickCount = 0;
      while (i + tickCount < input.length && input[i + tickCount] === '`') {
        tickCount++;
      }
      const closer = '`'.repeat(tickCount);
      const endIdx = input.indexOf(closer, i + tickCount);
      if (endIdx !== -1) {
        const inner = input.slice(i + tickCount, endIdx).trim();
        nodes.push({ type: 'code', text: inner });
        i = endIdx + tickCount;
        continue;
      }
    }

    // Image: ![alt](src)
    if (ch === '!' && input[i + 1] === '[') {
      const altEnd = input.indexOf(']', i + 2);
      if (altEnd !== -1 && input[altEnd + 1] === '(') {
        const srcEnd = findClosingParen(input, altEnd + 2);
        if (srcEnd !== -1) {
          const alt = input.slice(i + 2, altEnd);
          const rawTarget = input.slice(altEnd + 2, srcEnd).trim();
          const src = stripOptionalLinkTitle(rawTarget);
          nodes.push({
            type: 'image',
            alt,
            src,
            isSafeExternal: isSafeExternalImageSrc(src),
          });
          i = srcEnd + 1;
          continue;
        }
      }
    }

    // Link: [label](href)
    if (ch === '[') {
      const labelEnd = findMatchingBracket(input, i);
      if (labelEnd !== -1 && input[labelEnd + 1] === '(') {
        const hrefEnd = findClosingParen(input, labelEnd + 2);
        if (hrefEnd !== -1) {
          const labelRaw = input.slice(i + 1, labelEnd);
          const rawTarget = input.slice(labelEnd + 2, hrefEnd).trim();
          const href = stripOptionalLinkTitle(rawTarget);
          nodes.push({
            type: 'link',
            label: parseMarkdownInline(labelRaw, depth + 1),
            href,
            isSafe: isSafeMarkdownHref(href),
          });
          i = hrefEnd + 1;
          continue;
        }
      }
    }

    // Strong: **text** or __text__
    if (
      (ch === '*' && input[i + 1] === '*') ||
      (ch === '_' && input[i + 1] === '_')
    ) {
      const delim = input.slice(i, i + 2);
      const closeIdx = input.indexOf(delim, i + 2);
      if (closeIdx > i + 2) {
        nodes.push({
          type: 'strong',
          children: parseMarkdownInline(input.slice(i + 2, closeIdx), depth + 1),
        });
        i = closeIdx + 2;
        continue;
      }
    }

    // Strikethrough: ~~text~~
    if (ch === '~' && input[i + 1] === '~') {
      const closeIdx = input.indexOf('~~', i + 2);
      if (closeIdx > i + 2) {
        nodes.push({
          type: 'strike',
          children: parseMarkdownInline(input.slice(i + 2, closeIdx), depth + 1),
        });
        i = closeIdx + 2;
        continue;
      }
    }

    // Emphasis: *text* or _text_ (avoid splitting snake_case words like foo_bar_baz)
    if (ch === '*' || ch === '_') {
      const prevChar = i > 0 ? input[i - 1] : '';
      const canOpen = ch === '*' || !/[a-zA-Z0-9]/.test(prevChar);
      if (canOpen) {
        const closeIdx = findClosingSingleDelim(input, i + 1, ch);
        if (closeIdx > i + 1) {
          nodes.push({
            type: 'em',
            children: parseMarkdownInline(input.slice(i + 1, closeIdx), depth + 1),
          });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    // Bare autolink https://... or http://...
    if ((ch === 'h' || ch === 'H') && /^https?:\/\//i.test(input.slice(i))) {
      const urlMatch = /^https?:\/\/[^\s<>"'`]+/i.exec(input.slice(i));
      if (urlMatch) {
        let url = urlMatch[0];
        // Trim trailing sentence punctuation if unbalanced
        url = url.replace(/[.,;:!?]+$/, '');
        if (url && isSafeMarkdownHref(url)) {
          nodes.push({
            type: 'link',
            label: [{ type: 'text', text: url }],
            href: url,
            isSafe: true,
          });
          i += url.length;
          continue;
        }
      }
    }

    pushText(ch);
    i++;
  }

  return nodes;
}

function findMatchingBracket(text: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    if (text[i] === '\\') {
      i++;
      continue;
    }
    if (text[i] === '[') depth++;
    else if (text[i] === ']') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findClosingParen(text: string, startIdx: number): number {
  let parenDepth = 0;
  for (let i = startIdx; i < text.length; i++) {
    if (text[i] === '\\') {
      i++;
      continue;
    }
    if (text[i] === '(') parenDepth++;
    else if (text[i] === ')') {
      if (parenDepth === 0) return i;
      parenDepth--;
    }
  }
  return -1;
}

function findClosingSingleDelim(text: string, startIdx: number, delim: string): number {
  for (let i = startIdx; i < text.length; i++) {
    if (text[i] === '\\') {
      i++;
      continue;
    }
    if (text[i] === delim && text[i - 1] !== ' ') {
      if (delim === '_' && i + 1 < text.length && /[a-zA-Z0-9]/.test(text[i + 1])) {
        continue;
      }
      return i;
    }
  }
  return -1;
}

function stripOptionalLinkTitle(rawTarget: string): string {
  const unwrapped =
    rawTarget.startsWith('<') && rawTarget.includes('>')
      ? rawTarget.slice(1, rawTarget.indexOf('>'))
      : rawTarget;
  const titleMatch = /^([^\s]+)\s+["'(]/.exec(unwrapped);
  return (titleMatch ? titleMatch[1] : unwrapped).trim();
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i++;
    } else if (trimmed[i] === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += trimmed[i];
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseTableSeparatorRow(line: string): Array<'left' | 'center' | 'right' | null> | null {
  if (!line.includes('|') && !/^\s*:?-{3,}:?\s*$/.test(line)) return null;
  const cells = splitTableRow(line);
  if (cells.length === 0) return null;
  const alignments: Array<'left' | 'center' | 'right' | null> = [];
  for (const cell of cells) {
    if (!/^:?-{2,}:?$/.test(cell)) return null;
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) alignments.push('center');
    else if (right) alignments.push('right');
    else if (left) alignments.push('left');
    else alignments.push(null);
  }
  return alignments;
}

function isHorizontalRule(line: string): boolean {
  return /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line);
}

function parseListLine(
  line: string,
): { indent: number; ordered: boolean; startNum: number; text: string } | null {
  const ulMatch = /^(\s*)[-*+]\s+(.*)$/.exec(line);
  if (ulMatch) {
    return {
      indent: ulMatch[1].length,
      ordered: false,
      startNum: 1,
      text: ulMatch[2],
    };
  }
  const olMatch = /^(\s*)(\d{1,4})[.)]\s+(.*)$/.exec(line);
  if (olMatch) {
    return {
      indent: olMatch[1].length,
      ordered: true,
      startNum: Number.parseInt(olMatch[2], 10) || 1,
      text: olMatch[3],
    };
  }
  return null;
}

export function parseMarkdownBlocks(source: string, nestDepth = 0): MarkdownBlockNode[] {
  const normalized = source.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: MarkdownBlockNode[] = [];
  const usedHeadingIds = new Map<string, number>();

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block ``` or ~~~
    const fenceMatch = /^\s*(```+|~~~+)\s*([^\s`]*)/.exec(line);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const fenceChar = fence[0];
      const language = fenceMatch[2] || '';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length) {
        const closeLine = lines[i].trimEnd();
        const closeRegex = new RegExp(`^\\s*${fenceChar}{${fence.length},}\\s*$`);
        if (closeRegex.test(closeLine)) {
          i++;
          break;
        }
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push({
        type: 'code',
        language,
        code: codeLines.join('\n'),
      });
      continue;
    }

    // Heading (# through ######)
    const headingMatch = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      const children = parseMarkdownInline(headingMatch[2]);
      const baseSlug = slugifyHeading(extractInlinePlainText(children));
      const seenCount = usedHeadingIds.get(baseSlug) ?? 0;
      usedHeadingIds.set(baseSlug, seenCount + 1);
      const id = seenCount === 0 ? baseSlug : `${baseSlug}-${seenCount + 1}`;
      blocks.push({
        type: 'heading',
        level,
        id,
        children,
      });
      i++;
      continue;
    }

    // Horizontal rule
    if (isHorizontalRule(line)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Blockquote
    if (/^\s*>/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && (/^\s*>/.test(lines[i]) || (lines[i].trim() !== '' && quoteLines.length > 0 && !/^\s*(?:#|```|~~~|[-*+]\s|\d+[.)]\s)/.test(lines[i])))) {
        if (/^\s*>/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        } else {
          quoteLines.push(lines[i]);
        }
        i++;
      }
      blocks.push({
        type: 'blockquote',
        blocks: nestDepth < 4 ? parseMarkdownBlocks(quoteLines.join('\n'), nestDepth + 1) : [],
      });
      continue;
    }

    // Table (header row + separator row)
    if (i + 1 < lines.length && line.includes('|')) {
      const alignments = parseTableSeparatorRow(lines[i + 1]);
      if (alignments && alignments.length > 0) {
        const headerCells = splitTableRow(line);
        const colCount = Math.max(headerCells.length, alignments.length);
        const headers = Array.from({ length: colCount }, (_, idx) =>
          parseMarkdownInline(headerCells[idx] ?? ''),
        );
        const rows: MarkdownInlineNode[][][] = [];
        i += 2;
        while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
          const rowCells = splitTableRow(lines[i]);
          rows.push(
            Array.from({ length: colCount }, (_, idx) =>
              parseMarkdownInline(rowCells[idx] ?? ''),
            ),
          );
          i++;
        }
        blocks.push({
          type: 'table',
          headers,
          alignments,
          rows,
        });
        continue;
      }
    }

    // Lists
    const firstList = parseListLine(line);
    if (firstList) {
      const ordered = firstList.ordered;
      const start = firstList.startNum;
      const items: Array<{ checked: boolean | null; children: MarkdownInlineNode[]; subBlocks?: MarkdownBlockNode[] }> = [];

      while (i < lines.length) {
        const curr = parseListLine(lines[i]);
        if (!curr || curr.indent < firstList.indent) break;
        if (curr.indent === firstList.indent && curr.ordered !== ordered) break;

        if (curr.indent > firstList.indent && items.length > 0) {
          // Collect nested sub-list lines
          const subLines: string[] = [];
          while (i < lines.length) {
            const sub = parseListLine(lines[i]);
            if (sub && sub.indent > firstList.indent) {
              subLines.push(lines[i].slice(firstList.indent + 2));
              i++;
            } else {
              break;
            }
          }
          if (subLines.length > 0 && nestDepth < 4) {
            items[items.length - 1].subBlocks = parseMarkdownBlocks(subLines.join('\n'), nestDepth + 1);
          }
          continue;
        }

        let itemText = curr.text;
        let checked: boolean | null = null;
        if (!ordered) {
          const taskMatch = /^\[(x|X| )\]\s+(.*)$/.exec(itemText);
          if (taskMatch) {
            checked = taskMatch[1].toLowerCase() === 'x';
            itemText = taskMatch[2];
          }
        }
        i++;

        // Merge wrapped continuation lines of list item
        while (
          i < lines.length &&
          lines[i].trim() !== '' &&
          !parseListLine(lines[i]) &&
          !/^\s*(?:#|```|~~~|>)/.test(lines[i]) &&
          !isHorizontalRule(lines[i])
        ) {
          itemText += ' ' + lines[i].trim();
          i++;
        }

        items.push({
          checked,
          children: parseMarkdownInline(itemText),
        });

        // Skip single blank line if followed by same-type list item
        if (i < lines.length && lines[i].trim() === '' && i + 1 < lines.length) {
          const nextList = parseListLine(lines[i + 1]);
          if (nextList && nextList.ordered === ordered && nextList.indent >= firstList.indent) {
            i++;
          } else {
            break;
          }
        }
      }

      blocks.push({ type: 'list', ordered, start, items });
      continue;
    }

    // Paragraph (stop at next block marker)
    const paraLines: string[] = [line.trimEnd()];
    i++;
    while (i < lines.length) {
      const next = lines[i];
      if (
        !next.trim() ||
        /^\s*(?:```+|~~~+|#{1,6}\s|>)/.test(next) ||
        isHorizontalRule(next) ||
        parseListLine(next) ||
        (i + 1 < lines.length && next.includes('|') && parseTableSeparatorRow(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(next.trim());
      i++;
    }
    blocks.push({
      type: 'paragraph',
      children: parseMarkdownInline(paraLines.join('\n')),
    });
  }

  return blocks;
}
