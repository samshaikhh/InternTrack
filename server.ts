import 'dotenv/config';
import path from 'node:path';
import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { ensureDatabaseInitialized } from './src/db/init.ts';
import { createApiApp } from './src/server/app.ts';

async function startServer() {
  try {
    await ensureDatabaseInitialized();
  } catch (err) {
    console.warn('Database startup initialization deferred:', (err as Error)?.message || err);
  }

  const app = createApiApp();
  const PORT = Number(process.env.PORT) || 3000;

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`InternTrack server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
