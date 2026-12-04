import 'dotenv/config';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import type { ViteDevServer } from 'vite';
import { createZipLinkApp, type RenderHtmlShellPayload } from './src/server/app.ts';
import { DEFAULT_SSR_HTML_SHELL, injectSsrIntoIndexTemplate } from './src/server/shareHtml.ts';

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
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

  const { app, config, storage } = await createZipLinkApp({ renderHtmlShell });

  // Initial expired share sweep + scheduled background cleanup
  await storage.purgeExpiredShares().catch((err) => {
    console.error('[ZipLink] Initial share cleanup error:', err instanceof Error ? err.message : err);
  });

  const cleanupTimer = setInterval(() => {
    storage.purgeExpiredShares().catch((err) => {
      console.error('[ZipLink] Scheduled share cleanup error:', err instanceof Error ? err.message : err);
    });
  }, config.cleanupIntervalMs);
  cleanupTimer.unref();

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    viteServer = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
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

  app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `[ZipLink] Listening on http://0.0.0.0:${config.port} (storage=${storage.driverName})`,
    );
  });
}

startServer().catch((err) => {
  console.error('[ZipLink] Failed to start server:', err);
  process.exit(1);
});
