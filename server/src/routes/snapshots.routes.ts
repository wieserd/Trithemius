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
  createDocSnapshot,
  deleteDocSnapshot,
  getDocSnapshot,
  listDocSnapshots,
  restoreDocSnapshot,
} from '../storage/projectStore.js';
import { asyncHandler, param } from './helpers.js';

export function registerSnapshotRoutes(app: Express): void {
  app.get(
    '/api/projects/:id/docs/:docId/snapshots',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const docId = param(req, 'docId');
      const snapshots = await listDocSnapshots(id, docId);
      res.json({ snapshots });
    })
  );

  app.post(
    '/api/projects/:id/docs/:docId/snapshots',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const docId = param(req, 'docId');
      const label = typeof req.body?.label === 'string' ? req.body.label : undefined;
      const snapshot = await createDocSnapshot(id, docId, { label, auto: false });
      broadcastProjectEvent(id, 'snapshots', docId);
      res.status(201).json({ snapshot });
    })
  );

  app.get(
    '/api/projects/:id/docs/:docId/snapshots/:snapshotId',
    asyncHandler(async (req, res) => {
      const snapshot = await getDocSnapshot(
        param(req, 'id'),
        param(req, 'docId'),
        param(req, 'snapshotId')
      );
      if (!snapshot) {
        res.status(404).json({ error: 'Snapshot not found' });
        return;
      }
      res.json({ snapshot });
    })
  );

  app.post(
    '/api/projects/:id/docs/:docId/snapshots/:snapshotId/restore',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const docId = param(req, 'docId');
      const snapshotId = param(req, 'snapshotId');
      const result = await restoreDocSnapshot(id, docId, snapshotId);
      broadcastProjectEvent(id, 'doc', docId);
      broadcastProjectEvent(id, 'snapshots', docId);
      res.json(result);
    })
  );

  app.delete(
    '/api/projects/:id/docs/:docId/snapshots/:snapshotId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const docId = param(req, 'docId');
      const snapshotId = param(req, 'snapshotId');
      const ok = await deleteDocSnapshot(id, docId, snapshotId);
      broadcastProjectEvent(id, 'snapshots', docId);
      res.json({ ok });
    })
  );
}
