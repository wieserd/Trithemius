/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { Entity, EntityKind, UnlinkedMentionMatch, UsageStat } from '../types';
import { apiJson } from './http';

export const entitiesApi = {
  listEntities: (id: string) =>
    apiJson<{ entities: Entity[]; usage: Record<string, UsageStat> }>(`/api/projects/${id}/entities`),
  createEntity: (id: string, body: Partial<Entity> & { name: string; kind: EntityKind }) =>
    apiJson<{ entity: Entity }>(`/api/projects/${id}/entities`, { method: 'POST', body: JSON.stringify(body) }),
  updateEntity: (id: string, entityId: string, body: Partial<Entity>) =>
    apiJson<{ entity: Entity }>(`/api/projects/${id}/entities/${entityId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteEntity: (id: string, entityId: string) =>
    apiJson<{
      ok: boolean;
      flattenedRefs?: number;
      removedImages?: number;
      updatedDocIds?: string[];
      updatedBlockIds?: string[];
    }>(`/api/projects/${id}/entities/${entityId}`, { method: 'DELETE' }),
  uploadEntityPortrait: (id: string, entityId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiJson<{ entity: Entity }>(`/api/projects/${id}/entities/${entityId}/portrait`, {
      method: 'POST',
      body: fd,
    });
  },
  deleteEntityPortrait: (id: string, entityId: string) =>
    apiJson<{ entity: Entity }>(`/api/projects/${id}/entities/${entityId}/portrait`, {
      method: 'DELETE',
    }),
  scanEntityMentions: (
    id: string,
    body?: { entityId?: string; caseSensitive?: boolean; includePronouns?: boolean; includeAttributes?: boolean }
  ) =>
    apiJson<{ matches: UnlinkedMentionMatch[]; totalMatches: number }>(
      `/api/projects/${id}/entities/scan-mentions`,
      {
        method: 'POST',
        body: JSON.stringify(body ?? {}),
      }
    ),
  linkEntityMentions: (
    id: string,
    body?: {
      entityId?: string;
      docIds?: string[];
      caseSensitive?: boolean;
      includePronouns?: boolean;
      includeAttributes?: boolean;
    }
  ) =>
    apiJson<{ linkedCount: number; updatedDocIds: string[] }>(`/api/projects/${id}/entities/link-mentions`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),
};
