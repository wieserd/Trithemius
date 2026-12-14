/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import type { Express } from 'express';
import { runAddonHook } from '../addons/registry.js';
import { broadcastProjectEvent } from '../events.js';
import {
  VALID_BOOK_ZONES,
  VALID_PAGE_STARTS,
  VALID_SECTION_ROLES,
  VALID_SEPARATORS,
  VALID_SPECIAL_KINDS,
} from '../latex/sectionRoles.js';
import {
  applyFrontMatterPreset,
  batchUpdateBinderRole,
  convertBinderNodeToBlock,
  createBinderNode,
  ensureDailyAutoSnapshot,
  FrontMatterPresetId,
  loadAllDocs,
  loadDoc,
  findInProject,
  mergeBinderDocs,
  moveNodesToTrash,
  moveNodeToTrash,
  replaceBinder,
  replaceBookZones,
  replaceInProject,
  restoreNodeFromTrash,
  saveDoc,
  searchProject,
  splitBinderDoc,
  updateBinderNode,
} from '../storage/projectStore.js';
import { BookZone, ContinuationSeparator, PageStartRule, SectionRole, SpecialPageKind } from '../types.js';
import { asyncHandler, param } from './helpers.js';

export function registerBinderRoutes(app: Express): void {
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
    '/api/projects/:id/nodes/batch-trash',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const { nodeIds } = req.body ?? {};
      if (!Array.isArray(nodeIds) || nodeIds.length === 0) {
        res.status(400).json({ error: 'nodeIds array is required' });
        return;
      }
      const result = await moveNodesToTrash(id, nodeIds.map(String));
      broadcastProjectEvent(id, 'project');
      res.json(result);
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
    '/api/projects/:id/nodes/:nodeId/split',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const nodeId = param(req, 'nodeId');
      const { beforeDoc, afterDoc, newTitle } = req.body ?? {};
      const result = await splitBinderDoc(id, nodeId, {
        beforeDoc,
        afterDoc,
        newTitle: typeof newTitle === 'string' ? newTitle : undefined,
      });
      broadcastProjectEvent(id, 'project');
      broadcastProjectEvent(id, 'doc', nodeId);
      broadcastProjectEvent(id, 'doc', result.newNode.id);
      res.status(201).json(result);
    })
  );

  app.post(
    '/api/projects/:id/nodes/:nodeId/merge',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const nodeId = param(req, 'nodeId');
      const { targetDocId } = req.body ?? {};
      if (typeof targetDocId !== 'string' || !targetDocId) {
        res.status(400).json({ error: 'targetDocId is required' });
        return;
      }
      const result = await mergeBinderDocs(id, nodeId, targetDocId);
      broadcastProjectEvent(id, 'project');
      broadcastProjectEvent(id, 'doc', nodeId);
      res.json(result);
    })
  );

  app.post(
    '/api/projects/:id/nodes/:nodeId/convert-to-block',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const { folder, placement, hierarchyMode, includeChildHeadings, replaceInPreviousDoc } = req.body ?? {};
      const validPlacement =
        placement === 'replace-in-place' || placement === 'fold-previous' || placement === 'copy-only'
          ? placement
          : undefined;
      const validHierarchy =
        hierarchyMode === 'nested' || hierarchyMode === 'merge' || hierarchyMode === 'parent-only'
          ? hierarchyMode
          : undefined;
      const result = await convertBinderNodeToBlock(id, param(req, 'nodeId'), {
        folder: typeof folder === 'string' ? folder : undefined,
        placement: validPlacement,
        hierarchyMode: validHierarchy,
        includeChildHeadings: typeof includeChildHeadings === 'boolean' ? includeChildHeadings : undefined,
        replaceInPreviousDoc: typeof replaceInPreviousDoc === 'boolean' ? replaceInPreviousDoc : undefined,
      });
      broadcastProjectEvent(id, 'blocks', result.block.id);
      if (result.placement !== 'copy-only') {
        broadcastProjectEvent(id, 'project');
      }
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
      const { doc, synopsis, notes, status, wordTarget } = req.body ?? {};
      let dailyCaptured = false;
      if (doc && JSON.stringify(doc) !== JSON.stringify(existing.doc)) {
        const snap = await ensureDailyAutoSnapshot(id, docId, existing).catch(() => null);
        dailyCaptured = Boolean(snap);
      }
      const validStatuses = new Set(['outline', 'draft', 'revised', 'final']);
      const nextStatus =
        typeof status === 'string' && validStatuses.has(status)
          ? (status as 'outline' | 'draft' | 'revised' | 'final')
          : existing.status;
      let nextWordTarget = existing.wordTarget;
      if (wordTarget === null || wordTarget === 0 || wordTarget === '') {
        nextWordTarget = undefined;
      } else if (typeof wordTarget === 'number' && Number.isFinite(wordTarget) && wordTarget > 0) {
        nextWordTarget = Math.round(wordTarget);
      }
      const saved = await saveDoc(id, {
        id: docId,
        doc: doc ?? existing.doc,
        synopsis: typeof synopsis === 'string' ? synopsis : existing.synopsis,
        notes: typeof notes === 'string' ? notes : existing.notes,
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(nextWordTarget ? { wordTarget: nextWordTarget } : {}),
        updatedAt: new Date().toISOString(),
      });
      await runAddonHook(id, 'onDocumentSave', docId);
      broadcastProjectEvent(id, 'doc', docId);
      if (dailyCaptured) {
        broadcastProjectEvent(id, 'snapshots', docId);
      }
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

  app.post(
    '/api/projects/:id/find',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const { query, matchCase, wholeWord, regex, docId, includeBlocks } = req.body ?? {};
      const result = await findInProject(id, {
        query: String(query ?? ''),
        matchCase: Boolean(matchCase),
        wholeWord: Boolean(wholeWord),
        regex: Boolean(regex),
        docId: typeof docId === 'string' && docId ? docId : undefined,
        includeBlocks: Boolean(includeBlocks),
      });
      res.json(result);
    })
  );

  app.post(
    '/api/projects/:id/replace',
    asyncHandler(async (req, res) => {
      const id = param(req, 'id');
      const { query, replacement, matchCase, wholeWord, regex, docId, blockId, matchIndex, includeBlocks } =
        req.body ?? {};
      const result = await replaceInProject(id, {
        query: String(query ?? ''),
        replacement: String(replacement ?? ''),
        matchCase: Boolean(matchCase),
        wholeWord: Boolean(wholeWord),
        regex: Boolean(regex),
        docId: typeof docId === 'string' && docId ? docId : undefined,
        blockId: typeof blockId === 'string' && blockId ? blockId : undefined,
        matchIndex: typeof matchIndex === 'number' ? matchIndex : undefined,
        includeBlocks: Boolean(includeBlocks),
      });
      if (result.affectedDocIds.length > 0) {
        broadcastProjectEvent(id, 'doc');
      }
      if (result.affectedBlockIds.length > 0) {
        broadcastProjectEvent(id, 'blocks');
      }
      res.json(result);
    })
  );
}
