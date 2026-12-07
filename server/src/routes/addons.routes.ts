/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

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
