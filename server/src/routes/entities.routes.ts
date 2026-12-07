/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import fs from 'fs/promises';
import path from 'path';
import type { Express } from 'express';
import { linkUnlinkedEntityMentions, scanUnlinkedEntityMentions } from '../convert/entityMentions.js';
import { broadcastProjectEvent } from '../events.js';
import {
  clearEntityPortrait,
  computeUsageStats,
  deleteEntity,
  getEntityPortraitPath,
  loadEntities,
  saveEntityPortrait,
  upsertEntity,
} from '../storage/projectStore.js';
import { asyncHandler, IMAGE_MIME_MAP, param, upload } from './helpers.js';

export function registerEntityRoutes(app: Express): void {
  app.get(
    '/api/projects/:id/entities',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const entities = await loadEntities(id);
      const { entityUsage } = await computeUsageStats(id);
      res.json({ entities, usage: entityUsage });
    })
  );

  app.post(
    '/api/projects/:id/entities',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const entity = await upsertEntity(id, req.body ?? {});
      broadcastProjectEvent(id, 'entities', entity.id);
      res.status(201).json({ entity });
    })
  );

  app.patch(
    '/api/projects/:id/entities/:entityId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const entity = await upsertEntity(id, {
        ...(req.body ?? {}),
        id: param(req, 'entityId'),
      });
      broadcastProjectEvent(id, 'entities', entity.id);
      res.json({ entity });
    })
  );

  app.delete(
    '/api/projects/:id/entities/:entityId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const entityId = param(req, 'entityId');
      const result = await deleteEntity(id, entityId);
      broadcastProjectEvent(id, 'entities', entityId);
      if (result.updatedDocIds.length > 0) {
        broadcastProjectEvent(id, 'doc');
        broadcastProjectEvent(id, 'project');
      }
      if (result.updatedBlockIds.length > 0) {
        broadcastProjectEvent(id, 'blocks');
      }
      res.json({ ok: true, ...result });
    })
  );

  app.post(
    '/api/projects/:id/entities/:entityId/portrait',
    upload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Portrait image file is required' });
        return;
      }
      const id = param(req, 'id');
      const entity = await saveEntityPortrait(
        id,
        param(req, 'entityId'),
        req.file.originalname || 'portrait.png',
        req.file.buffer
      );
      broadcastProjectEvent(id, 'entities', entity.id);
      res.json({ entity });
    })
  );

  app.delete(
    '/api/projects/:id/entities/:entityId/portrait',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const entity = await clearEntityPortrait(id, param(req, 'entityId'));
      broadcastProjectEvent(id, 'entities', entity.id);
      res.json({ entity });
    })
  );

  app.get(
    '/api/projects/:id/assets/entities/:filename',
    asyncHandler(async (req, res) => {
      const filePath = getEntityPortraitPath(param(req, 'id'), param(req, 'filename'));
      const ext = path.extname(filePath).toLowerCase();
      const buf = await fs.readFile(filePath);
      res.setHeader('Content-Type', IMAGE_MIME_MAP[ext] ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buf);
    })
  );

  app.post(
    '/api/projects/:id/entities/scan-mentions',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const entityId = typeof req.body?.entityId === 'string' && req.body.entityId ? req.body.entityId : undefined;
      const caseSensitive = typeof req.body?.caseSensitive === 'boolean' ? req.body.caseSensitive : true;
      const includePronouns = typeof req.body?.includePronouns === 'boolean' ? req.body.includePronouns : false;
      const includeAttributes = typeof req.body?.includeAttributes === 'boolean' ? req.body.includeAttributes : false;
      const result = await scanUnlinkedEntityMentions(id, {
        entityId,
        caseSensitive,
        includePronouns,
        includeAttributes,
      });
      res.json(result);
    })
  );

  app.post(
    '/api/projects/:id/entities/link-mentions',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const entityId = typeof req.body?.entityId === 'string' && req.body.entityId ? req.body.entityId : undefined;
      const docIds = Array.isArray(req.body?.docIds) ? req.body.docIds.map(String) : undefined;
      const caseSensitive = typeof req.body?.caseSensitive === 'boolean' ? req.body.caseSensitive : true;
      const includePronouns = typeof req.body?.includePronouns === 'boolean' ? req.body.includePronouns : false;
      const includeAttributes = typeof req.body?.includeAttributes === 'boolean' ? req.body.includeAttributes : false;
      const result = await linkUnlinkedEntityMentions(id, {
        entityId,
        docIds,
        caseSensitive,
        includePronouns,
        includeAttributes,
      });
      for (const dId of result.updatedDocIds) {
        broadcastProjectEvent(id, 'doc', dId);
      }
      broadcastProjectEvent(id, 'entities');
      res.json(result);
    })
  );
}
