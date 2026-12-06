import type { Express } from 'express';
import { listAddonsWithMeta, loadExternalAddons, runAddon } from '../addons/registry.js';
import { asyncHandler, param } from './helpers.js';

export function registerAddonRoutes(app: Express): void {
  app.get('/api/projects/:id/addons', (_req, res) => {
    res.json(listAddonsWithMeta());
  });

  app.post(
    '/api/addons/reload',
    asyncHandler(async (_req, res) => {
      const result = await loadExternalAddons();
      res.json(result);
    })
  );

  app.post(
    '/api/projects/:id/addons/:addonId/run',
    asyncHandler(async (req, res) => {
      const result = await runAddon(param(req, 'id'), param(req, 'addonId'), req.body ?? {});
      res.json({ result });
    })
  );
}
