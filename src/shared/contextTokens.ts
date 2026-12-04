import type { ShareFileEntry } from './types.ts';

export const CONTEXT_BUDGET_PRESETS = [
  { id: '32k', label: '32k', tokens: 32_000 },
  { id: '128k', label: '128k', tokens: 128_000 },
  { id: '200k', label: '200k', tokens: 200_000 },
  { id: '1m', label: '1M', tokens: 1_000_000 },
] as const;

export const DEFAULT_CONTEXT_BUDGET_TOKENS = 128_000;

const LOCKFILE_BASENAMES = new Set([
  'package-lock.json',
  'npm-shrinkwrap.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lock',
  'bun.lockb',
  'cargo.lock',
  'poetry.lock',
  'pipfile.lock',
  'gemfile.lock',
  'composer.lock',
  'podfile.lock',
  'pubspec.lock',
  'flake.lock',
  'go.sum',
  'uv.lock',
  'mix.lock',
  'gradle.lockfile',
  'packages.lock.json',
  'shrinkwrap.yaml',
]);

export function estimateTokensFromBytes(sizeBytes: number): number {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return 0;
  return Math.max(1, Math.ceil(sizeBytes / 4));
}

export function estimateTokensFromText(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function getFileApproxTokens(
  file: Pick<ShareFileEntry, 'sizeBytes' | 'isText' | 'approxTokens'>,
): number {
  if (!file.isText) return 0;
  if (typeof file.approxTokens === 'number' && Number.isFinite(file.approxTokens) && file.approxTokens >= 0) {
    return file.approxTokens;
  }
  return estimateTokensFromBytes(file.sizeBytes);
}

export function formatTokenCount(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return '0';
  if (tokens < 1000) return `${Math.round(tokens)}`;
  if (tokens < 100_000) {
    const k = tokens / 1000;
    return `${k >= 10 ? Math.round(k) : Number(k.toFixed(1))}k`;
  }
  if (tokens < 1_000_000) {
    return `${Math.round(tokens / 1000)}k`;
  }
  const m = tokens / 1_000_000;
  return `${Number(m.toFixed(1))}M`;
}

export type SmartTrimReason = 'node_modules' | 'lockfile' | 'binary';

export function getSmartTrimReason(
  file: Pick<ShareFileEntry, 'relativePath' | 'isText'>,
): SmartTrimReason | null {
  if (!file.isText) {
    return 'binary';
  }
  const normalized = file.relativePath.replace(/\\/g, '/').toLowerCase();
  const segments = normalized.split('/').filter(Boolean);
  if (segments.some((seg) => seg === 'node_modules')) {
    return 'node_modules';
  }
  const baseName = segments[segments.length - 1] ?? '';
  if (LOCKFILE_BASENAMES.has(baseName)) {
    return 'lockfile';
  }
  return null;
}

export function shouldSmartTrimExclude(
  file: Pick<ShareFileEntry, 'relativePath' | 'isText'>,
): boolean {
  return getSmartTrimReason(file) !== null;
}

export function getInitialContextSelectionIds(files: ShareFileEntry[]): Set<string> {
  const ids = new Set<string>();
  for (const file of files) {
    if (file.isText) {
      ids.add(file.id);
    }
  }
  return ids;
}

export function applySmartTrimSelection(
  files: ShareFileEntry[],
  currentSelectedIds: Set<string>,
): {
  nextSelectedIds: Set<string>;
  removedCount: number;
  savedTokens: number;
} {
  const nextSelectedIds = new Set<string>();
  let removedCount = 0;
  let savedTokens = 0;

  for (const file of files) {
    if (!currentSelectedIds.has(file.id)) continue;
    if (shouldSmartTrimExclude(file)) {
      removedCount++;
      savedTokens += getFileApproxTokens(file);
    } else {
      nextSelectedIds.add(file.id);
    }
  }

  return {
    nextSelectedIds,
    removedCount,
    savedTokens,
  };
}

export function countTrimmableSelected(
  files: ShareFileEntry[],
  selectedIds: Set<string>,
): { count: number; tokens: number } {
  let count = 0;
  let tokens = 0;
  for (const file of files) {
    if (selectedIds.has(file.id) && shouldSmartTrimExclude(file)) {
      count++;
      tokens += getFileApproxTokens(file);
    }
  }
  return { count, tokens };
}

export function summarizeTokenBudget(params: {
  files: ShareFileEntry[];
  selectedIds: Set<string>;
  budgetTokens: number;
}): {
  selectedFileCount: number;
  totalTextFileCount: number;
  selectedTokens: number;
  totalTextTokens: number;
  budgetTokens: number;
  percentUsed: number;
  isOverBudget: boolean;
  isNearLimit: boolean;
  overByTokens: number;
} {
  const { files, selectedIds, budgetTokens } = params;
  const safeBudget = Math.max(1, budgetTokens);

  let selectedFileCount = 0;
  let totalTextFileCount = 0;
  let selectedTokens = 0;
  let totalTextTokens = 0;

  for (const file of files) {
    if (!file.isText) continue;
    totalTextFileCount++;
    const tok = getFileApproxTokens(file);
    totalTextTokens += tok;
    if (selectedIds.has(file.id)) {
      selectedFileCount++;
      selectedTokens += tok;
    }
  }

  const rawPercent = (selectedTokens / safeBudget) * 100;
  const percentUsed = Math.round(rawPercent);
  const isOverBudget = selectedTokens > safeBudget;
  const isNearLimit = !isOverBudget && rawPercent >= 85;
  const overByTokens = Math.max(0, selectedTokens - safeBudget);

  return {
    selectedFileCount,
    totalTextFileCount,
    selectedTokens,
    totalTextTokens,
    budgetTokens: safeBudget,
    percentUsed,
    isOverBudget,
    isNearLimit,
    overByTokens,
  };
}
