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
  computeCommentLocations,
  deleteComment,
  loadComment,
  loadComments,
  saveComment,
} from '../storage/projectStore.js';
import { asyncHandler, param } from './helpers.js';

export function registerCommentRoutes(app: Express): void {
  app.get(
    '/api/projects/:id/comments',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const [comments, locations] = await Promise.all([
        loadComments(id),
        computeCommentLocations(id),
      ]);
      res.json({ comments, locations });
    })
  );

  app.get(
    '/api/projects/:id/comments/:commentId',
    asyncHandler(async (req, res) => {
      const comment = await loadComment(param(req, 'id'), param(req, 'commentId'));
      if (!comment) {
        res.status(404).json({ error: 'Comment not found' });
        return;
      }
      res.json({ comment });
    })
  );

  app.post(
    '/api/projects/:id/comments',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const comment = await saveComment(id, req.body ?? {});
      broadcastProjectEvent(id, 'comments', comment.id);
      res.status(201).json({ comment });
    })
  );

  app.put(
    '/api/projects/:id/comments/:commentId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const commentId = param(req, 'commentId');
      const comment = await saveComment(id, {
        ...(req.body ?? {}),
        id: commentId,
      });
      broadcastProjectEvent(id, 'comments', comment.id);
      res.json({ comment });
    })
  );

  app.delete(
    '/api/projects/:id/comments/:commentId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const commentId = param(req, 'commentId');
      const result = await deleteComment(id, commentId);
      broadcastProjectEvent(id, 'comments', commentId);
      if (result.updatedDocIds.length > 0) {
        broadcastProjectEvent(id, 'doc');
      }
      res.json({ deleted: true, ok: true, ...result });
    })
  );
}
