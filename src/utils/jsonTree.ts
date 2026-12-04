export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export interface JsonTreeStats {
  rootKind: 'object' | 'array' | 'primitive';
  topLevelCount: number;
  totalNodes: number;
  maxDepth: number;
}

export type JsonParseResult =
  | {
      ok: true;
      value: JsonValue;
      stats: JsonTreeStats;
    }
  | {
      ok: false;
      error: string;
    };

export function inspectJsonStats(value: JsonValue, depth = 0): { totalNodes: number; maxDepth: number } {
  if (value === null || typeof value !== 'object') {
    return { totalNodes: 1, maxDepth: depth };
  }
  const entries = Array.isArray(value) ? value : Object.values(value);
  let totalNodes = 1;
  let maxDepth = depth;
  for (const item of entries) {
    const child = inspectJsonStats(item, depth + 1);
    totalNodes += child.totalNodes;
    if (child.maxDepth > maxDepth) {
      maxDepth = child.maxDepth;
    }
  }
  return { totalNodes, maxDepth };
}

export function parseJsonDocument(raw: string): JsonParseResult {
  try {
    const value = JSON.parse(raw) as JsonValue;
    const isArray = Array.isArray(value);
    const isObject = !isArray && value !== null && typeof value === 'object';
    const rootKind: JsonTreeStats['rootKind'] = isArray
      ? 'array'
      : isObject
        ? 'object'
        : 'primitive';
    const topLevelCount = isArray
      ? value.length
      : isObject
        ? Object.keys(value as Record<string, JsonValue>).length
        : 1;
    const { totalNodes, maxDepth } = inspectJsonStats(value);
    return {
      ok: true,
      value,
      stats: {
        rootKind,
        topLevelCount,
        totalNodes,
        maxDepth,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax.',
    };
  }
}

export function collectExpandableJsonPaths(
  value: JsonValue,
  maxDepth = 2,
  currentPath = '$',
  depth = 0,
  out = new Set<string>(),
): Set<string> {
  if (value === null || typeof value !== 'object') {
    return out;
  }
  if (depth <= maxDepth) {
    out.add(currentPath);
  }
  if (depth >= maxDepth) {
    return out;
  }
  if (Array.isArray(value)) {
    value.forEach((child, index) => {
      if (child !== null && typeof child === 'object') {
        collectExpandableJsonPaths(child, maxDepth, `${currentPath}[${index}]`, depth + 1, out);
      }
    });
  } else {
    for (const [key, child] of Object.entries(value)) {
      if (child !== null && typeof child === 'object') {
        collectExpandableJsonPaths(child, maxDepth, `${currentPath}.${key}`, depth + 1, out);
      }
    }
  }
  return out;
}

export function collectAllExpandableJsonPaths(
  value: JsonValue,
  currentPath = '$',
  out = new Set<string>(),
): Set<string> {
  if (value === null || typeof value !== 'object') {
    return out;
  }
  out.add(currentPath);
  if (Array.isArray(value)) {
    value.forEach((child, index) => {
      if (child !== null && typeof child === 'object') {
        collectAllExpandableJsonPaths(child, `${currentPath}[${index}]`, out);
      }
    });
  } else {
    for (const [key, child] of Object.entries(value)) {
      if (child !== null && typeof child === 'object') {
        collectAllExpandableJsonPaths(child, `${currentPath}.${key}`, out);
      }
    }
  }
  return out;
}

export function matchesJsonFilter(value: JsonValue, keyLabel: string | null, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (keyLabel !== null && keyLabel.toLowerCase().includes(q)) {
    return true;
  }
  if (value === null) return 'null'.includes(q);
  if (typeof value === 'string') return value.toLowerCase().includes(q);
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value).toLowerCase().includes(q);
  }
  if (Array.isArray(value)) {
    return value.some((item, idx) => matchesJsonFilter(item, `[${idx}]`, q));
  }
  return Object.entries(value).some(([k, v]) => matchesJsonFilter(v, k, q));
}
