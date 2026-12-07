/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import AdmZip from 'adm-zip';
import { v4 as uuidv4 } from 'uuid';
import { BinderNode, DocumentData, ProjectMeta } from '../types.js';
import {
  buildResolveContext,
  loadAllDocs,
  loadBlocks,
  loadEntities,
  loadProject,
} from '../storage/projectStore.js';
import { tipTapToHtml, tipTapToPlainText } from '../convert/tiptapHtml.js';
import { resolveBinary } from '../latex/compiler.js';

const execFileAsync = promisify(execFile);

const UUID_RE = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;

function ensureScrivUuid(node: BinderNode): string {
  if (node.scrivenerUuid && UUID_RE.test(node.scrivenerUuid)) {
    return node.scrivenerUuid.toUpperCase();
  }
  if (UUID_RE.test(node.id)) {
    return node.id.toUpperCase();
  }
  return uuidv4().toUpperCase();
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatScrivDate(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '2026-01-01 00:00:00 +0000';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} +0000`;
}

async function htmlToRtfBuffer(htmlBody: string): Promise<Buffer> {
  const fullHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${htmlBody}</body></html>`;
  const tmpHtml = path.join(os.tmpdir(), `trithemius-rtf-${uuidv4()}.html`);
  try {
    await fs.writeFile(tmpHtml, fullHtml, 'utf-8');
    try {
      const pandoc = await resolveBinary('pandoc');
      const { stdout } = await execFileAsync(
        pandoc,
        ['-f', 'html', '-t', 'rtf', '-s', tmpHtml],
        { encoding: 'buffer', maxBuffer: 10 * 1024 * 1024 }
      );
      if (stdout && (stdout as unknown as Buffer).length > 0) {
        return stdout as unknown as Buffer;
      }
    } catch {
      // fall through to textutil
    }

    const { stdout } = await execFileAsync(
      '/usr/bin/textutil',
      ['-convert', 'rtf', '-stdout', tmpHtml],
      { encoding: 'buffer', maxBuffer: 10 * 1024 * 1024 }
    );
    return stdout as unknown as Buffer;
  } finally {
    await fs.rm(tmpHtml, { force: true });
  }
}

export async function exportProjectToScrivDirectory(
  projectId: string,
  targetScrivDir: string
): Promise<{ scrivDir: string; scrivxName: string; fileCount: number }> {
  const project = await loadProject(projectId);
  const docs = await loadAllDocs(projectId);
  const entities = await loadEntities(projectId);
  const blocks = await loadBlocks(projectId);
  const ctx = buildResolveContext(entities, blocks);

  const safeTitle = project.title.replace(/[/:*?"<>|\\]/g, '-').trim() || 'Project';
  const scrivxName = `${safeTitle}.scrivx`;

  const filesDir = path.join(targetScrivDir, 'Files');
  const dataDir = path.join(filesDir, 'Data');
  const settingsDir = path.join(targetScrivDir, 'Settings');
  await fs.mkdir(dataDir, { recursive: true });
  await fs.mkdir(settingsDir, { recursive: true });

  await fs.writeFile(path.join(filesDir, 'version.txt'), '23', 'utf-8');

  const checksumLines: string[] = [];
  const searchDocsXml: string[] = [];
  let fileCount = 0;

  const writeNodeAssets = async (node: BinderNode, uuid: string) => {
    const docData: DocumentData | undefined = docs.get(node.id);
    const hasChildren = (node.children?.length ?? 0) > 0;
    const isText = node.type === 'doc' || (docData && tipTapToPlainText(docData.doc, ctx).length > 0);
    if (!isText && hasChildren) return;

    const itemDir = path.join(dataDir, uuid);
    await fs.mkdir(itemDir, { recursive: true });

    const html = docData ? tipTapToHtml(docData.doc, ctx) : '<p><br></p>';
    const rtfBuf = await htmlToRtfBuffer(html);
    const rtfPath = path.join(itemDir, 'content.rtf');
    await fs.writeFile(rtfPath, rtfBuf);
    const sha1 = crypto.createHash('sha1').update(rtfBuf).digest('hex');
    checksumLines.push(`${uuid.toLowerCase()}/content.rtf=${sha1}`);
    fileCount++;

    if (docData?.synopsis?.trim()) {
      const synBuf = Buffer.from(docData.synopsis, 'utf-8');
      await fs.writeFile(path.join(itemDir, 'synopsis.txt'), synBuf);
      checksumLines.push(`${uuid.toLowerCase()}/synopsis.txt=${crypto.createHash('sha1').update(synBuf).digest('hex')}`);
    }

    if (docData?.notes?.trim()) {
      const notesHtml = `<p>${escapeXml(docData.notes).replace(/\n/g, '<br>')}</p>`;
      const notesRtf = await htmlToRtfBuffer(notesHtml);
      await fs.writeFile(path.join(itemDir, 'notes.rtf'), notesRtf);
      checksumLines.push(`${uuid.toLowerCase()}/notes.rtf=${crypto.createHash('sha1').update(notesRtf).digest('hex')}`);
    }

    const plainText = docData ? tipTapToPlainText(docData.doc, ctx) : '';
    searchDocsXml.push(
      `        <Document ID="${uuid}">\n            <Title>${escapeXml(node.title)}</Title>\n            <Text>${escapeXml(plainText)}</Text>\n        </Document>`
    );
  };

  const renderBinderItemXml = async (node: BinderNode, indent: string): Promise<string> => {
    const uuid = ensureScrivUuid(node);
    await writeNodeAssets(node, uuid);

    const itemType = node.type === 'folder' ? 'Folder' : 'Text';
    const lines: string[] = [
      `${indent}<BinderItem UUID="${uuid}" Type="${itemType}" Created="${formatScrivDate(node.createdAt)}" Modified="${formatScrivDate(node.updatedAt)}">`,
      `${indent}    <Title>${escapeXml(node.title)}</Title>`,
      `${indent}    <MetaData>`,
      `${indent}        <IncludeInCompile>${node.includeInCompile ? 'Yes' : 'No'}</IncludeInCompile>`,
      `${indent}    </MetaData>`,
    ];

    if (node.type === 'doc') {
      lines.push(`${indent}    <TextSettings>`, `${indent}        <TextSelection>0,0</TextSelection>`, `${indent}    </TextSettings>`);
    }

    if (node.children && node.children.length > 0) {
      lines.push(`${indent}    <Children>`);
      for (const ch of node.children) {
        lines.push(await renderBinderItemXml(ch, `${indent}        `));
      }
      lines.push(`${indent}    </Children>`);
    }

    lines.push(`${indent}</BinderItem>`);
    return lines.join('\n');
  };

  const draftChildrenXml: string[] = [];
  for (const node of project.binder) {
    draftChildrenXml.push(await renderBinderItemXml(node, '                '));
  }

  const trashChildrenXml: string[] = [];
  for (const node of project.trash) {
    trashChildrenXml.push(await renderBinderItemXml(node, '                '));
  }

  const draftUuid = uuidv4().toUpperCase();
  const researchUuid = uuidv4().toUpperCase();
  const trashUuid = uuidv4().toUpperCase();
  const projUuid = UUID_RE.test(project.id) ? project.id.toUpperCase() : uuidv4().toUpperCase();
  const nowStr = formatScrivDate(project.updatedAt);

  const scrivxContent = `<?xml version="1.0" encoding="UTF-8"?>
<ScrivenerProject Identifier="${projUuid}" Version="2.0" Creator="Trithemius-1.0" Device="Trithemius" Author="${escapeXml(project.author)}" Modified="${nowStr}" ModID="${uuidv4().toUpperCase()}">
    <Binder>
        <BinderItem UUID="${draftUuid}" Type="DraftFolder" Created="${nowStr}" Modified="${nowStr}">
            <Title>Draft</Title>
            <MetaData>
                <IncludeInCompile>Yes</IncludeInCompile>
            </MetaData>
${draftChildrenXml.length ? `            <Children>\n${draftChildrenXml.join('\n')}\n            </Children>` : ''}
        </BinderItem>
        <BinderItem UUID="${researchUuid}" Type="ResearchFolder" Created="${nowStr}" Modified="${nowStr}">
            <Title>Research</Title>
            <MetaData>
                <IncludeInCompile>Yes</IncludeInCompile>
            </MetaData>
        </BinderItem>
        <BinderItem UUID="${trashUuid}" Type="TrashFolder" Created="${nowStr}" Modified="${nowStr}">
            <Title>Trash</Title>
            <MetaData>
                <IncludeInCompile>Yes</IncludeInCompile>
            </MetaData>
${trashChildrenXml.length ? `            <Children>\n${trashChildrenXml.join('\n')}\n            </Children>` : ''}
        </BinderItem>
    </Binder>
    <Collections>
        <Collection Type="Binder" ID="${uuidv4().toUpperCase()}" Color="0.112547 0.112547 0.112547">
            <Title>Binder</Title>
        </Collection>
    </Collections>
    <LabelSettings>
        <Title>Label</Title>
        <DefaultLabelID>-1</DefaultLabelID>
        <Labels>
            <Label ID="-1">No Label</Label>
        </Labels>
    </LabelSettings>
    <StatusSettings>
        <Title>Status</Title>
        <DefaultStatusID>-1</DefaultStatusID>
        <StatusItems>
            <Status ID="-1">No Status</Status>
        </StatusItems>
    </StatusSettings>
    <PrintSettings PaperSize="595.0,842.0" LeftMargin="72.0" RightMargin="72.0" TopMargin="90.0" BottomMargin="90.0" PaperType="iso-a4" Orientation="Portrait" HorizontalPagination="Clip" VerticalPagination="Auto" ScaleFactor="1.0" HorizontallyCentered="Yes" VerticallyCentered="Yes" Collates="Yes" PagesAcross="1" PagesDown="1"/>
</ScrivenerProject>
`;

  await fs.writeFile(path.join(targetScrivDir, scrivxName), scrivxContent, 'utf-8');
  await fs.writeFile(path.join(dataDir, 'docs.checksum'), checksumLines.join('\n'), 'utf-8');

  const searchIndexesXml = `<?xml version="1.0" encoding="UTF-8"?>
<SearchIndexes Version="1.0">
    <Documents>
${searchDocsXml.join('\n')}
    </Documents>
</SearchIndexes>
`;
  await fs.writeFile(path.join(filesDir, 'search.indexes'), searchIndexesXml, 'utf-8');

  // binder.autosave ZIP wrapping .scrivx
  const autosaveZip = new AdmZip();
  autosaveZip.addFile(scrivxName, Buffer.from(scrivxContent, 'utf-8'));
  autosaveZip.writeZip(path.join(filesDir, 'binder.autosave'));

  const compileXml = `<?xml version="1.0" encoding="UTF-8"?>
<CompileSettings>
    <ProjectSettings>
        <MetaData>
            <ProjectTitle>${escapeXml(project.title)}</ProjectTitle>
            <Authors><Author Role="aut">${escapeXml(project.author)}</Author></Authors>
        </MetaData>
    </ProjectSettings>
</CompileSettings>
`;
  await fs.writeFile(path.join(settingsDir, 'compile.xml'), compileXml, 'utf-8');

  return { scrivDir: targetScrivDir, scrivxName, fileCount };
}

export async function exportProjectToScrivZip(projectId: string): Promise<{ zipBuffer: Buffer; fileName: string }> {
  const project: ProjectMeta = await loadProject(projectId);
  const safeTitle = project.title.replace(/[/:*?"<>|\\]/g, '-').trim() || 'Project';
  const bundleFolderName = `${safeTitle}.scriv`;
  const tmpParent = await fs.mkdtemp(path.join(os.tmpdir(), 'trithemius-scriv-out-'));
  const bundlePath = path.join(tmpParent, bundleFolderName);

  try {
    await exportProjectToScrivDirectory(projectId, bundlePath);
    const zip = new AdmZip();
    zip.addLocalFolder(bundlePath, bundleFolderName);
    return {
      zipBuffer: zip.toBuffer(),
      fileName: `${bundleFolderName}.zip`,
    };
  } finally {
    await fs.rm(tmpParent, { recursive: true, force: true });
  }
}
