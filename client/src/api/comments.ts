/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { CommentColor, CommentLocation, EditorialComment } from '../types';
import { apiJson } from './http';

export const commentsApi = {
  listComments: (id: string) =>
    apiJson<{ comments: EditorialComment[]; locations: CommentLocation[] }>(
      `/api/projects/${id}/comments`
    ),
  createComment: (
    id: string,
    body: { anchorText?: string; body?: string; color?: CommentColor; resolved?: boolean }
  ) =>
    apiJson<{ comment: EditorialComment }>(`/api/projects/${id}/comments`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateComment: (
    id: string,
    commentId: string,
    body: { anchorText?: string; body?: string; color?: CommentColor; resolved?: boolean }
  ) =>
    apiJson<{ comment: EditorialComment }>(`/api/projects/${id}/comments/${commentId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteComment: (id: string, commentId: string) =>
    apiJson<{
      deleted: boolean;
      ok: boolean;
      removedMarkers?: number;
      updatedDocIds?: string[];
      updatedBlockIds?: string[];
    }>(`/api/projects/${id}/comments/${commentId}`, { method: 'DELETE' }),
};
