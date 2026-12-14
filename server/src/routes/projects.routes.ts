/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import fs from 'fs/promises';
import path from 'path';
import type { Express } from 'express';
import { runAddonHook } from '../addons/registry.js';
import { broadcastProjectEvent, subscribeProjectEvents } from '../events.js';
import {
  clearProjectTitleImage,
  createProject,
  deleteProject,
  getBookAssetPath,
  listProjects,
  loadProject,
  saveProject,
  saveProjectInlineImage,
  saveProjectTitleImage,
} from '../storage/projectStore.js';
import { asyncHandler, IMAGE_MIME_MAP, param, upload } from './helpers.js';

export function registerProjectRoutes(app: Express): void {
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

  app.post(
    '/api/projects/:id/assets/title-image',
    upload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Title image file is required' });
        return;
      }
      const id = param(req, 'id');
      const project = await saveProjectTitleImage(
        id,
        req.file.originalname || 'title.png',
        req.file.buffer
      );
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

  app.post(
    '/api/projects/:id/assets/image',
    upload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Image file is required' });
        return;
      }
      const id = param(req, 'id');
      const result = await saveProjectInlineImage(
        id,
        req.file.originalname || 'image.png',
        req.file.buffer
      );
      res.json(result);
    })
  );

  app.get(
    '/api/projects/:id/assets/book/:filename',
    asyncHandler(async (req, res) => {
      const filePath = getBookAssetPath(param(req, 'id'), param(req, 'filename'));
      const ext = path.extname(filePath).toLowerCase();
      const buf = await fs.readFile(filePath);
      res.setHeader('Content-Type', IMAGE_MIME_MAP[ext] ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buf);
    })
  );

  app.get('/api/projects/:id/events', (req, res) => {
    subscribeProjectEvents(param(req, 'id'), res);
  });
}
