/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import fs from 'fs/promises';
import path from 'path';
import { DocumentData } from '../types.js';
import { emptyDoc } from '../convert/tiptapHtml.js';
import { atomicWriteJson, getProjectDir, readJsonSafe } from './fsUtils.js';

export async function loadDoc(projectId: string, docId: string): Promise<DocumentData> {
  if (!/^[a-zA-Z0-9_-]+$/.test(docId)) {
    throw new Error(`Invalid docId: ${docId}`);
  }
  const filePath = path.join(getProjectDir(projectId), 'docs', `${docId}.json`);
  const existing = await readJsonSafe<DocumentData>(filePath);
  if (existing) return existing;
  return {
    id: docId,
    doc: emptyDoc(),
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
  };
}

export async function saveDoc(projectId: string, data: DocumentData): Promise<DocumentData> {
  if (!/^[a-zA-Z0-9_-]+$/.test(data.id)) {
    throw new Error(`Invalid docId: ${data.id}`);
  }
  data.updatedAt = new Date().toISOString();
  const filePath = path.join(getProjectDir(projectId), 'docs', `${data.id}.json`);
  await atomicWriteJson(filePath, data);
  return data;
}

export async function loadAllDocs(projectId: string): Promise<Map<string, DocumentData>> {
  const docsDir = path.join(getProjectDir(projectId), 'docs');
  const map = new Map<string, DocumentData>();
  try {
    const entries = await fs.readdir(docsDir);
    for (const f of entries) {
      if (!f.endsWith('.json')) continue;
      const doc = await readJsonSafe<DocumentData>(path.join(docsDir, f));
      if (doc) map.set(doc.id, doc);
    }
  } catch {
    // empty
  }
  return map;
}
