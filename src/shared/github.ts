export interface GitHubRepository {
  owner: string;
  repo: string;
}

/** Accept repository URLs only, never arbitrary download URLs or GitHub subpages. */
export function parseGitHubRepository(value: string): GitHubRepository | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.port || url.username || url.password) return null;
    const match = url.pathname.match(/^\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)\/?$/);
    if (!match) return null;
    const repo = match[2].replace(/\.git$/i, '');
    if (!repo || repo === '.' || repo === '..') return null;
    return { owner: match[1], repo };
  } catch {
    return null;
  }
}
