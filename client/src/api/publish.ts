/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import {
  AddonLoadError,
  AddonManifest,
  Entity,
  ExportFormat,
  ImportReport,
  PdfPreviewMeta,
  ProjectMeta,
  PublishingTemplate,
  SectionRole,
  TipTapNode,
} from '../types';
import { resolveEntityLabel } from '../utils/entityHelpers';
import { resolveBookTitle } from '../utils/bookStructure';
import { apiJson, triggerBlobDownload } from './http';

export const publishApi = {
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
    const blob = await publishApi.exportScrivZipBlob(project.id);
    triggerBlobDownload(blob, `${safeName}.scriv.zip`);
    return { format, label: `${safeName}.scriv.zip` };
  }

  if (format === 'epub') {
    const blob = await publishApi.exportEpubBlob(project.id, {
      templateId,
      includeToc,
      includeCastList,
      includeGlossary,
      date,
    });
    triggerBlobDownload(blob, `${safeName}.epub`);
    return { format, label: `${safeName}.epub` };
  }

  if (format === 'tex') {
    const res = await publishApi.exportTex(project.id, {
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

  const blob = await publishApi.exportPdfBlob(project.id, {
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
