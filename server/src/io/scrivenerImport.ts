/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import AdmZip from 'adm-zip';
import { XMLParser } from 'fast-xml-parser';
import { v4 as uuidv4 } from 'uuid';
import { BinderNode, ImportReport, TipTapNode } from '../types.js';
import {
  buildResolveContext,
  createProject,
  loadBlocks,
  loadEntities,
  loadProject,
  saveDoc,
  saveProject,
} from '../storage/projectStore.js';
import { countWords, emptyDoc, htmlToTipTap, tipTapToPlainText } from '../convert/tiptapHtml.js';
import { resolveBinary } from '../latex/compiler.js';

const execFileAsync = promisify(execFile);

interface RawBinderItem {
  UUID?: string;
  Type?: string;
  Created?: string;
  Modified?: string;
  Title?: string;
  MetaData?: { IncludeInCompile?: string };
  Children?: { BinderItem?: RawBinderItem | RawBinderItem[] };
}

function asArray<T>(val: T | T[] | undefined): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

async function rtfFileToTipTap(rtfPath: string): Promise<{ doc: TipTapNode; warning?: string }> {
  try {
    const { stdout } = await execFileAsync('/usr/bin/textutil', ['-convert', 'html', '-stdout', rtfPath], {
      maxBuffer: 10 * 1024 * 1024,
    });
    if (stdout && stdout.trim().length > 0) {
      return { doc: htmlToTipTap(stdout) };
    }
  } catch {
    // fallback to pandoc
  }
  try {
    const pandoc = await resolveBinary('pandoc');
    const { stdout } = await execFileAsync(pandoc, ['-f', 'rtf', '-t', 'html', '--wrap=none', rtfPath], {
      maxBuffer: 10 * 1024 * 1024,
    });
    return { doc: htmlToTipTap(stdout) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { doc: emptyDoc(), warning: `Failed to convert RTF (${path.basename(path.dirname(rtfPath))}): ${msg}` };
  }
}

async function rtfFileToPlainText(rtfPath: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync('/usr/bin/textutil', ['-convert', 'txt', '-stdout', rtfPath], {
      maxBuffer: 5 * 1024 * 1024,
    });
    return stdout.trim();
  } catch {
    return '';
  }
}

async function readTextIfExists(filePath: string): Promise<string> {
  try {
    return (await fs.readFile(filePath, 'utf-8')).trim();
  } catch {
    return '';
  }
}

async function findScrivxFile(scrivDir: string): Promise<string> {
  const entries = await fs.readdir(scrivDir);
  const match = entries.find((e) => e.toLowerCase().endsWith('.scrivx'));
  if (!match) {
    throw new Error(`No .scrivx manifest found in ${scrivDir}`);
  }
  return path.join(scrivDir, match);
}

export async function importScrivenerBundle(
  scrivPathOrZip: string,
  options?: {
    targetProjectId?: string;
    includeResearch?: boolean;
    importToken?: string;
  }
): Promise<ImportReport> {
  let workingScrivDir = scrivPathOrZip;
  let tempExtractDir: string | null = null;
  const warnings: string[] = [];

  try {
    const stat = await fs.stat(scrivPathOrZip);
    if (stat.isFile() && scrivPathOrZip.toLowerCase().endsWith('.zip')) {
      tempExtractDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trithemius-scriv-in-'));
      const zip = new AdmZip(scrivPathOrZip);
      zip.extractAllTo(tempExtractDir, true);
      const entries = await fs.readdir(tempExtractDir, { withFileTypes: true });
      const scrivFolder = entries.find((e) => e.isDirectory() && e.name.toLowerCase().endsWith('.scriv'));
      workingScrivDir = scrivFolder ? path.join(tempExtractDir, scrivFolder.name) : tempExtractDir;
    }

    const scrivxPath = await findScrivxFile(workingScrivDir);
    const xmlRaw = await fs.readFile(scrivxPath, 'utf-8');

    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: '',
      textNodeName: '_text',
      parseTagValue: false,
      trimValues: false,
    });
    const parsed = parser.parse(xmlRaw) as {
      ScrivenerProject?: {
        Author?: string;
        Binder?: { BinderItem?: RawBinderItem | RawBinderItem[] };
      };
    };

    const projectXml = parsed.ScrivenerProject;
    if (!projectXml?.Binder) {
      throw new Error('Invalid .scrivx structure: missing <Binder>');
    }

    const baseTitle = path.basename(scrivPathOrZip, path.extname(scrivPathOrZip)).replace(/\.scriv$/i, '');
    const project = options?.targetProjectId
      ? await loadProject(options.targetProjectId)
      : await createProject({
          title: baseTitle || 'Imported .scriv Project',
          author: projectXml.Author ?? '',
          withStarterDoc: false,
        });

    const dataDir = path.join(workingScrivDir, 'Files', 'Data');
    const entities = await loadEntities(project.id);
    const blocks = await loadBlocks(project.id);
    const ctx = buildResolveContext(entities, blocks);

    let importedDocs = 0;
    let importedFolders = 0;
    let totalWords = 0;

    const convertItem = async (raw: RawBinderItem): Promise<BinderNode> => {
      const id = uuidv4();
      const scrivUuid = raw.UUID;
      const childrenRaw = asArray(raw.Children?.BinderItem);
      const isFolder = raw.Type === 'Folder' || raw.Type === 'DraftFolder' || raw.Type === 'ResearchFolder' || raw.Type === 'TrashFolder';
      const now = new Date().toISOString();

      let docTipTap = emptyDoc();
      let synopsis = '';
      let notes = '';

      if (scrivUuid) {
        const itemDir = path.join(dataDir, scrivUuid);
        const contentRtf = path.join(itemDir, 'content.rtf');
        try {
          await fs.access(contentRtf);
          const conv = await rtfFileToTipTap(contentRtf);
          docTipTap = conv.doc;
          if (conv.warning) warnings.push(conv.warning);
        } catch {
          // Folder or empty item without content.rtf
        }
        synopsis = await readTextIfExists(path.join(itemDir, 'synopsis.txt'));
        const notesRtf = path.join(itemDir, 'notes.rtf');
        try {
          await fs.access(notesRtf);
          notes = await rtfFileToPlainText(notesRtf);
        } catch {
          // no notes
        }
      }

      const words = countWords(tipTapToPlainText(docTipTap, ctx));
      totalWords += words;

      const nodeType = isFolder ? 'folder' : 'doc';
      if (nodeType === 'folder') importedFolders++;
      else importedDocs++;

      await saveDoc(project.id, {
        id,
        doc: docTipTap,
        synopsis,
        notes,
        updatedAt: now,
      });

      const children: BinderNode[] = [];
      for (const ch of childrenRaw) {
        children.push(await convertItem(ch));
      }

      return {
        id,
        title: (raw.Title ?? 'Untitled').trim() || 'Untitled',
        type: nodeType,
        includeInCompile: (raw.MetaData?.IncludeInCompile ?? 'Yes') !== 'No',
        createdAt: raw.Created ? new Date(raw.Created).toISOString() : now,
        updatedAt: raw.Modified ? new Date(raw.Modified).toISOString() : now,
        ...(scrivUuid ? { scrivenerUuid: scrivUuid } : {}),
        ...(children.length > 0 || nodeType === 'folder' ? { children } : {}),
      };
    };

    const topItems = asArray(projectXml.Binder.BinderItem);
    for (const item of topItems) {
      if (item.Type === 'DraftFolder') {
        const children = asArray(item.Children?.BinderItem);
        for (const ch of children) {
          project.binder.push(await convertItem(ch));
        }
      } else if (item.Type === 'TrashFolder') {
        const children = asArray(item.Children?.BinderItem);
        for (const ch of children) {
          project.trash.push(await convertItem(ch));
        }
      } else if (item.Type === 'ResearchFolder') {
        const children = asArray(item.Children?.BinderItem);
        if (children.length > 0 && options?.includeResearch !== false) {
          project.binder.push(await convertItem(item));
        }
      } else {
        project.binder.push(await convertItem(item));
      }
    }

    await saveProject(project);

    return {
      projectId: project.id,
      importedDocs,
      importedFolders,
      wordCount: totalWords,
      warnings,
      sourcePaths: [scrivPathOrZip],
      importToken: options?.importToken,
    };
  } finally {
    if (tempExtractDir) {
      await fs.rm(tempExtractDir, { recursive: true, force: true });
    }
  }
}
