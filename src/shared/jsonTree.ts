export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type JsonParseResult =
  | {
      ok: true;
      data: JsonValue;
      dialect: 'json' | 'jsonc';
      containerCount: number;
      totalNodes: number;
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Strips // line comments, /* block comments * /, and trailing commas outside string literals,
 * preserving newlines so line numbers remain accurate.
 */
export function stripJsoncCommentsAndTrailingCommas(source: string): string {
  let out = '';
  let i = 0;
  let inString = false;

  while (i < source.length) {
    const ch = source[i];

    if (inString) {
      out += ch;
      if (ch === '\\' && i + 1 < source.length) {
        out += source[i + 1];
        i += 2;
        continue;
      }
      if (ch === '"') {
        inString = false;
      }
      i++;
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      i++;
      continue;
    }

    // Single-line comment
    if (ch === '/' && source[i + 1] === '/') {
      i += 2;
      while (i < source.length && source[i] !== '\n') {
        i++;
      }
      continue;
    }

    // Multi-line comment
    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }

    out += ch;
    i++;
  }

  // Remove trailing commas outside string literals
  let finalOut = '';
  inString = false;
  for (let j = 0; j < out.length; j++) {
    const c = out[j];
    if (inString) {
      finalOut += c;
      if (c === '\\' && j + 1 < out.length) {
        finalOut += out[j + 1];
        j++;
        continue;
      }
      if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      finalOut += c;
      continue;
    }
    if (c === ',') {
      let k = j + 1;
      while (k < out.length && /\s/.test(out[k])) k++;
      if (out[k] === '}' || out[k] === ']') {
        continue;
      }
    }
    finalOut += c;
  }

  return finalOut;
}

function countJsonStats(value: JsonValue): { containerCount: number; totalNodes: number } {
  let containerCount = 0;
  let totalNodes = 0;
  const stack: JsonValue[] = [value];

  while (stack.length > 0) {
    const cur = stack.pop()!;
    totalNodes++;
    if (Array.isArray(cur)) {
      if (cur.length > 0) containerCount++;
      for (let i = 0; i < cur.length; i++) {
        stack.push(cur[i]);
      }
    } else if (cur !== null && typeof cur === 'object') {
      const vals = Object.values(cur);
      if (vals.length > 0) containerCount++;
      for (let i = 0; i < vals.length; i++) {
        stack.push(vals[i]);
      }
    }
  }

  return { containerCount, totalNodes };
}

export function parseJsonForTree(raw: string): JsonParseResult {
  const trimmed = raw.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    return { ok: false, error: 'JSON file is empty.' };
  }

  try {
    const parsed = JSON.parse(trimmed) as JsonValue;
    const stats = countJsonStats(parsed);
    return {
      ok: true,
      data: parsed,
      dialect: 'json',
      ...stats,
    };
  } catch (strictErr) {
    try {
      const cleaned = stripJsoncCommentsAndTrailingCommas(trimmed);
      const parsed = JSON.parse(cleaned) as JsonValue;
      const stats = countJsonStats(parsed);
      return {
        ok: true,
        data: parsed,
        dialect: 'jsonc',
        ...stats,
      };
    } catch {
      return {
        ok: false,
        error: strictErr instanceof Error ? strictErr.message : 'Invalid JSON syntax.',
      };
    }
  }
}

const IDENTIFIER_KEY_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function appendJsonPath(parentPath: string, keyOrIndex: string | number): string {
  if (typeof keyOrIndex === 'number') {
    return `${parentPath}[${keyOrIndex}]`;
  }
  if (IDENTIFIER_KEY_RE.test(keyOrIndex)) {
    return `${parentPath}.${keyOrIndex}`;
  }
  return `${parentPath}[${JSON.stringify(keyOrIndex)}]`;
}

export function isJsonContainer(
  value: JsonValue,
): value is JsonValue[] | { [key: string]: JsonValue } {
  return value !== null && typeof value === 'object';
}

export function getJsonContainerSize(value: JsonValue): number {
  if (Array.isArray(value)) return value.length;
  if (value !== null && typeof value === 'object') return Object.keys(value).length;
  return 0;
}

export function collectDefaultExpandedPaths(
  root: JsonValue,
  totalContainers: number,
): Set<string> {
  const expanded = new Set<string>();
  const maxAutoDepth = totalContainers <= 60 ? 2 : 1;

  const walk = (val: JsonValue, path: string, depth: number) => {
    if (!isJsonContainer(val)) return;
    const size = getJsonContainerSize(val);
    if (size === 0) return;

    if (depth === 0 || (depth <= maxAutoDepth && size <= 50)) {
      expanded.add(path);
      if (depth < maxAutoDepth) {
        if (Array.isArray(val)) {
          val.forEach((child, idx) => walk(child, appendJsonPath(path, idx), depth + 1));
        } else {
          for (const [k, child] of Object.entries(val)) {
            walk(child, appendJsonPath(path, k), depth + 1);
          }
        }
      }
    }
  };

  walk(root, '$', 0);
  return expanded;
}

export function collectAllExpandablePaths(root: JsonValue, maxPaths = 2500): Set<string> {
  const paths = new Set<string>();
  const queue: Array<{ val: JsonValue; path: string }> = [{ val: root, path: '$' }];

  while (queue.length > 0 && paths.size < maxPaths) {
    const { val, path } = queue.shift()!;
    if (!isJsonContainer(val)) continue;
    const size = getJsonContainerSize(val);
    if (size === 0) continue;

    paths.add(path);
    if (Array.isArray(val)) {
      for (let i = 0; i < val.length; i++) {
        queue.push({ val: val[i], path: appendJsonPath(path, i) });
      }
    } else {
      for (const [k, child] of Object.entries(val)) {
        queue.push({ val: child, path: appendJsonPath(path, k) });
      }
    }
  }

  return paths;
}

export interface JsonSearchMatchResult {
  matchedNodePaths: Set<string>;
  ancestorContainerPaths: Set<string>;
  matchCount: number;
}

export function findJsonSearchMatches(root: JsonValue, rawQuery: string): JsonSearchMatchResult {
  const matchedNodePaths = new Set<string>();
  const ancestorContainerPaths = new Set<string>();
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return { matchedNodePaths, ancestorContainerPaths, matchCount: 0 };
  }

  const visit = (
    val: JsonValue,
    path: string,
    keyLabel: string | null,
    ancestors: string[],
  ) => {
    const keyMatches = keyLabel !== null && keyLabel.toLowerCase().includes(query);
    let valueMatches = false;

    if (!isJsonContainer(val)) {
      const displayVal = val === null ? 'null' : String(val);
      valueMatches = displayVal.toLowerCase().includes(query);
    }

    if (keyMatches || valueMatches) {
      matchedNodePaths.add(path);
      for (const anc of ancestors) {
        ancestorContainerPaths.add(anc);
      }
    }

    if (Array.isArray(val)) {
      const nextAncestors = [...ancestors, path];
      for (let i = 0; i < val.length; i++) {
        visit(val[i], appendJsonPath(path, i), String(i), nextAncestors);
      }
    } else if (val !== null && typeof val === 'object') {
      const nextAncestors = [...ancestors, path];
      for (const [k, child] of Object.entries(val)) {
        visit(child, appendJsonPath(path, k), k, nextAncestors);
      }
    }
  };

  visit(root, '$', null, []);
  return {
    matchedNodePaths,
    ancestorContainerPaths,
    matchCount: matchedNodePaths.size,
  };
}
