import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { registerAddonRoutes } from './routes/addons.routes.js';
import { registerBinderRoutes } from './routes/binder.routes.js';
import { registerBlockRoutes } from './routes/blocks.routes.js';
import { registerEntityRoutes } from './routes/entities.routes.js';
import { registerExportRoutes } from './routes/export.routes.js';
import { registerFootnoteRoutes } from './routes/footnotes.routes.js';
import { registerImportRoutes } from './routes/import.routes.js';
import { registerProjectRoutes } from './routes/projects.routes.js';
import { registerSystemRoutes } from './routes/system.routes.js';
import { registerTemplateRoutes } from './routes/templates.routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '25mb' }));

  registerSystemRoutes(app);
  registerProjectRoutes(app);
  registerBinderRoutes(app);
  registerEntityRoutes(app);
  registerBlockRoutes(app);
  registerFootnoteRoutes(app);
  registerTemplateRoutes(app);
  registerExportRoutes(app);
  registerImportRoutes(app);
  registerAddonRoutes(app);

  // --- Static SPA serving in production ---
  const clientDist = path.resolve(__dirname, '../../client/dist');
  app.use(express.static(clientDist));
  app.get('*', async (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ error: 'API route not found' });
      return;
    }
    try {
      const indexHtml = path.join(clientDist, 'index.html');
      await fs.access(indexHtml);
      res.sendFile(indexHtml);
    } catch {
      next();
    }
  });

  // Error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: message });
  });

  return app;
}
