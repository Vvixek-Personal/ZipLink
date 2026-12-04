import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Code2,
  Copy,
  Search,
  X,
} from 'lucide-react';
import {
  appendJsonPath,
  collectAllExpandablePaths,
  collectDefaultExpandedPaths,
  findJsonSearchMatches,
  getJsonContainerSize,
  isJsonContainer,
  parseJsonForTree,
  type JsonValue,
} from '../shared/jsonTree.ts';

interface JsonTreeViewProps {
  content: string;
  onSwitchToSource?: () => void;
  ariaLabel?: string;
}

async function copyClip(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function summarizeCollapsed(val: JsonValue): string {
  if (Array.isArray(val)) {
    if (val.length === 0) return '0 items';
    return `${val.length} ${val.length === 1 ? 'item' : 'items'}`;
  }
  if (val !== null && typeof val === 'object') {
    const keys = Object.keys(val);
    if (keys.length === 0) return '0 keys';
    const preview = keys
      .slice(0, 3)
      .map((k) => JSON.stringify(k))
      .join(', ');
    const more = keys.length > 3 ? ', …' : '';
    return `${keys.length} ${keys.length === 1 ? 'key' : 'keys'}: ${preview}${more}`;
  }
  return '';
}

interface JsonNodeRowProps {
  path: string;
  keyLabel: string | number | null;
  value: JsonValue;
  isLast: boolean;
  expandedPaths: Set<string>;
  matchedNodePaths: Set<string>;
  ancestorMatchPaths: Set<string>;
  hasActiveSearch: boolean;
  copiedBadge: string | null;
  onTogglePath: (path: string) => void;
  onCopy: (badgeId: string, text: string) => void;
}

const MAX_INLINE_STRING_LEN = 180;

const JsonNodeRow: React.FC<JsonNodeRowProps> = ({
  path,
  keyLabel,
  value,
  isLast,
  expandedPaths,
  matchedNodePaths,
  ancestorMatchPaths,
  hasActiveSearch,
  copiedBadge,
  onTogglePath,
  onCopy,
}) => {
  const [stringExpanded, setStringExpanded] = useState(false);
  const isMatch = matchedNodePaths.has(path);

  const renderKeyPrefix = () => {
    if (keyLabel === null) return null;
    if (typeof keyLabel === 'number') {
      return (
        <span className="mr-1.5 select-none text-[var(--muted)]">[{keyLabel}]:</span>
      );
    }
    return (
      <>
        <span className="font-medium text-[#0369a1] dark:text-[#7dd3fc]">
          {JSON.stringify(keyLabel)}
        </span>
        <span className="mr-1.5 text-[var(--muted)]">:</span>
      </>
    );
  };

  const renderCopyActions = (serializedValue: string) => (
    <span className="ml-2 inline-flex items-center gap-1 opacity-0 transition-opacity group-hover/jsonrow:opacity-100 group-focus-within/jsonrow:opacity-100">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onCopy(`path:${path}`, path);
        }}
        title={`Copy JSON path: ${path}`}
        aria-label={`Copy JSON path ${path}`}
        className="rounded-[5px] border border-[var(--line)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
      >
        {copiedBadge === `path:${path}` ? (
          <span className="inline-flex items-center gap-0.5 text-[var(--green)]">
            <Check className="h-2.5 w-2.5" aria-hidden="true" />
            Path
          </span>
        ) : (
          'Path'
        )}
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onCopy(`val:${path}`, serializedValue);
        }}
        title="Copy value"
        aria-label={`Copy value at ${path}`}
        className="inline-flex items-center gap-0.5 rounded-[5px] border border-[var(--line)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
      >
        {copiedBadge === `val:${path}` ? (
          <span className="inline-flex items-center gap-0.5 text-[var(--green)]">
            <Check className="h-2.5 w-2.5" aria-hidden="true" />
            Copied
          </span>
        ) : (
          <>
            <Copy className="h-2.5 w-2.5" aria-hidden="true" />
            <span>Value</span>
          </>
        )}
      </button>
    </span>
  );

  if (isJsonContainer(value)) {
    const isArray = Array.isArray(value);
    const openBrace = isArray ? '[' : '{';
    const closeBrace = isArray ? ']' : '}';
    const count = getJsonContainerSize(value);
    const trailingComma = isLast ? '' : ',';

    if (count === 0) {
      return (
        <div
          className={`group/jsonrow flex flex-wrap items-baseline rounded-[6px] py-0.5 pl-5 pr-2 ${
            isMatch
              ? 'bg-[color-mix(in_srgb,var(--lime-highlight)_45%,transparent)]'
              : 'hover:bg-[color-mix(in_srgb,var(--soft)_75%,transparent)]'
          }`}
        >
          {renderKeyPrefix()}
          <span className="text-[var(--ink)]">
            {openBrace}
            {closeBrace}
            {trailingComma}
          </span>
          {renderCopyActions(isArray ? '[]' : '{}')}
        </div>
      );
    }

    const isExpanded = hasActiveSearch
      ? ancestorMatchPaths.has(path) || expandedPaths.has(path)
      : expandedPaths.has(path);

    const entries: Array<{ childKey: string | number; childVal: JsonValue }> = isArray
      ? value.map((item, idx) => ({ childKey: idx, childVal: item }))
      : Object.entries(value).map(([k, v]) => ({ childKey: k, childVal: v }));

    return (
      <div>
        <div
          className={`group/jsonrow flex flex-wrap items-center rounded-[6px] py-0.5 pr-2 ${
            isMatch
              ? 'bg-[color-mix(in_srgb,var(--lime-highlight)_45%,transparent)]'
              : 'hover:bg-[color-mix(in_srgb,var(--soft)_75%,transparent)]'
          }`}
        >
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${keyLabel ?? 'root'}`}
            onClick={() => onTogglePath(path)}
            className="inline-flex items-center gap-1 rounded-[5px] py-0.5 pl-0.5 pr-1 text-left focus-visible:outline-2 focus-visible:outline-[var(--green)]"
          >
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
            )}
            {renderKeyPrefix()}
            <span className="text-[var(--ink)]">{openBrace}</span>
            {!isExpanded && (
              <>
                <span className="mx-1 rounded-[5px] border border-[var(--line)] bg-[var(--soft)] px-1.5 py-0 text-[11px] text-[var(--muted)]">
                  {summarizeCollapsed(value)}
                </span>
                <span className="text-[var(--ink)]">
                  {closeBrace}
                  {trailingComma}
                </span>
              </>
            )}
            {isExpanded && (
              <span className="ml-1 text-[11px] text-[var(--muted)]">
                {isArray
                  ? `${count} ${count === 1 ? 'item' : 'items'}`
                  : `${count} ${count === 1 ? 'key' : 'keys'}`}
              </span>
            )}
          </button>

          {renderCopyActions(JSON.stringify(value, null, 2))}
        </div>

        {isExpanded && (
          <>
            <div className="ml-2.5 border-l border-[var(--line)] pl-3.5">
              {entries.map((entry, idx) => {
                const childPath = appendJsonPath(path, entry.childKey);
                return (
                  <JsonNodeRow
                    key={childPath}
                    path={childPath}
                    keyLabel={entry.childKey}
                    value={entry.childVal}
                    isLast={idx === entries.length - 1}
                    expandedPaths={expandedPaths}
                    matchedNodePaths={matchedNodePaths}
                    ancestorMatchPaths={ancestorMatchPaths}
                    hasActiveSearch={hasActiveSearch}
                    copiedBadge={copiedBadge}
                    onTogglePath={onTogglePath}
                    onCopy={onCopy}
                  />
                );
              })}
            </div>
            <div className="pl-5 py-0.5 text-[var(--ink)]">
              {closeBrace}
              {trailingComma}
            </div>
          </>
        )}
      </div>
    );
  }

  // Primitive leaf node
  const trailingComma = isLast ? '' : ',';
  let valueNode: React.ReactNode;
  let copyTextValue: string;

  if (typeof value === 'string') {
    copyTextValue = value;
    const isLong = value.length > MAX_INLINE_STRING_LEN;
    const displayed =
      isLong && !stringExpanded ? `${value.slice(0, MAX_INLINE_STRING_LEN)}…` : value;
    valueNode = (
      <span className="text-[#15803d] dark:text-[#86efac] break-all">
        {JSON.stringify(displayed)}
        {isLong && (
          <button
            type="button"
            onClick={() => setStringExpanded((s) => !s)}
            className="ml-1.5 rounded-[4px] border border-[var(--line)] bg-[var(--soft)] px-1.5 py-0 text-[10px] font-sans font-medium text-[var(--muted)] hover:text-[var(--ink)]"
          >
            {stringExpanded ? 'Show less' : `Show all (${value.length} chars)`}
          </button>
        )}
      </span>
    );
  } else if (typeof value === 'number') {
    copyTextValue = String(value);
    valueNode = <span className="text-[#b45309] dark:text-[#fcd34d]">{String(value)}</span>;
  } else if (typeof value === 'boolean') {
    copyTextValue = String(value);
    valueNode = (
      <span className="font-semibold text-[#7c3aed] dark:text-[#c4b5fd]">{String(value)}</span>
    );
  } else {
    copyTextValue = 'null';
    valueNode = <span className="italic text-[var(--muted)]">null</span>;
  }

  return (
    <div
      className={`group/jsonrow flex flex-wrap items-baseline rounded-[6px] py-0.5 pl-5 pr-2 ${
        isMatch
          ? 'bg-[color-mix(in_srgb,var(--lime-highlight)_45%,transparent)]'
          : 'hover:bg-[color-mix(in_srgb,var(--soft)_75%,transparent)]'
      }`}
    >
      {renderKeyPrefix()}
      {valueNode}
      {trailingComma && <span className="text-[var(--ink)]">{trailingComma}</span>}
      {renderCopyActions(copyTextValue)}
    </div>
  );
};

export const JsonTreeView: React.FC<JsonTreeViewProps> = ({
  content,
  onSwitchToSource,
  ariaLabel = 'Collapsible JSON tree view',
}) => {
  const parsed = useMemo(() => parseJsonForTree(content), [content]);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedBadge, setCopiedBadge] = useState<string | null>(null);

  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() =>
    parsed.ok ? collectDefaultExpandedPaths(parsed.data, parsed.containerCount) : new Set(['$']),
  );

  useEffect(() => {
    if (parsed.ok) {
      setExpandedPaths(collectDefaultExpandedPaths(parsed.data, parsed.containerCount));
    }
  }, [parsed]);

  const searchResult = useMemo(() => {
    if (!parsed.ok || !searchQuery.trim()) {
      return {
        matchedNodePaths: new Set<string>(),
        ancestorContainerPaths: new Set<string>(),
        matchCount: 0,
      };
    }
    return findJsonSearchMatches(parsed.data, searchQuery);
  }, [parsed, searchQuery]);

  const handleTogglePath = (path: string) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const handleExpandAll = () => {
    if (!parsed.ok) return;
    setExpandedPaths(collectAllExpandablePaths(parsed.data));
  };

  const handleCollapseAll = () => {
    setExpandedPaths(new Set());
  };

  const handleCopy = async (badgeId: string, text: string) => {
    const ok = await copyClip(text);
    if (ok) {
      setCopiedBadge(badgeId);
      window.setTimeout(() => {
        setCopiedBadge((curr) => (curr === badgeId ? null : curr));
      }, 1800);
    }
  };

  if (!parsed.ok) {
    return (
      <div
        data-testid="json-tree-error"
        aria-label={ariaLabel}
        className="flex min-h-[320px] flex-col items-start justify-center gap-3 p-8"
      >
        <div className="flex items-start gap-2.5 rounded-[11px] border border-[color-mix(in_srgb,var(--amber)_35%,var(--line))] bg-[var(--amber-soft)] px-4 py-3 text-xs text-[var(--ink)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--amber)]" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">Could not build JSON tree preview</p>
            <p className="font-mono text-[11px] text-[var(--muted)]">{parsed.error}</p>
          </div>
        </div>
        {onSwitchToSource && (
          <button
            type="button"
            onClick={onSwitchToSource}
            className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
          >
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>View raw source</span>
          </button>
        )}
      </div>
    );
  }

  const rootKindLabel = Array.isArray(parsed.data)
    ? `Array · ${parsed.data.length} ${parsed.data.length === 1 ? 'item' : 'items'}`
    : parsed.data !== null && typeof parsed.data === 'object'
      ? `Object · ${Object.keys(parsed.data).length} ${Object.keys(parsed.data).length === 1 ? 'key' : 'keys'}`
      : `Primitive (${parsed.data === null ? 'null' : typeof parsed.data})`;

  const hasActiveSearch = searchQuery.trim().length > 0;

  return (
    <div data-testid="json-tree-view" aria-label={ariaLabel} className="flex flex-1 flex-col">
      {/* JSON Tree Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--soft)_75%,var(--surface))] px-5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--muted)]">
          <span className="font-semibold text-[var(--ink)]">{rootKindLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{parsed.totalNodes.toLocaleString()} nodes</span>
          {parsed.dialect === 'jsonc' && (
            <span className="rounded-[5px] border border-[var(--line)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--secondary)]">
              JSONC
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex h-8 items-center rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-2.5 focus-within:border-[var(--green)]">
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search keys or values…"
              aria-label="Search JSON keys and values"
              className="w-40 sm:w-48 bg-transparent pl-2 pr-5 text-xs text-[var(--ink)] placeholder:text-[var(--muted)] outline-none"
            />
            {hasActiveSearch && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear JSON search"
                className="absolute right-1.5 rounded p-0.5 text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>

          {hasActiveSearch && (
            <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
              {searchResult.matchCount} {searchResult.matchCount === 1 ? 'match' : 'matches'}
            </span>
          )}

          {parsed.containerCount > 0 && (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={handleExpandAll}
                className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--line-strong)]"
              >
                <ChevronsUpDown className="h-3 w-3 text-[var(--muted)]" aria-hidden="true" />
                <span>Expand all</span>
              </button>
              <button
                type="button"
                onClick={handleCollapseAll}
                className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--line-strong)]"
              >
                <ChevronsDownUp className="h-3 w-3 text-[var(--muted)]" aria-hidden="true" />
                <span>Collapse all</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tree Body */}
      <div className="max-h-[600px] min-h-[380px] overflow-auto px-4 py-4 font-mono text-[12.5px] leading-[1.68]">
        <JsonNodeRow
          path="$"
          keyLabel={null}
          value={parsed.data}
          isLast={true}
          expandedPaths={expandedPaths}
          matchedNodePaths={searchResult.matchedNodePaths}
          ancestorMatchPaths={searchResult.ancestorContainerPaths}
          hasActiveSearch={hasActiveSearch}
          copiedBadge={copiedBadge}
          onTogglePath={handleTogglePath}
          onCopy={(badgeId, text) => void handleCopy(badgeId, text)}
        />
      </div>
    </div>
  );
};
