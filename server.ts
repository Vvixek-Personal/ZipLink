import 'dotenv/config';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import type { ViteDevServer } from 'vite';
import { createZipLinkApp, type RenderHtmlShellPayload } from './src/server/app.ts';
import { DEFAULT_SSR_HTML_SHELL, injectSsrIntoIndexTemplate } from './src/server/shareHtml.ts';

function parseCliServerArgs(argv: string[]): { port?: number; host?: string } {
  let port: number | undefined;
  let host: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port' || arg === '-p') {
      const next = Number.parseInt(argv[i + 1] ?? '', 10);
      if (Number.isFinite(next) && next > 0) {
        port = next;
        i += 1;
      }
    } else if (arg.startsWith('--port=')) {
      const next = Number.parseInt(arg.slice('--port='.length), 10);
      if (Number.isFinite(next) && next > 0) {
        port = next;
      }
    } else if (arg === '--host' || arg === '-H') {
      const next = argv[i + 1]?.trim();
      if (next) {
        host = next;
        i += 1;
      }
    } else if (arg.startsWith('--host=')) {
      const next = arg.slice('--host='.length).trim();
      if (next) {
        host = next;
      }
    }
  }

  return { port, host };
}

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const cliArgs = parseCliServerArgs(process.argv.slice(2));
  let viteServer: ViteDevServer | null = null;
  let prodIndexTemplate: string | null = null;

  const renderHtmlShell = async (
    req: Request,
    res: Response,
    payload: RenderHtmlShellPayload,
  ) => {
    let baseTemplate = DEFAULT_SSR_HTML_SHELL;

    if (!isProd) {
      const rootIndexPath = path.resolve(process.cwd(), 'index.html');
      if (fs.existsSync(rootIndexPath)) {
        baseTemplate = await fsp.readFile(rootIndexPath, 'utf8');
      }
      const injected = injectSsrIntoIndexTemplate(baseTemplate, payload);
      const transformed = viteServer
        ? await viteServer.transformIndexHtml(req.originalUrl, injected)
        : injected;
      res.status(payload.statusCode).type('text/html; charset=utf-8').send(transformed);
      return;
    }

    if (prodIndexTemplate === null) {
      const distIndexPath = path.resolve(process.cwd(), 'dist', 'index.html');
      if (fs.existsSync(distIndexPath)) {
        prodIndexTemplate = await fsp.readFile(distIndexPath, 'utf8');
      } else {
        prodIndexTemplate = DEFAULT_SSR_HTML_SHELL;
      }
    }

    const html = injectSsrIntoIndexTemplate(prodIndexTemplate, payload);
    res.status(payload.statusCode).type('text/html; charset=utf-8').send(html);
  };

  const { app, config, storage, isCloudClientMode } = await createZipLinkApp({
    config: {
      ...(cliArgs.port !== undefined ? { port: cliArgs.port } : {}),
      ...(cliArgs.host !== undefined ? { host: cliArgs.host } : {}),
    },
    renderHtmlShell,
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    viteServer = await createViteServer({
      server: {
        middlewareMode: true,
        ...(hmrDisabled ? { hmr: false, ws: false } : {}),
      },
      appType: 'spa',
    });
    app.use(viteServer.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const useServerGcsCleanup = !isCloudClientMode && config.storageDriver === 'gcs';

  const httpServer = app.listen(config.port, config.host, () => {
    console.log(
      `[ZipLink] Listening on http://${config.host}:${config.port} (mode=${useServerGcsCleanup ? storage.driverName : 'cloud-firestore'})`,
    );
    if (useServerGcsCleanup) {
      // Run initial expired share sweep without delaying port readiness
      storage.purgeExpiredShares().catch((err) => {
        console.error('[ZipLink] Initial share cleanup error:', err instanceof Error ? err.message : err);
      });
    }
  });

  httpServer.on('error', (err) => {
    console.error('[ZipLink] HTTP server error:', err);
    process.exit(1);
  });

  if (useServerGcsCleanup) {
    const cleanupTimer = setInterval(() => {
      storage.purgeExpiredShares().catch((err) => {
        console.error('[ZipLink] Scheduled share cleanup error:', err instanceof Error ? err.message : err);
      });
    }, config.cleanupIntervalMs);
    cleanupTimer.unref();
  }
}

startServer().catch((err) => {
  console.error('[ZipLink] Failed to start server:', err);
  process.exit(1);
});
