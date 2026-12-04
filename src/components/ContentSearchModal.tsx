import React, { useEffect, useRef, useState } from 'react';
import { CornerDownLeft, FileCode2, LoaderCircle, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ContentSearchMatch, ContentSearchResponse } from '../shared/contentSearch.ts';

interface ContentSearchModalProps {
  open: boolean;
  shareId: string;
  shareAccessToken?: string;
  onClose: () => void;
  onSelectMatch: (match: ContentSearchMatch) => void;
}

function renderHighlightedSnippet(match: ContentSearchMatch) {
  const { lineText, matchStart, matchEnd } = match;
  if (matchStart < 0 || matchEnd <= matchStart || matchEnd > lineText.length) {
    return <span>{lineText}</span>;
  }
  const before = lineText.slice(0, matchStart);
  const hit = lineText.slice(matchStart, matchEnd);
  const after = lineText.slice(matchEnd);
  return (
    <>
      <span>{before}</span>
      <mark className="rounded-[3px] bg-[var(--lime-highlight)] px-0.5 text-[var(--ink)] font-semibold">
        {hit}
      </mark>
      <span>{after}</span>
    </>
  );
}

export const ContentSearchModal: React.FC<ContentSearchModalProps> = ({
  open,
  shareId,
  shareAccessToken,
  onClose,
  onSelectMatch,
}) => {
  const [query, setQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ContentSearchResponse | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const activeItemRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);
    return () => window.clearTimeout(focusTimer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResult(null);
      setError(null);
      setLoading(false);
      setActiveIndex(0);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: trimmed });
        if (caseSensitive) {
          params.set('caseSensitive', '1');
        }
        const headers: Record<string, string> = {};
        if (shareAccessToken) {
          headers['X-Share-Token'] = shareAccessToken;
        }
        const res = await fetch(
          `/api/shares/${encodeURIComponent(shareId)}/search?${params.toString()}`,
          {
            headers,
            signal: controller.signal,
          },
        );
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(data?.error || `Search failed (${res.status}).`);
        }
        if (!controller.signal.aborted) {
          setResult(data as ContentSearchResponse);
          setActiveIndex(0);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Search failed.');
        setResult(null);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 160);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, caseSensitive, shareId, shareAccessToken]);

  useEffect(() => {
    activeItemRef.current?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const matches = result?.matches ?? [];

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (matches.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((idx) => (idx + 1) % matches.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((idx) => (idx - 1 + matches.length) % matches.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = matches[activeIndex] ?? matches[0];
      if (chosen) {
        onSelectMatch(chosen);
      }
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="content-search-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[8vh] backdrop-blur-[2px]"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            key="content-search-palette"
            role="dialog"
            aria-modal="true"
            aria-label="Search across file contents"
            onKeyDown={handleKeyDown}
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-2xl overflow-hidden rounded-[16px] border border-[var(--line)] bg-[var(--surface)] shadow-[0_18px_48px_rgba(15,23,42,0.22)]"
          >
            {/* Search input row */}
            <div className="flex items-center gap-2.5 border-b border-[var(--line)] px-4 py-3">
              {loading ? (
                <LoaderCircle
                  className="h-4 w-4 shrink-0 animate-spin text-[var(--blue)]"
                  aria-hidden="true"
                />
              ) : (
                <Search className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />
              )}
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search text across all files in this share..."
                aria-label="Search text across all files"
                data-testid="content-search-input"
                className="min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--muted)] outline-none"
              />
              <button
                type="button"
                aria-pressed={caseSensitive}
                onClick={() => setCaseSensitive((prev) => !prev)}
                title="Match case"
                className={`rounded-[7px] border px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  caseSensitive
                    ? 'border-[var(--blue)] bg-[var(--tint)] text-[var(--blue-text)]'
                    : 'border-[var(--line)] bg-[var(--soft)] text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                Aa
              </button>
              <button
                type="button"
                aria-label="Close content search"
                onClick={onClose}
                className="rounded-[8px] p-1 text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Results body */}
            <div
              data-testid="content-search-results"
              className="max-h-[56vh] overflow-y-auto divide-y divide-[var(--line)]"
            >
              {error ? (
                <div role="alert" className="px-5 py-6 text-xs text-[var(--danger)]">
                  {error}
                </div>
              ) : !query.trim() ? (
                <div className="px-5 py-8 text-center text-xs text-[var(--muted)] space-y-1.5">
                  <p className="font-medium text-[var(--ink)]">Cross-file code &amp; text search</p>
                  <p>
                    Search functions, symbols, strings, or config keys across all readable files and
                    jump straight to the matching line.
                  </p>
                </div>
              ) : loading && matches.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-[var(--muted)]">
                  Searching archive files...
                </div>
              ) : matches.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-[var(--muted)]">
                  No matches found for{' '}
                  <code className="font-mono font-semibold text-[var(--ink)]">
                    &ldquo;{query.trim()}&rdquo;
                  </code>
                  {result ? ` across ${result.searchedFileCount} text file(s).` : '.'}
                </div>
              ) : (
                matches.map((match, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={`${match.fileId}:${match.lineNumber}:${idx}`}
                      ref={isActive ? activeItemRef : undefined}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => onSelectMatch(match)}
                      data-testid="content-search-match"
                      className={`flex w-full flex-col gap-1 px-4 py-2.5 text-left transition-colors ${
                        isActive
                          ? 'bg-[var(--tint)]'
                          : 'hover:bg-[color-mix(in_srgb,var(--soft)_85%,transparent)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex min-w-0 items-center gap-1.5 font-mono font-semibold text-[var(--ink)]">
                          <FileCode2
                            className="h-3.5 w-3.5 shrink-0 text-[var(--blue-text)]"
                            aria-hidden="true"
                          />
                          <span className="truncate">{match.relativePath}</span>
                        </span>
                        <span className="shrink-0 rounded-[5px] border border-[var(--line)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[var(--muted)]">
                          L{match.lineNumber}
                        </span>
                      </div>
                      <div className="truncate pl-5 font-mono text-[11.5px] leading-relaxed text-[var(--secondary)]">
                        {renderHighlightedSnippet(match)}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] bg-[var(--soft)] px-4 py-2 text-[11px] text-[var(--muted)]">
              <span className="font-mono tabular-nums">
                {result
                  ? `${result.totalMatches} match${result.totalMatches === 1 ? '' : 'es'} across ${result.searchedFileCount} file${result.searchedFileCount === 1 ? '' : 's'}${result.truncated ? ' (showing top 120)' : ''}`
                  : 'Searches UTF-8 text files'}
              </span>
              <span className="hidden sm:inline-flex items-center gap-2 font-mono text-[10px]">
                <span>↑↓ select</span>
                <span>·</span>
                <span className="inline-flex items-center gap-0.5">
                  <CornerDownLeft className="h-3 w-3" aria-hidden="true" /> jump to line
                </span>
                <span>·</span>
                <span>Esc close</span>
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
