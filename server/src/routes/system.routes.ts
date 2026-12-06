import type { Express } from 'express';
import { getSystemFonts } from '../platform/fonts.js';
import { loadAppSettings, saveAppSettings } from '../storage/projectStore.js';
import { asyncHandler } from './helpers.js';

export function registerSystemRoutes(app: Express): void {
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'trithemius', version: '1.0.0' });
  });

  app.get(
    '/api/app-settings',
    asyncHandler(async (_req, res) => {
      res.json({ settings: await loadAppSettings() });
    })
  );

  app.patch(
    '/api/app-settings',
    asyncHandler(async (req, res) => {
      const settings = await saveAppSettings(req.body ?? {});
      res.json({ settings });
    })
  );

  app.get(
    '/api/system/fonts',
    asyncHandler(async (_req, res) => {
      res.json(await getSystemFonts());
    })
  );
}
