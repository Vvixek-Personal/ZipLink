import type { ShareFileEntry } from './types.ts';

export interface ContentSearchMatch {
  fileId: string;
  relativePath: string;
  lineNumber: number;
  lineText: string;
  matchStart: number;
  matchEnd: number;
}

export interface ContentSearchResponse {
  query: string;
  matches: ContentSearchMatch[];
  totalMatches: number;
  truncated: boolean;
  searchedFileCount: number;
}

const MAX_SNIPPET_CHARS = 180;

export function clipLineMatchSnippet(
  rawLine: string,
  matchIndex: number,
  matchLength: number,
  maxChars: number = MAX_SNIPPET_CHARS,
): { lineText: string; matchStart: number; matchEnd: number } {
  const clean = rawLine.replace(/\r$/, '');
  if (clean.length <= maxChars) {
    return {
      lineText: clean,
      matchStart: Math.max(0, matchIndex),
      matchEnd: Math.min(clean.length, Math.max(0, matchIndex) + matchLength),
    };
  }

  const contextPad = Math.max(24, Math.floor((maxChars - matchLength) / 2));
  let start = Math.max(0, matchIndex - contextPad);
  let end = Math.min(clean.length, start + maxChars);
  if (end - start < maxChars && start > 0) {
    start = Math.max(0, end - maxChars);
  }

  const hasLeadingEllipsis = start > 0;
  const hasTrailingEllipsis = end < clean.length;
  const prefix = hasLeadingEllipsis ? '…' : '';
  const suffix = hasTrailingEllipsis ? '…' : '';
  const snippet = `${prefix}${clean.slice(start, end)}${suffix}`;

  const shiftedStart = Math.max(0, matchIndex - start + prefix.length);
  const shiftedEnd = Math.min(
    snippet.length - suffix.length,
    shiftedStart + matchLength,
  );

  return {
    lineText: snippet,
    matchStart: shiftedStart,
    matchEnd: Math.max(shiftedStart, shiftedEnd),
  };
}

export function searchLinesInText(params: {
  file: Pick<ShareFileEntry, 'id' | 'relativePath'>;
  content: string;
  query: string;
  caseSensitive?: boolean;
  maxMatchesPerFile?: number;
}): ContentSearchMatch[] {
  const {
    file,
    content,
    query,
    caseSensitive = false,
    maxMatchesPerFile = 15,
  } = params;

  const trimmedQuery = query.trim();
  if (!trimmedQuery || maxMatchesPerFile <= 0) return [];

  const needle = caseSensitive ? trimmedQuery : trimmedQuery.toLowerCase();
  const lines = content.split(/\r?\n/);
  const matches: ContentSearchMatch[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const haystack = caseSensitive ? rawLine : rawLine.toLowerCase();
    const matchIndex = haystack.indexOf(needle);
    if (matchIndex === -1) continue;

    const clipped = clipLineMatchSnippet(rawLine, matchIndex, trimmedQuery.length);
    matches.push({
      fileId: file.id,
      relativePath: file.relativePath,
      lineNumber: i + 1,
      lineText: clipped.lineText,
      matchStart: clipped.matchStart,
      matchEnd: clipped.matchEnd,
    });

    if (matches.length >= maxMatchesPerFile) {
      break;
    }
  }

  return matches;
}

export function searchShareTextEntries(params: {
  entries: Array<{ file: ShareFileEntry; content: string | null }>;
  query: string;
  caseSensitive?: boolean;
  maxMatchesPerFile?: number;
  maxTotalMatches?: number;
}): ContentSearchResponse {
  const {
    entries,
    query,
    caseSensitive = false,
    maxMatchesPerFile = 15,
    maxTotalMatches = 100,
  } = params;

  const trimmed = query.trim();
  if (!trimmed) {
    return {
      query: '',
      matches: [],
      totalMatches: 0,
      truncated: false,
      searchedFileCount: 0,
    };
  }

  const matches: ContentSearchMatch[] = [];
  let truncated = false;
  let searchedFileCount = 0;

  const sorted = [...entries].sort((a, b) =>
    a.file.relativePath.localeCompare(b.file.relativePath, 'en'),
  );

  for (const entry of sorted) {
    if (!entry.file.isText || entry.content === null) continue;
    searchedFileCount++;

    const fileMatches = searchLinesInText({
      file: entry.file,
      content: entry.content,
      query: trimmed,
      caseSensitive,
      maxMatchesPerFile,
    });

    for (const m of fileMatches) {
      if (matches.length >= maxTotalMatches) {
        truncated = true;
        break;
      }
      matches.push(m);
    }

    if (truncated) break;
  }

  return {
    query: trimmed,
    matches,
    totalMatches: matches.length,
    truncated,
    searchedFileCount,
  };
}
