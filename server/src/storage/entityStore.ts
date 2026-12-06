import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import {
  Entity,
  EntityAttribute,
  EntityKind,
  EntityMilestone,
  EntityRelationship,
  EntityVariant,
} from '../types.js';
import { ALLOWED_PORTRAIT_EXTS, atomicWriteJson, getProjectDir, readJsonSafe } from './fsUtils.js';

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
  const created: Entity = {
    id: input.id || uuidv4(),
    name: input.name.trim() || 'Unnamed Entity',
    kind: input.kind || 'character',
    ...(cleanFolder ? { folder: cleanFolder } : {}),
    ...(cleanDesc ? { shortDescription: cleanDesc } : {}),
    aliases: (input.aliases ?? []).map((a) => String(a).trim()).filter(Boolean),
    ...(input.variants ? { variants: sanitizeVariants(input.variants) } : {}),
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

export async function deleteEntity(projectId: string, entityId: string): Promise<void> {
  const list = await loadEntities(projectId);
  const target = list.find((e) => e.id === entityId);
  if (target?.portraitFile && /^[a-zA-Z0-9._-]+$/.test(target.portraitFile)) {
    await fs.rm(path.join(getEntityAssetsDir(projectId), target.portraitFile), { force: true });
  }
  const filtered = list.filter((e) => e.id !== entityId);
  await saveEntities(projectId, filtered);
}
