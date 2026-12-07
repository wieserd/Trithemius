/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import type { Express } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { broadcastProjectEvent } from '../events.js';
import { importPathsIntoProject, moveWhitelistedToTrash } from '../io/universalImport.js';
import { VALID_SECTION_ROLES } from '../latex/sectionRoles.js';
import { SectionRole } from '../types.js';
import { asyncHandler, upload } from './helpers.js';

export function registerImportRoutes(app: Express): void {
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
}
