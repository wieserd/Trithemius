/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import fs from 'fs/promises';
import path from 'path';
import AdmZip from 'adm-zip';
import { v4 as uuidv4 } from 'uuid';
import { PublishingTemplate, TemplateDetail, TemplateManifest } from '../types.js';
import { atomicWriteJson, getGlobalTemplatesDir, getProjectDir } from '../storage/projectStore.js';
import { generateMainTexFromTemplate, normalizePublishingTemplate } from './templateRenderer.js';
import { BOOK_DESIGN_PRESETS } from './bookPresets.js';

const STARTER_TEMPLATES: Array<Partial<PublishingTemplate> & { id: string; name: string }> = [
  {
    id: 'kdp-paperback-6x9',
    name: 'KDP Paperback 6×9"',
    description: 'Standard 6×9 inch trade paperback with mirrored inner gutter margin and running headers.',
    page: {
      preset: '6x9in',
      width: 152.4,
      height: 228.6,
      unit: 'mm',
      twoSided: true,
      margins: { inner: 19, outer: 15, top: 18, bottom: 20 },
      bleed: 0,
    },
    typography: {
      bodyFont: 'Baskerville',
      headingFont: 'Baskerville',
      fontSizePt: 11,
      lineSpacing: 1.3,
      textAlign: 'justify',
      firstLineIndentEm: 1.2,
      paragraphSpacingEm: 0,
      language: 'en',
    },
    chapters: { topLevelHeading: 'chapter', openOn: 'right', showNumbers: true, dropSpaceMm: 24 },
    runningFurniture: {
      headerLeft: '{{author}}',
      headerRight: '{{title}}',
      pageNumbers: 'bottom-outer',
      suppressOnChapterPages: true,
    },
    epub: { chapterSplitLevel: 1, customCss: '' },
    advanced: { engine: 'xelatex', customLatexPreamble: '' },
  },
  {
    id: 'paperback-5x8',
    name: 'Pocket Paperback 5×8"',
    description: 'Compact 5×8 inch novel format with comfortable inner gutter and gentle leading.',
    page: {
      preset: '5x8in',
      width: 127,
      height: 203.2,
      unit: 'mm',
      twoSided: true,
      margins: { inner: 17, outer: 13, top: 16, bottom: 18 },
      bleed: 0,
    },
    typography: {
      bodyFont: 'Georgia',
      headingFont: 'Georgia',
      fontSizePt: 10.5,
      lineSpacing: 1.28,
      textAlign: 'justify',
      firstLineIndentEm: 1.1,
      paragraphSpacingEm: 0,
      language: 'en',
    },
    chapters: { topLevelHeading: 'chapter', openOn: 'right', showNumbers: true, dropSpaceMm: 18 },
    runningFurniture: {
      headerLeft: '{{title}}',
      headerRight: '{{chapter}}',
      pageNumbers: 'bottom-outer',
      suppressOnChapterPages: true,
    },
    epub: { chapterSplitLevel: 1, customCss: '' },
    advanced: { engine: 'xelatex', customLatexPreamble: '' },
  },
  {
    id: 'classic-book',
    name: 'Classic A5 Book',
    description: 'European A5 hardcover/paperback layout with classic serif typography.',
    page: {
      preset: 'a5',
      width: 148,
      height: 210,
      unit: 'mm',
      twoSided: true,
      margins: { inner: 18, outer: 15, top: 18, bottom: 20 },
      bleed: 0,
    },
    typography: {
      bodyFont: 'Palatino',
      headingFont: 'Palatino',
      fontSizePt: 11,
      lineSpacing: 1.25,
      textAlign: 'justify',
      firstLineIndentEm: 1.2,
      paragraphSpacingEm: 0,
      language: 'en',
    },
    chapters: { topLevelHeading: 'chapter', openOn: 'right', showNumbers: true, dropSpaceMm: 22 },
    runningFurniture: {
      headerLeft: '{{author}}',
      headerRight: '{{title}}',
      pageNumbers: 'bottom-center',
      suppressOnChapterPages: true,
    },
    epub: { chapterSplitLevel: 1, customCss: '' },
    advanced: { engine: 'xelatex', customLatexPreamble: '' },
  },
  {
    id: 'technical-doc',
    name: 'Technical Document A4',
    description: 'Clean A4 layout with left-aligned paragraphs, spacing between blocks, and section numbering.',
    page: {
      preset: 'a4',
      width: 210,
      height: 297,
      unit: 'mm',
      twoSided: false,
      margins: { inner: 25, outer: 25, top: 24, bottom: 24 },
      bleed: 0,
    },
    typography: {
      bodyFont: 'Helvetica Neue',
      headingFont: 'Helvetica Neue',
      fontSizePt: 11,
      lineSpacing: 1.2,
      textAlign: 'left',
      firstLineIndentEm: 0,
      paragraphSpacingEm: 0.6,
      language: 'en',
    },
    chapters: { topLevelHeading: 'section', openOn: 'any', showNumbers: true, dropSpaceMm: 0 },
    runningFurniture: {
      headerLeft: '{{title}}',
      headerRight: '{{author}}',
      pageNumbers: 'bottom-center',
      suppressOnChapterPages: false,
    },
    epub: { chapterSplitLevel: 1, customCss: '' },
    advanced: { engine: 'xelatex', customLatexPreamble: '' },
  },
  {
    id: 'minimal-manuscript',
    name: 'Editorial Manuscript',
    description: 'US Letter 1.5-spaced editorial manuscript with 1-inch margins for proofreading.',
    page: {
      preset: 'letter',
      width: 8.5,
      height: 11,
      unit: 'in',
      twoSided: false,
      margins: { inner: 1, outer: 1, top: 1, bottom: 1 },
      bleed: 0,
    },
    typography: {
      bodyFont: 'Times New Roman',
      headingFont: 'Times New Roman',
      fontSizePt: 12,
      lineSpacing: 1.5,
      textAlign: 'left',
      firstLineIndentEm: 1.5,
      paragraphSpacingEm: 0,
      language: 'en',
    },
    chapters: { topLevelHeading: 'section', openOn: 'any', showNumbers: false, dropSpaceMm: 0 },
    runningFurniture: {
      headerLeft: '{{author}}',
      headerRight: '{{title}}',
      pageNumbers: 'top-outer',
      suppressOnChapterPages: false,
    },
    epub: { chapterSplitLevel: 1, customCss: '' },
    advanced: { engine: 'xelatex', customLatexPreamble: '' },
  },
  {
    id: 'html-editorial-6x9',
    name: 'HTML/CSS Editorial 6×9"',
    description: 'Modern HTML & CSS Paged-Media design with styled cover page, tinted callouts & accent chapter rules.',
    renderMode: 'html',
    design: BOOK_DESIGN_PRESETS[1].design,
    page: {
      preset: '6x9in',
      width: 152.4,
      height: 228.6,
      unit: 'mm',
      twoSided: true,
      margins: { inner: 19, outer: 15, top: 18, bottom: 20 },
      bleed: 0,
    },
    typography: {
      bodyFont: 'Georgia',
      headingFont: 'Helvetica Neue',
      fontSizePt: 11,
      lineSpacing: 1.32,
      textAlign: 'left',
      firstLineIndentEm: 0,
      paragraphSpacingEm: 0.55,
      language: 'en',
    },
    chapters: { topLevelHeading: 'chapter', openOn: 'right', showNumbers: true, dropSpaceMm: 18 },
    runningFurniture: {
      headerLeft: '{{author}}',
      headerRight: '{{title}}',
      pageNumbers: 'bottom-outer',
      suppressOnChapterPages: true,
    },
    epub: { chapterSplitLevel: 1, customCss: '' },
    advanced: { engine: 'xelatex', customLatexPreamble: '' },
  },
];

function toDetail(tpl: PublishingTemplate, assets: string[] = []): TemplateDetail {
  return {
    ...tpl,
    engine: tpl.advanced.engine,
    topLevelHeading: tpl.chapters.topLevelHeading,
    mainTex: generateMainTexFromTemplate(tpl),
    assets,
  };
}

export async function ensureStarterTemplates(): Promise<void> {
  const dir = getGlobalTemplatesDir();
  await fs.mkdir(dir, { recursive: true });
  const now = new Date().toISOString();

  for (const raw of STARTER_TEMPLATES) {
    const tDir = path.join(dir, raw.id);
    const jsonPath = path.join(tDir, 'template.json');
    let needsWrite = false;
    try {
      const existing = JSON.parse(await fs.readFile(jsonPath, 'utf-8')) as { schemaVersion?: number };
      if (existing.schemaVersion !== 1) needsWrite = true;
    } catch {
      needsWrite = true;
    }

    if (needsWrite) {
      const normalized = normalizePublishingTemplate({ ...raw, scope: 'global', updatedAt: now });
      await fs.mkdir(tDir, { recursive: true });
      await atomicWriteJson(jsonPath, normalized);
      await fs.writeFile(path.join(tDir, 'main.tex'), generateMainTexFromTemplate(normalized), 'utf-8');
    }
  }
}

async function readTemplateDir(dir: string, scope: 'global' | 'project'): Promise<TemplateDetail | null> {
  try {
    const rawJson = await fs.readFile(path.join(dir, 'template.json'), 'utf-8');
    const parsed = JSON.parse(rawJson) as Partial<PublishingTemplate> & {
      engine?: string;
      topLevelHeading?: string;
    };

    let overrideTex: string | undefined = parsed.advanced?.overrideMainTex;
    if (parsed.schemaVersion !== 1) {
      try {
        overrideTex = await fs.readFile(path.join(dir, 'main.tex'), 'utf-8');
      } catch {
        // none
      }
    }

    const normalized = normalizePublishingTemplate({
      ...parsed,
      scope,
      ...(overrideTex ? { advanced: { engine: parsed.advanced?.engine ?? 'xelatex', customLatexPreamble: parsed.advanced?.customLatexPreamble ?? '', overrideMainTex: overrideTex } } : {}),
    });

    const entries = await fs.readdir(dir);
    const assets = entries.filter((e) => e !== 'template.json' && e !== 'main.tex');
    return toDetail(normalized, assets);
  } catch {
    return null;
  }
}

export async function listTemplates(projectId?: string): Promise<TemplateManifest[]> {
  await ensureStarterTemplates();
  const result = new Map<string, TemplateManifest>();

  const collect = async (baseDir: string, scope: 'global' | 'project') => {
    try {
      for (const entry of await fs.readdir(baseDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const tpl = await readTemplateDir(path.join(baseDir, entry.name), scope);
        if (tpl) {
          result.set(tpl.id, {
            id: tpl.id,
            name: tpl.name,
            description: tpl.description,
            renderMode: tpl.renderMode,
            engine: tpl.engine,
            topLevelHeading: tpl.topLevelHeading,
            scope: tpl.scope,
            updatedAt: tpl.updatedAt,
          });
        }
      }
    } catch {
      // ignore missing
    }
  };

  await collect(getGlobalTemplatesDir(), 'global');
  if (projectId) {
    await collect(path.join(getProjectDir(projectId), 'templates'), 'project');
  }

  return Array.from(result.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export async function loadTemplate(
  templateId: string,
  projectId?: string
): Promise<{ detail: TemplateDetail; dir: string }> {
  if (!/^[a-zA-Z0-9_-]+$/.test(templateId)) {
    throw new Error(`Invalid template ID: ${templateId}`);
  }
  await ensureStarterTemplates();

  if (projectId) {
    const pPath = path.join(getProjectDir(projectId), 'templates', templateId);
    const pTpl = await readTemplateDir(pPath, 'project');
    if (pTpl) return { detail: pTpl, dir: pPath };
  }

  const gPath = path.join(getGlobalTemplatesDir(), templateId);
  const gTpl = await readTemplateDir(gPath, 'global');
  if (gTpl) return { detail: gTpl, dir: gPath };

  throw new Error(`Template not found: ${templateId}`);
}

export async function saveTemplate(
  input: Partial<PublishingTemplate> & {
    id?: string;
    name: string;
    mainTex?: string;
    engine?: 'xelatex' | 'lualatex' | 'pdflatex';
    topLevelHeading?: 'chapter' | 'section';
    projectId?: string;
  }
): Promise<TemplateDetail> {
  await ensureStarterTemplates();
  const id =
    input.id && /^[a-zA-Z0-9_-]+$/.test(input.id)
      ? input.id
      : `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'template'}-${uuidv4().slice(0, 6)}`;

  const scope: 'global' | 'project' = input.projectId ? 'project' : 'global';
  const dir = input.projectId
    ? path.join(getProjectDir(input.projectId), 'templates', id)
    : path.join(getGlobalTemplatesDir(), id);

  await fs.mkdir(dir, { recursive: true });
  const normalized = normalizePublishingTemplate({
    ...input,
    id,
    scope,
    updatedAt: new Date().toISOString(),
  });

  await atomicWriteJson(path.join(dir, 'template.json'), normalized);
  const renderedTex = generateMainTexFromTemplate(normalized);
  await fs.writeFile(path.join(dir, 'main.tex'), renderedTex, 'utf-8');
  return (await readTemplateDir(dir, scope))!;
}

export async function deleteTemplate(templateId: string, projectId?: string): Promise<void> {
  if (!/^[a-zA-Z0-9_-]+$/.test(templateId)) return;
  if (projectId) {
    await fs.rm(path.join(getProjectDir(projectId), 'templates', templateId), { recursive: true, force: true });
  } else {
    await fs.rm(path.join(getGlobalTemplatesDir(), templateId), { recursive: true, force: true });
  }
}

export async function exportTemplateJson(
  templateId: string,
  projectId?: string
): Promise<{ json: string; fileName: string }> {
  const { detail } = await loadTemplate(templateId, projectId);
  const { mainTex: _, assets: __, engine: ___, topLevelHeading: ____, scope: _____, ...portable } = detail;
  const safeName = detail.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  return {
    json: JSON.stringify(portable, null, 2),
    fileName: `${safeName}.trithemius-template.json`,
  };
}

export async function importTemplateJson(
  rawInput: string | Record<string, unknown>,
  projectId?: string
): Promise<TemplateDetail> {
  const parsed =
    typeof rawInput === 'string'
      ? (JSON.parse(rawInput) as Partial<PublishingTemplate>)
      : (rawInput as Partial<PublishingTemplate>);

  if (!parsed || typeof parsed !== 'object' || !parsed.name) {
    throw new Error('Invalid template JSON: missing "name" field');
  }

  let id = String(parsed.id ?? parsed.name)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!id) id = `template-${uuidv4().slice(0, 6)}`;

  return saveTemplate({
    ...parsed,
    id,
    name: String(parsed.name),
    projectId,
  });
}

export async function exportTemplateZip(templateId: string, projectId?: string): Promise<{ zipBuffer: Buffer; fileName: string }> {
  const { detail, dir } = await loadTemplate(templateId, projectId);
  const zip = new AdmZip();
  zip.addLocalFolder(dir);
  const safeName = detail.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  return { zipBuffer: zip.toBuffer(), fileName: `${safeName}.trithemius-template.zip` };
}

export async function importTemplateZip(zipBuffer: Buffer, projectId?: string): Promise<TemplateDetail> {
  const zip = new AdmZip(zipBuffer);
  const entries = zip.getEntries();

  const fileEntries = entries.filter((e) => !e.isDirectory && !e.entryName.startsWith('__MACOSX/'));
  if (fileEntries.length === 0) {
    throw new Error('Template archive is empty');
  }

  let prefix = '';
  const hasRootManifest = fileEntries.some((e) => e.entryName === 'template.json');
  if (!hasRootManifest) {
    const firstSlash = fileEntries[0].entryName.indexOf('/');
    if (firstSlash > 0) {
      const candidate = fileEntries[0].entryName.slice(0, firstSlash + 1);
      if (fileEntries.every((e) => e.entryName.startsWith(candidate))) {
        prefix = candidate;
      }
    }
  }

  const getEntryText = (rel: string): string | null => {
    const entry = fileEntries.find((e) => e.entryName === prefix + rel);
    return entry ? entry.getData().toString('utf-8') : null;
  };

  const manifestRaw = getEntryText('template.json');
  if (!manifestRaw) {
    throw new Error('Template ZIP must contain template.json');
  }

  const parsed = JSON.parse(manifestRaw) as Partial<PublishingTemplate> & { mainTex?: string };
  const mainTex = getEntryText('main.tex');
  let id = (parsed.id ?? 'imported-template').replace(/[^a-zA-Z0-9_-]/g, '-');
  if (!id) id = `template-${uuidv4().slice(0, 6)}`;

  const saved = await saveTemplate({
    ...parsed,
    id,
    name: parsed.name ?? id,
    ...(parsed.schemaVersion !== 1 && mainTex
      ? { advanced: { engine: parsed.advanced?.engine ?? 'xelatex', customLatexPreamble: parsed.advanced?.customLatexPreamble ?? '', overrideMainTex: mainTex } }
      : {}),
    projectId,
  });

  const targetDir = projectId
    ? path.join(getProjectDir(projectId), 'templates', saved.id)
    : path.join(getGlobalTemplatesDir(), saved.id);

  for (const entry of fileEntries) {
    const rel = entry.entryName.slice(prefix.length);
    if (!rel || rel === 'template.json' || rel === 'main.tex') continue;
    const normalized = path.posix.normalize(rel);
    if (normalized.startsWith('..') || path.isAbsolute(normalized)) {
      throw new Error(`Unsafe path inside template ZIP: ${rel}`);
    }
    const dest = path.resolve(targetDir, normalized);
    if (!dest.startsWith(path.resolve(targetDir) + path.sep)) {
      throw new Error(`Path traversal rejected: ${rel}`);
    }
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, entry.getData());
  }

  return (await loadTemplate(saved.id, projectId)).detail;
}

export async function importHtmlDesignUpload(
  buffer: Buffer,
  originalName: string,
  opts?: { templateId?: string; name?: string; projectId?: string }
): Promise<TemplateDetail> {
  const ext = path.extname(originalName).toLowerCase();
  const baseName = path.basename(originalName, ext).trim() || 'Custom HTML Design';

  let existing: TemplateDetail | null = null;
  if (opts?.templateId) {
    try {
      existing = (await loadTemplate(opts.templateId, opts.projectId)).detail;
    } catch {
      existing = null;
    }
  }

  if (ext === '.zip') {
    const zip = new AdmZip(buffer);
    const entries = zip.getEntries();
    const fileEntries = entries.filter((e) => !e.isDirectory && !e.entryName.startsWith('__MACOSX/'));
    if (fileEntries.length === 0) {
      throw new Error('Uploaded ZIP archive is empty');
    }

    if (fileEntries.some((e) => e.entryName === 'template.json' || e.entryName.endsWith('/template.json'))) {
      return importTemplateZip(buffer, opts?.projectId);
    }

    let prefix = '';
    const firstSlash = fileEntries[0].entryName.indexOf('/');
    if (firstSlash > 0) {
      const candidate = fileEntries[0].entryName.slice(0, firstSlash + 1);
      if (fileEntries.every((e) => e.entryName.startsWith(candidate))) {
        prefix = candidate;
      }
    }

    const htmlEntry = fileEntries.find((e) => /\.html?$/i.test(e.entryName));
    const cssEntry = fileEntries.find((e) => /\.css$/i.test(e.entryName));
    if (!htmlEntry && !cssEntry) {
      throw new Error('Design ZIP must contain an .html or .css file (or template.json)');
    }

    const saved = await saveTemplate({
      ...(existing ?? {}),
      id: existing?.id,
      name: opts?.name?.trim() || existing?.name || baseName,
      renderMode: 'html',
      customHtml: {
        html: htmlEntry ? htmlEntry.getData().toString('utf-8') : existing?.customHtml?.html,
        css: cssEntry ? cssEntry.getData().toString('utf-8') : existing?.customHtml?.css,
      },
      projectId: opts?.projectId,
    });

    const targetDir = opts?.projectId
      ? path.join(getProjectDir(opts.projectId), 'templates', saved.id)
      : path.join(getGlobalTemplatesDir(), saved.id);

    for (const entry of fileEntries) {
      const rel = entry.entryName.slice(prefix.length);
      if (!rel || entry === htmlEntry || entry === cssEntry) continue;
      const normalized = path.posix.normalize(rel);
      if (normalized.startsWith('..') || path.isAbsolute(normalized)) {
        throw new Error(`Unsafe path inside design ZIP: ${rel}`);
      }
      const dest = path.resolve(targetDir, normalized);
      if (!dest.startsWith(path.resolve(targetDir) + path.sep)) {
        throw new Error(`Path traversal rejected: ${rel}`);
      }
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, entry.getData());
    }

    return (await loadTemplate(saved.id, opts?.projectId)).detail;
  }

  if (ext === '.css') {
    const cssText = buffer.toString('utf-8');
    return saveTemplate({
      ...(existing ?? {}),
      id: existing?.id,
      name: opts?.name?.trim() || existing?.name || `${baseName} (CSS Theme)`,
      renderMode: 'html',
      customHtml: {
        ...(existing?.customHtml ?? {}),
        css: cssText,
      },
      projectId: opts?.projectId,
    });
  }

  if (ext === '.html' || ext === '.htm') {
    const htmlText = buffer.toString('utf-8');
    return saveTemplate({
      ...(existing ?? {}),
      id: existing?.id,
      name: opts?.name?.trim() || existing?.name || `${baseName} (HTML Theme)`,
      renderMode: 'html',
      customHtml: {
        ...(existing?.customHtml ?? {}),
        html: htmlText,
      },
      projectId: opts?.projectId,
    });
  }

  throw new Error('Unsupported design file format. Upload a .html, .css, or .zip design package.');
}
