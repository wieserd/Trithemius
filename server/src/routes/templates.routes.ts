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
  deleteTemplate,
  exportTemplateJson,
  exportTemplateZip,
  importHtmlDesignUpload,
  importTemplateJson,
  importTemplateZip,
  listTemplates,
  loadTemplate,
  saveTemplate,
} from '../latex/templates.js';
import { getStarterHtmlDesignTemplate } from '../print/htmlPrintEngine.js';
import { asyncHandler, param, upload } from './helpers.js';

export function registerTemplateRoutes(app: Express): void {
  app.get(
    '/api/templates',
    asyncHandler(async (req, res) => {
      const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
      res.json({ templates: await listTemplates(projectId) });
    })
  );

  app.get('/api/templates/starter-html-design', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="trithemius-book-design-starter.html"');
    res.send(getStarterHtmlDesignTemplate());
  });

  app.get(
    '/api/templates/:tplId',
    asyncHandler(async (req, res) => {
      const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
      const { detail } = await loadTemplate(param(req, 'tplId'), projectId);
      res.json({ template: detail });
    })
  );

  app.post(
    '/api/templates',
    asyncHandler(async (req, res) => {
      const saved = await saveTemplate(req.body ?? {});
      if (req.body?.projectId) broadcastProjectEvent(req.body.projectId, 'templates', saved.id);
      res.status(201).json({ template: saved });
    })
  );

  app.put(
    '/api/templates/:tplId',
    asyncHandler(async (req, res) => {
      const saved = await saveTemplate({ ...(req.body ?? {}), id: param(req, 'tplId') });
      if (req.body?.projectId) broadcastProjectEvent(req.body.projectId, 'templates', saved.id);
      res.json({ template: saved });
    })
  );

  app.delete(
    '/api/templates/:tplId',
    asyncHandler(async (req, res) => {
      const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
      await deleteTemplate(param(req, 'tplId'), projectId);
      res.json({ ok: true });
    })
  );

  app.get(
    '/api/templates/:tplId/export',
    asyncHandler(async (req, res) => {
      const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
      const { zipBuffer, fileName } = await exportTemplateZip(param(req, 'tplId'), projectId);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.send(zipBuffer);
    })
  );

  app.get(
    '/api/templates/:tplId/export-json',
    asyncHandler(async (req, res) => {
      const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
      const { json, fileName } = await exportTemplateJson(param(req, 'tplId'), projectId);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.send(json);
    })
  );

  app.post(
    '/api/templates/import-json',
    upload.single('file'),
    asyncHandler(async (req, res) => {
      const projectId = typeof req.body?.projectId === 'string' && req.body.projectId ? req.body.projectId : undefined;
      let raw: string | Record<string, unknown>;
      if (req.file) {
        raw = req.file.buffer.toString('utf-8');
      } else if (req.body && typeof req.body === 'object' && req.body.template) {
        raw = req.body.template as Record<string, unknown>;
      } else if (req.body && typeof req.body === 'object' && req.body.name) {
        raw = req.body as Record<string, unknown>;
      } else {
        res.status(400).json({ error: 'Template JSON file or body is required' });
        return;
      }
      const template = await importTemplateJson(raw, projectId);
      if (projectId) broadcastProjectEvent(projectId, 'templates', template.id);
      res.status(201).json({ template });
    })
  );

  app.post(
    '/api/templates/import',
    upload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Template .zip file is required' });
        return;
      }
      const projectId = typeof req.body?.projectId === 'string' && req.body.projectId ? req.body.projectId : undefined;
      const template = await importTemplateZip(req.file.buffer, projectId);
      if (projectId) broadcastProjectEvent(projectId, 'templates', template.id);
      res.status(201).json({ template });
    })
  );

  app.post(
    '/api/templates/import-design',
    upload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Design file (.html, .css, or .zip) is required' });
        return;
      }
      const projectId = typeof req.body?.projectId === 'string' && req.body.projectId ? req.body.projectId : undefined;
      const templateId =
        typeof req.body?.templateId === 'string' && req.body.templateId ? req.body.templateId : undefined;
      const name = typeof req.body?.name === 'string' && req.body.name ? req.body.name : undefined;
      const template = await importHtmlDesignUpload(req.file.buffer, req.file.originalname || 'design.html', {
        templateId,
        name,
        projectId,
      });
      if (projectId) broadcastProjectEvent(projectId, 'templates', template.id);
      res.status(201).json({ template });
    })
  );
}
