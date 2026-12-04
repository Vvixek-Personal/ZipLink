import JSZip from "jszip";
import type { ShareRecord, WorkspaceFile } from "../types";

export const MAX_UPLOAD = 50 * 1024 * 1024;
const MAX_EXTRACTED = 150 * 1024 * 1024;
const MAX_PORTABLE = 600 * 1024;
const TEXT_EXT =
  /\.(txt|md|mdx|json|js|jsx|ts|tsx|css|scss|html|xml|svg|yml|yaml|py|sh|toml|sql|csv|gitignore|env|lock|rs|go|java|c|cpp|h)$/i;

export function formatBytes(bytes: number) {
  if (!bytes) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024)
    return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function timeLeft(expiresAt: number) {
  const hours = Math.ceil((expiresAt - Date.now()) / 3600000);
  if (hours <= 0) return "Expired";
  if (hours < 24) return `${hours}h left`;
  return `${Math.ceil(hours / 24)} days left`;
}

export function isTextFile(path: string) {
  return (
    TEXT_EXT.test(path) ||
    /(^|\/)(README|LICENSE|Dockerfile|Makefile|\.gitignore|\.env)$/i.test(path)
  );
}

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

function fromBase64(value: string) {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

function buffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

async function passwordKey(password: string, salt: Uint8Array) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: buffer(salt), iterations: 150000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

let databasePromise: Promise<IDBDatabase> | undefined;
function database() {
  databasePromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("ziplink-workspace", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("shares", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new Error(
          "Browser storage is unavailable. Please enable site storage.",
        ),
      );
  });
  return databasePromise;
}

export async function saveShare(share: ShareRecord) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("shares", "readwrite");
    transaction.objectStore("shares").put(share);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(
        new Error(
          "Your browser storage is full. Remove an old share and try again.",
        ),
      );
  });
}

export async function getShares(): Promise<ShareRecord[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const request = db.transaction("shares").objectStore("shares").getAll();
    request.onsuccess = () =>
      resolve(
        (request.result as ShareRecord[]).sort(
          (a, b) => b.createdAt - a.createdAt,
        ),
      );
    request.onerror = () => reject(request.error);
  });
}

export async function deleteShare(id: string) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("shares", "readwrite");
    transaction.objectStore("shares").delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

function safePath(path: string) {
  return (
    !path.startsWith("/") &&
    !path.startsWith("\\") &&
    !path.includes("\0") &&
    !path.split(/[\\/]/).includes("..") &&
    !/^[A-Za-z]:/.test(path)
  );
}

export async function unpackZip(blob: Blob): Promise<WorkspaceFile[]> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const entries = Object.values(zip.files).filter(
    (file) => !file.dir && !file.name.startsWith("__MACOSX/"),
  );
  if (entries.length > 500)
    throw new Error(
      "This archive has more than 500 files. Please choose a smaller archive.",
    );
  let total = 0;
  const output: WorkspaceFile[] = [];
  for (const entry of entries) {
    const originalPath =
      (entry as typeof entry & { unsafeOriginalName?: string })
        .unsafeOriginalName || entry.name;
    if (!safePath(originalPath))
      throw new Error("This archive contains an unsafe file path.");
    const declaredSize =
      (entry as typeof entry & { _data?: { uncompressedSize?: number } })._data
        ?.uncompressedSize || 0;
    if (total + declaredSize > MAX_EXTRACTED)
      throw new Error("The extracted archive exceeds the 150 MB safety limit.");
    // Bound actual decompressed output as well as the ZIP's declared sizes.
    const data = await new Promise<Uint8Array>((resolve, reject) => {
      const chunks: Uint8Array[] = [];
      let size = 0;
      const stream = (
        entry as JSZip.JSZipObject & {
          internalStream(
            type: "uint8array",
          ): JSZip.JSZipStreamHelper<Uint8Array>;
        }
      ).internalStream("uint8array");
      stream
        .on("data", (chunk: Uint8Array) => {
          size += chunk.length;
          if (total + size > MAX_EXTRACTED) {
            stream.pause();
            reject(
              new Error(
                "The extracted archive exceeds the 150 MB safety limit.",
              ),
            );
            return;
          }
          chunks.push(chunk);
        })
        .on("error", reject)
        .on("end", () => {
          const bytes = new Uint8Array(size);
          let offset = 0;
          for (const chunk of chunks) {
            bytes.set(chunk, offset);
            offset += chunk.length;
          }
          resolve(bytes);
        })
        .resume();
    });
    total += data.length;
    if (total > MAX_EXTRACTED)
      throw new Error("The extracted archive exceeds the 150 MB safety limit.");
    const fileBlob = new Blob([buffer(data)], { type: mimeType(entry.name) });
    output.push({ path: entry.name, blob: fileBlob, original: fileBlob });
  }
  return output.sort((a, b) => a.path.localeCompare(b.path));
}

export function mimeType(path: string) {
  const ext = path.split(".").pop()?.toLowerCase();
  return (
    (
      {
        png: "image/png",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        webp: "image/webp",
        gif: "image/gif",
        avif: "image/avif",
        pdf: "application/pdf",
      } as Record<string, string>
    )[ext || ""] || "application/octet-stream"
  );
}

export async function prepareFiles(files: File[]): Promise<WorkspaceFile[]> {
  if (!files.length)
    throw new Error("Choose at least one file to get started.");
  if (files.reduce((size, file) => size + file.size, 0) > MAX_UPLOAD)
    throw new Error(
      "Your selection is larger than 50 MB. Choose smaller files and try again.",
    );
  if (files.length === 1 && /\.zip$/i.test(files[0].name))
    return unpackZip(files[0]);
  if (files.length > 500)
    throw new Error("You can include up to 500 files in a share.");
  const paths = new Set<string>();
  return Promise.all(
    files.map(async (file) => {
      const path = file.webkitRelativePath || file.name;
      if (!safePath(path))
        throw new Error("This selection contains an unsafe file path.");
      if (paths.has(path))
        throw new Error(
          "Two files have the same name. Put them in separate folders before sharing.",
        );
      paths.add(path);
      if (/\.pdf$/i.test(path) && (await file.slice(0, 5).text()) !== "%PDF-")
        throw new Error(
          `${file.name} is not a valid PDF document. Please choose the original PDF.`,
        );
      return { path, blob: file, original: file };
    }),
  );
}

export async function collectDroppedFiles(
  transfer: DataTransfer,
): Promise<File[]> {
  const roots = Array.from(transfer.items)
    .filter((item) => item.kind === "file")
    .map((item) => item.webkitGetAsEntry?.());
  if (!roots.some((entry) => entry?.isDirectory))
    return Array.from(transfer.files);
  const files: File[] = [];
  const walk = async (entry: FileSystemEntry, prefix = "") => {
    const path = `${prefix}${entry.name}`;
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject),
      );
      Object.defineProperty(file, "webkitRelativePath", { value: path });
      files.push(file);
      if (files.length > 500)
        throw new Error("Folders can include up to 500 files per share.");
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      let batch: FileSystemEntry[];
      do {
        batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
          reader.readEntries(resolve, reject),
        );
        for (const child of batch) await walk(child, `${path}/`);
      } while (batch.length);
    }
  };
  for (const root of roots) if (root) await walk(root);
  return files;
}

export async function zipFiles(files: WorkspaceFile[]) {
  const zip = new JSZip();
  for (const file of files) zip.file(file.path, await file.blob.arrayBuffer());
  return zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

export async function createShare(
  files: WorkspaceFile[],
  name: string,
  days: number,
  password: string,
): Promise<ShareRecord> {
  let data = await zipFiles(files);
  let protection: ShareRecord["protection"];
  if (password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await passwordKey(password, salt);
    data = new Blob([
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        await data.arrayBuffer(),
      ),
    ]);
    protection = { salt: toBase64(salt), iv: toBase64(iv) };
  }
  const imageOnly = files.every((file) =>
    /\.(png|jpe?g|gif|webp|avif)$/i.test(file.path),
  );
  const share: ShareRecord = {
    id: crypto.randomUUID().replace(/-/g, "").slice(0, 16),
    name,
    kind: imageOnly
      ? "images"
      : files.length === 1 && /\.pdf$/i.test(files[0].path)
        ? "document"
        : "archive",
    createdAt: Date.now(),
    expiresAt: Date.now() + days * 86400000,
    fileCount: files.length,
    size: files.reduce((sum, file) => sum + file.blob.size, 0),
    data,
    protection,
    portable: data.size <= MAX_PORTABLE,
  };
  await saveShare(share);
  return share;
}

async function decryptArchive(
  data: Blob,
  protection: ShareRecord["protection"],
  password: string,
) {
  if (protection) {
    try {
      const key = await passwordKey(password, fromBase64(protection.salt));
      data = new Blob([
        await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: buffer(fromBase64(protection.iv)) },
          key,
          await data.arrayBuffer(),
        ),
      ]);
    } catch {
      throw new Error("That password did not work. Please try again.");
    }
  }
  return data;
}

export async function openShare(share: ShareRecord, password = "") {
  if (share.expiresAt < Date.now())
    throw new Error("This share has expired. Create a new share to continue.");
  const files = await unpackZip(
    await decryptArchive(share.data, share.protection, password),
  );
  if (!share.backup) return files;
  const originals = new Map(
    (
      await unpackZip(
        await decryptArchive(
          share.backup.data,
          share.backup.protection,
          password,
        ),
      )
    ).map((file) => [file.path, file.blob]),
  );
  return files.map((file) => ({
    ...file,
    original: originals.get(file.path) || file.blob,
    edited: share.editedPaths?.includes(file.path) || false,
  }));
}

export async function updateShare(
  share: ShareRecord,
  files: WorkspaceFile[],
  password = "",
) {
  let data = await zipFiles(files);
  let protection = share.protection;
  if (protection) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await passwordKey(password, salt);
    data = new Blob([
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        await data.arrayBuffer(),
      ),
    ]);
    protection = { salt: toBase64(salt), iv: toBase64(iv) };
  }
  const updated = {
    ...share,
    data,
    protection,
    backup: share.backup || { data: share.data, protection: share.protection },
    editedPaths: files.filter((file) => file.edited).map((file) => file.path),
    portable: data.size <= MAX_PORTABLE,
    size: files.reduce((sum, file) => sum + file.blob.size, 0),
  };
  await saveShare(updated);
  return updated;
}

export async function getShareUrl(share: ShareRecord) {
  const base = `${window.location.origin}${window.location.pathname}?share=${share.id}`;
  if (!share.portable) return base;
  const { data, ...metadata } = share;
  const payload = new TextEncoder().encode(
    JSON.stringify({
      ...metadata,
      backup: undefined,
      editedPaths: undefined,
      data: toBase64(new Uint8Array(await data.arrayBuffer())),
    }),
  );
  return `${base}#data=${toBase64(payload).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

export async function readLocationShare(): Promise<ShareRecord | null> {
  const id = new URLSearchParams(window.location.search).get("share");
  if (!id) return null;
  const fragment = new URLSearchParams(window.location.hash.slice(1)).get(
    "data",
  );
  if (fragment) {
    if (fragment.length > 2_000_000)
      throw new Error("This share link is too large to open safely.");
    const decoded = JSON.parse(
      new TextDecoder().decode(
        fromBase64(fragment.replace(/-/g, "+").replace(/_/g, "/")),
      ),
    );
    if (
      decoded.id !== id ||
      typeof decoded.name !== "string" ||
      decoded.name.length > 500 ||
      typeof decoded.data !== "string" ||
      !Number.isFinite(decoded.expiresAt) ||
      !Number.isFinite(decoded.createdAt) ||
      !Number.isFinite(decoded.size) ||
      !Number.isInteger(decoded.fileCount) ||
      decoded.fileCount < 1 ||
      decoded.fileCount > 500 ||
      !["archive", "images", "document"].includes(decoded.kind) ||
      (decoded.protection &&
        (typeof decoded.protection.salt !== "string" ||
          typeof decoded.protection.iv !== "string"))
    )
      throw new Error("This share link is not valid.");
    return {
      id: decoded.id,
      name: decoded.name,
      kind: decoded.kind,
      createdAt: decoded.createdAt,
      expiresAt: decoded.expiresAt,
      fileCount: decoded.fileCount,
      size: decoded.size,
      portable: true,
      protection: decoded.protection
        ? { salt: decoded.protection.salt, iv: decoded.protection.iv }
        : undefined,
      data: new Blob([buffer(fromBase64(decoded.data))]),
    } as ShareRecord;
  }
  const share = (await getShares()).find((item) => item.id === id);
  if (!share)
    throw new Error(
      "This link belongs to another browser. Ask the sender for a portable share link or the original files.",
    );
  return share;
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    if (!copied)
      throw new Error(
        "Clipboard access was blocked. Please copy the link manually.",
      );
  }
}

export async function generateContext(files: WorkspaceFile[], name: string) {
  let remaining = 512 * 1024;
  const encoder = new TextEncoder();
  const sections: string[] = [];
  const omitted: { path: string; reason: string }[] = [];
  const cleanName = (value: string) =>
    value.replace(/[\r\n]/g, " ").replace(/`/g, "\\`");
  const append = (section: string) => {
    const bytes = encoder.encode(section).length;
    if (bytes > remaining) return false;
    sections.push(section);
    remaining -= bytes;
    return true;
  };
  append(
    `# ${cleanName(name)}\n\nGenerated by ZipLink. ${files.length} files.\n\n## File tree\n`,
  );
  for (const file of files)
    if (
      !append(
        `- \`${cleanName(file.path)}\` (${formatBytes(file.blob.size)})\n`,
      )
    )
      break;
  for (const file of files) {
    if (!isTextFile(file.path) || file.blob.size > remaining) {
      omitted.push({
        path: file.path,
        reason: isTextFile(file.path)
          ? "Context size budget"
          : "Binary or unsupported text format",
      });
      continue;
    }
    const text = await file.blob.text();
    let longestFence = 2;
    for (const match of text.matchAll(/`+/g))
      longestFence = Math.max(longestFence, match[0].length);
    const fence = "`".repeat(longestFence + 1);
    if (
      !append(`\n\n## ${cleanName(file.path)}\n\n${fence}\n${text}\n${fence}\n`)
    )
      omitted.push({ path: file.path, reason: "Context size budget" });
  }
  if (omitted.length && append("\n\n## Omitted files\n")) {
    for (const file of omitted)
      if (!append(`- \`${cleanName(file.path)}\`: ${file.reason}\n`)) break;
  }
  return sections.join("");
}

export async function importGitHub(
  input: string,
  onProgress: (label: string) => void,
): Promise<{ files: WorkspaceFile[]; name: string }> {
  const match = input
    .trim()
    .match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
  if (!match)
    throw new Error(
      "Enter a public repository URL, such as https://github.com/owner/repository.",
    );
  const [, owner, repo] = match;
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const request = async (path: string) => {
    const response = await fetch(
      `https://api.github.com/repos/${owner}/${repo}${path}`,
      { headers },
    );
    if (!response.ok)
      throw new Error(
        response.status === 403
          ? "GitHub rate limit reached. Try again later, or upload a downloaded ZIP."
          : "Could not read this repository. Check that it exists and is public.",
      );
    return response.json();
  };
  onProgress("Reading repository...");
  const repository = await request("");
  const commit = await request(
    `/commits/${encodeURIComponent(repository.default_branch)}`,
  );
  const tree = await request(
    `/git/trees/${encodeURIComponent(commit.sha)}?recursive=1`,
  );
  const entries = (
    tree.tree as { path: string; type: string; size?: number; mode: string }[]
  ).filter((file) => file.type === "blob" && file.mode !== "120000");
  if (tree.truncated || entries.length > 500)
    throw new Error(
      "This repository has too many files. Upload a ZIP with up to 500 files instead.",
    );
  if (entries.reduce((sum, item) => sum + (item.size || 0), 0) > MAX_UPLOAD)
    throw new Error(
      "This repository is larger than 50 MB. Upload a smaller folder instead.",
    );
  const files: WorkspaceFile[] = [];
  for (let start = 0; start < entries.length; start += 6) {
    const batch = await Promise.all(
      entries.slice(start, start + 6).map(async (entry) => {
        const response = await fetch(
          `https://raw.githubusercontent.com/${owner}/${repo}/${commit.sha}/${entry.path.split("/").map(encodeURIComponent).join("/")}`,
        );
        if (!response.ok)
          throw new Error(
            `Could not download ${entry.path}. Please try again.`,
          );
        const blob = await response.blob();
        return { path: entry.path, blob, original: blob };
      }),
    );
    files.push(...batch);
    onProgress(`Importing files ${files.length} of ${entries.length}...`);
  }
  return { files, name: `${repo}.zip` };
}

export function exampleFiles(): WorkspaceFile[] {
  const content: Record<string, string> = {
    "README.md":
      "# A lighter file handoff\n\nWelcome to your ZipLink workspace. Everything you need, in one simple link.\n\n## Make yourself at home\n\n- Browse files in the explorer\n- Preview Markdown and syntax-highlighted code\n- Edit a file, save it locally, and compare changes\n- Export the complete project or its context\n\n## Built with care\n\nSmall details. Less friction. Better handoffs.\n\n```bash\nnpm install\nnpm run dev\n```\n\nYour files stay in your control.\n",
    "src/App.tsx":
      "import { useState } from 'react';\nimport './styles.css';\n\nexport default function App() {\n  const [count, setCount] = useState(0);\n\n  return (\n    <main className=\"welcome\">\n      <h1>Good things start with a link.</h1>\n      <p>A little less friction. A lot more possibility.</p>\n      <button onClick={() => setCount(count + 1)}>\n        You clicked {count} times\n      </button>\n    </main>\n  );\n}\n",
    "src/styles.css":
      ':root {\n  font-family: "DM Sans", sans-serif;\n  color: #192235;\n  background: #f7f8fc;\n}\n\n.welcome {\n  max-width: 720px;\n  margin: 100px auto;\n  text-align: center;\n}\n\nbutton {\n  border: 0;\n  border-radius: 8px;\n  padding: 12px 20px;\n  color: white;\n  background: #3465ee;\n  cursor: pointer;\n}\n',
    "package.json": JSON.stringify(
      {
        name: "a-fresh-start",
        version: "1.0.0",
        private: true,
        scripts: { dev: "vite", build: "vite build" },
        dependencies: {
          react: "^19.0.0",
          "react-dom": "^19.0.0",
          vite: "^7.0.0",
        },
      },
      null,
      2,
    ),
    ".gitignore": "node_modules\ndist\n.env\n.DS_Store\n",
  };
  return Object.entries(content).map(([path, text]) => {
    const blob = new Blob([text], { type: "text/plain" });
    return { path, blob, original: blob };
  });
}

