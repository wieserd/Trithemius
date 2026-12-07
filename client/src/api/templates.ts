/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { PublishingTemplate, TemplateDetail, TemplateManifest } from '../types';
import { apiJson } from './http';

export const templatesApi = {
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
};
