import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Search,
  X,
} from 'lucide-react';
import {
  collectAllExpandableJsonPaths,
  collectExpandableJsonPaths,
  matchesJsonFilter,
  parseJsonDocument,
  type JsonValue,
} from '../utils/jsonTree.ts';

interface JsonTreeViewProps {
  content: string;
  ariaLabel?: string;
  onSwitchToSource?: () => void;
}

interface JsonNodeRowProps {
  keyName: string | null;
  value: JsonValue;
  path: string;
  depth: number;
  expandedPaths: Set<string>;
  onTogglePath: (path: string) => void;
  filterQuery: string;
  copiedPath: string | null;
  onCopyValue: (path: string, val: JsonValue) => void;
  isLast: boolean;
}

function renderPrimitiveValue(value: string | number | boolean | null): React.ReactNode {
  if (value === null) {
    return <span className="font-semibold text-[var(--danger)]">null</span>;
  }
  if (typeof value === 'boolean') {
    return <span className="font-semibold text-[var(--amber)]">{String(value)}</span>;
  }
  if (typeof value === 'number') {
    return <span className="tabular-nums text-[var(--blue-text)]">{String(value)}</span>;
  }
  return <span className="break-all text-[var(--green)]">"{value}"</span>;
}

const JsonNodeRow: React.FC<JsonNodeRowProps> = ({
  keyName,
  value,
  path,
  depth,
  expandedPaths,
  onTogglePath,
  filterQuery,
  copiedPath,
  onCopyValue,
  isLast,
}) => {
  const isArray = Array.isArray(value);
  const isObject = !isArray && value !== null && typeof value === 'object';
  const isContainer = isArray || isObject;

  if (filterQuery && !matchesJsonFilter(value, keyName, filterQuery)) {
    return null;
  }

  if (!isContainer) {
    return (
      <div
        data-json-path={path}
        style={{ paddingLeft: `${depth * 18 + 20}px` }}
        className="group flex items-start justify-between gap-2 rounded-[6px] py-0.5 pr-2 font-mono text-[12.5px] leading-[1.6] hover:bg-[var(--soft)]"
      >
        <div className="min-w-0 flex-1">
          {keyName !== null && (
            <>
              <span className="text-[var(--ink)] font-medium">"{keyName}"</span>
              <span className="text-[var(--muted)]">: </span>
            </>
          )}
          {renderPrimitiveValue(value as string | number | boolean | null)}
          {!isLast && <span className="text-[var(--muted)]">,</span>}
        </div>
        <button
          type="button"
          onClick={() => onCopyValue(path, value)}
          title={`Copy value for ${path}`}
          aria-label={`Copy value for ${path}`}
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-[var(--line)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-sans font-medium text-[var(--muted)] hover:text-[var(--ink)]"
        >
          {copiedPath === path ? (
            <>
              <Check className="h-2.5 w-2.5 text-[var(--green)]" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-2.5 w-2.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
    );
  }

  const entries: Array<[string, JsonValue]> = isArray
    ? (value as JsonValue[]).map((item, index) => [String(index), item])
    : Object.entries(value as Record<string, JsonValue>);

  const openChar = isArray ? '[' : '{';
  const closeChar = isArray ? ']' : '}';
  const isEmpty = entries.length === 0;
  const forceExpand = filterQuery.trim().length > 0;
  const isExpanded = !isEmpty && (forceExpand || expandedPaths.has(path));

  return (
    <div data-json-path={path} data-expanded={isExpanded ? 'true' : 'false'}>
      <div
        style={{ paddingLeft: `${depth * 18}px` }}
        className="group flex items-center justify-between gap-2 rounded-[6px] py-0.5 pr-2 font-mono text-[12.5px] leading-[1.6] hover:bg-[var(--soft)]"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1">
          {!isEmpty ? (
            <button
              type="button"
              onClick={() => onTogglePath(path)}
              aria-expanded={isExpanded}
              aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${keyName ?? 'root'} (${entries.length})`}
              className="grid h-5 w-5 shrink-0 place-items-center rounded-[5px] text-[var(--muted)] hover:bg-[var(--tint)] hover:text-[var(--ink)]"
            >
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          ) : (
            <span className="inline-block w-5 shrink-0" aria-hidden="true" />
          )}

          <button
            type="button"
            disabled={isEmpty}
            onClick={() => !isEmpty && onTogglePath(path)}
            className="min-w-0 text-left disabled:cursor-default disabled:opacity-100"
          >
            {keyName !== null && !isNaN(Number(keyName)) && path.endsWith(`[${keyName}]`) ? (
              <span className="mr-1.5 text-[11px] tabular-nums text-[var(--muted)]">[{keyName}]</span>
            ) : keyName !== null ? (
              <>
                <span className="font-medium text-[var(--ink)]">"{keyName}"</span>
                <span className="text-[var(--muted)]">: </span>
              </>
            ) : null}
            <span className="text-[var(--secondary)]">{openChar}</span>
            {isEmpty ? (
              <>
                <span className="text-[var(--secondary)]">{closeChar}</span>
                {!isLast && <span className="text-[var(--muted)]">,</span>}
              </>
            ) : !isExpanded ? (
              <>
                <span className="mx-1.5 rounded-[4px] border border-[var(--line)] bg-[var(--soft)] px-1.5 py-0.5 text-[10.5px] tabular-nums text-[var(--muted)]">
                  {entries.length} {isArray ? (entries.length === 1 ? 'item' : 'items') : entries.length === 1 ? 'key' : 'keys'}
                </span>
                <span className="text-[var(--secondary)]">{closeChar}</span>
                {!isLast && <span className="text-[var(--muted)]">,</span>}
              </>
            ) : null}
          </button>
        </div>

        <button
          type="button"
          onClick={() => onCopyValue(path, value)}
          title={`Copy JSON at ${path}`}
          aria-label={`Copy JSON at ${path}`}
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-[var(--line)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-sans font-medium text-[var(--muted)] hover:text-[var(--ink)]"
        >
          {copiedPath === path ? (
            <>
              <Check className="h-2.5 w-2.5 text-[var(--green)]" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-2.5 w-2.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      {isExpanded && (
        <div>
          {entries.map(([childKey, childVal], idx) => {
            const childPath = isArray ? `${path}[${childKey}]` : `${path}.${childKey}`;
            return (
              <JsonNodeRow
                key={childPath}
                keyName={isArray ? `[${childKey}]` : childKey}
                value={childVal}
                path={childPath}
                depth={depth + 1}
                expandedPaths={expandedPaths}
                onTogglePath={onTogglePath}
                filterQuery={filterQuery}
                copiedPath={copiedPath}
                onCopyValue={onCopyValue}
                isLast={idx === entries.length - 1}
              />
            );
          })}
          <div
            style={{ paddingLeft: `${depth * 18 + 20}px` }}
            className="font-mono text-[12.5px] leading-[1.5] text-[var(--secondary)]"
          >
            {closeChar}
            {!isLast && <span className="text-[var(--muted)]">,</span>}
          </div>
        </div>
      )}
    </div>
  );
};

export const JsonTreeView: React.FC<JsonTreeViewProps> = ({
  content,
  ariaLabel = 'Interactive JSON tree view',
  onSwitchToSource,
}) => {
  const parsed = useMemo(() => parseJsonDocument(content), [content]);
  const [filterQuery, setFilterQuery] = useState('');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() =>
    parsed.ok ? collectExpandableJsonPaths(parsed.value, 2) : new Set(['$']),
  );

  useEffect(() => {
    setFilterQuery('');
    if (parsed.ok) {
      setExpandedPaths(collectExpandableJsonPaths(parsed.value, 2));
    }
  }, [content, parsed]);

  const handleTogglePath = (targetPath: string) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(targetPath)) {
        next.delete(targetPath);
      } else {
        next.add(targetPath);
      }
      return next;
    });
  };

  const handleExpandAll = () => {
    if (!parsed.ok) return;
    setExpandedPaths(collectAllExpandableJsonPaths(parsed.value));
  };

  const handleCollapseAll = () => {
    setExpandedPaths(new Set(['$']));
  };

  const handleCopyValue = async (path: string, value: JsonValue) => {
    const formatted =
      typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    try {
      await navigator.clipboard?.writeText(formatted);
      setCopiedPath(path);
      window.setTimeout(() => setCopiedPath((c) => (c === path ? null : c)), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (!parsed.ok) {
    return (
      <div
        data-testid="json-tree-error"
        className="flex min-h-[420px] flex-col items-center justify-center p-8 text-center space-y-3"
      >
        <span className="grid h-10 w-10 place-items-center rounded-[11px] bg-[var(--amber-soft)] text-[var(--amber)]">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="space-y-1 max-w-[440px]">
          <p className="text-sm font-semibold text-[var(--ink)]">
            Could not parse as strict JSON
          </p>
          <p className="font-mono text-xs text-[var(--muted)]">{parsed.error}</p>
        </div>
        {onSwitchToSource && (
          <button
            type="button"
            onClick={onSwitchToSource}
            className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
          >
            View raw source
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="json-tree-view"
      aria-label={ariaLabel}
      className="flex flex-col bg-[var(--surface)]"
    >
      {/* Controls & JSON Summary Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--soft)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums text-[var(--muted)]">
          <span>
            {parsed.stats.rootKind === 'array'
              ? `array · ${parsed.stats.topLevelCount} items`
              : parsed.stats.rootKind === 'object'
                ? `object · ${parsed.stats.topLevelCount} keys`
                : 'primitive'}
          </span>
          <span aria-hidden="true">·</span>
          <span>{parsed.stats.totalNodes} nodes</span>
          <span aria-hidden="true">·</span>
          <span>depth {parsed.stats.maxDepth}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-2.5 h-3 w-3 text-[var(--muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter keys or values…"
              aria-label="Filter JSON keys or values"
              className="h-[30px] w-[170px] rounded-[8px] border border-[var(--line)] bg-[var(--surface)] pl-7 pr-7 text-xs text-[var(--ink)] placeholder:text-[var(--muted)] outline-none focus:border-[var(--blue)]"
            />
            {filterQuery && (
              <button
                type="button"
                onClick={() => setFilterQuery('')}
                aria-label="Clear JSON filter"
                className="absolute right-2 text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleExpandAll}
            data-testid="json-expand-all"
            className="inline-flex h-[30px] items-center gap-1 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--line-strong)] whitespace-nowrap"
          >
            <ChevronsUpDown className="h-3 w-3" aria-hidden="true" />
            <span>Expand all</span>
          </button>

          <button
            type="button"
            onClick={handleCollapseAll}
            data-testid="json-collapse-all"
            className="inline-flex h-[30px] items-center gap-1 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--line-strong)] whitespace-nowrap"
          >
            <ChevronsDownUp className="h-3 w-3" aria-hidden="true" />
            <span>Collapse</span>
          </button>
        </div>
      </div>

      {/* Collapsible Tree Body */}
      <div className="min-h-[380px] max-h-[600px] overflow-auto px-3 py-3.5 sm:px-4">
        <JsonNodeRow
          keyName={null}
          value={parsed.value}
          path="$"
          depth={0}
          expandedPaths={expandedPaths}
          onTogglePath={handleTogglePath}
          filterQuery={filterQuery}
          copiedPath={copiedPath}
          onCopyValue={(path, val) => void handleCopyValue(path, val)}
          isLast={true}
        />
      </div>
    </div>
  );
};
