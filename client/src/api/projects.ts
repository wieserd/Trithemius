/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import {
  AppSettings,
  BinderNode,
  BookZone,
  ContinuationSeparator,
  DocumentData,
  FindProjectResponse,
  PageStartRule,
  ProjectMeta,
  ProjectSummary,
  ReplaceProjectResponse,
  SearchHit,
  SectionRole,
  SpecialPageKind,
  TipTapNode,
} from '../types';
import { apiJson, SystemFontsResponse } from './http';

export const projectsApi = {
  getAppSettings: () => apiJson<{ settings: AppSettings }>('/api/app-settings'),
  updateAppSettings: (body: Partial<AppSettings>) =>
    apiJson<{ settings: AppSettings }>('/api/app-settings', { method: 'PATCH', body: JSON.stringify(body) }),
  listSystemFonts: () => apiJson<SystemFontsResponse>('/api/system/fonts'),
  listProjects: () => apiJson<{ projects: ProjectSummary[] }>('/api/projects'),
  createProject: (body: { title: string; author?: string; withStarterDoc?: boolean }) =>
    apiJson<{ project: ProjectMeta }>('/api/projects', { method: 'POST', body: JSON.stringify(body) }),
  getProject: (id: string) => apiJson<{ project: ProjectMeta }>(`/api/projects/${id}`),
  updateProject: (id: string, body: Partial<ProjectMeta>) =>
    apiJson<{ project: ProjectMeta }>(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  uploadBookTitleImage: (id: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiJson<{ project: ProjectMeta }>(`/api/projects/${id}/assets/title-image`, {
      method: 'POST',
      body: fd,
    });
  },
  deleteBookTitleImage: (id: string) =>
    apiJson<{ project: ProjectMeta }>(`/api/projects/${id}/assets/title-image`, { method: 'DELETE' }),
  uploadDocImage: (id: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiJson<{ filename: string; url: string }>(`/api/projects/${id}/assets/image`, {
      method: 'POST',
      body: fd,
    });
  },
  deleteProject: (id: string) => apiJson<{ ok: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),

  createNode: (
    id: string,
    body: {
      title: string;
      type: 'folder' | 'doc';
      zone?: BookZone;
      parentId?: string | null;
      afterNodeId?: string | null;
      beforeNodeId?: string | null;
      compileRole?: SectionRole;
      specialKind?: SpecialPageKind;
      pageStart?: PageStartRule;
      pageBreakBefore?: boolean;
      separatorBefore?: 'auto' | ContinuationSeparator;
    }
  ) =>
    apiJson<{ project: ProjectMeta; node: BinderNode }>(`/api/projects/${id}/nodes`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateNode: (
    id: string,
    nodeId: string,
    body: {
      title?: string;
      includeInCompile?: boolean;
      compileRole?: SectionRole;
      specialKind?: SpecialPageKind | null;
      pageStart?: PageStartRule;
      pageBreakBefore?: boolean;
      separatorBefore?: 'auto' | ContinuationSeparator;
    }
  ) =>
    apiJson<{ project: ProjectMeta }>(`/api/projects/${id}/nodes/${nodeId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  trashNode: (id: string, nodeId: string) =>
    apiJson<{ project: ProjectMeta }>(`/api/projects/${id}/nodes/${nodeId}/trash`, { method: 'POST' }),
  restoreNode: (id: string, nodeId: string) =>
    apiJson<{ project: ProjectMeta }>(`/api/projects/${id}/nodes/${nodeId}/restore`, { method: 'POST' }),
  splitNode: (
    id: string,
    nodeId: string,
    body: { beforeDoc: TipTapNode; afterDoc: TipTapNode; newTitle?: string }
  ) =>
    apiJson<{ project: ProjectMeta; newNode: BinderNode; beforeDoc: DocumentData }>(
      `/api/projects/${id}/nodes/${nodeId}/split`,
      { method: 'POST', body: JSON.stringify(body) }
    ),
  mergeNodes: (id: string, nodeId: string, targetDocId: string) =>
    apiJson<{ project: ProjectMeta; mergedDoc: DocumentData }>(
      `/api/projects/${id}/nodes/${nodeId}/merge`,
      { method: 'POST', body: JSON.stringify({ targetDocId }) }
    ),
  replaceBinder: (id: string, binder: BinderNode[]) =>
    apiJson<{ project: ProjectMeta }>(`/api/projects/${id}/binder`, {
      method: 'PATCH',
      body: JSON.stringify({ binder }),
    }),
  replaceBookZones: (
    id: string,
    zones: { frontMatter?: BinderNode[]; binder?: BinderNode[]; backMatter?: BinderNode[] }
  ) =>
    apiJson<{ project: ProjectMeta }>(`/api/projects/${id}/binder`, {
      method: 'PATCH',
      body: JSON.stringify(zones),
    }),
  applyFrontMatterPreset: (
    id: string,
    presetId: 'classic-literary' | 'compact-novel' | 'nonfiction',
    replace = true
  ) =>
    apiJson<{ project: ProjectMeta }>(`/api/projects/${id}/front-matter/preset`, {
      method: 'POST',
      body: JSON.stringify({ presetId, replace }),
    }),
  batchUpdateRole: (id: string, nodeIds: string[], compileRole: SectionRole) =>
    apiJson<{ project: ProjectMeta }>(`/api/projects/${id}/nodes/batch-role`, {
      method: 'POST',
      body: JSON.stringify({ nodeIds, compileRole }),
    }),
  batchTrashNodes: (id: string, nodeIds: string[]) =>
    apiJson<{ project: ProjectMeta; trashedCount: number }>(`/api/projects/${id}/nodes/batch-trash`, {
      method: 'POST',
      body: JSON.stringify({ nodeIds }),
    }),

  getAllDocs: (id: string) => apiJson<{ docs: Record<string, DocumentData> }>(`/api/projects/${id}/docs`),
  getDoc: (id: string, docId: string) => apiJson<{ doc: DocumentData }>(`/api/projects/${id}/docs/${docId}`),
  saveDoc: (id: string, docId: string, body: Partial<DocumentData>) =>
    apiJson<{ doc: DocumentData }>(`/api/projects/${id}/docs/${docId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  search: (id: string, q: string) =>
    apiJson<{ results: SearchHit[] }>(`/api/projects/${id}/search?q=${encodeURIComponent(q)}`),
  findInProject: (
    id: string,
    body: {
      query: string;
      matchCase?: boolean;
      wholeWord?: boolean;
      regex?: boolean;
      docId?: string;
      includeBlocks?: boolean;
    }
  ) =>
    apiJson<FindProjectResponse>(`/api/projects/${id}/find`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  replaceInProject: (
    id: string,
    body: {
      query: string;
      replacement: string;
      matchCase?: boolean;
      wholeWord?: boolean;
      regex?: boolean;
      docId?: string;
      blockId?: string;
      matchIndex?: number;
      includeBlocks?: boolean;
    }
  ) =>
    apiJson<ReplaceProjectResponse>(`/api/projects/${id}/replace`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};
