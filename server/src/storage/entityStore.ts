/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import {
  Entity,
  EntityAttribute,
  EntityKind,
  EntityMilestone,
  EntityPronouns,
  EntityRelationship,
  EntityVariant,
  PronounPresetId,
  TipTapNode,
} from '../types.js';
import { resolveEntityLabel } from '../convert/entityHelpers.js';
import { loadBlocks } from './blockStore.js';
import { loadAllDocs, saveDoc } from './docStore.js';
import { ALLOWED_PORTRAIT_EXTS, atomicWriteJson, getProjectDir, readJsonSafe } from './fsUtils.js';
import { loadProject, saveProject } from './projectMetaStore.js';

export async function loadEntities(projectId: string): Promise<Entity[]> {
  return (await readJsonSafe<Entity[]>(path.join(getProjectDir(projectId), 'entities.json'))) ?? [];
}

export async function saveEntities(projectId: string, entities: Entity[]): Promise<Entity[]> {
  await atomicWriteJson(path.join(getProjectDir(projectId), 'entities.json'), entities);
  return entities;
}

export async function upsertEntity(
  projectId: string,
  input: {
    id?: string;
    name: string;
    kind: EntityKind;
    folder?: string;
    shortDescription?: string;
    aliases?: string[];
    variants?: EntityVariant[];
    pronouns?: EntityPronouns | null;
    attributes?: EntityAttribute[];
    relationships?: EntityRelationship[];
    milestones?: EntityMilestone[];
    portraitFile?: string;
    includeInCastList?: boolean;
    includeInIndex?: boolean;
    notes?: string;
    color?: string;
  }
): Promise<Entity> {
  const list = await loadEntities(projectId);
  const sanitizePronouns = (raw?: EntityPronouns | null): EntityPronouns | undefined => {
    if (!raw) return undefined;
    const cleaned: EntityPronouns = {
      ...(raw.preset ? { preset: raw.preset as PronounPresetId } : {}),
      ...(raw.genderLabel && raw.genderLabel.trim() ? { genderLabel: raw.genderLabel.trim() } : {}),
      subject: String(raw.subject ?? '').trim(),
      object: String(raw.object ?? '').trim(),
      possessive: String(raw.possessive ?? '').trim(),
      possessivePronoun: String(raw.possessivePronoun ?? '').trim(),
      reflexive: String(raw.reflexive ?? '').trim(),
    };
    const hasAny =
      Boolean(cleaned.subject) ||
      Boolean(cleaned.object) ||
      Boolean(cleaned.possessive) ||
      Boolean(cleaned.possessivePronoun) ||
      Boolean(cleaned.reflexive) ||
      Boolean(cleaned.genderLabel);
    return hasAny ? cleaned : undefined;
  };
  const sanitizeVariants = (items?: EntityVariant[]) =>
    (items ?? [])
      .map((v) => ({
        id: String(v.id || uuidv4()),
        label: String(v.label ?? '').trim(),
        value: String(v.value ?? '').trim(),
      }))
      .filter((v) => v.label || v.value);
  const sanitizeAttributes = (items?: EntityAttribute[]) =>
    (items ?? [])
      .map((a) => ({ key: String(a.key ?? '').trim(), value: String(a.value ?? '').trim() }))
      .filter((a) => a.key || a.value);
  const sanitizeRelationships = (items?: EntityRelationship[]) =>
    (items ?? [])
      .map((r) => ({
        id: String(r.id || uuidv4()),
        targetEntityId: String(r.targetEntityId ?? '').trim(),
        label: String(r.label ?? '').trim(),
        ...(r.notes && r.notes.trim() ? { notes: r.notes.trim() } : {}),
      }))
      .filter((r) => r.targetEntityId && r.label);
  const sanitizeMilestones = (items?: EntityMilestone[]) =>
    (items ?? [])
      .map((m) => ({
        id: String(m.id || uuidv4()),
        docId: String(m.docId ?? '').trim(),
        summary: String(m.summary ?? '').trim(),
      }))
      .filter((m) => m.docId && m.summary);

  if (input.id) {
    const existing = list.find((e) => e.id === input.id);
    if (existing) {
      if (input.name !== undefined) existing.name = input.name.trim() || existing.name;
      if (input.kind !== undefined) existing.kind = input.kind;
      if (input.folder !== undefined) {
        const cleanFolder = input.folder.trim();
        if (cleanFolder) existing.folder = cleanFolder;
        else delete existing.folder;
      }
      if (input.shortDescription !== undefined) {
        const cleanDesc = input.shortDescription.trim();
        if (cleanDesc) existing.shortDescription = cleanDesc;
        else delete existing.shortDescription;
      }
      if (input.aliases !== undefined) {
        existing.aliases = input.aliases.map((a) => String(a).trim()).filter(Boolean);
      }
      if (input.variants !== undefined) existing.variants = sanitizeVariants(input.variants);
      if (input.pronouns !== undefined) {
        const cleanPronouns = sanitizePronouns(input.pronouns);
        if (cleanPronouns) existing.pronouns = cleanPronouns;
        else delete existing.pronouns;
      }
      if (input.attributes !== undefined) existing.attributes = sanitizeAttributes(input.attributes);
      if (input.relationships !== undefined) existing.relationships = sanitizeRelationships(input.relationships);
      if (input.milestones !== undefined) existing.milestones = sanitizeMilestones(input.milestones);
      if (input.portraitFile !== undefined) {
        const cleanPortrait = input.portraitFile.trim();
        if (cleanPortrait) existing.portraitFile = cleanPortrait;
        else delete existing.portraitFile;
      }
      if (input.includeInCastList !== undefined) existing.includeInCastList = Boolean(input.includeInCastList);
      if (input.includeInIndex !== undefined) existing.includeInIndex = Boolean(input.includeInIndex);
      if (input.notes !== undefined) existing.notes = input.notes;
      if (input.color !== undefined) existing.color = input.color;
      await saveEntities(projectId, list);
      return existing;
    }
  }

  const cleanFolder = input.folder?.trim() ?? '';
  const cleanDesc = input.shortDescription?.trim() ?? '';
  const cleanPortrait = input.portraitFile?.trim() ?? '';
  const cleanPronouns = sanitizePronouns(input.pronouns);
  const created: Entity = {
    id: input.id || uuidv4(),
    name: input.name.trim() || 'Unnamed Entity',
    kind: input.kind || 'character',
    ...(cleanFolder ? { folder: cleanFolder } : {}),
    ...(cleanDesc ? { shortDescription: cleanDesc } : {}),
    aliases: (input.aliases ?? []).map((a) => String(a).trim()).filter(Boolean),
    ...(input.variants ? { variants: sanitizeVariants(input.variants) } : {}),
    ...(cleanPronouns ? { pronouns: cleanPronouns } : {}),
    ...(input.attributes ? { attributes: sanitizeAttributes(input.attributes) } : {}),
    ...(input.relationships ? { relationships: sanitizeRelationships(input.relationships) } : {}),
    ...(input.milestones ? { milestones: sanitizeMilestones(input.milestones) } : {}),
    ...(cleanPortrait ? { portraitFile: cleanPortrait } : {}),
    ...(input.includeInCastList !== undefined ? { includeInCastList: Boolean(input.includeInCastList) } : {}),
    ...(input.includeInIndex !== undefined ? { includeInIndex: Boolean(input.includeInIndex) } : {}),
    notes: input.notes ?? '',
    color: input.color ?? '#2F5D8A',
  };
  list.push(created);
  await saveEntities(projectId, list);
  return created;
}

export function getEntityAssetsDir(projectId: string): string {
  return path.join(getProjectDir(projectId), 'assets', 'entities');
}

export async function saveEntityPortrait(
  projectId: string,
  entityId: string,
  originalName: string,
  buffer: Buffer
): Promise<Entity> {
  const list = await loadEntities(projectId);
  const existing = list.find((e) => e.id === entityId);
  if (!existing) {
    throw new Error(`Entity not found: ${entityId}`);
  }
  const ext = path.extname(originalName).toLowerCase() || '.png';
  if (!ALLOWED_PORTRAIT_EXTS.has(ext)) {
    throw new Error(`Unsupported portrait image format: ${ext}`);
  }

  const dir = getEntityAssetsDir(projectId);
  await fs.mkdir(dir, { recursive: true });

  if (existing.portraitFile && /^[a-zA-Z0-9._-]+$/.test(existing.portraitFile)) {
    await fs.rm(path.join(dir, existing.portraitFile), { force: true });
  }

  const filename = `${uuidv4()}${ext}`;
  await fs.writeFile(path.join(dir, filename), buffer);
  existing.portraitFile = filename;
  await saveEntities(projectId, list);
  return existing;
}

export async function clearEntityPortrait(projectId: string, entityId: string): Promise<Entity> {
  const list = await loadEntities(projectId);
  const existing = list.find((e) => e.id === entityId);
  if (!existing) {
    throw new Error(`Entity not found: ${entityId}`);
  }
  if (existing.portraitFile && /^[a-zA-Z0-9._-]+$/.test(existing.portraitFile)) {
    await fs.rm(path.join(getEntityAssetsDir(projectId), existing.portraitFile), { force: true });
  }
  delete existing.portraitFile;
  await saveEntities(projectId, list);
  return existing;
}

export function getEntityPortraitPath(projectId: string, filename: string): string {
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
    throw new Error('Invalid asset filename');
  }
  return path.join(getEntityAssetsDir(projectId), filename);
}

export function collectEntityPortraitAssets(
  projectId: string,
  entities: Entity[]
): Array<{ fileName: string; sourcePath: string }> {
  const seen = new Set<string>();
  const assets: Array<{ fileName: string; sourcePath: string }> = [];
  for (const ent of entities) {
    const file = ent.portraitFile?.trim();
    if (!file || !/^[a-zA-Z0-9._-]+$/.test(file) || seen.has(file)) continue;
    seen.add(file);
    assets.push({ fileName: file, sourcePath: getEntityPortraitPath(projectId, file) });
  }
  return assets;
}

function cleanupDeletedEntityInTipTap(
  node: TipTapNode,
  targetEntityId: string,
  targetEntity: Entity | undefined
): { doc: TipTapNode; flattenedRefs: number; removedImages: number } {
  const cloned: TipTapNode = { ...node };
  let flattenedRefs = 0;
  let removedImages = 0;

  if (Array.isArray(cloned.content)) {
    const nextContent: TipTapNode[] = [];
    for (const child of cloned.content) {
      if (child.type === 'entityRef' && String(child.attrs?.entityId ?? '') === targetEntityId) {
        const plain = resolveEntityLabel(targetEntity, child.attrs);
        nextContent.push({
          type: 'text',
          text: plain,
          ...(child.marks ? { marks: child.marks } : {}),
        });
        flattenedRefs++;
        continue;
      }
      if (child.type === 'entityImage' && String(child.attrs?.entityId ?? '') === targetEntityId) {
        removedImages++;
        continue;
      }
      const res = cleanupDeletedEntityInTipTap(child, targetEntityId, targetEntity);
      flattenedRefs += res.flattenedRefs;
      removedImages += res.removedImages;
      nextContent.push(res.doc);
    }
    if (
      nextContent.length === 0 &&
      (cloned.type === 'doc' || cloned.type === 'blockquote' || cloned.type === 'listItem')
    ) {
      nextContent.push({ type: 'paragraph' });
    }
    cloned.content = nextContent;
  }

  return { doc: cloned, flattenedRefs, removedImages };
}

export interface DeleteEntityResult {
  flattenedRefs: number;
  removedImages: number;
  updatedDocIds: string[];
  updatedBlockIds: string[];
}

export async function deleteEntity(projectId: string, entityId: string): Promise<DeleteEntityResult> {
  const list = await loadEntities(projectId);
  const target = list.find((e) => e.id === entityId);

  let flattenedRefs = 0;
  let removedImages = 0;
  const updatedDocIds: string[] = [];
  const updatedBlockIds: string[] = [];

  const allDocs = await loadAllDocs(projectId);
  for (const docData of allDocs.values()) {
    const res = cleanupDeletedEntityInTipTap(docData.doc, entityId, target);
    if (res.flattenedRefs > 0 || res.removedImages > 0) {
      await saveDoc(projectId, { ...docData, doc: res.doc });
      updatedDocIds.push(docData.id);
      flattenedRefs += res.flattenedRefs;
      removedImages += res.removedImages;
    }
  }

  const allBlocks = await loadBlocks(projectId);
  const blocksDir = path.join(getProjectDir(projectId), 'blocks');
  for (const blk of allBlocks) {
    const res = cleanupDeletedEntityInTipTap(blk.doc, entityId, target);
    if (res.flattenedRefs > 0 || res.removedImages > 0) {
      await atomicWriteJson(path.join(blocksDir, `${blk.id}.json`), {
        ...blk,
        doc: res.doc,
        updatedAt: new Date().toISOString(),
      });
      updatedBlockIds.push(blk.id);
      flattenedRefs += res.flattenedRefs;
      removedImages += res.removedImages;
    }
  }

  if (target?.portraitFile && /^[a-zA-Z0-9._-]+$/.test(target.portraitFile)) {
    await fs.rm(path.join(getEntityAssetsDir(projectId), target.portraitFile), { force: true });
  }
  const filtered = list.filter((e) => e.id !== entityId);
  await saveEntities(projectId, filtered);

  if (updatedDocIds.length > 0) {
    try {
      const project = await loadProject(projectId);
      await saveProject(project);
    } catch {
      // Ignore if synthetic directory lacks project.json
    }
  }

  return { flattenedRefs, removedImages, updatedDocIds, updatedBlockIds };
}
