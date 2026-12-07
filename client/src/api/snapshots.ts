/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { DocSnapshot, DocSnapshotMeta, DocumentData } from '../types';
import { apiJson } from './http';

export const snapshotsApi = {
  listSnapshots: (id: string, docId: string) =>
    apiJson<{ snapshots: DocSnapshotMeta[] }>(`/api/projects/${id}/docs/${docId}/snapshots`),
  getSnapshot: (id: string, docId: string, snapshotId: string) =>
    apiJson<{ snapshot: DocSnapshot }>(
      `/api/projects/${id}/docs/${docId}/snapshots/${snapshotId}`
    ),
  createSnapshot: (id: string, docId: string, body?: { label?: string }) =>
    apiJson<{ snapshot: DocSnapshotMeta }>(`/api/projects/${id}/docs/${docId}/snapshots`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),
  restoreSnapshot: (id: string, docId: string, snapshotId: string) =>
    apiJson<{ doc: DocumentData; backupSnapshot: DocSnapshotMeta }>(
      `/api/projects/${id}/docs/${docId}/snapshots/${snapshotId}/restore`,
      { method: 'POST' }
    ),
  deleteSnapshot: (id: string, docId: string, snapshotId: string) =>
    apiJson<{ ok: boolean }>(`/api/projects/${id}/docs/${docId}/snapshots/${snapshotId}`, {
      method: 'DELETE',
    }),
};
