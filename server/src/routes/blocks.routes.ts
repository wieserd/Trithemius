/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import type { Express } from 'express';
import { broadcastProjectEvent } from '../events.js';
import {
  BlocksImportMode,
  computeUsageStats,
  deleteBlock,
  exportBlocksJson,
  importBlocksJson,
  loadBlock,
  loadBlocks,
  saveBlock,
  wouldBlockCreateCycle,
} from '../storage/projectStore.js';
import { asyncHandler, param, upload } from './helpers.js';

export function registerBlockRoutes(app: Express): void {
  app.get(
    '/api/projects/:id/blocks',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const blocks = await loadBlocks(id);
      const { blockUsage } = await computeUsageStats(id);
      res.json({ blocks, usage: blockUsage });
    })
  );

  app.post(
    '/api/projects/:id/blocks',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const block = await saveBlock(id, req.body ?? {});
      broadcastProjectEvent(id, 'blocks', block.id);
      res.status(201).json({ block });
    })
  );

  app.get(
    '/api/projects/:id/blocks/export-json',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const blockId = typeof req.query.blockId === 'string' && req.query.blockId ? req.query.blockId : undefined;
      const folder = typeof req.query.folder === 'string' && req.query.folder ? req.query.folder : undefined;
      const { json, fileName, bundledDependencyCount } = await exportBlocksJson(id, { blockId, folder });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.setHeader('X-Trithemius-Bundled-Dependencies', String(bundledDependencyCount));
      res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, X-Trithemius-Bundled-Dependencies');
      res.send(json);
    })
  );

  app.post(
    '/api/projects/:id/blocks/import-json',
    upload.single('file'),
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const rawMode =
        (typeof req.body?.mode === 'string' ? req.body.mode : undefined) ??
        (typeof req.query.mode === 'string' ? req.query.mode : undefined) ??
        'append';
      if (rawMode !== 'append' && rawMode !== 'replace') {
        res.status(400).json({ error: 'Import mode must be "append" or "replace"' });
        return;
      }

      let raw: unknown;
      if (req.file) {
        raw = req.file.buffer.toString('utf-8');
      } else if (req.body?.data !== undefined) {
        raw = req.body.data;
      } else if (Array.isArray(req.body)) {
        raw = req.body;
      } else if (
        req.body &&
        typeof req.body === 'object' &&
        ('blocks' in req.body || 'title' in req.body || 'doc' in req.body)
      ) {
        raw = req.body;
      } else {
        res.status(400).json({ error: 'Blocks JSON file or payload is required' });
        return;
      }

      let result;
      try {
        result = await importBlocksJson(id, raw, rawMode as BlocksImportMode);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Invalid blocks JSON';
        if (
          message === 'Invalid JSON file' ||
          message.startsWith('JSON ') ||
          message.startsWith('Import mode') ||
          message.startsWith('Each block entry')
        ) {
          res.status(400).json({ error: message });
          return;
        }
        throw err;
      }

      broadcastProjectEvent(id, 'blocks');
      const { blockUsage } = await computeUsageStats(id);
      res.json({ ...result, usage: blockUsage });
    })
  );

  app.get(
    '/api/projects/:id/blocks/:blockId',
    asyncHandler(async (req, res) => {
      const block = await loadBlock(param(req, 'id'), param(req, 'blockId'));
      if (!block) {
        res.status(404).json({ error: 'Block not found' });
        return;
      }
      res.json({ block });
    })
  );

  app.put(
    '/api/projects/:id/blocks/:blockId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const blockId = param(req, 'blockId');
      if (req.body?.doc && (await wouldBlockCreateCycle(id, blockId, req.body.doc))) {
        res.status(400).json({
          error: 'Circular block reference detected: a block cannot reference itself or an ancestor block.',
        });
        return;
      }
      const block = await saveBlock(id, {
        ...(req.body ?? {}),
        id: blockId,
      });
      broadcastProjectEvent(id, 'blocks', block.id);
      res.json({ block });
    })
  );

  app.delete(
    '/api/projects/:id/blocks/:blockId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const blockId = param(req, 'blockId');
      const result = await deleteBlock(id, blockId);
      broadcastProjectEvent(id, 'blocks', blockId);
      if (result.updatedDocIds.length > 0) {
        broadcastProjectEvent(id, 'doc');
        broadcastProjectEvent(id, 'project');
      }
      res.json({ ok: true, ...result });
    })
  );
}
