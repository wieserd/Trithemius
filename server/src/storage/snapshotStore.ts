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
import { DocSnapshot, DocSnapshotMeta, DocumentData } from '../types.js';
import { countWords, tipTapToPlainText } from '../convert/tiptapHtml.js';
import { findNodeAcrossZones } from './binderHelpers.js';
import { loadBlocks } from './blockStore.js';
import { loadDoc, saveDoc } from './docStore.js';
import { loadEntities } from './entityStore.js';
import { atomicWriteJson, getProjectDir, readJsonSafe } from './fsUtils.js';
import { loadProject } from './projectMetaStore.js';

const MAX_AUTO_SNAPSHOTS_PER_DOC = 20;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;

function getDocSnapshotsDir(projectId: string, docId: string): string {
  if (!SAFE_ID_RE.test(docId)) {
    throw new Error(`Invalid docId: ${docId}`);
  }
  return path.join(getProjectDir(projectId), 'snapshots', docId);
}

function toMeta(snap: DocSnapshot): DocSnapshotMeta {
  return {
    id: snap.id,
    docId: snap.docId,
    title: snap.title,
    label: snap.label,
    ...(snap.auto ? { auto: true } : {}),
    wordCount: snap.wordCount,
    createdAt: snap.createdAt,
  };
}

async function readAllDocSnapshotsRaw(projectId: string, docId: string): Promise<DocSnapshot[]> {
  const dir = getDocSnapshotsDir(projectId, docId);
  const items: DocSnapshot[] = [];
  try {
    const entries = await fs.readdir(dir);
    for (const f of entries) {
      if (!f.endsWith('.json')) continue;
      const snap = await readJsonSafe<DocSnapshot>(path.join(dir, f));
      if (snap) items.push(snap);
    }
  } catch {
    // snapshots dir does not exist yet
  }
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listDocSnapshots(
  projectId: string,
  docId: string
): Promise<DocSnapshotMeta[]> {
  const all = await readAllDocSnapshotsRaw(projectId, docId);
  return all.map(toMeta);
}

export async function getDocSnapshot(
  projectId: string,
  docId: string,
  snapshotId: string
): Promise<DocSnapshot | null> {
  if (!SAFE_ID_RE.test(docId) || !SAFE_ID_RE.test(snapshotId)) return null;
  const filePath = path.join(getDocSnapshotsDir(projectId, docId), `${snapshotId}.json`);
  return readJsonSafe<DocSnapshot>(filePath);
}

export async function createDocSnapshot(
  projectId: string,
  docId: string,
  opts?: { label?: string; auto?: boolean; docOverride?: DocumentData }
): Promise<DocSnapshotMeta> {
  const dir = getDocSnapshotsDir(projectId, docId);
  const [project, docData, entities, blocks] = await Promise.all([
    loadProject(projectId),
    opts?.docOverride ? Promise.resolve(opts.docOverride) : loadDoc(projectId, docId),
    loadEntities(projectId),
    loadBlocks(projectId),
  ]);

  const found = findNodeAcrossZones(project, docId) ??
    (() => {
      const t = (project.trash ?? []).find((n) => n.id === docId);
      return t ? { node: t } : null;
    })();
  const sectionTitle = found?.node.title?.trim() || 'Untitled Section';
  const resolveCtx = {
    entities: new Map(entities.map((e) => [e.id, e])),
    blocks: new Map(blocks.map((b) => [b.id, b])),
  };
  const plainText = tipTapToPlainText(docData.doc, resolveCtx);
  const wordCount = countWords(plainText);

  const id = uuidv4();
  const createdAt = new Date().toISOString();
  const defaultLabel = opts?.auto
    ? 'Auto snapshot'
    : `Snapshot ${createdAt.slice(0, 16).replace('T', ' ')}`;
  const snap: DocSnapshot = {
    id,
    docId,
    title: sectionTitle,
    label: opts?.label?.trim() || defaultLabel,
    ...(opts?.auto ? { auto: true } : {}),
    wordCount,
    createdAt,
    doc: docData.doc,
    synopsis: docData.synopsis ?? '',
    notes: docData.notes ?? '',
    ...(docData.status ? { status: docData.status } : {}),
    ...(docData.wordTarget ? { wordTarget: docData.wordTarget } : {}),
  };

  await atomicWriteJson(path.join(dir, `${id}.json`), snap);

  if (opts?.auto) {
    const all = await readAllDocSnapshotsRaw(projectId, docId);
    const autoSnaps = all.filter((s) => s.auto === true);
    if (autoSnaps.length > MAX_AUTO_SNAPSHOTS_PER_DOC) {
      for (const stale of autoSnaps.slice(MAX_AUTO_SNAPSHOTS_PER_DOC)) {
        await fs.unlink(path.join(dir, `${stale.id}.json`)).catch(() => {});
      }
    }
  }

  return toMeta(snap);
}

export async function ensureDailyAutoSnapshot(
  projectId: string,
  docId: string,
  existingDoc: DocumentData
): Promise<DocSnapshotMeta | null> {
  const existingSnaps = await readAllDocSnapshotsRaw(projectId, docId);
  const today = new Date().toISOString().slice(0, 10);
  const dailyLabel = `Daily — ${today}`;
  if (existingSnaps.some((s) => s.auto === true && s.label === dailyLabel)) {
    return null;
  }

  const [entities, blocks] = await Promise.all([loadEntities(projectId), loadBlocks(projectId)]);
  const resolveCtx = {
    entities: new Map(entities.map((e) => [e.id, e])),
    blocks: new Map(blocks.map((b) => [b.id, b])),
  };
  if (countWords(tipTapToPlainText(existingDoc.doc, resolveCtx)) === 0) {
    return null;
  }

  return createDocSnapshot(projectId, docId, {
    label: dailyLabel,
    auto: true,
    docOverride: existingDoc,
  });
}

export async function restoreDocSnapshot(
  projectId: string,
  docId: string,
  snapshotId: string
): Promise<{ doc: DocumentData; backupSnapshot: DocSnapshotMeta }> {
  const snap = await getDocSnapshot(projectId, docId, snapshotId);
  if (!snap) {
    throw new Error(`Snapshot not found: ${snapshotId}`);
  }

  const backupSnapshot = await createDocSnapshot(projectId, docId, {
    label: 'Before restore',
    auto: true,
  });

  const restored = await saveDoc(projectId, {
    id: docId,
    doc: snap.doc,
    synopsis: snap.synopsis ?? '',
    notes: snap.notes ?? '',
    ...(snap.status ? { status: snap.status } : {}),
    ...(snap.wordTarget ? { wordTarget: snap.wordTarget } : {}),
    updatedAt: new Date().toISOString(),
  });

  return { doc: restored, backupSnapshot };
}

export async function deleteDocSnapshot(
  projectId: string,
  docId: string,
  snapshotId: string
): Promise<boolean> {
  if (!SAFE_ID_RE.test(docId) || !SAFE_ID_RE.test(snapshotId)) return false;
  const filePath = path.join(getDocSnapshotsDir(projectId, docId), `${snapshotId}.json`);
  try {
    await fs.unlink(filePath);
    return true;
  } catch {
    return false;
  }
}
