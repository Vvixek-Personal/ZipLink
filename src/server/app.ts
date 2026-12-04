import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { zipSync } from 'fflate';
import { loadConfig, type ZipLinkConfig } from './config.ts';
import { downloadGitHubRepository } from './githubImport.ts';
import { parseGitHubRepository } from '../shared/github.ts';
import {
  createStorageProvider,
  GcsFirestoreStorageProvider,
  isSafeStorageId,
  LocalStorageProvider,
  type StorageProvider,
} from './storage.ts';
import { safelyExtractZipToTempDir, ZipExtractionError } from './zipExtractor.ts';
import {
  buildContextMarkdown,
  buildManifestJson,
  type TextFileContentInput,
} from '../shared/contextBuilder.ts';
import {
  classifyTextContent,
  computeExtendedExpiry,
  detectSensitiveFilenames,
  isValidExpiryOption,
  resolveExpiryTimestamp,
  sanitizeArchiveFilename,
  sanitizeContentDispositionFilename,
  formatBytes,
  validateArchiveEntryPath,
} from '../shared/zipSecurity.ts';
import { hasPdfMagicHeader, isPdfFilename } from '../shared/pdfUtils.ts';
import {
  buildShareMarkdownDocument,
  DEFAULT_SSR_HTML_SHELL,
  injectSsrIntoIndexTemplate,
  renderShareErrorSsrBody,
  renderShareLockedSsrBody,
  renderShareSsrBody,
  wantsPlainMarkdown,
} from './shareHtml.ts';
import { searchShareTextEntries } from '../shared/contentSearch.ts';
import {
  createShareAccessToken,
  hashSharePassword,
  validateSharePasswordInput,
  verifyShareAccessToken,
  verifySharePassword,
} from './shareAuth.ts';
import type {
  ExpiryOption,
  FileConflictPayload,
  PublicShareMetadata,
  ShareFileEntry,
  ShareLockedPayload,
  ShareRecord,
  UploadSuccessPayload,
} from '../shared/types.ts';

function sha256Hex(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return crypto.timingSafeEqual(bufA, bufB);
}

function stripPrivateShareFields(record: ShareRecord, serverNowMs?: number): PublicShareMetadata {
  const {
    deleteTokenHash: _omittedDelete,
    editTokenHash: _omittedEdit,
    passwordHash,
    ...publicMeta
  } = record;
  const cleaned: PublicShareMetadata = {
    ...publicMeta,
    isPasswordProtected: Boolean(passwordHash),
  };
  return serverNowMs !== undefined ? { ...cleaned, serverNowMs } : cleaned;
}

function extractEditToken(req: Request): string {
  const authHeader = req.get('authorization');
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^Bearer\s+/i, '').trim();
  }
  const headerToken = req.get('x-edit-token');
  if (headerToken) {
    return headerToken.trim();
  }
  return '';
}

function extractShareAccessToken(req: Request, allowBearerFallback = true): string {
  const shareHeader = req.get('x-share-token');
  if (shareHeader) {
    return shareHeader.trim();
  }
  if (allowBearerFallback) {
    const authHeader = req.get('authorization');
    if (authHeader && /^Bearer\s+/i.test(authHeader)) {
      return authHeader.replace(/^Bearer\s+/i, '').trim();
    }
  }
  return '';
}

function resolveBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL') {
    return configured.replace(/\/+$/, '');
  }
  const protoHeader = req.get('x-forwarded-proto');
  const proto = protoHeader ? protoHeader.split(',')[0].trim() : req.protocol || 'http';
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

export interface RenderHtmlShellPayload {
  statusCode: number;
  title: string;
  description: string;
  rootHtml: string;
  alternateMdUrl?: string;
  includeRobotsNoindex?: boolean;
}

export interface CreateAppOptions {
  config?: Partial<ZipLinkConfig>;
  storage?: StorageProvider;
  disableRateLimit?: boolean;
  githubFetch?: typeof fetch;
  now?: () => number;
  signingSecret?: string;
  renderHtmlShell?: (
    req: Request,
    res: Response,
    payload: RenderHtmlShellPayload,
  ) => Promise<void>;
}

function setPublicReadCors(res: Response) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Share-Token, Authorization');
  res.setHeader('Vary', 'Accept');
}

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export async function createZipLinkApp(options: CreateAppOptions = {}): Promise<{
  app: Express;
  config: ZipLinkConfig;
  storage: StorageProvider;
  isCloudClientMode: boolean;
}> {
  const config = loadConfig(options.config);
  const explicitLocalTest = Boolean(options.storage || options.config?.dataDir);
  const storage = options.storage ?? createStorageProvider(config);
  let isCloudClientMode = false;

  if (!options.storage && storage instanceof GcsFirestoreStorageProvider) {
    const check = await storage.verifyAvailable();
    if (!check.ok) {
      console.warn(
        `[ZipLink] Server GCS/Firestore unavailable (${check.reason}); using client Cloud Firestore mode (no local disk storage).`,
      );
      isCloudClientMode = true;
      config.storageDriver = 'local';
    }
  } else if (!explicitLocalTest && config.storageDriver !== 'gcs') {
    isCloudClientMode = true;
  }

  if (!isCloudClientMode) {
    await storage.init();
  }

  const nowFn = options.now ?? (() => Date.now());
  const signingSecret =
    options.signingSecret?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.ZIPLINK_SESSION_SECRET?.trim() ||
    crypto.randomBytes(32).toString('hex');
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Track shares expired via lookupActiveShare so immediate SSR->SPA follow-ups consistently receive 410 instead of 404
  const recentlyExpiredIds = new Set<string>();
  const markRecentlyExpired = (id: string) => {
    recentlyExpiredIds.add(id);
    if (recentlyExpiredIds.size > 2000) {
      const oldest = recentlyExpiredIds.values().next().value;
      if (oldest) recentlyExpiredIds.delete(oldest);
    }
  };

  // Per-share lock queue to serialize writes and prevent optimistic-concurrency races
  const shareLocks = new Map<string, Promise<void>>();
  async function withShareLock<T>(shareId: string, task: () => Promise<T>): Promise<T> {
    const previous = shareLocks.get(shareId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current, () => current);
    shareLocks.set(shareId, tail);

    await previous.catch(() => undefined);
    try {
      return await task();
    } finally {
      release();
      if (shareLocks.get(shareId) === tail) {
        shareLocks.delete(shareId);
      }
    }
  }

  // Global security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Robots policy: permit reading unlisted /s/ share links directly while blocking /api/ and /delete/
  app.get('/robots.txt', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(
      ['User-agent: *', 'Allow: /s/', 'Disallow: /api/', 'Disallow: /delete/', ''].join('\n'),
    );
  });

  // Noindex & no-store headers on unlisted share and API routes (allow link-following for AI fetchers)
  app.use(['/api/shares', '/s', '/delete'], (_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Serve bundled browser OCR runtime & English language data strictly from local node_modules
  // so optional OCR never contacts external CDNs or third-party services.
  const tesseractWorkerPath = path.resolve(
    process.cwd(),
    'node_modules/tesseract.js/dist/worker.min.js',
  );
  const tesseractCoreDir = path.resolve(process.cwd(), 'node_modules/tesseract.js-core');
  const tesseractEngDataPath = path.resolve(
    process.cwd(),
    'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  );

  app.get('/ocr-assets/worker.min.js', (_req, res) => {
    if (!fs.existsSync(tesseractWorkerPath)) {
      res.status(404).type('text/plain').send('OCR worker not available.');
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('application/javascript; charset=utf-8').sendFile(tesseractWorkerPath);
  });

  app.use(
    '/ocr-assets/core',
    express.static(tesseractCoreDir, {
      index: false,
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.wasm')) {
          res.setHeader('Content-Type', 'application/wasm');
        }
      },
    }),
  );

  app.get('/ocr-assets/tessdata/eng.traineddata.gz', (_req, res) => {
    if (!fs.existsSync(tesseractEngDataPath)) {
      res.status(404).type('text/plain').send('English OCR traineddata not available.');
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Content-Type', 'application/gzip');
    res.sendFile(tesseractEngDataPath);
  });

  // Size JSON body limit to comfortably accept text edits up to maxTextPreviewBytes
  const jsonBodyLimitBytes = Math.max(1024 * 1024, Math.ceil(config.maxTextPreviewBytes * 1.5));
  app.use(express.json({ limit: jsonBodyLimitBytes }));

  const uploadTempRoot = path.join(os.tmpdir(), 'ziplink-uploads');
  await fsp.mkdir(uploadTempRoot, { recursive: true });

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => {
        cb(null, uploadTempRoot);
      },
      filename: (_req, _file, cb) => {
        cb(null, `${crypto.randomUUID()}.upload`);
      },
    }),
    limits: {
      fileSize: config.maxCompressedBytes,
      files: 30,
      fields: 10,
    },
  });

  const SAFE_IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;

  function detectSafeRasterImageMime(buf: Buffer): string | null {
    if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
      return 'image/png';
    }
    if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return 'image/jpeg';
    }
    if (buf.length >= 6 && buf.subarray(0, 6).toString('ascii') === 'GIF87a' || (buf.length >= 6 && buf.subarray(0, 6).toString('ascii') === 'GIF89a')) {
      return 'image/gif';
    }
    if (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'image/webp';
    }
    return null;
  }

  const uploadLimiter = options.disableRateLimit
    ? (_req: Request, _res: Response, next: NextFunction) => next()
    : rateLimit({
        windowMs: config.uploadRateLimitWindowMs,
        max: config.uploadRateLimitMax,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          error: 'Upload rate limit reached. Please wait a few minutes before uploading again.',
        },
      });

  const readDeleteLimiter = options.disableRateLimit
    ? (_req: Request, _res: Response, next: NextFunction) => next()
    : rateLimit({
        windowMs: 60 * 1000,
        max: 240,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          error: 'Too many requests. Please slow down and try again shortly.',
        },
      });

  const unlockLimiter = options.disableRateLimit
    ? (_req: Request, _res: Response, next: NextFunction) => next()
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 20,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          error: 'Too many unlock attempts. Please wait a few minutes before trying again.',
        },
      });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      storageDriver: isCloudClientMode ? 'firestore-client' : storage.driverName,
    });
  });

  app.get('/api/limits', (_req, res) => {
    res.json({
      maxCompressedBytes: config.maxCompressedBytes,
      maxExtractedBytes: config.maxExtractedBytes,
      maxEntryCount: config.maxEntryCount,
      maxContextMdBytes: config.maxContextMdBytes,
      maxTextPreviewBytes: config.maxTextPreviewBytes,
      storageDriver: isCloudClientMode ? 'firestore-client' : storage.driverName,
    });
  });

  // Stateless in-memory GitHub archive fetcher (never persists archives on local disk)
  app.post(
    '/api/github/fetch-zip',
    uploadLimiter,
    asyncHandler(async (req, res) => {
      const rawUrl = typeof (req.body as { url?: unknown } | null)?.url === 'string'
        ? (req.body as { url: string }).url
        : '';
      const repository = parseGitHubRepository(rawUrl);
      if (!repository) {
        res.status(400).json({
          error: 'Paste a public repository URL such as https://github.com/owner/repo.',
        });
        return;
      }
      const { owner, repo } = repository;
      const fetcher = options.githubFetch ?? fetch;
      const signal = AbortSignal.timeout(90_000);
      try {
        const ghRes = await fetcher(`https://codeload.github.com/${owner}/${repo}/zip/HEAD`, {
          signal,
          redirect: 'error',
          headers: { 'User-Agent': 'ZipLink', Accept: 'application/zip' },
        });
        if (!ghRes.ok) {
          await ghRes.body?.cancel();
          if (ghRes.status === 404) {
            res.status(404).json({
              error: 'Repository not found. Check the URL and make sure the repository is public.',
            });
            return;
          }
          if (ghRes.status === 429 || ghRes.status === 403) {
            res.status(429).json({
              error: 'GitHub is limiting requests. Please try again later.',
            });
            return;
          }
          res.status(502).json({ error: 'GitHub could not provide this repository.' });
          return;
        }
        const declaredLen = Number(ghRes.headers.get('content-length') || 0);
        if (declaredLen > config.maxCompressedBytes) {
          await ghRes.body?.cancel();
          res.status(413).json({
            error: `Repository archive exceeds the ${formatBytes(config.maxCompressedBytes)} upload limit.`,
          });
          return;
        }
        const chunks: Uint8Array[] = [];
        let total = 0;
        if (!ghRes.body) {
          res.status(502).json({ error: 'GitHub returned an empty archive.' });
          return;
        }
        const reader = ghRes.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            total += value.byteLength;
            if (total > config.maxCompressedBytes) {
              await reader.cancel();
              res.status(413).json({
                error: `Repository archive exceeds the ${formatBytes(config.maxCompressedBytes)} upload limit.`,
              });
              return;
            }
            chunks.push(value);
          }
        }
        const buf = Buffer.concat(chunks);
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Length', String(buf.length));
        res.setHeader('Cache-Control', 'no-store');
        res.send(buf);
      } catch {
        res.status(502).json({
          error: 'Unable to download from GitHub right now. Try uploading a ZIP instead.',
        });
      }
    }),
  );

  app.use('/api/shares', (req, res, next) => {
    if (isCloudClientMode) {
      res.status(501).json({
        error: 'Local server storage is disabled. ZipLink shares are stored directly in Cloud Firestore.',
      });
      return;
    }
    next();
  });

  async function lookupActiveShare(
    shareId: string,
  ): Promise<
    | { ok: true; share: ShareRecord }
    | { ok: false; status: 404 | 410; message: string }
  > {
    if (!isSafeStorageId(shareId)) {
      return { ok: false, status: 404, message: 'Share link not found.' };
    }

    const record = await storage.getShare(shareId);
    if (!record) {
      if (recentlyExpiredIds.has(shareId)) {
        return {
          ok: false,
          status: 410,
          message: 'This share link has expired and its files were deleted.',
        };
      }
      return {
        ok: false,
        status: 404,
        message: 'This share link does not exist or has been deleted.',
      };
    }

    if (record.expiresAtMs <= nowFn()) {
      markRecentlyExpired(shareId);
      await storage.deleteShare(shareId).catch(() => undefined);
      return {
        ok: false,
        status: 410,
        message: 'This share link has expired and its files were deleted.',
      };
    }

    return { ok: true, share: record };
  }

  async function resolveActiveShareOrRespond(
    shareId: string,
    res: Response,
  ): Promise<ShareRecord | null> {
    const result = await lookupActiveShare(shareId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.message });
      return null;
    }
    return result.share;
  }

  function verifyEditAuthorizationOrRespond(
    req: Request,
    res: Response,
    record: ShareRecord,
  ): boolean {
    const rawToken = extractEditToken(req);
    if (!rawToken || rawToken.length < 16) {
      res.status(401).json({
        error: 'An owner edit token is required to modify files in this share.',
      });
      return false;
    }
    if (!record.editTokenHash) {
      res.status(403).json({
        error: 'This share does not support owner editing.',
      });
      return false;
    }
    const candidateHash = sha256Hex(rawToken);
    if (!timingSafeHexEqual(candidateHash, record.editTokenHash)) {
      res.status(403).json({
        error: 'Invalid owner edit token. Public share links are read-only.',
      });
      return false;
    }
    return true;
  }

  function isShareReadAuthorized(
    req: Request,
    record: ShareRecord,
    allowBearerFallback = true,
  ): boolean {
    if (!record.passwordHash) return true;
    const token = extractShareAccessToken(req, allowBearerFallback);
    return verifyShareAccessToken({
      token,
      shareId: record.shareId,
      passwordHash: record.passwordHash,
      signingSecret,
      nowMs: nowFn(),
    });
  }

  function buildLockedPayload(record: ShareRecord): ShareLockedPayload {
    return {
      error: 'This share is password-protected. Enter the password to unlock.',
      requiresPassword: true,
      shareId: record.shareId,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
      expiresAtMs: record.expiresAtMs,
      expiryOption: record.expiryOption,
      serverNowMs: nowFn(),
    };
  }

  function verifyShareReadAuthorizationOrRespond(
    req: Request,
    res: Response,
    record: ShareRecord,
    allowBearerFallback = true,
  ): boolean {
    if (isShareReadAuthorized(req, record, allowBearerFallback)) {
      return true;
    }
    res.status(401).json(buildLockedPayload(record));
    return false;
  }

  async function rebuildGeneratedOutputsForShare(
    share: ShareRecord,
    updatedFiles: ShareFileEntry[],
    overrideContent?: { fileId: string; content: string },
  ): Promise<{
    updatedShare: ShareRecord;
    contextMd: string;
    manifestJson: string;
  }> {
    const entries: TextFileContentInput[] = await Promise.all(
      updatedFiles.map(async (file) => {
        if (!file.isText || file.sizeBytes > config.maxTextPreviewBytes) {
          return { file, textContent: null };
        }
        if (overrideContent && overrideContent.fileId === file.id) {
          return { file, textContent: overrideContent.content };
        }
        const content = await storage.getTextFileContent(
          share.shareId,
          file.id,
          config.maxTextPreviewBytes,
        );
        return { file, textContent: content };
      }),
    );

    const totalExtractedBytes = updatedFiles.reduce((sum, f) => sum + f.sizeBytes, 0);

    const contextResult = buildContextMarkdown({
      shareId: share.shareId,
      archiveName: share.archiveName,
      createdAt: share.createdAt,
      expiresAt: share.expiresAt,
      entries,
      maxContextBytes: config.maxContextMdBytes,
    });

    const manifestJson = buildManifestJson({
      shareId: share.shareId,
      archiveName: share.archiveName,
      createdAt: share.createdAt,
      expiresAt: share.expiresAt,
      totalExtractedBytes,
      sensitiveWarnings: share.sensitiveWarnings,
      files: contextResult.updatedFiles,
    });

    const updatedShare: ShareRecord = {
      ...share,
      totalFiles: contextResult.updatedFiles.length,
      totalExtractedBytes,
      contextIncludedCount: contextResult.includedCount,
      contextOmittedCount: contextResult.omittedCount,
      files: contextResult.updatedFiles,
    };

    return {
      updatedShare,
      contextMd: contextResult.contextMd,
      manifestJson,
    };
  }

  // Upload & extract ZIP / PDF / Image collection endpoint
  app.post(
    ['/api/shares', '/api/shares/github'],
    uploadLimiter,
    asyncHandler(async (req, res, next) => {
      if (req.path !== '/api/shares/github') return next();
      if (typeof req.body?.url !== 'string') {
        res.status(400).json({ error: 'A public GitHub repository URL is required.' });
        return;
      }
      const preflightPasswordCheck = validateSharePasswordInput(req.body?.password);
      if (preflightPasswordCheck.error) {
        res.status(400).json({ error: preflightPasswordCheck.error });
        return;
      }
      const destination = path.join(uploadTempRoot, `${crypto.randomUUID()}.upload`);
      try {
        const downloaded = await downloadGitHubRepository(
          req.body.url, destination, config.maxCompressedBytes, options.githubFetch,
        );
        // Feed the downloaded archive through the same extraction, storage and cleanup path as uploads.
        req.files = { archive: [{
          path: destination,
          originalname: downloaded.archiveName,
          size: downloaded.size,
        } as Express.Multer.File] };
        next();
      } catch (error) {
        if (error instanceof ZipExtractionError) {
          res.status(error.statusCode).json({ error: error.message });
          return;
        }
        throw error;
      }
    }),
    (req, res, next) => {
      if (req.path === '/api/shares/github') return next();
      upload.fields([
        { name: 'archive', maxCount: 1 },
        { name: 'images', maxCount: 30 },
      ])(req, res, (err: unknown) => {
        if (!err) {
          next();
          return;
        }
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({
              error: `Uploaded file exceeds the ${formatBytes(config.maxCompressedBytes)} compressed size limit.`,
            });
            return;
          }
          if (err.code === 'LIMIT_FILE_COUNT') {
            res.status(413).json({
              error: 'Choose up to 30 images per share.',
            });
            return;
          }
          res.status(400).json({ error: `Upload error: ${err.message}` });
          return;
        }
        next(err);
      });
    },
    async (req, res, next) => {
      const fileMap = (req.files ?? {}) as {
        archive?: Express.Multer.File[];
        images?: Express.Multer.File[];
      };
      const uploadedFiles = [...(fileMap.archive ?? []), ...(fileMap.images ?? [])];
      if (uploadedFiles.length === 0) {
        res.status(400).json({
          error: 'Please select a .zip archive, .pdf document, or image(s) to upload.',
        });
        return;
      }

      const rawExpiry =
        typeof req.body?.expiry === 'string' ? req.body.expiry.trim().toLowerCase() : req.body?.expiry;
      const expiryOption: ExpiryOption = isValidExpiryOption(rawExpiry) ? rawExpiry : '7d';

      const extractTempDir = path.join(os.tmpdir(), `ziplink-extract-${crypto.randomUUID()}`);

      try {
        const passwordCheck = validateSharePasswordInput(req.body?.password);
        if (passwordCheck.error) {
          res.status(400).json({ error: passwordCheck.error });
          return;
        }
        const passwordHash = passwordCheck.password
          ? await hashSharePassword(passwordCheck.password)
          : null;

        const totalUploadBytes = uploadedFiles.reduce((sum, f) => sum + f.size, 0);
        if (totalUploadBytes > config.maxCompressedBytes) {
          res.status(413).json({
            error: `Upload (${formatBytes(totalUploadBytes)}) exceeds the ${formatBytes(config.maxCompressedBytes)} upload size limit.`,
          });
          return;
        }

        const singleFile = uploadedFiles.length === 1 ? uploadedFiles[0] : null;
        const firstArchiveName = sanitizeArchiveFilename(uploadedFiles[0].originalname || 'archive.zip');
        let archiveName = firstArchiveName;
        let extractedFiles: TextFileContentInput[];
        let extractedBlobPaths: Map<string, string>;
        let totalExtractedBytes: number;

        const readHeadBytes = async (filePath: string, len = 1024): Promise<Buffer> => {
          const headHandle = await fsp.open(filePath, 'r');
          try {
            const headBuf = Buffer.alloc(len);
            const { bytesRead } = await headHandle.read(headBuf, 0, len, 0);
            return headBuf.subarray(0, bytesRead);
          } finally {
            await headHandle.close();
          }
        };

        const firstHeader = await readHeadBytes(uploadedFiles[0].path, 1024);
        const looksLikePdfByName = Boolean(singleFile && isPdfFilename(singleFile.originalname || ''));
        const hasPdfHeader = Boolean(singleFile && hasPdfMagicHeader(firstHeader));
        const looksLikeImageSet =
          uploadedFiles.length > 1 ||
          Boolean(
            singleFile &&
              (SAFE_IMAGE_EXT.test(singleFile.originalname || '') ||
                detectSafeRasterImageMime(firstHeader) !== null),
          );

        if (singleFile && (looksLikePdfByName || hasPdfHeader)) {
          if (!hasPdfHeader) {
            res.status(400).json({
              error: 'The uploaded .pdf file is missing a valid %PDF- header and was rejected.',
            });
            return;
          }
          if (singleFile.size === 0) {
            res.status(400).json({ error: 'The uploaded PDF file is empty.' });
            return;
          }
          if (singleFile.size > config.maxExtractedBytes) {
            res.status(413).json({
              error: `PDF exceeds the ${formatBytes(config.maxExtractedBytes)} storage limit.`,
            });
            return;
          }

          const pdfNameCandidate = isPdfFilename(archiveName) ? archiveName : `${archiveName}.pdf`;
          const pathCheck = validateArchiveEntryPath(pdfNameCandidate);
          const safeEntryName =
            pathCheck.valid && pathCheck.normalizedPath ? pathCheck.normalizedPath : 'document.pdf';

          const sha256 = await new Promise<string>((resolve, reject) => {
            const hash = crypto.createHash('sha256');
            const rs = fs.createReadStream(singleFile.path);
            rs.on('data', (chunk) => hash.update(chunk));
            rs.on('error', reject);
            rs.on('end', () => resolve(hash.digest('hex')));
          });

          const fileId = crypto.randomUUID();
          const pdfEntry: ShareFileEntry = {
            id: fileId,
            relativePath: safeEntryName,
            sizeBytes: singleFile.size,
            sha256,
            originalSizeBytes: singleFile.size,
            originalSha256: sha256,
            version: 1,
            isEdited: false,
            lastModifiedAt: null,
            isText: false,
            isActiveContent: false,
            includedInContextMd: false,
            omissionReason: 'PDF document (open in ZipLink PDF Reader)',
          };

          extractedFiles = [{ file: pdfEntry, textContent: null }];
          extractedBlobPaths = new Map([[fileId, singleFile.path]]);
          totalExtractedBytes = singleFile.size;
        } else if (looksLikeImageSet && !(singleFile && /\.zip$/i.test(singleFile.originalname || ''))) {
          if (uploadedFiles.length > 30) {
            res.status(413).json({ error: 'Choose up to 30 images per share.' });
            return;
          }
          if (uploadedFiles.some((f) => f.size === 0)) {
            res.status(400).json({ error: 'Empty files cannot be shared.' });
            return;
          }
          if (totalUploadBytes > config.maxExtractedBytes) {
            res.status(413).json({
              error: `Images exceed the ${formatBytes(config.maxExtractedBytes)} storage limit.`,
            });
            return;
          }

          extractedFiles = [];
          extractedBlobPaths = new Map();
          totalExtractedBytes = 0;
          const seenNames = new Set<string>();

          for (const imgFile of uploadedFiles) {
            const rawName = sanitizeArchiveFilename(imgFile.originalname || 'image.png');
            if (!SAFE_IMAGE_EXT.test(rawName)) {
              res.status(400).json({
                error: 'Use a ZIP archive, PDF document, or PNG, JPG, WebP, or GIF image.',
              });
              return;
            }
            const head = await readHeadBytes(imgFile.path, 32);
            if (!detectSafeRasterImageMime(head)) {
              res.status(400).json({
                error: `"${rawName}" is not a valid PNG, JPG, WebP, or GIF image.`,
              });
              return;
            }
            const pathCheck = validateArchiveEntryPath(rawName);
            if (!pathCheck.valid || !pathCheck.normalizedPath) {
              res.status(400).json({
                error: 'This filename is not supported. Rename the file and try again.',
              });
              return;
            }

            let candidateName = pathCheck.normalizedPath;
            let suffix = 2;
            while (seenNames.has(candidateName)) {
              candidateName = pathCheck.normalizedPath.replace(/(\.[^.]+)$/, `-${suffix++}$1`);
            }
            seenNames.add(candidateName);

            const sha256 = await new Promise<string>((resolve, reject) => {
              const hash = crypto.createHash('sha256');
              const rs = fs.createReadStream(imgFile.path);
              rs.on('data', (chunk) => hash.update(chunk));
              rs.on('error', reject);
              rs.on('end', () => resolve(hash.digest('hex')));
            });

            const fileId = crypto.randomUUID();
            const entry: ShareFileEntry = {
              id: fileId,
              relativePath: candidateName,
              sizeBytes: imgFile.size,
              sha256,
              originalSizeBytes: imgFile.size,
              originalSha256: sha256,
              version: 1,
              isEdited: false,
              lastModifiedAt: null,
              isText: false,
              isActiveContent: false,
              includedInContextMd: false,
              omissionReason: 'binary file',
            };
            extractedFiles.push({ file: entry, textContent: null });
            extractedBlobPaths.set(fileId, imgFile.path);
            totalExtractedBytes += imgFile.size;
          }

          if (uploadedFiles.length > 1) {
            archiveName = `${firstArchiveName.replace(/\.[^.]+$/, '')} collection`;
          }
        } else {
          const zipFile = uploadedFiles[0];
          const extracted = await safelyExtractZipToTempDir({
            zipFilePath: zipFile.path,
            extractTempDir,
            limits: {
              maxExtractedBytes: config.maxExtractedBytes,
              maxEntryCount: config.maxEntryCount,
              maxTextPreviewBytes: config.maxTextPreviewBytes,
            },
          });
          extractedFiles = extracted.files;
          extractedBlobPaths = extracted.extractedBlobPaths;
          totalExtractedBytes = extracted.totalExtractedBytes;
        }

        const shareId = crypto.randomBytes(24).toString('base64url');
        const deleteToken = crypto.randomBytes(32).toString('base64url');
        const deleteTokenHash = sha256Hex(deleteToken);
        const editToken = crypto.randomBytes(32).toString('base64url');
        const editTokenHash = sha256Hex(editToken);

        const createdMs = nowFn();
        const createdAt = new Date(createdMs).toISOString();
        const { expiresAtMs, expiresAt } = resolveExpiryTimestamp(expiryOption, createdMs);

        const sensitiveWarnings = detectSensitiveFilenames(
          extractedFiles.map((item) => item.file.relativePath),
        );

        const contextResult = buildContextMarkdown({
          shareId,
          archiveName,
          createdAt,
          expiresAt,
          entries: extractedFiles,
          maxContextBytes: config.maxContextMdBytes,
        });

        const manifestJson = buildManifestJson({
          shareId,
          archiveName,
          createdAt,
          expiresAt,
          totalExtractedBytes,
          sensitiveWarnings,
          files: contextResult.updatedFiles,
        });

        const shareRecord: ShareRecord = {
          shareId,
          archiveName,
          createdAt,
          expiresAt,
          expiresAtMs,
          expiryOption,
          totalFiles: contextResult.updatedFiles.length,
          totalExtractedBytes,
          contextIncludedCount: contextResult.includedCount,
          contextOmittedCount: contextResult.omittedCount,
          sensitiveWarnings,
          files: contextResult.updatedFiles,
          deleteTokenHash,
          editTokenHash,
          passwordHash,
        };

        await storage.saveShare({
          share: shareRecord,
          blobTempPaths: extractedBlobPaths,
          contextMd: contextResult.contextMd,
          manifestJson,
        });

        const baseUrl = resolveBaseUrl(req);
        const payload: UploadSuccessPayload = {
          shareId,
          shareUrl: `${baseUrl}/s/${shareId}`,
          editUrl: `${baseUrl}/s/${shareId}#edit=${encodeURIComponent(editToken)}`,
          editToken,
          contextUrl: `${baseUrl}/s/${shareId}/context.md`,
          manifestUrl: `${baseUrl}/s/${shareId}/manifest.json`,
          deleteUrl: `${baseUrl}/delete/${shareId}?token=${encodeURIComponent(deleteToken)}`,
          deleteToken,
          createdAt,
          expiresAt,
          expiresAtMs,
          serverNowMs: nowFn(),
          expiryOption,
          archiveName,
          totalFiles: shareRecord.totalFiles,
          totalExtractedBytes: shareRecord.totalExtractedBytes,
          contextIncludedCount: shareRecord.contextIncludedCount,
          contextOmittedCount: shareRecord.contextOmittedCount,
          sensitiveWarnings,
          contextMd: contextResult.contextMd,
          isPasswordProtected: Boolean(passwordHash),
        };

        res.status(201).json(payload);
      } catch (err) {
        if (err instanceof ZipExtractionError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        next(err);
      } finally {
        await Promise.all(
          uploadedFiles.map((f) => fsp.unlink(f.path).catch(() => undefined)),
        );
        await fsp.rm(extractTempDir, { recursive: true, force: true }).catch(() => undefined);
      }
    },
  );

  // Share unlock endpoint (for password-protected shares)
  app.post(
    '/api/shares/:shareId/unlock',
    unlockLimiter,
    asyncHandler(async (req, res) => {
      setPublicReadCors(res);
      const share = await resolveActiveShareOrRespond(req.params.shareId, res);
      if (!share) return;

      if (!share.passwordHash) {
        res.json({
          unlocked: true,
          accessToken: '',
          share: stripPrivateShareFields(share, nowFn()),
        });
        return;
      }

      const candidate = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!candidate) {
        res.status(400).json({ error: 'Enter the share password to unlock.' });
        return;
      }

      const ok = await verifySharePassword(candidate, share.passwordHash);
      if (!ok) {
        res.status(401).json({ error: 'Incorrect password. Please check and try again.' });
        return;
      }

      const now = nowFn();
      const { token, tokenExpiresAtMs } = createShareAccessToken({
        shareId: share.shareId,
        passwordHash: share.passwordHash,
        signingSecret,
        nowMs: now,
        expiresAtMs: share.expiresAtMs,
      });

      res.json({
        unlocked: true,
        accessToken: token,
        tokenExpiresAtMs,
        share: stripPrivateShareFields(share, now),
      });
    }),
  );

  // Share metadata endpoint
  app.get(
    '/api/shares/:shareId',
    readDeleteLimiter,
    asyncHandler(async (req, res) => {
      setPublicReadCors(res);
      const share = await resolveActiveShareOrRespond(req.params.shareId, res);
      if (!share) return;
      if (!verifyShareReadAuthorizationOrRespond(req, res, share)) return;
      res.json(stripPrivateShareFields(share, nowFn()));
    }),
  );

  // Cross-file full-text search across readable text files in the share
  app.get(
    '/api/shares/:shareId/search',
    readDeleteLimiter,
    asyncHandler(async (req, res) => {
      setPublicReadCors(res);
      const share = await resolveActiveShareOrRespond(req.params.shareId, res);
      if (!share) return;
      if (!verifyShareReadAuthorizationOrRespond(req, res, share)) return;

      const rawQuery = typeof req.query.q === 'string' ? req.query.q : '';
      const trimmedQuery = rawQuery.trim();
      if (!trimmedQuery) {
        res.status(400).json({ error: 'Enter a search query.' });
        return;
      }
      if (trimmedQuery.length > 200) {
        res.status(400).json({ error: 'Search query cannot exceed 200 characters.' });
        return;
      }
      const caseSensitive =
        req.query.caseSensitive === '1' || req.query.caseSensitive === 'true';

      const textFiles = share.files.filter(
        (f) => f.isText && f.sizeBytes <= config.maxTextPreviewBytes,
      );
      const entries = await Promise.all(
        textFiles.map(async (file) => ({
          file,
          content: await storage.getTextFileContent(
            share.shareId,
            file.id,
            config.maxTextPreviewBytes,
          ),
        })),
      );

      const result = searchShareTextEntries({
        entries,
        query: trimmedQuery,
        caseSensitive,
        maxMatchesPerFile: 15,
        maxTotalMatches: 120,
      });
      res.json(result);
    }),
  );

  // Verify owner edit token endpoint
  app.post(
    '/api/shares/:shareId/edit-auth',
    readDeleteLimiter,
    asyncHandler(async (req, res) => {
      const share = await resolveActiveShareOrRespond(req.params.shareId, res);
      if (!share) return;
      if (!verifyShareReadAuthorizationOrRespond(req, res, share, false)) return;
      if (!verifyEditAuthorizationOrRespond(req, res, share)) return;
      res.json({ canEdit: true, shareId: share.shareId });
    }),
  );

  // Extend share expiry window in-place (requires owner edit token; NO wildcard CORS)
  app.post(
    '/api/shares/:shareId/expiry',
    readDeleteLimiter,
    asyncHandler(async (req, res) => {
      const { shareId } = req.params;
      if (!isSafeStorageId(shareId)) {
        res.status(404).json({ error: 'Share link not found.' });
        return;
      }

      const rawExpiry =
        typeof req.body?.expiry === 'string' ? req.body.expiry.trim().toLowerCase() : req.body?.expiry;
      if (!isValidExpiryOption(rawExpiry)) {
        res.status(400).json({ error: 'Choose a valid expiration window: 24h, 7d, or 30d.' });
        return;
      }

      await withShareLock(shareId, async () => {
        const share = await resolveActiveShareOrRespond(shareId, res);
        if (!share) return;

        if (!verifyShareReadAuthorizationOrRespond(req, res, share, false)) return;
        if (!verifyEditAuthorizationOrRespond(req, res, share)) return;

        const nowMs = nowFn();
        const extendedResult = computeExtendedExpiry({
          currentExpiresAtMs: share.expiresAtMs,
          currentOption: share.expiryOption,
          targetOption: rawExpiry,
          nowMs,
        });

        if (!extendedResult.extended) {
          res.status(400).json({
            error: `This share already expires later than ${rawExpiry} from now. Choose a longer expiration window to extend it.`,
          });
          return;
        }

        const nextShareBase: ShareRecord = {
          ...share,
          expiresAt: extendedResult.expiresAt,
          expiresAtMs: extendedResult.expiresAtMs,
          expiryOption: extendedResult.expiryOption,
        };

        const { updatedShare, contextMd, manifestJson } = await rebuildGeneratedOutputsForShare(
          nextShareBase,
          share.files,
        );

        await storage.updateShareMetadata({
          shareId: share.shareId,
          updatedShare,
          updatedContextMd: contextMd,
          updatedManifestJson: manifestJson,
        });

        recentlyExpiredIds.delete(share.shareId);

        res.json({
          share: stripPrivateShareFields(updatedShare, nowFn()),
          contextMd,
          manifestJson,
        });
      });
    }),
  );

  // Safe escaped-text preview endpoint (returns JSON string, never raw HTML)
  app.get(
    '/api/shares/:shareId/files/:fileId/preview',
    readDeleteLimiter,
    asyncHandler(async (req, res) => {
      setPublicReadCors(res);
      const share = await resolveActiveShareOrRespond(req.params.shareId, res);
      if (!share) return;
      if (!verifyShareReadAuthorizationOrRespond(req, res, share)) return;

    const fileEntry = share.files.find((f) => f.id === req.params.fileId);
    if (!fileEntry) {
      res.status(404).json({ error: 'File not found in this share.' });
      return;
    }

    if (!fileEntry.isText) {
      res.status(415).json({ error: 'Binary files cannot be previewed as text. Download the file instead.' });
      return;
    }

    if (fileEntry.sizeBytes > config.maxTextPreviewBytes) {
      res.status(413).json({
        error: `File exceeds the ${formatBytes(config.maxTextPreviewBytes)} inline preview limit. Download the file instead.`,
      });
      return;
    }

    const content = await storage.getTextFileContent(
      share.shareId,
      fileEntry.id,
      config.maxTextPreviewBytes,
    );
    if (content === null) {
      res.status(404).json({ error: 'Stored file contents were not found.' });
      return;
    }

    res.json({
      id: fileEntry.id,
      relativePath: fileEntry.relativePath,
      sizeBytes: fileEntry.sizeBytes,
      sha256: fileEntry.sha256,
      originalSha256: fileEntry.originalSha256,
      version: fileEntry.version,
      isEdited: fileEntry.isEdited,
      lastModifiedAt: fileEntry.lastModifiedAt,
      isActiveContent: fileEntry.isActiveContent,
      content,
    });
  }));

  // Original uploaded text content endpoint (for Diff vs Original and Restore confirmation)
  app.get(
    '/api/shares/:shareId/files/:fileId/original',
    readDeleteLimiter,
    asyncHandler(async (req, res) => {
      const share = await resolveActiveShareOrRespond(req.params.shareId, res);
      if (!share) return;
      if (!verifyShareReadAuthorizationOrRespond(req, res, share)) return;

    const fileEntry = share.files.find((f) => f.id === req.params.fileId);
    if (!fileEntry) {
      res.status(404).json({ error: 'File not found in this share.' });
      return;
    }

    if (!fileEntry.isText) {
      res.status(415).json({ error: 'Original text diff is only available for text files.' });
      return;
    }

    if (fileEntry.originalSizeBytes > config.maxTextPreviewBytes) {
      res.status(413).json({
        error: `Original file exceeds the ${formatBytes(config.maxTextPreviewBytes)} inline preview limit.`,
      });
      return;
    }

    const content = await storage.getOriginalTextFileContent(
      share.shareId,
      fileEntry.id,
      config.maxTextPreviewBytes,
    );
    if (content === null) {
      res.status(404).json({ error: 'Original file contents were not found.' });
      return;
    }

    res.json({
      id: fileEntry.id,
      relativePath: fileEntry.relativePath,
      sizeBytes: fileEntry.originalSizeBytes,
      sha256: fileEntry.originalSha256,
      content,
    });
  }));

  // Save edited text file (requires owner edit token + optimistic concurrency check)
  app.put(
    '/api/shares/:shareId/files/:fileId',
    readDeleteLimiter,
    asyncHandler(async (req, res) => {
      const { shareId, fileId } = req.params;
      if (!isSafeStorageId(shareId) || !isSafeStorageId(fileId)) {
        res.status(404).json({ error: 'Share or file not found.' });
        return;
      }

    const body = req.body as {
      content?: unknown;
      expectedSha256?: unknown;
      expectedVersion?: unknown;
    } | null;

    if (!body || typeof body.content !== 'string') {
      res.status(400).json({ error: 'Request body must include string field "content".' });
      return;
    }

    const nextContent = body.content;

    await withShareLock(shareId, async () => {
      const share = await resolveActiveShareOrRespond(shareId, res);
      if (!share) return;

      if (!verifyShareReadAuthorizationOrRespond(req, res, share, false)) return;
      if (!verifyEditAuthorizationOrRespond(req, res, share)) return;

      const fileIndex = share.files.findIndex((f) => f.id === fileId);
      if (fileIndex === -1) {
        res.status(404).json({ error: 'File not found in this share.' });
        return;
      }

      const currentFile = share.files[fileIndex];
      if (!currentFile.isText) {
        res.status(415).json({ error: 'Binary or non-text files are read-only and cannot be edited.' });
        return;
      }

      if (currentFile.sizeBytes > config.maxTextPreviewBytes) {
        res.status(413).json({
          error: `Files larger than ${formatBytes(config.maxTextPreviewBytes)} are read-only.`,
        });
        return;
      }

      const nextBuffer = Buffer.from(nextContent, 'utf8');
      if (nextBuffer.length > config.maxTextPreviewBytes) {
        res.status(413).json({
          error: `Edited content (${formatBytes(nextBuffer.length)}) exceeds the ${formatBytes(config.maxTextPreviewBytes)} per-file text limit.`,
        });
        return;
      }

      const nextTotalBytes = share.totalExtractedBytes - currentFile.sizeBytes + nextBuffer.length;
      if (nextTotalBytes > config.maxExtractedBytes) {
        res.status(413).json({
          error: `Saving would exceed the ${formatBytes(config.maxExtractedBytes)} archive size limit.`,
        });
        return;
      }

      const textCheck = classifyTextContent(currentFile.relativePath, nextBuffer);
      if (!textCheck.isText) {
        res.status(400).json({
          error: `Edited content is not valid UTF-8 text (${textCheck.reason || 'invalid characters'}).`,
        });
        return;
      }

      // Optimistic concurrency check against current saved sha256 and/or version
      const expectedSha256 = typeof body.expectedSha256 === 'string' ? body.expectedSha256 : null;
      const expectedVersion =
        typeof body.expectedVersion === 'number' && Number.isFinite(body.expectedVersion)
          ? body.expectedVersion
          : null;

      if (
        (expectedSha256 !== null && expectedSha256 !== currentFile.sha256) ||
        (expectedVersion !== null && expectedVersion !== currentFile.version)
      ) {
        const latestContent = await storage.getTextFileContent(
          share.shareId,
          currentFile.id,
          config.maxTextPreviewBytes,
        );
        const conflictPayload: FileConflictPayload = {
          error:
            'This file was modified elsewhere since you opened it. Review the latest saved version before overwriting.',
          conflict: true,
          currentSha256: currentFile.sha256,
          currentVersion: currentFile.version,
          currentContent: latestContent,
          currentFile,
        };
        res.status(409).json(conflictPayload);
        return;
      }

      const nextSha256 = sha256Hex(nextBuffer);
      const modifiedIso = new Date(nowFn()).toISOString();
      const updatedEntry: ShareFileEntry = {
        ...currentFile,
        sizeBytes: nextBuffer.length,
        sha256: nextSha256,
        version: currentFile.version + 1,
        isEdited: nextSha256 !== currentFile.originalSha256,
        lastModifiedAt: modifiedIso,
      };

      const nextFiles = share.files.map((f, idx) => (idx === fileIndex ? updatedEntry : f));
      const { updatedShare, contextMd, manifestJson } = await rebuildGeneratedOutputsForShare(
        share,
        nextFiles,
        { fileId: currentFile.id, content: nextContent },
      );

      await storage.updateTextFile({
        shareId: share.shareId,
        fileId: currentFile.id,
        content: nextContent,
        preserveOriginal: true,
        updatedShare,
        updatedContextMd: contextMd,
        updatedManifestJson: manifestJson,
      });

      const savedEntry = updatedShare.files.find((f) => f.id === currentFile.id) ?? updatedEntry;
      res.json({
        file: savedEntry,
        share: stripPrivateShareFields(updatedShare, nowFn()),
        content: nextContent,
      });
    });
  }));

  // Restore original uploaded file (requires owner edit token + optimistic concurrency check)
  app.post(
    '/api/shares/:shareId/files/:fileId/restore',
    readDeleteLimiter,
    asyncHandler(async (req, res) => {
      const { shareId, fileId } = req.params;
      if (!isSafeStorageId(shareId) || !isSafeStorageId(fileId)) {
        res.status(404).json({ error: 'Share or file not found.' });
        return;
      }

    const body = (req.body ?? {}) as {
      expectedSha256?: unknown;
      expectedVersion?: unknown;
    };

    await withShareLock(shareId, async () => {
      const share = await resolveActiveShareOrRespond(shareId, res);
      if (!share) return;

      if (!verifyShareReadAuthorizationOrRespond(req, res, share, false)) return;
      if (!verifyEditAuthorizationOrRespond(req, res, share)) return;

      const fileIndex = share.files.findIndex((f) => f.id === fileId);
      if (fileIndex === -1) {
        res.status(404).json({ error: 'File not found in this share.' });
        return;
      }

      const currentFile = share.files[fileIndex];
      if (!currentFile.isText) {
        res.status(415).json({ error: 'Binary or non-text files cannot be restored via text editor.' });
        return;
      }

      const expectedSha256 = typeof body.expectedSha256 === 'string' ? body.expectedSha256 : null;
      const expectedVersion =
        typeof body.expectedVersion === 'number' && Number.isFinite(body.expectedVersion)
          ? body.expectedVersion
          : null;

      if (
        (expectedSha256 !== null && expectedSha256 !== currentFile.sha256) ||
        (expectedVersion !== null && expectedVersion !== currentFile.version)
      ) {
        const latestContent = await storage.getTextFileContent(
          share.shareId,
          currentFile.id,
          config.maxTextPreviewBytes,
        );
        const conflictPayload: FileConflictPayload = {
          error:
            'This file changed on the server since you opened it. Reload the latest version before restoring.',
          conflict: true,
          currentSha256: currentFile.sha256,
          currentVersion: currentFile.version,
          currentContent: latestContent,
          currentFile,
        };
        res.status(409).json(conflictPayload);
        return;
      }

      const originalContent = await storage.getOriginalTextFileContent(
        share.shareId,
        currentFile.id,
        config.maxTextPreviewBytes,
      );
      if (originalContent === null) {
        res.status(404).json({ error: 'Original uploaded file version was not found.' });
        return;
      }

      const origBuffer = Buffer.from(originalContent, 'utf8');
      const restoredEntry: ShareFileEntry = {
        ...currentFile,
        sizeBytes: origBuffer.length,
        sha256: currentFile.originalSha256,
        version: currentFile.version + 1,
        isEdited: false,
        lastModifiedAt: new Date(nowFn()).toISOString(),
      };

      const nextFiles = share.files.map((f, idx) => (idx === fileIndex ? restoredEntry : f));
      const { updatedShare, contextMd, manifestJson } = await rebuildGeneratedOutputsForShare(
        share,
        nextFiles,
        { fileId: currentFile.id, content: originalContent },
      );

      const restored = await storage.restoreOriginalFile({
        shareId: share.shareId,
        fileId: currentFile.id,
        updatedShare,
        updatedContextMd: contextMd,
        updatedManifestJson: manifestJson,
      });

      if (restored === null) {
        res.status(404).json({ error: 'Original uploaded file version could not be restored.' });
        return;
      }

      const savedEntry = updatedShare.files.find((f) => f.id === currentFile.id) ?? restoredEntry;
      res.json({
        file: savedEntry,
        share: stripPrivateShareFields(updatedShare, nowFn()),
        content: restored,
      });
    });
  }));

  // Download full archive (including all saved edits) as a ZIP
  const serveEditedZipDownload = asyncHandler(async (req: Request, res: Response) => {
    setPublicReadCors(res);
    if (isCloudClientMode) {
      res.status(501).type('text/plain').send('This share is hosted in Cloud Firestore. Open the share URL in a browser to download the ZIP.');
      return;
    }
    const share = await resolveActiveShareOrRespond(req.params.shareId, res);
    if (!share) return;
    if (!verifyShareReadAuthorizationOrRespond(req, res, share)) return;

    const zipEntries: Record<string, Uint8Array> = {};
    for (const file of share.files) {
      const bytes = await storage.getFileBytes(share.shareId, file.id);
      if (bytes !== null) {
        zipEntries[file.relativePath] = bytes;
      }
    }

    const zipped = zipSync(zipEntries, { level: 6 });
    const hasEdits = share.files.some((f) => f.isEdited);
    const baseZipName = share.archiveName.toLowerCase().endsWith('.zip')
      ? share.archiveName
      : `${share.archiveName.replace(/\.pdf$/i, '')}.zip`;
    const rawZipName = hasEdits
      ? baseZipName.replace(/\.zip$/i, '') + '-edited.zip'
      : baseZipName;
    const { asciiFallback, utf8Encoded } = sanitizeContentDispositionFilename(rawZipName);

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`,
    );
    res.setHeader('Content-Length', String(zipped.length));
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(Buffer.from(zipped.buffer, zipped.byteOffset, zipped.byteLength));
  });

  app.get('/s/:shareId/download.zip', readDeleteLimiter, serveEditedZipDownload);
  app.get('/api/shares/:shareId/download.zip', readDeleteLimiter, serveEditedZipDownload);

  // Serve raw individual file download with strict safe headers
  const serveFileDownload = asyncHandler(async (req: Request, res: Response) => {
    setPublicReadCors(res);
    if (isCloudClientMode) {
      res.status(501).type('text/plain').send('This share is hosted in Cloud Firestore. Open the share URL in a browser to download files.');
      return;
    }
    const share = await resolveActiveShareOrRespond(req.params.shareId, res);
    if (!share) return;
    if (!verifyShareReadAuthorizationOrRespond(req, res, share)) return;

    const fileEntry = share.files.find((f) => f.id === req.params.fileId);
    if (!fileEntry) {
      res.status(404).type('text/plain').send('File not found.');
      return;
    }

    const fileStreamData = await storage.getFileStream(share.shareId, fileEntry.id);
    if (!fileStreamData) {
      res.status(404).type('text/plain').send('File blob missing.');
      return;
    }

    const { asciiFallback, utf8Encoded } = sanitizeContentDispositionFilename(
      fileEntry.relativePath,
    );

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`,
    );
    res.setHeader('Content-Length', String(fileStreamData.sizeBytes));
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');

    fileStreamData.stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).end();
      } else {
        res.end();
      }
    });
    fileStreamData.stream.pipe(res);
  });

  app.get('/s/:shareId/files/:fileId', readDeleteLimiter, serveFileDownload);
  app.get('/api/shares/:shareId/files/:fileId', readDeleteLimiter, serveFileDownload);

  // Serve safe inline raster image preview (PNG/JPG/WebP/GIF only, never SVG or active content)
  app.get(
    '/api/shares/:shareId/files/:fileId/image',
    readDeleteLimiter,
    asyncHandler(async (req: Request, res: Response) => {
      setPublicReadCors(res);
      const share = await resolveActiveShareOrRespond(req.params.shareId, res);
      if (!share) return;
      if (!verifyShareReadAuthorizationOrRespond(req, res, share)) return;

      const fileEntry = share.files.find((f) => f.id === req.params.fileId);
      if (!fileEntry || !SAFE_IMAGE_EXT.test(fileEntry.relativePath)) {
        res.status(415).json({ error: 'This file has no safe image preview.' });
        return;
      }

      const bytes = await storage.getFileBytes(share.shareId, fileEntry.id);
      if (!bytes) {
        res.status(404).json({ error: 'File blob missing.' });
        return;
      }

      const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const mime = detectSafeRasterImageMime(buf);
      if (!mime) {
        res.status(415).json({ error: 'This file is not a valid raster image.' });
        return;
      }

      res.setHeader('Content-Type', mime);
      res.setHeader('Content-Length', String(buf.length));
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buf);
    }),
  );

  // Serve direct context.md
  const serveContextMd = asyncHandler(async (req: Request, res: Response) => {
    setPublicReadCors(res);
    if (isCloudClientMode) {
      res.status(501).type('text/plain').send('This share is hosted in Cloud Firestore. Open the share URL in a browser to view or export context.md.');
      return;
    }
    const share = await resolveActiveShareOrRespond(req.params.shareId, res);
    if (!share) return;
    if (!verifyShareReadAuthorizationOrRespond(req, res, share)) return;

    const contextMd = await storage.getContextMd(share.shareId);
    if (contextMd === null) {
      res.status(404).type('text/plain').send('context.md not found.');
      return;
    }

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', 'attachment; filename="context.md"');
    }
    res.send(contextMd);
  });

  app.get('/s/:shareId/context.md', readDeleteLimiter, serveContextMd);
  app.get('/api/shares/:shareId/context.md', readDeleteLimiter, serveContextMd);

  // Dynamically generate selective context.md for a chosen subset of files
  app.post(
    '/api/shares/:shareId/context.md',
    readDeleteLimiter,
    asyncHandler(async (req, res) => {
      setPublicReadCors(res);
      const share = await resolveActiveShareOrRespond(req.params.shareId, res);
      if (!share) return;
      if (!verifyShareReadAuthorizationOrRespond(req, res, share)) return;

      const rawFileIds = (req.body as { fileIds?: unknown } | null)?.fileIds;
      if (!Array.isArray(rawFileIds) || !rawFileIds.every((id) => typeof id === 'string')) {
        res.status(400).json({ error: 'Request body must include string array "fileIds".' });
        return;
      }
      if (rawFileIds.length > share.files.length + 50) {
        res.status(400).json({ error: 'Too many file IDs provided.' });
        return;
      }

      const selectedFileIds = new Set(rawFileIds);
      const entries: TextFileContentInput[] = await Promise.all(
        share.files.map(async (file) => {
          if (
            !file.isText ||
            !selectedFileIds.has(file.id) ||
            file.sizeBytes > config.maxTextPreviewBytes
          ) {
            return { file, textContent: null };
          }
          const content = await storage.getTextFileContent(
            share.shareId,
            file.id,
            config.maxTextPreviewBytes,
          );
          return { file, textContent: content };
        }),
      );

      const result = buildContextMarkdown({
        shareId: share.shareId,
        archiveName: share.archiveName,
        createdAt: share.createdAt,
        expiresAt: share.expiresAt,
        entries,
        maxContextBytes: config.maxContextMdBytes,
        selectedFileIds,
      });

      res.json({
        contextMd: result.contextMd,
        includedCount: result.includedCount,
        omittedCount: result.omittedCount,
        totalTokens: result.totalTokens,
      });
    }),
  );

  // Serve direct manifest.json
  const serveManifestJson = asyncHandler(async (req: Request, res: Response) => {
    setPublicReadCors(res);
    if (isCloudClientMode) {
      res.status(501).json({ error: 'This share is hosted in Cloud Firestore. Open the share URL in a browser to inspect manifest.json.' });
      return;
    }
    const share = await resolveActiveShareOrRespond(req.params.shareId, res);
    if (!share) return;
    if (!verifyShareReadAuthorizationOrRespond(req, res, share)) return;

    const manifest = await storage.getManifestJson(share.shareId);
    if (manifest === null) {
      res.status(404).json({ error: 'manifest.json not found.' });
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', 'attachment; filename="manifest.json"');
    }
    res.send(manifest);
  });

  app.get('/s/:shareId/manifest.json', readDeleteLimiter, serveManifestJson);
  app.get('/api/shares/:shareId/manifest.json', readDeleteLimiter, serveManifestJson);

  // AI-friendly Markdown & llms.txt endpoints
  const serveShareMarkdown = asyncHandler(async (req: Request, res: Response) => {
    setPublicReadCors(res);
    if (isCloudClientMode) {
      res.status(501).type('text/markdown; charset=utf-8').send('# Cloud Share\n\nThis share is hosted in Cloud Firestore. Open the share URL in a browser to view its files.\n');
      return;
    }
    const result = await lookupActiveShare(req.params.shareId);
    if (!result.ok) {
      res.status(result.status).type('text/markdown; charset=utf-8').send(`# Unavailable\n\n${result.message}\n`);
      return;
    }
    if (!isShareReadAuthorized(req, result.share)) {
      res
        .status(401)
        .type('text/markdown; charset=utf-8')
        .send('# Password Required\n\nThis ZipLink share is password-protected.\n');
      return;
    }

    const contextMd = await storage.getContextMd(result.share.shareId);
    const markdown = buildShareMarkdownDocument({
      share: stripPrivateShareFields(result.share),
      baseUrl: resolveBaseUrl(req),
      contextMd,
    });

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(markdown);
  });

  app.get('/s/:shareId.md', readDeleteLimiter, serveShareMarkdown);
  app.get('/s/:shareId/llms.txt', readDeleteLimiter, serveShareMarkdown);

  // Default fallback HTML template loader when no Vite/prod renderHtmlShell is supplied
  let cachedFallbackTemplate: string | null = null;
  const defaultRenderHtmlShell = async (
    _req: Request,
    res: Response,
    payload: RenderHtmlShellPayload,
  ) => {
    if (cachedFallbackTemplate === null) {
      const distIndex = path.resolve(process.cwd(), 'dist/index.html');
      const rootIndex = path.resolve(process.cwd(), 'index.html');
      if (fs.existsSync(distIndex)) {
        cachedFallbackTemplate = await fsp.readFile(distIndex, 'utf8');
      } else if (fs.existsSync(rootIndex)) {
        cachedFallbackTemplate = await fsp.readFile(rootIndex, 'utf8');
      } else {
        cachedFallbackTemplate = DEFAULT_SSR_HTML_SHELL;
      }
    }
    const html = injectSsrIntoIndexTemplate(cachedFallbackTemplate, {
      title: payload.title,
      description: payload.description,
      rootHtml: payload.rootHtml,
      alternateMdUrl: payload.alternateMdUrl,
      includeRobotsNoindex: payload.includeRobotsNoindex,
    });
    res.status(payload.statusCode).type('text/html; charset=utf-8').send(html);
  };

  const renderHtmlShell = options.renderHtmlShell ?? defaultRenderHtmlShell;

  // Server-rendered Share URL (/s/:shareId): returns full readable SSR HTML for browsers & non-JS AI fetchers,
  // or plain Markdown if explicitly requested via Accept: text/markdown / ?format=md.
  app.get(
    '/s/:shareId',
    readDeleteLimiter,
    asyncHandler(async (req, res, next) => {
      if (isCloudClientMode) {
        if (wantsPlainMarkdown(req)) {
          setPublicReadCors(res);
          res
            .status(501)
            .type('text/markdown; charset=utf-8')
            .send('# Cloud Share\n\nThis share is hosted in Cloud Firestore. Open the share URL in a browser to view its files.\n');
          return;
        }
        next();
        return;
      }
      setPublicReadCors(res);
      const result = await lookupActiveShare(req.params.shareId);
      const baseUrl = resolveBaseUrl(req);

      if (wantsPlainMarkdown(req)) {
        if (!result.ok) {
          res
            .status(result.status)
            .type('text/markdown; charset=utf-8')
            .send(`# Unavailable\n\n${result.message}\n`);
          return;
        }
        if (!isShareReadAuthorized(req, result.share)) {
          res
            .status(401)
            .type('text/markdown; charset=utf-8')
            .send('# Password Required\n\nThis ZipLink share is password-protected.\n');
          return;
        }
        const contextMd = await storage.getContextMd(result.share.shareId);
        const markdown = buildShareMarkdownDocument({
          share: stripPrivateShareFields(result.share),
          baseUrl,
          contextMd,
        });
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.send(markdown);
        return;
      }

      if (!result.ok) {
        const title = result.status === 410 ? 'Share link expired — ZipLink' : 'Share link unavailable — ZipLink';
        await renderHtmlShell(req, res, {
          statusCode: result.status,
          title,
          description: result.message,
          rootHtml: renderShareErrorSsrBody({
            statusCode: result.status,
            title: result.status === 410 ? 'Share link expired' : 'Share link unavailable',
            message: result.message,
          }),
          includeRobotsNoindex: true,
        });
        return;
      }

      if (!isShareReadAuthorized(req, result.share)) {
        await renderHtmlShell(req, res, {
          statusCode: 200,
          title: 'Password-protected share — ZipLink',
          description: 'Enter the password to unlock this ZipLink share.',
          rootHtml: renderShareLockedSsrBody({
            shareId: result.share.shareId,
            expiresAt: result.share.expiresAt,
          }),
          includeRobotsNoindex: true,
        });
        return;
      }

      const publicShare = stripPrivateShareFields(result.share);
      const contextMd = await storage.getContextMd(publicShare.shareId);
      const title = `${publicShare.archiveName} — ZipLink Share`;
      const description = `Read-only ZipLink share (${publicShare.totalFiles} files, ${formatBytes(publicShare.totalExtractedBytes)}). Expires ${publicShare.expiresAt}.`;
      const rootHtml = renderShareSsrBody({
        share: publicShare,
        baseUrl,
        contextMd,
      });

      await renderHtmlShell(req, res, {
        statusCode: 200,
        title,
        description,
        rootHtml,
        alternateMdUrl: `${baseUrl}/s/${encodeURIComponent(publicShare.shareId)}.md`,
        includeRobotsNoindex: true,
      });
    }),
  );

  // Immediate delete with one-time token verification
  const handleDeleteShare = asyncHandler(async (req: Request, res: Response) => {
    const { shareId } = req.params;
    if (!isSafeStorageId(shareId)) {
      res.status(404).json({ error: 'Share link not found.' });
      return;
    }

    const rawToken =
      req.get('x-delete-token') ||
      (typeof req.body?.token === 'string' ? req.body.token : '') ||
      (typeof req.query.token === 'string' ? req.query.token : '');

    if (!rawToken || rawToken.length < 16) {
      res.status(401).json({ error: 'A valid delete token is required to delete this share.' });
      return;
    }

    const record = await storage.getShare(shareId);
    if (!record) {
      res.status(404).json({ error: 'Share link not found or already deleted.' });
      return;
    }

    const candidateHash = sha256Hex(rawToken);
    if (!timingSafeHexEqual(candidateHash, record.deleteTokenHash)) {
      res.status(403).json({ error: 'Invalid delete token.' });
      return;
    }

    await storage.deleteShare(shareId);
    recentlyExpiredIds.delete(shareId);
    res.json({ deleted: true, shareId });
  });

  app.delete('/api/shares/:shareId', readDeleteLimiter, handleDeleteShare);
  app.post('/api/shares/:shareId/delete', readDeleteLimiter, handleDeleteShare);

  // Generic safe API error handler (never log file contents or leak internals)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error';
    console.error('[ZipLink] Request error:', message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'An unexpected server error occurred.' });
    }
  });

  return { app, config, storage, isCloudClientMode };
}
