/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { AddonContext, AddonDefinition, AddonLoadError, AddonManifest } from '../types.js';
import {
  buildResolveContext,
  getAddonsDir,
  loadAllDocs,
  loadBlocks,
  loadEntities,
  loadProject,
} from '../storage/projectStore.js';
import { tipTapToPlainText } from '../convert/tiptapHtml.js';
import { wordStatsAddon } from './wordStatsAddon.js';
import { discoverAndLoadExternalAddons } from './loader.js';

const builtinAddons = new Map<string, AddonDefinition>();
let externalAddons = new Map<string, AddonDefinition>();
let addonLoadErrors: AddonLoadError[] = [];

export function registerAddon(def: AddonDefinition): void {
  builtinAddons.set(def.manifest.id, {
    ...def,
    manifest: { ...def.manifest, source: 'builtin' },
  });
}

export async function loadExternalAddons(): Promise<{
  addons: AddonManifest[];
  errors: AddonLoadError[];
  addonsDir: string;
}> {
  const res = await discoverAndLoadExternalAddons();
  externalAddons = res.loaded;
  addonLoadErrors = res.errors;
  return listAddonsWithMeta();
}

function allAddons(): AddonDefinition[] {
  const merged = new Map<string, AddonDefinition>(builtinAddons);
  for (const [id, def] of externalAddons) {
    merged.set(id, def);
  }
  return Array.from(merged.values());
}

export function listAddons(): AddonManifest[] {
  return allAddons().map((a) => a.manifest);
}

export function listAddonsWithMeta(): {
  addons: AddonManifest[];
  errors: AddonLoadError[];
  addonsDir: string;
} {
  return {
    addons: listAddons(),
    errors: addonLoadErrors,
    addonsDir: getAddonsDir(),
  };
}

export async function buildAddonContext(projectId: string): Promise<AddonContext> {
  const project = await loadProject(projectId);
  const docs = await loadAllDocs(projectId);
  const entities = await loadEntities(projectId);
  const blocks = await loadBlocks(projectId);
  const resolveCtx = buildResolveContext(entities, blocks);

  return {
    project,
    docs,
    entities,
    blocks,
    resolvePlainText: (doc) => tipTapToPlainText(doc, resolveCtx),
  };
}

export async function runAddonHook(
  projectId: string,
  hook: 'onProjectOpen' | 'onDocumentSave' | 'onBeforeExport',
  arg?: string
): Promise<void> {
  const active = allAddons();
  if (active.length === 0) return;
  const ctx = await buildAddonContext(projectId);
  for (const addon of active) {
    const fn = addon[hook] as ((c: AddonContext, a?: unknown) => unknown) | undefined;
    if (fn) {
      await fn(ctx, arg);
    }
  }
}

export async function runAddon(
  projectId: string,
  addonId: string,
  input?: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const addon = externalAddons.get(addonId) ?? builtinAddons.get(addonId);
  if (!addon) throw new Error(`Addon not found: ${addonId}`);
  if (!addon.run) throw new Error(`Addon ${addonId} has no runnable command`);
  const ctx = await buildAddonContext(projectId);
  return await addon.run(ctx, input);
}

// Register built-in addons
registerAddon(wordStatsAddon);
