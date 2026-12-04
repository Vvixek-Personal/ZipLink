# ZipLink

ZipLink turns a ZIP archive, a folder, images, a PDF or a public GitHub repository into an
unlisted, expiring share link with a browsable file explorer, Markdown and code previews,
QR codes and a deterministic `context.md` export.

The app is built with **Next.js 16 (App Router)** and stores shares in **Firestore**,
accessed directly from the browser and protected by [`firestore.rules`](./firestore.rules).

## Getting started

```bash
npm install
npm run dev        # http://localhost:3000
```

| Script              | What it does                         |
| ------------------- | ------------------------------------ |
| `npm run dev`       | Start the dev server on `0.0.0.0`     |
| `npm run build`     | Production build                     |
| `npm start`         | Serve the production build (`PORT`, default 3000) |
| `npm run lint`      | ESLint (Next.js core-web-vitals)     |
| `npm run typecheck` | `tsc --noEmit`                       |

No environment variables are required. The Firebase web config is read from
[`firebase-applet-config.json`](./firebase-applet-config.json).

## How sharing works

1. Files are zipped in the browser (or a dropped ZIP is used as-is).
2. With a password, the archive is encrypted client-side with AES-GCM using a key derived via PBKDF2.
   The password never leaves the browser.
3. A share document is written to `shares/{shareId}` (a random 24-character ID), and the
   archive is uploaded as base64 chunks of up to 550 KB to `shares/{shareId}/chunks/c_{i}`.
4. The link `/s/{shareId}` downloads the chunks, decrypts if needed, and opens the files in the explorer.

Limits: 50 MB compressed per share, up to 500 files, and expiry after 24 hours, 7 days or 30 days.

Firestore rules make shares **unlisted** (readable only by exact ID), **immutable** (no updates or
deletes), and make chunks unreadable after expiry. Because of that, a link can't be revoked
early. On the **Active shares** page (`/shares`), "Remove" only hides a share from that browser's
list.

## Project layout

```
src/app/                       Next.js routes (/, /s/[id], /shares) and global styles
src/app/api/github/fetch-zip   Server-side proxy that downloads a public GitHub repo as a ZIP
src/app/api/health             Health check
src/components/ziplink/        The ZipLink client app (rendered client-side only)
src/lib/firebase.ts            Firebase / Firestore initialisation
src/lib/shares.ts              Firestore share storage (create, upload, read, status)
firestore.rules                Firestore security rules for shares
```

## Deploying

Any Node.js host that can run `npm run build && npm start` works (Cloud Run, Vercel, etc.).
Share data lives in Firestore, so the server is stateless.
