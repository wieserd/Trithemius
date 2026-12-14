/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import path from 'path';
import type { Express } from 'express';
import { runAddonHook } from '../addons/registry.js';
import { compileProjectToEpub } from '../epub/compiler.js';
import { exportProjectToScrivDirectory, exportProjectToScrivZip } from '../io/scrivenerExport.js';
import { compileLatexToPdf } from '../latex/compiler.js';
import { createPdfPreview, getPreviewPdfBuffer, renderPreviewPagePng } from '../latex/previewService.js';
import { resolveBookTitle } from '../latex/sectionRoles.js';
import { serializeProjectToLatex } from '../latex/serializer.js';
import { loadTemplate } from '../latex/templates.js';
import { compileHtmlToPdfNative, serializeProjectToPrintHtml } from '../print/htmlPrintEngine.js';
import {
  collectDocImageAssets,
  collectEntityPortraitAssets,
  getBookAssetPath,
  loadAllDocs,
  loadBlocks,
  loadEntities,
  loadFootnotes,
  loadProject,
} from '../storage/projectStore.js';
import { asyncHandler, param } from './helpers.js';

export function registerExportRoutes(app: Express): void {
  app.post(
    '/api/projects/:id/export/tex',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const project = await loadProject(id);
      const docs = await loadAllDocs(id);
      const entities = await loadEntities(id);
      const blocks = await loadBlocks(id);
      const footnotes = await loadFootnotes(id);
      const templateId = String(req.body?.templateId || project.settings.defaultTemplateId || 'classic-book');
      const { detail } = await loadTemplate(templateId, project.id);

      await runAddonHook(project.id, 'onBeforeExport', 'tex');
      const tex = serializeProjectToLatex(
        project,
        docs,
        entities,
        blocks,
        detail,
        {
          includeToc:
            typeof req.body?.includeToc === 'boolean' ? req.body.includeToc : Boolean(project.settings.includeToc),
          includeCastList:
            typeof req.body?.includeCastList === 'boolean'
              ? req.body.includeCastList
              : Boolean(project.settings.includeCastList),
          includeGlossary:
            typeof req.body?.includeGlossary === 'boolean'
              ? req.body.includeGlossary
              : Boolean(project.settings.includeGlossary),
          includeIndex:
            typeof req.body?.includeIndex === 'boolean' ? req.body.includeIndex : Boolean(project.settings.includeIndex),
          date: typeof req.body?.date === 'string' ? req.body.date : undefined,
        },
        footnotes
      );

      if (req.body?.download) {
        const safeName = resolveBookTitle(project).replace(/[^a-zA-Z0-9_-]/g, '_') || 'manuscript';
        res.setHeader('Content-Type', 'application/x-tex; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}.tex"`);
        res.send(tex);
        return;
      }
      res.json({ tex, template: detail.id });
    })
  );

  app.post(
    '/api/projects/:id/export/html',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const project = await loadProject(id);
      const docs = await loadAllDocs(id);
      const entities = await loadEntities(id);
      const blocks = await loadBlocks(id);
      const footnotes = await loadFootnotes(id);
      const templateId = String(req.body?.templateId || project.settings.defaultTemplateId || 'classic-book');
      const { detail } = await loadTemplate(templateId, project.id);

      const html = serializeProjectToPrintHtml(
        project,
        docs,
        entities,
        blocks,
        detail,
        {
          includeToc:
            typeof req.body?.includeToc === 'boolean' ? req.body.includeToc : Boolean(project.settings.includeToc),
          includeCastList:
            typeof req.body?.includeCastList === 'boolean'
              ? req.body.includeCastList
              : Boolean(project.settings.includeCastList),
          includeGlossary:
            typeof req.body?.includeGlossary === 'boolean'
              ? req.body.includeGlossary
              : Boolean(project.settings.includeGlossary),
          date: typeof req.body?.date === 'string' ? req.body.date : undefined,
        },
        footnotes
      );

      if (req.body?.download) {
        const safeName = resolveBookTitle(project).replace(/[^a-zA-Z0-9_-]/g, '_') || 'manuscript';
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}.html"`);
        res.send(html);
        return;
      }
      res.json({ html, template: detail.id });
    })
  );

  app.post(
    '/api/projects/:id/export/pdf',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const project = await loadProject(id);
      const docs = await loadAllDocs(id);
      const entities = await loadEntities(id);
      const blocks = await loadBlocks(id);
      const footnotes = await loadFootnotes(id);
      const templateId = String(req.body?.templateId || project.settings.defaultTemplateId || 'classic-book');
      const { detail, dir } = await loadTemplate(templateId, project.id);

      await runAddonHook(project.id, 'onBeforeExport', 'pdf');
      const extraAssets: Array<{ fileName: string; sourcePath: string }> = [
        ...collectEntityPortraitAssets(id, entities),
        ...collectDocImageAssets(id, docs, blocks),
      ];
      const titleImg = project.settings.bookMeta?.titleImageFile;
      if (titleImg) {
        extraAssets.push({ fileName: titleImg, sourcePath: getBookAssetPath(id, titleImg) });
      }

      const includeToc =
        typeof req.body?.includeToc === 'boolean' ? req.body.includeToc : Boolean(project.settings.includeToc);
      const includeCastList =
        typeof req.body?.includeCastList === 'boolean'
          ? req.body.includeCastList
          : Boolean(project.settings.includeCastList);
      const includeGlossary =
        typeof req.body?.includeGlossary === 'boolean'
          ? req.body.includeGlossary
          : Boolean(project.settings.includeGlossary);
      const includeIndex =
        typeof req.body?.includeIndex === 'boolean' ? req.body.includeIndex : Boolean(project.settings.includeIndex);
      const date = typeof req.body?.date === 'string' ? req.body.date : undefined;

      let pdfBuffer: Buffer;
      if (detail.renderMode === 'html') {
        const html = serializeProjectToPrintHtml(
          project,
          docs,
          entities,
          blocks,
          detail,
          {
            includeToc,
            includeCastList,
            includeGlossary,
            date,
          },
          footnotes
        );
        const compiled = await compileHtmlToPdfNative(html, detail, dir, extraAssets);
        pdfBuffer = compiled.pdfBuffer;
      } else {
        const tex = serializeProjectToLatex(
          project,
          docs,
          entities,
          blocks,
          detail,
          {
            includeToc,
            includeCastList,
            includeGlossary,
            includeIndex,
            date,
          },
          footnotes
        );
        const compiled = await compileLatexToPdf(tex, detail.engine, dir, { extraAssets });
        pdfBuffer = compiled.pdfBuffer;
      }
      const safeName = resolveBookTitle(project).replace(/[^a-zA-Z0-9_-]/g, '_') || 'manuscript';
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${safeName}.pdf"`);
      res.send(pdfBuffer);
    })
  );

  app.post(
    '/api/projects/:id/preview/pdf',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const project = await loadProject(id);
      const docs = await loadAllDocs(id);
      const entities = await loadEntities(id);
      const blocks = await loadBlocks(id);
      const footnotes = await loadFootnotes(id);

      const scope = req.body?.scope === 'chapter' ? 'chapter' : 'full';
      const preview = await createPdfPreview({
        project,
        docs,
        entities,
        blocks,
        footnotes,
        templateId: typeof req.body?.templateId === 'string' ? req.body.templateId : undefined,
        templateOverride:
          req.body?.templateOverride && typeof req.body.templateOverride === 'object'
            ? req.body.templateOverride
            : undefined,
        scope,
        activeNodeId: typeof req.body?.activeNodeId === 'string' ? req.body.activeNodeId : undefined,
        includeToc:
          typeof req.body?.includeToc === 'boolean' ? req.body.includeToc : Boolean(project.settings.includeToc),
        includeCastList:
          typeof req.body?.includeCastList === 'boolean'
            ? req.body.includeCastList
            : Boolean(project.settings.includeCastList),
        includeGlossary:
          typeof req.body?.includeGlossary === 'boolean'
            ? req.body.includeGlossary
            : Boolean(project.settings.includeGlossary),
        includeIndex:
          typeof req.body?.includeIndex === 'boolean' ? req.body.includeIndex : Boolean(project.settings.includeIndex),
        date: typeof req.body?.date === 'string' && req.body.date.trim() ? req.body.date.trim() : undefined,
      });

      res.json({ preview });
    })
  );

  app.get(
    '/api/previews/:previewId/page/:pageNum',
    asyncHandler(async (req, res) => {
      const previewId = param(req, 'previewId');
      const pageNum = Number.parseInt(param(req, 'pageNum'), 10);
      const png = await renderPreviewPagePng(previewId, pageNum);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(png);
    })
  );

  app.get(
    '/api/previews/:previewId/pdf',
    asyncHandler(async (req, res) => {
      const previewId = param(req, 'previewId');
      const pdf = await getPreviewPdfBuffer(previewId);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="preview.pdf"');
      res.send(pdf);
    })
  );

  app.post(
    '/api/projects/:id/export/epub',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const project = await loadProject(id);
      const docs = await loadAllDocs(id);
      const entities = await loadEntities(id);
      const blocks = await loadBlocks(id);
      const footnotes = await loadFootnotes(id);
      const templateId = String(req.body?.templateId || project.settings.defaultTemplateId || 'kdp-paperback-6x9');
      const { detail } = await loadTemplate(templateId, project.id);

      await runAddonHook(project.id, 'onBeforeExport', 'epub');
      const { epubBuffer } = await compileProjectToEpub(
        project,
        docs,
        entities,
        blocks,
        detail,
        {
          includeToc:
            typeof req.body?.includeToc === 'boolean' ? req.body.includeToc : Boolean(project.settings.includeToc),
          includeCastList:
            typeof req.body?.includeCastList === 'boolean'
              ? req.body.includeCastList
              : Boolean(project.settings.includeCastList),
          includeGlossary:
            typeof req.body?.includeGlossary === 'boolean'
              ? req.body.includeGlossary
              : Boolean(project.settings.includeGlossary),
          date: typeof req.body?.date === 'string' ? req.body.date : undefined,
        },
        footnotes
      );
      const safeName = resolveBookTitle(project).replace(/[^a-zA-Z0-9_-]/g, '_') || 'manuscript';
      res.setHeader('Content-Type', 'application/epub+zip');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}.epub"`);
      res.send(epubBuffer);
    })
  );

  app.post(
    '/api/projects/:id/export/scriv',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      await runAddonHook(id, 'onBeforeExport', 'scriv');
      const targetDir = typeof req.body?.outputDir === 'string' ? req.body.outputDir.trim() : '';

      if (targetDir) {
        const project = await loadProject(id);
        const safeTitle = project.title.replace(/[/:*?"<>|\\]/g, '-').trim() || 'Project';
        const outPath = targetDir.endsWith('.scriv') ? targetDir : path.join(targetDir, `${safeTitle}.scriv`);
        const result = await exportProjectToScrivDirectory(id, outPath);
        res.json(result);
        return;
      }

      const { zipBuffer, fileName } = await exportProjectToScrivZip(id);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.send(zipBuffer);
    })
  );
}
