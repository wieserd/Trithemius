/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import fs from 'fs/promises';
import path from 'path';
import { pathToFileURL } from 'url';
import { AddonDefinition, AddonLoadError, AddonManifest } from '../types.js';
import { getAddonsDir } from '../storage/projectStore.js';

interface ExternalAddonManifestJson {
  id?: string;
  name?: string;
  version?: string;
  description?: string;
  capabilities?: unknown;
  entry?: string;
}

export interface ExternalLoadResult {
  loaded: Map<string, AddonDefinition>;
  errors: AddonLoadError[];
  addonsDir: string;
}

export async function discoverAndLoadExternalAddons(): Promise<ExternalLoadResult> {
  const addonsDir = getAddonsDir();
  const loaded = new Map<string, AddonDefinition>();
  const errors: AddonLoadError[] = [];

  await fs.mkdir(addonsDir, { recursive: true });
  const entries = await fs.readdir(addonsDir, { withFileTypes: true });

  for (const dirent of entries) {
    if (!dirent.isDirectory() && !dirent.isSymbolicLink()) continue;
    const folderPath = path.resolve(addonsDir, dirent.name);
    const manifestPath = path.join(folderPath, 'addon.json');

    try {
      await fs.access(manifestPath);
    } catch {
      continue;
    }

    try {
      const raw = await fs.readFile(manifestPath, 'utf-8');
      const parsed = JSON.parse(raw) as ExternalAddonManifestJson;

      const id = String(parsed.id ?? '').trim();
      const entryRel = String(parsed.entry ?? '').trim();
      if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
        throw new Error('addon.json must specify a valid alphanumeric/dash id');
      }
      if (!entryRel) {
        throw new Error('addon.json must specify an entry file (e.g. "index.mjs")');
      }

      const resolvedEntry = path.resolve(folderPath, entryRel);
      if (!resolvedEntry.startsWith(folderPath + path.sep)) {
        throw new Error(`Unsafe addon entry path outside folder: ${entryRel}`);
      }
      await fs.access(resolvedEntry);

      const url = `${pathToFileURL(resolvedEntry).href}?t=${Date.now()}`;
      const mod = (await import(url)) as {
        default?: Partial<AddonDefinition>;
        addon?: Partial<AddonDefinition>;
      } & Partial<AddonDefinition>;
      const exported: Partial<AddonDefinition> = mod.default ?? mod.addon ?? mod;

      const manifest: AddonManifest = {
        id,
        name: String(parsed.name || id),
        version: String(parsed.version || '1.0.0'),
        description: String(parsed.description || ''),
        capabilities: Array.isArray(parsed.capabilities) ? parsed.capabilities.map(String) : [],
        source: 'external',
        dir: folderPath,
      };

      const def: AddonDefinition = {
        manifest,
        onProjectOpen: typeof exported.onProjectOpen === 'function' ? exported.onProjectOpen : undefined,
        onDocumentSave: typeof exported.onDocumentSave === 'function' ? exported.onDocumentSave : undefined,
        onBeforeExport: typeof exported.onBeforeExport === 'function' ? exported.onBeforeExport : undefined,
        run: typeof exported.run === 'function' ? exported.run : undefined,
      };

      loaded.set(id, def);
    } catch (err) {
      errors.push({
        folder: dirent.name,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { loaded, errors, addonsDir };
}
