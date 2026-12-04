function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export const dynamic = "force-dynamic";

const MAX_BYTES = 50 * 1024 * 1024;
const URL_PATTERN = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/;

export async function POST(request: Request) {
  let url = "";
  try {
    const body = (await request.json()) as { url?: unknown };
    url = typeof body.url === "string" ? body.url.trim() : "";
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  const match = url.match(URL_PATTERN);
  if (!match) return json({ error: "Enter a public repository URL, such as https://github.com/owner/repository." }, 400);
  const [, owner, repo] = match;

  const upstream = await fetch(`https://api.github.com/repos/${owner}/${repo}/zipball`, {
    headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "ZipLink" },
    redirect: "follow",
  }).catch(() => null);

  if (!upstream) return json({ error: "Could not reach GitHub. Please try again." }, 502);
  if (upstream.status === 404) return json({ error: "Could not read this repository. Check that it exists and is public." }, 404);
  if (upstream.status === 403 || upstream.status === 429) {
    return json({ error: "GitHub rate limit reached. Try again later, or upload a downloaded ZIP." }, 429);
  }
  if (!upstream.ok) return json({ error: "Could not import this repository." }, 502);

  const declared = Number(upstream.headers.get("content-length") || 0);
  if (declared > MAX_BYTES) return json({ error: "This repository is larger than 50 MB. Upload a smaller folder instead." }, 413);

  const buffer = await upstream.arrayBuffer();
  if (buffer.byteLength > MAX_BYTES) {
    return json({ error: "This repository is larger than 50 MB. Upload a smaller folder instead." }, 413);
  }

  return new Response(buffer, { headers: { "Content-Type": "application/zip", "Cache-Control": "no-store" } });
}
