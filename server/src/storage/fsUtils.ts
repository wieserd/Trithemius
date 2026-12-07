/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import fs from 'fs/promises';
import path from 'path';

export function getAppRoot(): string {
  return process.env.TRITHEMIUS_ROOT || path.resolve(process.cwd());
}

export function getProjectsDir(): string {
  return process.env.TRITHEMIUS_PROJECTS_DIR || path.join(getAppRoot(), 'projects');
}

export function getGlobalTemplatesDir(): string {
  return process.env.TRITHEMIUS_TEMPLATES_DIR || path.join(getAppRoot(), 'templates');
}

export function getAddonsDir(): string {
  return process.env.TRITHEMIUS_ADDONS_DIR || path.join(getAppRoot(), 'addons');
}

export function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'project';
}

export async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf-8');
  await fs.rename(tmp, filePath);
}

export async function readJsonSafe<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function getProjectDir(projectId: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(projectId)) {
    throw new Error(`Invalid project ID: ${projectId}`);
  }
  return path.join(getProjectsDir(), projectId);
}

export const ALLOWED_PORTRAIT_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
