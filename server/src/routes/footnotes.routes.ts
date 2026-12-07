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
  computeFootnoteLocations,
  deleteFootnote,
  loadFootnote,
  loadFootnotes,
  saveFootnote,
} from '../storage/projectStore.js';
import { asyncHandler, param } from './helpers.js';

export function registerFootnoteRoutes(app: Express): void {
  app.get(
    '/api/projects/:id/footnotes',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const [footnotes, locations] = await Promise.all([
        loadFootnotes(id),
        computeFootnoteLocations(id),
      ]);
      res.json({ footnotes, locations });
    })
  );

  app.get(
    '/api/projects/:id/footnotes/:footnoteId',
    asyncHandler(async (req, res) => {
      const footnote = await loadFootnote(param(req, 'id'), param(req, 'footnoteId'));
      if (!footnote) {
        res.status(404).json({ error: 'Footnote not found' });
        return;
      }
      res.json({ footnote });
    })
  );

  app.post(
    '/api/projects/:id/footnotes',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const footnote = await saveFootnote(id, req.body ?? {});
      broadcastProjectEvent(id, 'footnotes', footnote.id);
      res.status(201).json({ footnote });
    })
  );

  app.put(
    '/api/projects/:id/footnotes/:footnoteId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const footnoteId = param(req, 'footnoteId');
      const footnote = await saveFootnote(id, {
        ...(req.body ?? {}),
        id: footnoteId,
      });
      broadcastProjectEvent(id, 'footnotes', footnote.id);
      res.json({ footnote });
    })
  );

  app.delete(
    '/api/projects/:id/footnotes/:footnoteId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const footnoteId = param(req, 'footnoteId');
      const result = await deleteFootnote(id, footnoteId);
      broadcastProjectEvent(id, 'footnotes', footnoteId);
      if (result.updatedDocIds.length > 0) {
        broadcastProjectEvent(id, 'doc');
        broadcastProjectEvent(id, 'project');
      }
      res.json({ ok: true, ...result });
    })
  );
}
