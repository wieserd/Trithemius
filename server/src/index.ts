import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import multer from 'multer';
import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import { v4 as uuidv4 } from 'uuid';

const execFileAsync = promisify(execFile);

const RECOMMENDED_SERIF = [
  'Baskerville',
  'Georgia',
  'Palatino',
  'Hoefler Text',
  'Athelas',
  'Iowan Old Style',
  'Charter',
  'Times New Roman',
  'Cochin',
  'Didot',
];
const RECOMMENDED_SANS = [
  'Helvetica Neue',
  'Avenir Next',
  'Gill Sans',
  'Optima',
  'Futura',
  'Arial',
];
const RECOMMENDED_MONO = ['Menlo', 'Courier New', 'American Typewriter'];

let cachedSystemFonts: {
  recommended: { serif: string[]; sans: string[]; mono: string[] };
  system: string[];
} | null = null;

async function getSystemFonts() {
  if (cachedSystemFonts) return cachedSystemFonts;
  const installed = new Set<string>();
  try {
    const fcListBin = await fs
      .access('/opt/homebrew/bin/fc-list')
      .then(() => '/opt/homebrew/bin/fc-list')
      .catch(() => 'fc-list');
    const { stdout } = await execFileAsync(fcListBin, [':', 'family'], {
      timeout: 5000,
      maxBuffer: 4 * 1024 * 1024,
    });
    for (const line of stdout.split(/\r?\n/)) {
      for (const fam of line.split(',')) {
        const clean = fam.trim();
        if (clean && !clean.startsWith('.') && /^[A-Za-z0-9]/.test(clean)) {
          installed.add(clean);
        }
      }
    }
  } catch {
    // Fallback to curated list below if fc-list unavailable
  }

  const pickInstalled = (list: string[]) => {
    if (installed.size === 0) return list;
    const matched = list.filter((f) => installed.has(f));
    return matched.length > 0 ? matched : list;
  };

  const serif = pickInstalled(RECOMMENDED_SERIF);
  const sans = pickInstalled(RECOMMENDED_SANS);
  const mono = pickInstalled(RECOMMENDED_MONO);
  const recSet = new Set([...serif, ...sans, ...mono]);
  const system = Array.from(installed)
    .filter((f) => !recSet.has(f))
    .sort((a, b) => a.localeCompare(b));

  cachedSystemFonts = { recommended: { serif, sans, mono }, system };
  return cachedSystemFonts;
}

import {
  applyFrontMatterPreset,
  batchUpdateBinderRole,
  BlocksImportMode,
  clearEntityPortrait,
  clearProjectTitleImage,
  computeUsageStats,
  convertBinderNodeToBlock,
  createBinderNode,
  createProject,
  deleteBlock,
  deleteEntity,
  deleteProject,
  exportBlocksJson,
  FrontMatterPresetId,
  getAppRoot,
  getBookAssetPath,
  getEntityPortraitPath,
  importBlocksJson,
  listProjects,
  loadAllDocs,
  loadAppSettings,
  loadBlock,
  loadBlocks,
  loadDoc,
  loadEntities,
  loadProject,
  moveNodeToTrash,
  replaceBinder,
  replaceBookZones,
  restoreNodeFromTrash,
  saveAppSettings,
  saveBlock,
  saveDoc,
  saveEntityPortrait,
  saveProject,
  saveProjectTitleImage,
  searchProject,
  updateBinderNode,
  upsertEntity,
} from './storage/projectStore.js';
import {
  linkUnlinkedEntityMentions,
  scanUnlinkedEntityMentions,
} from './convert/entityMentions.js';
import {
  compileHtmlToPdfNative,
  getStarterHtmlDesignTemplate,
  serializeProjectToPrintHtml,
} from './print/htmlPrintEngine.js';
import { broadcastProjectEvent, subscribeProjectEvents } from './events.js';
import { listAddonsWithMeta, loadExternalAddons, runAddon, runAddonHook } from './addons/registry.js';
import {
  deleteTemplate,
  ensureStarterTemplates,
  exportTemplateJson,
  exportTemplateZip,
  importHtmlDesignUpload,
  importTemplateJson,
  importTemplateZip,
  listTemplates,
  loadTemplate,
  saveTemplate,
} from './latex/templates.js';
import { serializeProjectToLatex } from './latex/serializer.js';
import {
  resolveBookTitle,
  VALID_BOOK_ZONES,
  VALID_PAGE_STARTS,
  VALID_SECTION_ROLES,
  VALID_SEPARATORS,
  VALID_SPECIAL_KINDS,
} from './latex/sectionRoles.js';
import { BookZone, ContinuationSeparator, PageStartRule, SectionRole, SpecialPageKind } from './types.js';
import { compileLatexToPdf } from './latex/compiler.js';
import {
  createPdfPreview,
  getPreviewPdfBuffer,
  renderPreviewPagePng,
} from './latex/previewService.js';
import { compileProjectToEpub } from './epub/compiler.js';
import { exportProjectToScrivDirectory, exportProjectToScrivZip } from './io/scrivenerExport.js';
import { importPathsIntoProject, moveWhitelistedToTrash } from './io/universalImport.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } });

function param(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : String(val ?? '');
}

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '25mb' }));

  const asyncHandler =
    (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) =>
    (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    };

  // --- Health ---
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'trithemius', version: '1.0.0' });
  });

  // --- App / UI Settings (Global, non-project) ---
  app.get(
    '/api/app-settings',
    asyncHandler(async (_req, res) => {
      res.json({ settings: await loadAppSettings() });
    })
  );

  app.patch(
    '/api/app-settings',
    asyncHandler(async (req, res) => {
      const settings = await saveAppSettings(req.body ?? {});
      res.json({ settings });
    })
  );

  // --- System Fonts ---
  app.get(
    '/api/system/fonts',
    asyncHandler(async (_req, res) => {
      res.json(await getSystemFonts());
    })
  );

  // --- Projects ---
  app.get(
    '/api/projects',
    asyncHandler(async (_req, res) => {
      res.json({ projects: await listProjects() });
    })
  );

  app.post(
    '/api/projects',
    asyncHandler(async (req, res) => {
      const { title, author, withStarterDoc } = req.body ?? {};
      const project = await createProject({
        title: String(title ?? 'Untitled Project'),
        author: typeof author === 'string' ? author : '',
        withStarterDoc: withStarterDoc !== false,
      });
      res.status(201).json({ project });
    })
  );

  app.get(
    '/api/projects/:id',
    asyncHandler(async (req, res) => {
      const project = await loadProject(param(req, 'id'));
      await runAddonHook(project.id, 'onProjectOpen');
      res.json({ project });
    })
  );

  app.patch(
    '/api/projects/:id',
    asyncHandler(async (req, res) => {
      const project = await loadProject(param(req, 'id'));
      const { title, author, settings } = req.body ?? {};
      if (typeof title === 'string' && title.trim()) project.title = title.trim();
      if (typeof author === 'string') project.author = author;
      if (settings && typeof settings === 'object') {
        project.settings = { ...project.settings, ...settings };
      }
      const saved = await saveProject(project);
      broadcastProjectEvent(project.id, 'project');
      res.json({ project: saved });
    })
  );

  app.delete(
    '/api/projects/:id',
    asyncHandler(async (req, res) => {
      await deleteProject(param(req, 'id'));
      res.json({ ok: true });
    })
  );

  // --- Book Title Image Assets ---
  app.post(
    '/api/projects/:id/assets/title-image',
    upload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Title image file is required' });
        return;
      }
      const id = param(req, 'id');
      const project = await saveProjectTitleImage(id, req.file.originalname || 'title.png', req.file.buffer);
      broadcastProjectEvent(id, 'project');
      res.json({ project });
    })
  );

  app.delete(
    '/api/projects/:id/assets/title-image',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const project = await clearProjectTitleImage(id);
      broadcastProjectEvent(id, 'project');
      res.json({ project });
    })
  );

  app.get(
    '/api/projects/:id/assets/book/:filename',
    asyncHandler(async (req, res) => {
      const filePath = getBookAssetPath(param(req, 'id'), param(req, 'filename'));
      const ext = path.extname(filePath).toLowerCase();
      const mimeMap: Record<string, string> = {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.webp': 'image/webp',
        '.gif': 'image/gif',
      };
      const buf = await fs.readFile(filePath);
      res.setHeader('Content-Type', mimeMap[ext] ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buf);
    })
  );

  app.get('/api/projects/:id/events', (req, res) => {
    subscribeProjectEvents(param(req, 'id'), res);
  });

  // --- Binder & Documents ---
  app.post(
    '/api/projects/:id/nodes',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const {
        title,
        type,
        zone,
        parentId,
        afterNodeId,
        beforeNodeId,
        includeInCompile,
        compileRole,
        specialKind,
        pageStart,
        pageBreakBefore,
        separatorBefore,
      } = req.body ?? {};
      const result = await createBinderNode(id, {
        title: String(title ?? ''),
        type: type === 'folder' ? 'folder' : 'doc',
        zone: VALID_BOOK_ZONES.has(zone) ? (zone as BookZone) : undefined,
        parentId: parentId ?? null,
        afterNodeId: afterNodeId ?? null,
        beforeNodeId: beforeNodeId ?? null,
        includeInCompile,
        compileRole: VALID_SECTION_ROLES.has(compileRole) ? (compileRole as SectionRole) : undefined,
        specialKind: VALID_SPECIAL_KINDS.has(specialKind) ? (specialKind as SpecialPageKind) : undefined,
        pageStart: VALID_PAGE_STARTS.has(pageStart) ? (pageStart as PageStartRule) : undefined,
        pageBreakBefore: typeof pageBreakBefore === 'boolean' ? pageBreakBefore : undefined,
        separatorBefore:
          separatorBefore === 'auto' || VALID_SEPARATORS.has(separatorBefore as ContinuationSeparator)
            ? separatorBefore
            : undefined,
      });
      broadcastProjectEvent(id, 'project');
      res.status(201).json(result);
    })
  );

  app.patch(
    '/api/projects/:id/nodes/:nodeId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const {
        title,
        includeInCompile,
        compileRole,
        specialKind,
        pageStart,
        pageBreakBefore,
        separatorBefore,
      } = req.body ?? {};
      const project = await updateBinderNode(id, param(req, 'nodeId'), {
        title,
        includeInCompile,
        compileRole:
          compileRole !== undefined && VALID_SECTION_ROLES.has(compileRole)
            ? (compileRole as SectionRole)
            : undefined,
        specialKind:
          specialKind === null
            ? null
            : specialKind !== undefined && VALID_SPECIAL_KINDS.has(specialKind)
            ? (specialKind as SpecialPageKind)
            : undefined,
        pageStart:
          pageStart !== undefined && VALID_PAGE_STARTS.has(pageStart)
            ? (pageStart as PageStartRule)
            : undefined,
        pageBreakBefore: typeof pageBreakBefore === 'boolean' ? pageBreakBefore : undefined,
        separatorBefore:
          separatorBefore !== undefined &&
          (separatorBefore === 'auto' || VALID_SEPARATORS.has(separatorBefore as ContinuationSeparator))
            ? separatorBefore
            : undefined,
      });
      broadcastProjectEvent(id, 'project');
      res.json({ project });
    })
  );

  app.post(
    '/api/projects/:id/nodes/:nodeId/trash',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const project = await moveNodeToTrash(id, param(req, 'nodeId'));
      broadcastProjectEvent(id, 'project');
      res.json({ project });
    })
  );

  app.post(
    '/api/projects/:id/nodes/:nodeId/restore',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const project = await restoreNodeFromTrash(id, param(req, 'nodeId'));
      broadcastProjectEvent(id, 'project');
      res.json({ project });
    })
  );

  app.post(
    '/api/projects/:id/nodes/:nodeId/convert-to-block',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const { folder, replaceInPreviousDoc } = req.body ?? {};
      const result = await convertBinderNodeToBlock(id, param(req, 'nodeId'), {
        folder: typeof folder === 'string' ? folder : undefined,
        replaceInPreviousDoc: typeof replaceInPreviousDoc === 'boolean' ? replaceInPreviousDoc : true,
      });
      broadcastProjectEvent(id, 'blocks', result.block.id);
      broadcastProjectEvent(id, 'project');
      if (result.insertedIntoDocId) {
        broadcastProjectEvent(id, 'doc', result.insertedIntoDocId);
      }
      res.status(201).json(result);
    })
  );

  app.patch(
    '/api/projects/:id/binder',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const { binder, frontMatter, backMatter } = req.body ?? {};
      if (!Array.isArray(binder) && !Array.isArray(frontMatter) && !Array.isArray(backMatter)) {
        res.status(400).json({ error: 'binder, frontMatter, or backMatter array is required' });
        return;
      }
      const project =
        Array.isArray(frontMatter) || Array.isArray(backMatter)
          ? await replaceBookZones(id, {
              ...(Array.isArray(frontMatter) ? { frontMatter } : {}),
              ...(Array.isArray(binder) ? { binder } : {}),
              ...(Array.isArray(backMatter) ? { backMatter } : {}),
            })
          : await replaceBinder(id, binder);
      broadcastProjectEvent(id, 'project');
      res.json({ project });
    })
  );

  app.post(
    '/api/projects/:id/front-matter/preset',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const rawPreset = String(req.body?.presetId ?? 'classic-literary');
      const presetId: FrontMatterPresetId =
        rawPreset === 'compact-novel' || rawPreset === 'nonfiction' ? rawPreset : 'classic-literary';
      const replace = req.body?.replace !== false;
      const project = await applyFrontMatterPreset(id, presetId, { replace });
      broadcastProjectEvent(id, 'project');
      res.json({ project });
    })
  );

  app.post(
    '/api/projects/:id/nodes/batch-role',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const { nodeIds, compileRole } = req.body ?? {};
      if (!Array.isArray(nodeIds) || !VALID_SECTION_ROLES.has(compileRole)) {
        res.status(400).json({ error: 'nodeIds[] and valid compileRole are required' });
        return;
      }
      const project = await batchUpdateBinderRole(id, nodeIds.map(String), compileRole as SectionRole);
      broadcastProjectEvent(id, 'project');
      res.json({ project });
    })
  );

  app.get(
    '/api/projects/:id/docs',
    asyncHandler(async (req, res) => {
      const map = await loadAllDocs(param(req, 'id'));
      const docs: Record<string, unknown> = {};
      for (const [k, v] of map) {
        docs[k] = v;
      }
      res.json({ docs });
    })
  );

  app.get(
    '/api/projects/:id/docs/:docId',
    asyncHandler(async (req, res) => {
      const doc = await loadDoc(param(req, 'id'), param(req, 'docId'));
      res.json({ doc });
    })
  );

  app.put(
    '/api/projects/:id/docs/:docId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const docId = param(req, 'docId');
      const existing = await loadDoc(id, docId);
      const { doc, synopsis, notes } = req.body ?? {};
      const saved = await saveDoc(id, {
        id: docId,
        doc: doc ?? existing.doc,
        synopsis: typeof synopsis === 'string' ? synopsis : existing.synopsis,
        notes: typeof notes === 'string' ? notes : existing.notes,
        updatedAt: new Date().toISOString(),
      });
      await runAddonHook(id, 'onDocumentSave', docId);
      broadcastProjectEvent(id, 'doc', docId);
      res.json({ doc: saved });
    })
  );

  app.get(
    '/api/projects/:id/search',
    asyncHandler(async (req, res) => {
      const q = String(req.query.q ?? '');
      const results = await searchProject(param(req, 'id'), q);
      res.json({ results });
    })
  );

  // --- Entities / Variables ---
  app.get(
    '/api/projects/:id/entities',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const entities = await loadEntities(id);
      const { entityUsage } = await computeUsageStats(id);
      res.json({ entities, usage: entityUsage });
    })
  );

  app.post(
    '/api/projects/:id/entities',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const entity = await upsertEntity(id, req.body ?? {});
      broadcastProjectEvent(id, 'entities', entity.id);
      res.status(201).json({ entity });
    })
  );

  app.patch(
    '/api/projects/:id/entities/:entityId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const entity = await upsertEntity(id, {
        ...(req.body ?? {}),
        id: param(req, 'entityId'),
      });
      broadcastProjectEvent(id, 'entities', entity.id);
      res.json({ entity });
    })
  );

  app.delete(
    '/api/projects/:id/entities/:entityId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const entityId = param(req, 'entityId');
      await deleteEntity(id, entityId);
      broadcastProjectEvent(id, 'entities', entityId);
      res.json({ ok: true });
    })
  );

  app.post(
    '/api/projects/:id/entities/:entityId/portrait',
    upload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Portrait image file is required' });
        return;
      }
      const id = param(req, 'id');
      const entity = await saveEntityPortrait(
        id,
        param(req, 'entityId'),
        req.file.originalname || 'portrait.png',
        req.file.buffer
      );
      broadcastProjectEvent(id, 'entities', entity.id);
      res.json({ entity });
    })
  );

  app.delete(
    '/api/projects/:id/entities/:entityId/portrait',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const entity = await clearEntityPortrait(id, param(req, 'entityId'));
      broadcastProjectEvent(id, 'entities', entity.id);
      res.json({ entity });
    })
  );

  app.get(
    '/api/projects/:id/assets/entities/:filename',
    asyncHandler(async (req, res) => {
      const filePath = getEntityPortraitPath(param(req, 'id'), param(req, 'filename'));
      const ext = path.extname(filePath).toLowerCase();
      const mimeMap: Record<string, string> = {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.webp': 'image/webp',
        '.gif': 'image/gif',
      };
      const buf = await fs.readFile(filePath);
      res.setHeader('Content-Type', mimeMap[ext] ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buf);
    })
  );

  app.post(
    '/api/projects/:id/entities/scan-mentions',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const entityId = typeof req.body?.entityId === 'string' && req.body.entityId ? req.body.entityId : undefined;
      const caseSensitive = typeof req.body?.caseSensitive === 'boolean' ? req.body.caseSensitive : true;
      const result = await scanUnlinkedEntityMentions(id, { entityId, caseSensitive });
      res.json(result);
    })
  );

  app.post(
    '/api/projects/:id/entities/link-mentions',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const entityId = typeof req.body?.entityId === 'string' && req.body.entityId ? req.body.entityId : undefined;
      const docIds = Array.isArray(req.body?.docIds) ? req.body.docIds.map(String) : undefined;
      const caseSensitive = typeof req.body?.caseSensitive === 'boolean' ? req.body.caseSensitive : true;
      const result = await linkUnlinkedEntityMentions(id, { entityId, docIds, caseSensitive });
      for (const dId of result.updatedDocIds) {
        broadcastProjectEvent(id, 'doc', dId);
      }
      broadcastProjectEvent(id, 'entities');
      res.json(result);
    })
  );

  // --- Reusable Content Blocks ---
  app.get(
    '/api/projects/:id/blocks',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const blocks = await loadBlocks(id);
      const { blockUsage } = await computeUsageStats(id);
      res.json({ blocks, usage: blockUsage });
    })
  );

  app.post(
    '/api/projects/:id/blocks',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const block = await saveBlock(id, req.body ?? {});
      broadcastProjectEvent(id, 'blocks', block.id);
      res.status(201).json({ block });
    })
  );

  app.get(
    '/api/projects/:id/blocks/export-json',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const blockId = typeof req.query.blockId === 'string' && req.query.blockId ? req.query.blockId : undefined;
      const folder = typeof req.query.folder === 'string' && req.query.folder ? req.query.folder : undefined;
      const { json, fileName } = await exportBlocksJson(id, { blockId, folder });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.send(json);
    })
  );

  app.post(
    '/api/projects/:id/blocks/import-json',
    upload.single('file'),
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const rawMode =
        (typeof req.body?.mode === 'string' ? req.body.mode : undefined) ??
        (typeof req.query.mode === 'string' ? req.query.mode : undefined) ??
        'append';
      if (rawMode !== 'append' && rawMode !== 'replace') {
        res.status(400).json({ error: 'Import mode must be "append" or "replace"' });
        return;
      }

      let raw: unknown;
      if (req.file) {
        raw = req.file.buffer.toString('utf-8');
      } else if (req.body?.data !== undefined) {
        raw = req.body.data;
      } else if (Array.isArray(req.body)) {
        raw = req.body;
      } else if (
        req.body &&
        typeof req.body === 'object' &&
        ('blocks' in req.body || 'title' in req.body || 'doc' in req.body)
      ) {
        raw = req.body;
      } else {
        res.status(400).json({ error: 'Blocks JSON file or payload is required' });
        return;
      }

      let result;
      try {
        result = await importBlocksJson(id, raw, rawMode as BlocksImportMode);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Invalid blocks JSON';
        if (
          message === 'Invalid JSON file' ||
          message.startsWith('JSON ') ||
          message.startsWith('Import mode') ||
          message.startsWith('Each block entry')
        ) {
          res.status(400).json({ error: message });
          return;
        }
        throw err;
      }

      broadcastProjectEvent(id, 'blocks');
      const { blockUsage } = await computeUsageStats(id);
      res.json({ ...result, usage: blockUsage });
    })
  );

  app.get(
    '/api/projects/:id/blocks/:blockId',
    asyncHandler(async (req, res) => {
      const block = await loadBlock(param(req, 'id'), param(req, 'blockId'));
      if (!block) {
        res.status(404).json({ error: 'Block not found' });
        return;
      }
      res.json({ block });
    })
  );

  app.put(
    '/api/projects/:id/blocks/:blockId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const block = await saveBlock(id, {
        ...(req.body ?? {}),
        id: param(req, 'blockId'),
      });
      broadcastProjectEvent(id, 'blocks', block.id);
      res.json({ block });
    })
  );

  app.delete(
    '/api/projects/:id/blocks/:blockId',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const blockId = param(req, 'blockId');
      await deleteBlock(id, blockId);
      broadcastProjectEvent(id, 'blocks', blockId);
      res.json({ ok: true });
    })
  );

  // --- PDF / LaTeX Templates ---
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

  // --- Export: LaTeX, PDF, .scriv ---
  app.post(
    '/api/projects/:id/export/tex',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const project = await loadProject(id);
      const docs = await loadAllDocs(id);
      const entities = await loadEntities(id);
      const blocks = await loadBlocks(id);
      const templateId = String(req.body?.templateId || project.settings.defaultTemplateId || 'classic-book');
      const { detail } = await loadTemplate(templateId, project.id);

      await runAddonHook(project.id, 'onBeforeExport', 'tex');
      const tex = serializeProjectToLatex(project, docs, entities, blocks, detail, {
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
      });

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
      const templateId = String(req.body?.templateId || project.settings.defaultTemplateId || 'classic-book');
      const { detail } = await loadTemplate(templateId, project.id);

      const html = serializeProjectToPrintHtml(project, docs, entities, blocks, detail, {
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
      });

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
      const templateId = String(req.body?.templateId || project.settings.defaultTemplateId || 'classic-book');
      const { detail, dir } = await loadTemplate(templateId, project.id);

      await runAddonHook(project.id, 'onBeforeExport', 'pdf');
      const extraAssets: Array<{ fileName: string; sourcePath: string }> = [];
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
        const html = serializeProjectToPrintHtml(project, docs, entities, blocks, detail, {
          includeToc,
          includeCastList,
          includeGlossary,
          date,
        });
        const compiled = await compileHtmlToPdfNative(html, detail, dir, extraAssets);
        pdfBuffer = compiled.pdfBuffer;
      } else {
        const tex = serializeProjectToLatex(project, docs, entities, blocks, detail, {
          includeToc,
          includeCastList,
          includeGlossary,
          includeIndex,
          date,
        });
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

      const scope = req.body?.scope === 'chapter' ? 'chapter' : 'full';
      const preview = await createPdfPreview({
        project,
        docs,
        entities,
        blocks,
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
      const templateId = String(req.body?.templateId || project.settings.defaultTemplateId || 'kdp-paperback-6x9');
      const { detail } = await loadTemplate(templateId, project.id);

      await runAddonHook(project.id, 'onBeforeExport', 'epub');
      const { epubBuffer } = await compileProjectToEpub(project, docs, entities, blocks, detail, {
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
      });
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

  // --- Universal Import & Safe Trash ---
  app.post(
    '/api/import/path',
    asyncHandler(async (req, res) => {
      const {
        paths,
        targetProjectId,
        parentFolderId,
        afterNodeId,
        beforeNodeId,
        appendToDocId,
        compileRole,
        splitByHeading,
        projectTitle,
      } = req.body ?? {};
      const pathList = Array.isArray(paths)
        ? paths.map(String)
        : typeof paths === 'string'
        ? paths.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
        : [];
      const report = await importPathsIntoProject(pathList, {
        targetProjectId,
        parentFolderId,
        afterNodeId,
        beforeNodeId,
        appendToDocId,
        compileRole: VALID_SECTION_ROLES.has(compileRole) ? (compileRole as SectionRole) : undefined,
        splitByHeading: Boolean(splitByHeading),
        projectTitle,
      });
      if (targetProjectId) {
        if (appendToDocId) broadcastProjectEvent(targetProjectId, 'doc', appendToDocId);
        broadcastProjectEvent(targetProjectId, 'project');
        if (report.importedTemplates?.length) broadcastProjectEvent(targetProjectId, 'templates');
      }
      res.json({ report });
    })
  );

  app.post(
    '/api/import/upload',
    upload.array('files', 50),
    asyncHandler(async (req, res) => {
      const files = (req.files as Express.Multer.File[]) ?? [];
      if (files.length === 0) {
        res.status(400).json({ error: 'No files uploaded' });
        return;
      }
      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trithemius-upload-'));
      try {
        const savedPaths: string[] = [];
        for (const f of files) {
          const safeName = path.basename(f.originalname).replace(/[^a-zA-Z0-9._\-\s()[\]':]/g, '_');
          const dest = path.join(tmpDir, safeName || `upload-${uuidv4().slice(0, 6)}.txt`);
          await fs.writeFile(dest, f.buffer);
          savedPaths.push(dest);
        }
        const optStr = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
        const targetProjectId = optStr(req.body?.targetProjectId);
        const appendToDocId = optStr(req.body?.appendToDocId);
        const rawRole = optStr(req.body?.compileRole);
        const report = await importPathsIntoProject(savedPaths, {
          targetProjectId,
          parentFolderId: optStr(req.body?.parentFolderId),
          afterNodeId: optStr(req.body?.afterNodeId),
          beforeNodeId: optStr(req.body?.beforeNodeId),
          appendToDocId,
          compileRole: rawRole && VALID_SECTION_ROLES.has(rawRole as SectionRole) ? (rawRole as SectionRole) : undefined,
          splitByHeading: req.body?.splitByHeading === 'true' || req.body?.splitByHeading === true,
          projectTitle: optStr(req.body?.projectTitle),
        });
        // Uploaded temp files are ephemeral, don't offer local trash for them
        report.sourcePaths = [];
        report.importToken = undefined;
        if (targetProjectId) {
          if (appendToDocId) broadcastProjectEvent(targetProjectId, 'doc', appendToDocId);
          broadcastProjectEvent(targetProjectId, 'project');
          if (report.importedTemplates?.length) broadcastProjectEvent(targetProjectId, 'templates');
        }
        res.json({ report });
      } finally {
        await fs.rm(tmpDir, { recursive: true, force: true });
      }
    })
  );

  app.post(
    '/api/imports/trash',
    asyncHandler(async (req, res) => {
      const { importToken, paths } = req.body ?? {};
      if (typeof importToken !== 'string' || !Array.isArray(paths)) {
        res.status(400).json({ error: 'importToken and paths[] are required' });
        return;
      }
      const result = await moveWhitelistedToTrash(importToken, paths.map(String));
      res.json(result);
    })
  );

  // --- Addons ---
  app.get('/api/projects/:id/addons', (_req, res) => {
    res.json(listAddonsWithMeta());
  });

  app.post(
    '/api/addons/reload',
    asyncHandler(async (_req, res) => {
      const result = await loadExternalAddons();
      res.json(result);
    })
  );

  app.post(
    '/api/projects/:id/addons/:addonId/run',
    asyncHandler(async (req, res) => {
      const result = await runAddon(param(req, 'id'), param(req, 'addonId'), req.body ?? {});
      res.json({ result });
    })
  );

  // --- Static SPA serving in production ---
  const clientDist = path.resolve(__dirname, '../../client/dist');
  app.use(express.static(clientDist));
  app.get('*', async (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ error: 'API route not found' });
      return;
    }
    try {
      const indexHtml = path.join(clientDist, 'index.html');
      await fs.access(indexHtml);
      res.sendFile(indexHtml);
    } catch {
      next();
    }
  });

  // Error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: message });
  });

  return app;
}

const isDirectMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectMain) {
  if (process.env.TRITHEMIUS_EXIT_ON_STDIN_CLOSE === '1') {
    process.stdin.resume();
    process.stdin.on('end', () => process.exit(0));
  }
  const port = Number(process.env.PORT || 4174);
  Promise.all([ensureStarterTemplates(), loadExternalAddons()])
    .then(() => {
      const app = createApp();
      app.listen(port, () => {
        console.log(`Trithemius server running at http://localhost:${port} (root: ${getAppRoot()})`);
      });
    })
    .catch((err) => {
      console.error('Failed to start Trithemius server:', err);
      process.exit(1);
    });
}
