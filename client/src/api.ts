import {
  AddonLoadError,
  AddonManifest,
  AppSettings,
  BinderNode,
  BookZone,
  ContentBlock,
  ContinuationSeparator,
  DocumentData,
  Entity,
  EntityKind,
  ExportFormat,
  ImportReport,
  PageStartRule,
  PdfPreviewMeta,
  ProjectMeta,
  ProjectSummary,
  PublishingTemplate,
  SearchHit,
  SectionRole,
  SpecialPageKind,
  TemplateDetail,
  TemplateManifest,
  TipTapNode,
  UnlinkedMentionMatch,
  UsageStat,
} from './types';
import { resolveEntityLabel } from './utils/entityHelpers';
import { resolveBookTitle } from './utils/bookStructure';

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface SystemFontsResponse {
  recommended: { serif: string[]; sans: string[]; mono: string[] };
  system: string[];
}

export const api = {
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

  getAllDocs: (id: string) => apiJson<{ docs: Record<string, DocumentData> }>(`/api/projects/${id}/docs`),
  getDoc: (id: string, docId: string) => apiJson<{ doc: DocumentData }>(`/api/projects/${id}/docs/${docId}`),
  saveDoc: (id: string, docId: string, body: Partial<DocumentData>) =>
    apiJson<{ doc: DocumentData }>(`/api/projects/${id}/docs/${docId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  search: (id: string, q: string) => apiJson<{ results: SearchHit[] }>(`/api/projects/${id}/search?q=${encodeURIComponent(q)}`),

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
    apiJson<{ ok: boolean }>(`/api/projects/${id}/entities/${entityId}`, { method: 'DELETE' }),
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
  scanEntityMentions: (id: string, body?: { entityId?: string; caseSensitive?: boolean }) =>
    apiJson<{ matches: UnlinkedMentionMatch[]; totalMatches: number }>(`/api/projects/${id}/entities/scan-mentions`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),
  linkEntityMentions: (id: string, body?: { entityId?: string; docIds?: string[]; caseSensitive?: boolean }) =>
    apiJson<{ linkedCount: number; updatedDocIds: string[] }>(`/api/projects/${id}/entities/link-mentions`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),

  listBlocks: (id: string) =>
    apiJson<{ blocks: ContentBlock[]; usage: Record<string, UsageStat> }>(`/api/projects/${id}/blocks`),
  createBlock: (id: string, body: { title: string; folder?: string; tags?: string[]; doc?: TipTapNode }) =>
    apiJson<{ block: ContentBlock }>(`/api/projects/${id}/blocks`, { method: 'POST', body: JSON.stringify(body) }),
  updateBlock: (id: string, blockId: string, body: { title?: string; folder?: string; tags?: string[]; doc?: TipTapNode }) =>
    apiJson<{ block: ContentBlock }>(`/api/projects/${id}/blocks/${blockId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteBlock: (id: string, blockId: string) =>
    apiJson<{ ok: boolean }>(`/api/projects/${id}/blocks/${blockId}`, { method: 'DELETE' }),
  exportBlocksJsonBlob: async (
    id: string,
    opts?: { blockId?: string; folder?: string }
  ): Promise<{ blob: Blob; fileName: string }> => {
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
    return {
      blob: await res.blob(),
      fileName: match?.[1] || 'blocks.json',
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
  convertNodeToBlock: (
    id: string,
    nodeId: string,
    body?: { folder?: string; replaceInPreviousDoc?: boolean }
  ) =>
    apiJson<{ project: ProjectMeta; block: ContentBlock; insertedIntoDocId: string | null }>(
      `/api/projects/${id}/nodes/${nodeId}/convert-to-block`,
      { method: 'POST', body: JSON.stringify(body ?? {}) }
    ),

  listTemplates: (projectId?: string) =>
    apiJson<{ templates: TemplateManifest[] }>(
      `/api/templates${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ''}`
    ),
  getTemplate: (tplId: string, projectId?: string) =>
    apiJson<{ template: TemplateDetail }>(
      `/api/templates/${tplId}${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ''}`
    ),
  saveTemplate: (body: Partial<PublishingTemplate> & { name: string; projectId?: string }) =>
    apiJson<{ template: TemplateDetail }>('/api/templates', { method: 'POST', body: JSON.stringify(body) }),
  importTemplateJson: (file: File, projectId?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    if (projectId) fd.append('projectId', projectId);
    return apiJson<{ template: TemplateDetail }>('/api/templates/import-json', { method: 'POST', body: fd });
  },
  importTemplateZip: (file: File, projectId?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    if (projectId) fd.append('projectId', projectId);
    return apiJson<{ template: TemplateDetail }>('/api/templates/import', { method: 'POST', body: fd });
  },
  importHtmlDesign: (file: File, opts?: { templateId?: string; name?: string; projectId?: string }) => {
    const fd = new FormData();
    fd.append('file', file);
    if (opts?.templateId) fd.append('templateId', opts.templateId);
    if (opts?.name) fd.append('name', opts.name);
    if (opts?.projectId) fd.append('projectId', opts.projectId);
    return apiJson<{ template: TemplateDetail }>('/api/templates/import-design', { method: 'POST', body: fd });
  },

  exportHtml: (
    id: string,
    body: {
      templateId: string;
      includeToc?: boolean;
      includeCastList?: boolean;
      includeGlossary?: boolean;
      date?: string;
    }
  ) =>
    apiJson<{ html: string; template: string }>(`/api/projects/${id}/export/html`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  exportTex: (
    id: string,
    body: {
      templateId: string;
      includeToc?: boolean;
      includeCastList?: boolean;
      includeGlossary?: boolean;
      includeIndex?: boolean;
      date?: string;
    }
  ) =>
    apiJson<{ tex: string; template: string }>(`/api/projects/${id}/export/tex`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  exportPdfBlob: async (
    id: string,
    body: {
      templateId: string;
      includeToc?: boolean;
      includeCastList?: boolean;
      includeGlossary?: boolean;
      includeIndex?: boolean;
      date?: string;
    }
  ): Promise<Blob> => {
    const res = await fetch(`/api/projects/${id}/export/pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'PDF compilation failed' }));
      throw new Error(err.error || 'PDF compilation failed');
    }
    return res.blob();
  },
  createPdfPreview: (
    id: string,
    body: {
      templateId?: string;
      templateOverride?: PublishingTemplate;
      scope: 'chapter' | 'full';
      activeNodeId?: string;
      includeToc?: boolean;
      includeCastList?: boolean;
      includeGlossary?: boolean;
      includeIndex?: boolean;
      date?: string;
    }
  ) =>
    apiJson<{ preview: PdfPreviewMeta }>(`/api/projects/${id}/preview/pdf`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  exportEpubBlob: async (
    id: string,
    body: {
      templateId: string;
      includeToc?: boolean;
      includeCastList?: boolean;
      includeGlossary?: boolean;
      date?: string;
    }
  ): Promise<Blob> => {
    const res = await fetch(`/api/projects/${id}/export/epub`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'EPUB compilation failed' }));
      throw new Error(err.error || 'EPUB compilation failed');
    }
    return res.blob();
  },
  exportScrivZipBlob: async (id: string): Promise<Blob> => {
    const res = await fetch(`/api/projects/${id}/export/scriv`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: '.scriv export failed' }));
      throw new Error(err.error || '.scriv export failed');
    }
    return res.blob();
  },
  exportScrivToDir: (id: string, outputDir: string) =>
    apiJson<{ scrivDir: string; scrivxName: string; fileCount: number }>(`/api/projects/${id}/export/scriv`, {
      method: 'POST',
      body: JSON.stringify({ outputDir }),
    }),

  importPaths: (body: {
    paths: string[];
    targetProjectId?: string;
    parentFolderId?: string;
    afterNodeId?: string;
    beforeNodeId?: string;
    appendToDocId?: string;
    compileRole?: SectionRole;
    splitByHeading?: boolean;
    projectTitle?: string;
  }) => apiJson<{ report: ImportReport }>('/api/import/path', { method: 'POST', body: JSON.stringify(body) }),
  importFiles: (
    files: File[],
    opts?: {
      targetProjectId?: string;
      parentFolderId?: string;
      afterNodeId?: string;
      beforeNodeId?: string;
      appendToDocId?: string;
      compileRole?: SectionRole;
      splitByHeading?: boolean;
      projectTitle?: string;
    }
  ) => {
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    if (opts?.targetProjectId) fd.append('targetProjectId', opts.targetProjectId);
    if (opts?.parentFolderId) fd.append('parentFolderId', opts.parentFolderId);
    if (opts?.afterNodeId) fd.append('afterNodeId', opts.afterNodeId);
    if (opts?.beforeNodeId) fd.append('beforeNodeId', opts.beforeNodeId);
    if (opts?.appendToDocId) fd.append('appendToDocId', opts.appendToDocId);
    if (opts?.compileRole) fd.append('compileRole', opts.compileRole);
    if (opts?.splitByHeading) fd.append('splitByHeading', 'true');
    if (opts?.projectTitle) fd.append('projectTitle', opts.projectTitle);
    return apiJson<{ report: ImportReport }>('/api/import/upload', { method: 'POST', body: fd });
  },
  trashImportedOriginals: (importToken: string, paths: string[]) =>
    apiJson<{ trashed: Array<{ from: string; to: string }>; rejected: string[] }>('/api/imports/trash', {
      method: 'POST',
      body: JSON.stringify({ importToken, paths }),
    }),

  listAddons: (id: string) =>
    apiJson<{ addons: AddonManifest[]; errors: AddonLoadError[]; addonsDir: string }>(`/api/projects/${id}/addons`),
  reloadAddons: () =>
    apiJson<{ addons: AddonManifest[]; errors: AddonLoadError[]; addonsDir: string }>('/api/addons/reload', {
      method: 'POST',
    }),
  runAddon: (id: string, addonId: string) =>
    apiJson<{ result: Record<string, unknown> }>(`/api/projects/${id}/addons/${addonId}/run`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
};

export function openDedicatedWindow(path: string, windowName: string, width = 1040, height = 740): void {
  const features = `width=${width},height=${height},resizable=yes,scrollbars=yes`;
  const win = window.open(path, windowName, features);
  if (win) win.focus();
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function compileWithProjectSettings(project: ProjectMeta): Promise<{ format: ExportFormat; label: string }> {
  const format: ExportFormat = project.settings.exportFormat ?? 'pdf';
  const templateId = project.settings.defaultTemplateId || 'kdp-paperback-6x9';
  const includeToc = project.settings.includeToc ?? true;
  const includeCastList = project.settings.includeCastList ?? false;
  const includeGlossary = project.settings.includeGlossary ?? false;
  const includeIndex = project.settings.includeIndex ?? false;
  const date = project.settings.exportDate?.trim() || undefined;
  const safeName = resolveBookTitle(project).replace(/[/:*?"<>|\\]/g, '-').trim() || 'manuscript';

  if (format === 'scriv') {
    const blob = await api.exportScrivZipBlob(project.id);
    triggerBlobDownload(blob, `${safeName}.scriv.zip`);
    return { format, label: `${safeName}.scriv.zip` };
  }

  if (format === 'epub') {
    const blob = await api.exportEpubBlob(project.id, { templateId, includeToc, includeCastList, includeGlossary, date });
    triggerBlobDownload(blob, `${safeName}.epub`);
    return { format, label: `${safeName}.epub` };
  }

  if (format === 'tex') {
    const res = await api.exportTex(project.id, {
      templateId,
      includeToc,
      includeCastList,
      includeGlossary,
      includeIndex,
      date,
    });
    triggerBlobDownload(new Blob([res.tex], { type: 'application/x-tex;charset=utf-8' }), `${safeName}.tex`);
    return { format, label: `${safeName}.tex` };
  }

  const blob = await api.exportPdfBlob(project.id, {
    templateId,
    includeToc,
    includeCastList,
    includeGlossary,
    includeIndex,
    date,
  });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (!win) {
    triggerBlobDownload(blob, `${safeName}.pdf`);
  } else {
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return { format: 'pdf', label: `${safeName}.pdf` };
}

export function tipTapToPreviewText(node: TipTapNode | undefined, entities: Map<string, Entity>): string {
  if (!node) return '';
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'entityRef') {
    const id = String(node.attrs?.entityId ?? '');
    return resolveEntityLabel(entities.get(id), node.attrs);
  }
  if (node.type === 'blockRef') return '[Nested Block]';
  if (node.type === 'hardBreak') return '\n';
  const sep = node.type === 'doc' ? '\n\n' : '';
  return (node.content ?? []).map((c) => tipTapToPreviewText(c, entities)).join(sep);
}
