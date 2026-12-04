export type TableAlignment = 'left' | 'center' | 'right' | null;

export type MarkdownInlineNode =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'strong'; children: MarkdownInlineNode[] }
  | { type: 'em'; children: MarkdownInlineNode[] }
  | { type: 'del'; children: MarkdownInlineNode[] }
  | { type: 'br' }
  | {
      type: 'link';
      href: string;
      title?: string;
      children: MarkdownInlineNode[];
    }
  | {
      type: 'image';
      src: string;
      alt: string;
      title?: string;
    };

export interface MarkdownListItem {
  checked: boolean | null;
  children: MarkdownInlineNode[];
  sublists: MarkdownBlockNode[];
}

export type MarkdownBlockNode =
  | {
      type: 'frontmatter';
      entries: Array<{ key: string; value: string }>;
      raw: string;
    }
  | {
      type: 'heading';
      level: 1 | 2 | 3 | 4 | 5 | 6;
      id: string;
      children: MarkdownInlineNode[];
    }
  | {
      type: 'paragraph';
      children: MarkdownInlineNode[];
    }
  | {
      type: 'code';
      language: string;
      code: string;
    }
  | {
      type: 'blockquote';
      blocks: MarkdownBlockNode[];
    }
  | {
      type: 'hr';
    }
  | {
      type: 'list';
      ordered: boolean;
      start: number;
      items: MarkdownListItem[];
    }
  | {
      type: 'table';
      headers: MarkdownInlineNode[][];
      alignments: TableAlignment[];
      rows: MarkdownInlineNode[][][];
    };

const SAFE_EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/**
 * Validates and classifies a Markdown link or image URL.
 * Rejects dangerous protocols such as javascript:, data:, vbscript:, file:, blob:.
 */
export function classifyMarkdownHref(
  rawHref: string,
):
  | { kind: 'external'; href: string }
  | { kind: 'anchor'; href: string }
  | { kind: 'relative'; path: string; anchor: string }
  | { kind: 'unsafe' } {
  const cleaned = rawHref.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) {
    return { kind: 'unsafe' };
  }

  if (cleaned.startsWith('#')) {
    return { kind: 'anchor', href: cleaned };
  }

  if (cleaned.startsWith('//')) {
    return { kind: 'unsafe' };
  }

  const schemeMatch = cleaned.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) {
    const protocol = `${schemeMatch[1].toLowerCase()}:`;
    if (!SAFE_EXTERNAL_PROTOCOLS.has(protocol)) {
      return { kind: 'unsafe' };
    }
    try {
      const parsed = new URL(cleaned);
      if (!SAFE_EXTERNAL_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
        return { kind: 'unsafe' };
      }
      return { kind: 'external', href: parsed.toString() };
    } catch {
      return { kind: 'unsafe' };
    }
  }

  const hashIdx = cleaned.indexOf('#');
  const rawPathPart = hashIdx >= 0 ? cleaned.slice(0, hashIdx) : cleaned;
  const anchor = hashIdx >= 0 ? cleaned.slice(hashIdx) : '';
  const queryIdx = rawPathPart.indexOf('?');
  const pathOnly = queryIdx >= 0 ? rawPathPart.slice(0, queryIdx) : rawPathPart;

  let decoded = pathOnly;
  try {
    decoded = decodeURIComponent(pathOnly);
  } catch {
    // Keep original if percent encoding is malformed
  }

  if (!decoded) {
    return anchor ? { kind: 'anchor', href: anchor } : { kind: 'unsafe' };
  }

  return { kind: 'relative', path: decoded, anchor };
}

/**
 * Resolves a relative Markdown path against the directory of `baseFilePath`
 * inside a ZipLink share, rejecting traversal above root.
 */
export function resolveShareRelativePath(
  baseFilePath: string,
  targetRelativePath: string,
): string | null {
  const normalizedTarget = targetRelativePath.replace(/\\/g, '/').trim();
  if (!normalizedTarget || normalizedTarget.includes('\0')) return null;

  const isRootRelative = normalizedTarget.startsWith('/');
  const baseParts = isRootRelative
    ? []
    : baseFilePath.replace(/\\/g, '/').split('/').slice(0, -1).filter(Boolean);

  const rawSegments = (isRootRelative ? normalizedTarget.slice(1) : normalizedTarget).split('/');
  const stack = [...baseParts];

  for (const seg of rawSegments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (stack.length === 0) {
        return null;
      }
      stack.pop();
      continue;
    }
    stack.push(seg);
  }

  return stack.length > 0 ? stack.join('/') : null;
}

export function slugifyHeading(raw: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[`*_~[\]()!<>]/g, '')
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return slug || 'section';
}

function extractPlainTextFromInlines(nodes: MarkdownInlineNode[]): string {
  return nodes
    .map((n) => {
      switch (n.type) {
        case 'text':
        case 'code':
          return n.value;
        case 'image':
          return n.alt;
        case 'br':
          return ' ';
        case 'strong':
        case 'em':
        case 'del':
        case 'link':
          return extractPlainTextFromInlines(n.children);
      }
    })
    .join('');
}

function parseLinkDestinationAndTitle(
  src: string,
  startIdx: number,
): { href: string; title?: string; nextIndex: number } | null {
  // src[startIdx] must be '('
  if (src[startIdx] !== '(') return null;
  let i = startIdx + 1;
  while (i < src.length && (src[i] === ' ' || src[i] === '\t')) i++;
  if (i >= src.length) return null;

  let href = '';
  if (src[i] === '<') {
    i++;
    while (i < src.length && src[i] !== '>' && src[i] !== '\n') {
      if (src[i] === '\\' && i + 1 < src.length) {
        href += src[i + 1];
        i += 2;
      } else {
        href += src[i];
        i++;
      }
    }
    if (src[i] !== '>') return null;
    i++;
  } else {
    let parenDepth = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch === ' ' || ch === '\t' || ch === '\n') break;
      if (ch === '\\' && i + 1 < src.length) {
        href += src[i + 1];
        i += 2;
        continue;
      }
      if (ch === '(') {
        parenDepth++;
        href += ch;
        i++;
        continue;
      }
      if (ch === ')') {
        if (parenDepth === 0) break;
        parenDepth--;
        href += ch;
        i++;
        continue;
      }
      href += ch;
      i++;
    }
  }

  while (i < src.length && (src[i] === ' ' || src[i] === '\t')) i++;

  let title: string | undefined;
  if (i < src.length && (src[i] === '"' || src[i] === "'")) {
    const quote = src[i];
    i++;
    let acc = '';
    while (i < src.length && src[i] !== quote && src[i] !== '\n') {
      if (src[i] === '\\' && i + 1 < src.length) {
        acc += src[i + 1];
        i += 2;
      } else {
        acc += src[i];
        i++;
      }
    }
    if (src[i] !== quote) return null;
    title = acc;
    i++;
    while (i < src.length && (src[i] === ' ' || src[i] === '\t')) i++;
  }

  if (src[i] !== ')') return null;
  return { href, title, nextIndex: i + 1 };
}

function findMatchingBracket(src: string, openIdx: number): number {
  if (src[openIdx] !== '[') return -1;
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '`') {
      let ticks = 1;
      while (i + ticks < src.length && src[i + ticks] === '`') ticks++;
      const closeFence = '`'.repeat(ticks);
      const endCode = src.indexOf(closeFence, i + ticks);
      if (endCode !== -1) {
        i = endCode + ticks - 1;
        continue;
      }
    }
    if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && /[\p{L}\p{N}]/u.test(ch));
}

export function parseMarkdownInline(input: string): MarkdownInlineNode[] {
  const nodes: MarkdownInlineNode[] = [];
  let textBuf = '';

  const flushText = () => {
    if (textBuf.length > 0) {
      nodes.push({ type: 'text', value: textBuf });
      textBuf = '';
    }
  };

  let i = 0;
  while (i < input.length) {
    const ch = input[i];

    // Hard line break: two spaces before newline or backslash before newline
    if (ch === '\\' && input[i + 1] === '\n') {
      flushText();
      nodes.push({ type: 'br' });
      i += 2;
      continue;
    }
    if (ch === '\n') {
      if (textBuf.endsWith('  ')) {
        textBuf = textBuf.replace(/ +$/, '');
        flushText();
        nodes.push({ type: 'br' });
      } else {
        textBuf += '\n';
      }
      i++;
      continue;
    }

    // Backslash escape
    if (ch === '\\' && i + 1 < input.length && /[\\`*_{}[\]()#+\-.!|~<>]/.test(input[i + 1])) {
      textBuf += input[i + 1];
      i += 2;
      continue;
    }

    // Inline code span: `...` or ``...``
    if (ch === '`') {
      let tickLen = 1;
      while (i + tickLen < input.length && input[i + tickLen] === '`') {
        tickLen++;
      }
      const fence = '`'.repeat(tickLen);
      let searchPos = i + tickLen;
      let foundEnd = -1;
      while (searchPos < input.length) {
        const idx = input.indexOf(fence, searchPos);
        if (idx === -1) break;
        // Must match exact tick count
        const afterSame = input[idx + tickLen] === '`';
        const beforeSame = idx > 0 && input[idx - 1] === '`';
        if (!afterSame && !beforeSame) {
          foundEnd = idx;
          break;
        }
        searchPos = idx + 1;
      }
      if (foundEnd !== -1) {
        flushText();
        let rawCode = input.slice(i + tickLen, foundEnd).replace(/\n/g, ' ');
        if (
          rawCode.length >= 2 &&
          rawCode.startsWith(' ') &&
          rawCode.endsWith(' ') &&
          rawCode.trim().length > 0
        ) {
          rawCode = rawCode.slice(1, -1);
        }
        nodes.push({ type: 'code', value: rawCode });
        i = foundEnd + tickLen;
        continue;
      }
      textBuf += fence;
      i += tickLen;
      continue;
    }

    // Image: ![alt](src "title")
    if (ch === '!' && input[i + 1] === '[') {
      const closeBracket = findMatchingBracket(input, i + 1);
      if (closeBracket !== -1 && input[closeBracket + 1] === '(') {
        const dest = parseLinkDestinationAndTitle(input, closeBracket + 1);
        if (dest) {
          flushText();
          const altRaw = input.slice(i + 2, closeBracket);
          const altPlain = extractPlainTextFromInlines(parseMarkdownInline(altRaw));
          nodes.push({
            type: 'image',
            alt: altPlain,
            src: dest.href,
            title: dest.title,
          });
          i = dest.nextIndex;
          continue;
        }
      }
    }

    // Link: [label](href "title")
    if (ch === '[') {
      const closeBracket = findMatchingBracket(input, i);
      if (closeBracket !== -1 && input[closeBracket + 1] === '(') {
        const dest = parseLinkDestinationAndTitle(input, closeBracket + 1);
        if (dest) {
          flushText();
          const labelSrc = input.slice(i + 1, closeBracket);
          nodes.push({
            type: 'link',
            href: dest.href,
            title: dest.title,
            children: parseMarkdownInline(labelSrc),
          });
          i = dest.nextIndex;
          continue;
        }
      }
    }

    // Angle-bracket autolink: <https://...> or <mailto:...>
    if (ch === '<') {
      const autoMatch = input.slice(i).match(/^<((?:https?:\/\/|mailto:)[^>\s]+)>/i);
      if (autoMatch) {
        flushText();
        const url = autoMatch[1];
        const display = url.replace(/^mailto:/i, '');
        nodes.push({
          type: 'link',
          href: url,
          children: [{ type: 'text', value: display }],
        });
        i += autoMatch[0].length;
        continue;
      }
    }

    // Strikethrough: ~~text~~
    if (ch === '~' && input[i + 1] === '~' && input[i + 2] !== '~') {
      const endIdx = input.indexOf('~~', i + 2);
      if (endIdx > i + 2) {
        flushText();
        nodes.push({
          type: 'del',
          children: parseMarkdownInline(input.slice(i + 2, endIdx)),
        });
        i = endIdx + 2;
        continue;
      }
    }

    // Bold+Italic / Bold / Italic with * or _
    if (ch === '*' || ch === '_') {
      const prevChar = i > 0 ? input[i - 1] : undefined;
      let runLen = 1;
      while (i + runLen < input.length && input[i + runLen] === ch) {
        runLen++;
      }

      // Avoid snake_case false emphasis for '_' inside words
      const blockedIntraword = ch === '_' && isWordChar(prevChar);
      if (!blockedIntraword && input[i + runLen] && !/\s/.test(input[i + runLen])) {
        if (runLen >= 3) {
          const marker = ch.repeat(3);
          const closeIdx = findClosingEmphasis(input, i + 3, marker, ch === '_');
          if (closeIdx !== -1) {
            flushText();
            nodes.push({
              type: 'strong',
              children: [
                {
                  type: 'em',
                  children: parseMarkdownInline(input.slice(i + 3, closeIdx)),
                },
              ],
            });
            i = closeIdx + 3;
            continue;
          }
        }
        if (runLen >= 2) {
          const marker = ch.repeat(2);
          const closeIdx = findClosingEmphasis(input, i + 2, marker, ch === '_');
          if (closeIdx !== -1) {
            flushText();
            nodes.push({
              type: 'strong',
              children: parseMarkdownInline(input.slice(i + 2, closeIdx)),
            });
            i = closeIdx + 2;
            continue;
          }
        }
        if (runLen === 1) {
          const closeIdx = findClosingEmphasis(input, i + 1, ch, ch === '_');
          if (closeIdx !== -1) {
            flushText();
            nodes.push({
              type: 'em',
              children: parseMarkdownInline(input.slice(i + 1, closeIdx)),
            });
            i = closeIdx + 1;
            continue;
          }
        }
      }
    }

    // Bare URL autolink: https://... or http://...
    if (
      (ch === 'h' || ch === 'H') &&
      (i === 0 || /[\s([{:>]/.test(input[i - 1])) &&
      /^https?:\/\/[^\s<]+/i.test(input.slice(i))
    ) {
      const rawMatch = input.slice(i).match(/^https?:\/\/[^\s<]+/i);
      if (rawMatch) {
        let url = rawMatch[0];
        // Trim trailing sentence punctuation while keeping balanced parens
        while (/[.,;:!?]$/.test(url)) {
          url = url.slice(0, -1);
        }
        while (url.endsWith(')')) {
          const opens = (url.match(/\(/g) ?? []).length;
          const closes = (url.match(/\)/g) ?? []).length;
          if (closes > opens) {
            url = url.slice(0, -1);
          } else {
            break;
          }
        }
        if (url.length > 8) {
          flushText();
          nodes.push({
            type: 'link',
            href: url,
            children: [{ type: 'text', value: url }],
          });
          i += url.length;
          continue;
        }
      }
    }

    textBuf += ch;
    i++;
  }

  flushText();
  return nodes;
}

function findClosingEmphasis(
  src: string,
  fromIdx: number,
  marker: string,
  requireWordBoundaryAfter: boolean,
): number {
  let pos = fromIdx;
  while (pos <= src.length - marker.length) {
    const ch = src[pos];
    if (ch === '\\') {
      pos += 2;
      continue;
    }
    if (ch === '`') {
      let ticks = 1;
      while (pos + ticks < src.length && src[pos + ticks] === '`') ticks++;
      const fence = '`'.repeat(ticks);
      const closeCode = src.indexOf(fence, pos + ticks);
      if (closeCode !== -1) {
        pos = closeCode + ticks;
        continue;
      }
    }
    if (src.startsWith(marker, pos) && !/\s/.test(src[pos - 1] ?? ' ')) {
      const afterChar = src[pos + marker.length];
      if (!requireWordBoundaryAfter || !isWordChar(afterChar)) {
        // If single marker, avoid matching inside double marker unless at end of double
        if (marker.length === 1 && afterChar === marker) {
          pos += 2;
          continue;
        }
        return pos;
      }
    }
    pos++;
  }
  return -1;
}

function isHorizontalRule(line: string): boolean {
  return /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line);
}

function isTableDelimiterRow(line: string): TableAlignment[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return null;
  if (!/^\|?(?:\s*:?-{1,}:?\s*\|)+\s*:?-{1,}:?\s*\|?$/.test(trimmed) && !/^\|\s*:?-{1,}:?\s*\|$/.test(trimmed)) {
    return null;
  }
  const cells = splitTableRow(trimmed);
  if (cells.length === 0) return null;
  const alignments: TableAlignment[] = [];
  for (const raw of cells) {
    const c = raw.trim();
    if (!/^:?-{1,}:?$/.test(c)) return null;
    const left = c.startsWith(':');
    const right = c.endsWith(':');
    if (left && right) alignments.push('center');
    else if (right) alignments.push('right');
    else if (left) alignments.push('left');
    else alignments.push(null);
  }
  return alignments;
}

function splitTableRow(line: string): string[] {
  let work = line.trim();
  if (work.startsWith('|')) work = work.slice(1);
  if (work.endsWith('|') && !work.endsWith('\\|')) work = work.slice(0, -1);

  const cells: string[] = [];
  let cur = '';
  let inCode = false;
  let codeFenceLen = 0;

  for (let i = 0; i < work.length; i++) {
    const ch = work[i];
    if (ch === '\\' && i + 1 < work.length) {
      if (work[i + 1] === '|') {
        cur += '|';
      } else {
        cur += ch + work[i + 1];
      }
      i++;
      continue;
    }
    if (ch === '`') {
      let ticks = 1;
      while (i + ticks < work.length && work[i + ticks] === '`') ticks++;
      if (!inCode) {
        inCode = true;
        codeFenceLen = ticks;
      } else if (ticks === codeFenceLen) {
        inCode = false;
        codeFenceLen = 0;
      }
      cur += '`'.repeat(ticks);
      i += ticks - 1;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

const LIST_ITEM_RE = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;

function measureIndent(ws: string): number {
  let cols = 0;
  for (const ch of ws) {
    cols += ch === '\t' ? 2 : 1;
  }
  return cols;
}

function parseListBlock(
  lines: string[],
  startLine: number,
  slugCounts: Map<string, number>,
): { node: MarkdownBlockNode; nextLine: number } {
  const firstMatch = lines[startLine].match(LIST_ITEM_RE)!;
  const baseIndent = measureIndent(firstMatch[1]);
  const firstMarker = firstMatch[2];
  const ordered = /^\d/.test(firstMarker);
  const startNum = ordered ? Number.parseInt(firstMarker, 10) || 1 : 1;

  const items: MarkdownListItem[] = [];
  let idx = startLine;

  while (idx < lines.length) {
    const line = lines[idx];
    if (line.trim() === '') {
      // Peek ahead to see if another list item at same/deeper indent follows
      let nextNonEmpty = idx + 1;
      while (nextNonEmpty < lines.length && lines[nextNonEmpty].trim() === '') {
        nextNonEmpty++;
      }
      if (nextNonEmpty >= lines.length) break;
      const peekMatch = lines[nextNonEmpty].match(LIST_ITEM_RE);
      if (!peekMatch || measureIndent(peekMatch[1]) < baseIndent) {
        break;
      }
      idx = nextNonEmpty;
      continue;
    }

    if (isHorizontalRule(line) || /^ {0,3}(`{3,}|~{3,})/.test(line) || /^ {0,3}#{1,6}(?:[ \t]|$)/.test(line)) {
      break;
    }

    const m = line.match(LIST_ITEM_RE);
    if (!m) break;
    const indent = measureIndent(m[1]);
    if (indent < baseIndent) break;

    const itemOrdered = /^\d/.test(m[2]);
    if (indent === baseIndent && itemOrdered !== ordered && items.length > 0) {
      break;
    }

    let firstLineContent = m[3];
    let checked: boolean | null = null;
    const taskMatch = firstLineContent.match(/^\[([ xX])\](?:[ \t]+(.*))?$/);
    if (taskMatch) {
      checked = taskMatch[1].toLowerCase() === 'x';
      firstLineContent = taskMatch[2] ?? '';
    }

    const textLines: string[] = [firstLineContent];
    const nestedLines: string[] = [];
    idx++;

    while (idx < lines.length) {
      const subLine = lines[idx];
      if (subLine.trim() === '') {
        // Check if next non-empty line is nested inside this item
        let peek = idx + 1;
        while (peek < lines.length && lines[peek].trim() === '') peek++;
        if (peek < lines.length) {
          const nextIndent = measureIndent((lines[peek].match(/^[ \t]*/) ?? [''])[0]);
          if (nextIndent > baseIndent) {
            nestedLines.push('');
            idx++;
            continue;
          }
        }
        break;
      }

      const subListMatch = subLine.match(LIST_ITEM_RE);
      if (subListMatch) {
        const subIndent = measureIndent(subListMatch[1]);
        if (subIndent <= baseIndent) {
          break;
        }
        nestedLines.push(subLine);
        idx++;
        continue;
      }

      const leadingCols = measureIndent((subLine.match(/^[ \t]*/) ?? [''])[0]);
      if (nestedLines.length > 0 && leadingCols > baseIndent) {
        nestedLines.push(subLine);
        idx++;
        continue;
      }
      if (leadingCols > baseIndent) {
        textLines.push(subLine.trim());
        idx++;
        continue;
      }
      break;
    }

    const sublists =
      nestedLines.length > 0 ? parseMarkdownBlocksFromLines(nestedLines, slugCounts) : [];

    items.push({
      checked,
      children: parseMarkdownInline(textLines.join('\n').trim()),
      sublists,
    });
  }

  return {
    node: {
      type: 'list',
      ordered,
      start: startNum,
      items,
    },
    nextLine: idx,
  };
}

function allocateHeadingId(rawText: string, slugCounts: Map<string, number>): string {
  const base = slugifyHeading(rawText);
  const seen = slugCounts.get(base) ?? 0;
  slugCounts.set(base, seen + 1);
  return seen === 0 ? base : `${base}-${seen + 1}`;
}

function parseMarkdownBlocksFromLines(
  lines: string[],
  slugCounts: Map<string, number>,
): MarkdownBlockNode[] {
  const blocks: MarkdownBlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === '') {
      i++;
      continue;
    }

    // 1. Fenced code block (``` or ~~~, 3 or more chars)
    const fenceMatch = line.match(/^ {0,3}(`{3,}|~{3,})([^\n]*)$/);
    if (fenceMatch) {
      const fenceChars = fenceMatch[1];
      const fenceChar = fenceChars[0];
      const fenceLen = fenceChars.length;
      const info = fenceMatch[2].trim().split(/\s+/)[0] ?? '';
      const closeRe = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !closeRe.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        i++; // consume closing fence
      }
      blocks.push({
        type: 'code',
        language: info.toLowerCase(),
        code: codeLines.join('\n'),
      });
      continue;
    }

    // 2. ATX Heading (# to ######)
    const atxMatch = line.match(/^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+[ \t]*)?$/);
    if (atxMatch) {
      const level = atxMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      const rawText = (atxMatch[2] ?? '').trim();
      const children = parseMarkdownInline(rawText);
      const plain = extractPlainTextFromInlines(children);
      blocks.push({
        type: 'heading',
        level,
        id: allocateHeadingId(plain, slugCounts),
        children,
      });
      i++;
      continue;
    }

    // 3. Horizontal rule
    if (isHorizontalRule(line)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // 4. Blockquote (> ...)
    if (/^ {0,3}>/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && (/^ {0,3}>/.test(lines[i]) || (lines[i].trim() !== '' && quoteLines.length > 0 && !isHorizontalRule(lines[i]) && !/^ {0,3}(`{3,}|~{3,}|#{1,6}[ \t])/.test(lines[i]) && /^ {0,3}>/.test(lines[i])))) {
        quoteLines.push(lines[i].replace(/^ {0,3}> ?/, ''));
        i++;
      }
      blocks.push({
        type: 'blockquote',
        blocks: parseMarkdownBlocksFromLines(quoteLines, slugCounts),
      });
      continue;
    }

    // 5. GFM Table
    if (line.includes('|') && i + 1 < lines.length) {
      const alignments = isTableDelimiterRow(lines[i + 1]);
      if (alignments) {
        const headerCells = splitTableRow(line);
        const colCount = Math.max(headerCells.length, alignments.length);
        const normalizedAligns: TableAlignment[] = Array.from(
          { length: colCount },
          (_, idx) => alignments[idx] ?? null,
        );
        const headers = Array.from({ length: colCount }, (_, idx) =>
          parseMarkdownInline(headerCells[idx] ?? ''),
        );
        i += 2;
        const rows: MarkdownInlineNode[][][] = [];
        while (
          i < lines.length &&
          lines[i].trim() !== '' &&
          lines[i].includes('|') &&
          !/^ {0,3}(`{3,}|~{3,}|#{1,6}[ \t]|>)/.test(lines[i]) &&
          !isHorizontalRule(lines[i])
        ) {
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
          alignments: normalizedAligns,
          rows,
        });
        continue;
      }
    }

    // 6. List
    if (LIST_ITEM_RE.test(line)) {
      const { node, nextLine } = parseListBlock(lines, i, slugCounts);
      blocks.push(node);
      i = Math.max(i + 1, nextLine);
      continue;
    }

    // 7. Paragraph (or Setext Heading if underlined with === or ---)
    const paraLines: string[] = [line];
    i++;
    let setextLevel: 1 | 2 | null = null;

    while (i < lines.length) {
      const next = lines[i];
      if (next.trim() === '') break;

      // Setext underline check (=== or ---)
      const setextMatch = next.match(/^ {0,3}(=+|-+)[ \t]*$/);
      if (setextMatch && paraLines.length > 0) {
        setextLevel = setextMatch[1][0] === '=' ? 1 : 2;
        i++;
        break;
      }

      if (
        /^ {0,3}(`{3,}|~{3,})/.test(next) ||
        /^ {0,3}#{1,6}(?:[ \t]|$)/.test(next) ||
        /^ {0,3}>/.test(next) ||
        isHorizontalRule(next) ||
        LIST_ITEM_RE.test(next) ||
        (next.includes('|') && i + 1 < lines.length && isTableDelimiterRow(lines[i + 1]) !== null)
      ) {
        break;
      }

      paraLines.push(next);
      i++;
    }

    const joined = paraLines.join('\n').trim();
    if (setextLevel !== null) {
      const children = parseMarkdownInline(joined);
      const plain = extractPlainTextFromInlines(children);
      blocks.push({
        type: 'heading',
        level: setextLevel,
        id: allocateHeadingId(plain, slugCounts),
        children,
      });
    } else if (joined.length > 0) {
      blocks.push({
        type: 'paragraph',
        children: parseMarkdownInline(joined),
      });
    }
  }

  return blocks;
}

export function parseMarkdown(markdownText: string): MarkdownBlockNode[] {
  const normalized = markdownText.replace(/\r\n?/g, '\n');
  if (!normalized.trim()) return [];

  const lines = normalized.split('\n');
  const slugCounts = new Map<string, number>();
  const blocks: MarkdownBlockNode[] = [];
  let startIdx = 0;

  // Optional YAML frontmatter at top of file (---\nkey: val\n---)
  if (lines[0]?.trim() === '---') {
    let closeIdx = -1;
    for (let j = 1; j < Math.min(lines.length, 60); j++) {
      if (lines[j].trim() === '---' || lines[j].trim() === '...') {
        closeIdx = j;
        break;
      }
    }
    if (closeIdx > 1) {
      const fmLines = lines.slice(1, closeIdx);
      const entries: Array<{ key: string; value: string }> = [];
      let looksLikeYaml = false;
      for (const fl of fmLines) {
        const kv = fl.match(/^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/);
        if (kv) {
          looksLikeYaml = true;
          entries.push({
            key: kv[1],
            value: kv[2].replace(/^['"]|['"]$/g, '').trim(),
          });
        }
      }
      if (looksLikeYaml) {
        blocks.push({
          type: 'frontmatter',
          entries,
          raw: fmLines.join('\n'),
        });
        startIdx = closeIdx + 1;
      }
    }
  }

  blocks.push(...parseMarkdownBlocksFromLines(lines.slice(startIdx), slugCounts));
  return blocks;
}
