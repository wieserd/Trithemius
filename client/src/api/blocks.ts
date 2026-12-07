/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import {
  ContentBlock,
  ConvertNodeToBlockOptions,
  ConvertNodeToBlockResult,
  TipTapNode,
  UsageStat,
} from '../types';
import { apiJson } from './http';

export const blocksApi = {
  listBlocks: (id: string) =>
    apiJson<{ blocks: ContentBlock[]; usage: Record<string, UsageStat> }>(`/api/projects/${id}/blocks`),
  createBlock: (id: string, body: { title: string; folder?: string; tags?: string[]; doc?: TipTapNode }) =>
    apiJson<{ block: ContentBlock }>(`/api/projects/${id}/blocks`, { method: 'POST', body: JSON.stringify(body) }),
  updateBlock: (
    id: string,
    blockId: string,
    body: { title?: string; folder?: string; tags?: string[]; doc?: TipTapNode }
  ) =>
    apiJson<{ block: ContentBlock }>(`/api/projects/${id}/blocks/${blockId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteBlock: (id: string, blockId: string) =>
    apiJson<{
      ok: boolean;
      removedInstances?: number;
      updatedDocIds?: string[];
      updatedBlockIds?: string[];
    }>(`/api/projects/${id}/blocks/${blockId}`, { method: 'DELETE' }),
  exportBlocksJsonBlob: async (
    id: string,
    opts?: { blockId?: string; folder?: string }
  ): Promise<{ blob: Blob; fileName: string; bundledDependencyCount: number }> => {
    const qs = new URLSearchParams();
    if (opts?.blockId) qs.set('blockId', opts.blockId);
    if (opts?.folder) qs.set('folder', opts.folder);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await fetch(`/api/projects/${id}/blocks/export-json${suffix}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Blocks export failed' }));
      throw new Error((err as { error?: string }).error || 'Blocks export failed');
    }
    const cd = res.headers.get('content-disposition') ?? '';
    const match = cd.match(/filename="([^"]+)"/i);
    const bundledHeader = res.headers.get('x-trithemius-bundled-dependencies');
    const bundledDependencyCount = bundledHeader ? Number.parseInt(bundledHeader, 10) || 0 : 0;
    return {
      blob: await res.blob(),
      fileName: match?.[1] || 'blocks.json',
      bundledDependencyCount,
    };
  },
  importBlocksJson: (id: string, file: File, mode: 'append' | 'replace') => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('mode', mode);
    return apiJson<{
      mode: 'append' | 'replace';
      importedCount: number;
      replacedCount: number;
      remappedIds: Record<string, string>;
      blocks: ContentBlock[];
      usage: Record<string, UsageStat>;
    }>(`/api/projects/${id}/blocks/import-json`, { method: 'POST', body: fd });
  },
  convertNodeToBlock: (id: string, nodeId: string, body?: ConvertNodeToBlockOptions) =>
    apiJson<ConvertNodeToBlockResult>(`/api/projects/${id}/nodes/${nodeId}/convert-to-block`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),
};
