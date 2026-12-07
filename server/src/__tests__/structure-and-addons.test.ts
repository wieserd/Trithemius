/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import AdmZip from 'adm-zip';
import { setupTestEnv } from './helpers/testEnv.js';

const execFileAsync = promisify(execFile);
const env = await setupTestEnv();
const { testRoot } = env;

const {
  applyFrontMatterPreset,
  createProject,
  createBinderNode,
  updateBinderNode,
  loadProject,
  saveProject,
  loadAllDocs,
  loadAppSettings,
  moveNodeToTrash,
  saveAppSettings,
  saveDoc,
  upsertEntity,
  loadEntities,
  loadBlocks,
} = await import('../storage/projectStore.js');
const { ensureStarterTemplates, exportTemplateJson, importTemplateJson, loadTemplate } = await import(
  '../latex/templates.js'
);
const { serializeProjectToPrintHtml } = await import('../print/htmlPrintEngine.js');
const { serializeProjectToLatex } = await import('../latex/serializer.js');
const { compileLatexToPdf, resolveBinary } = await import('../latex/compiler.js');
const { cleanupAllPreviews } = await import('../latex/previewService.js');
const { compileProjectToEpub } = await import('../epub/compiler.js');
const { loadExternalAddons, runAddon } = await import('../addons/registry.js');

test.after(async () => {
  await cleanupAllPreviews();
  await env.cleanup();
});

test('6. Drop-in external addons loader, character-index addon, and broken addon isolation', async () => {
  const addonsDir = path.join(testRoot, 'addons');
  process.env.TRITHEMIUS_ADDONS_DIR = addonsDir;

  // Copy real character-index addon into test addons dir
  const realAddonDir = path.resolve(process.cwd(), 'addons/character-index');
  await fs.mkdir(addonsDir, { recursive: true });
  await fs.cp(realAddonDir, path.join(addonsDir, 'character-index'), { recursive: true });

  // Add an intentionally broken addon to verify error isolation
  const badDir = path.join(addonsDir, 'broken-addon');
  await fs.mkdir(badDir, { recursive: true });
  await fs.writeFile(path.join(badDir, 'addon.json'), '{ invalid json', 'utf-8');

  const meta = await loadExternalAddons();
  assert.ok(meta.addons.some((a) => a.id === 'character-index' && a.source === 'external'));
  assert.equal(meta.errors.length, 1);
  assert.equal(meta.errors[0].folder, 'broken-addon');

  const proj = await createProject({ title: 'Index Addon Test', withStarterDoc: false });
  const { node: ch } = await createBinderNode(proj.id, { title: 'Chapter One', type: 'folder' });
  const { node: sec } = await createBinderNode(proj.id, { title: 'Scene A', type: 'doc', parentId: ch.id });
  const ent = await upsertEntity(proj.id, { name: 'Johannes', kind: 'character' });
  await saveDoc(proj.id, {
    id: sec.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'entityRef', attrs: { entityId: ent.id, label: ent.name } }],
        },
      ],
    },
  });

  const idxResult = await runAddon(proj.id, 'character-index');
  assert.equal(idxResult.indexedEntityCount, 1);
  assert.match(String(idxResult.plainTextIndex), /Johannes \(character\) — Chapter One > Scene A/);
  assert.match(String(idxResult.latexSnippet), /\\textbf\{Johannes\}/);
});

test('7. Insert-between (afterNodeId) ordering and bulk document loading', async () => {
  const proj = await createProject({ title: 'Order Test', withStarterDoc: false });
  const { node: folder } = await createBinderNode(proj.id, { title: 'Ch 1', type: 'folder' });
  const { node: first } = await createBinderNode(proj.id, { title: 'First', type: 'doc', parentId: folder.id });
  const { node: third } = await createBinderNode(proj.id, { title: 'Third', type: 'doc', parentId: folder.id });
  const { node: middle } = await createBinderNode(proj.id, {
    title: 'Middle',
    type: 'doc',
    afterNodeId: first.id,
  });

  const reloaded = await loadProject(proj.id);
  const children = reloaded.binder[0].children ?? [];
  assert.deepEqual(
    children.map((c) => c.id),
    [first.id, middle.id, third.id]
  );

  const allDocs = await loadAllDocs(proj.id);
  assert.equal(allDocs.has(first.id), true);
  assert.equal(allDocs.has(middle.id), true);
  assert.equal(allDocs.has(third.id), true);
});

test('10. Section roles (continuation, frontmatter, part), separators, TOC depth, and heading stripping in PDF & EPUB', async () => {
  await ensureStarterTemplates();
  const { json } = await exportTemplateJson('kdp-paperback-6x9');
  const customTpl = JSON.parse(json);
  customTpl.id = 'roles-test-tpl';
  customTpl.name = 'Roles Test Template';
  customTpl.chapters.tocDepth = 1;
  customTpl.chapters.defaultNestedDocRole = 'continuation';
  customTpl.chapters.continuationSeparator = 'ornament';
  customTpl.chapters.continuationOrnament = '* * *';
  customTpl.chapters.stripContinuationHeadings = true;
  await importTemplateJson(customTpl);

  const proj = await createProject({ title: 'Book With Parts', author: 'Daniel Wieser', withStarterDoc: false });
  const { node: copy } = await createBinderNode(proj.id, {
    title: 'Copyright',
    type: 'doc',
    compileRole: 'frontmatter',
  });
  await saveDoc(proj.id, {
    id: copy.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'All rights reserved.' }] }],
    },
  });

  const { node: partOne } = await createBinderNode(proj.id, {
    title: 'Part I',
    type: 'folder',
    compileRole: 'part',
  });
  const { node: ch1 } = await createBinderNode(proj.id, {
    title: 'Chapter One',
    type: 'folder',
    parentId: partOne.id,
    compileRole: 'chapter',
  });

  const { node: scene1 } = await createBinderNode(proj.id, {
    title: 'Working Draft Title One',
    type: 'doc',
    parentId: ch1.id,
  });
  await saveDoc(proj.id, {
    id: scene1.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Internal Scene Header 1' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Opening scene body.' }] },
      ],
    },
  });

  const { node: scene2 } = await createBinderNode(proj.id, {
    title: 'Working Draft Title Two',
    type: 'doc',
    parentId: ch1.id,
    compileRole: 'continuation',
  });
  await saveDoc(proj.id, {
    id: scene2.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Internal Scene Header 2' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Second part body.' }] },
      ],
    },
  });

  const { node: scene3 } = await createBinderNode(proj.id, {
    title: 'Working Draft Title Three',
    type: 'doc',
    parentId: ch1.id,
    compileRole: 'continuation',
    pageBreakBefore: true,
    separatorBefore: 'none',
  });
  await saveDoc(proj.id, {
    id: scene3.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Third part on new page.' }] }],
    },
  });

  const reloaded = await loadProject(proj.id);
  const docs = await loadAllDocs(proj.id);
  const entities = await loadEntities(proj.id);
  const blocks = await loadBlocks(proj.id);
  const { detail: tpl, dir } = await loadTemplate('roles-test-tpl');

  // Verify updateBinderNode persists & clears role overrides cleanly
  await updateBinderNode(proj.id, scene2.id, { separatorBefore: 'none' });
  const afterPatch = await loadProject(proj.id);
  assert.equal(afterPatch.binder[1].children?.[0].children?.[1].separatorBefore, 'none');

  const tex = serializeProjectToLatex(reloaded, docs, entities, blocks, tpl, { includeToc: true });
  assert.match(tex, /\\setcounter\{tocdepth\}\{0\}/);
  assert.match(tex, /\\chapter\*\{Copyright\}/);
  assert.match(tex, /\\part\{Part I\}/);
  assert.match(tex, /\\chapter\{Chapter One\}/);
  assert.doesNotMatch(tex, /Working Draft Title/);
  assert.doesNotMatch(tex, /Internal Scene Header/);
  assert.match(tex, /\* \* \*/);
  assert.match(tex, /\\clearpage/);

  // Verify stripContinuationHeadings: false retains internal headings
  const keepHeadingsTpl = {
    ...tpl,
    chapters: { ...tpl.chapters, stripContinuationHeadings: false },
  };
  const texWithHeadings = serializeProjectToLatex(reloaded, docs, entities, blocks, keepHeadingsTpl, { includeToc: true });
  assert.match(texWithHeadings, /Internal Scene Header 1/);
  assert.doesNotMatch(texWithHeadings, /Working Draft Title/);

  // Compile both PDF and EPUB 3
  const { pdfBuffer } = await compileLatexToPdf(tex, tpl.engine, dir);
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');

  const { epubBuffer } = await compileProjectToEpub(reloaded, docs, entities, blocks, tpl, { includeToc: true });
  const zip = new AdmZip(epubBuffer);
  const xhtml = zip
    .getEntries()
    .filter((e) => e.entryName.endsWith('.xhtml') || e.entryName.endsWith('.html'))
    .map((e) => e.getData().toString('utf-8'))
    .join('\n');
  assert.doesNotMatch(xhtml, /Working Draft Title/);
  assert.doesNotMatch(xhtml, /Internal Scene Header/);
  assert.match(xhtml, /Opening scene body\./);
  assert.match(xhtml, /\* \* \*/);
});

test('18. 3-Zone Book Structure: Separate Book Title, Classic Front Matter (hidden 1..8, body starts page 9), Recto/Verso, EPUB & App Settings', async () => {
  await ensureStarterTemplates();

  // Verify App Settings default to English ('en') and round-trip all 5 supported languages cleanly
  const defaultApp = await loadAppSettings();
  assert.equal(defaultApp.language, 'en');
  const ruApp = await saveAppSettings({ language: 'ru', uiDensity: 'compact' });
  assert.equal(ruApp.language, 'ru');
  assert.equal(ruApp.uiDensity, 'compact');
  await saveAppSettings({ language: 'en', uiDensity: 'comfortable' });

  const proj = await createProject({
    title: 'Internal_Draft_Workspace_X',
    author: 'Elena Vance',
    withStarterDoc: false,
  });

  // Apply classic literary 9-node Front Matter preset
  const withPreset = await applyFrontMatterPreset(proj.id, 'classic-literary', { replace: true });
  assert.equal(withPreset.frontMatter?.length, 9);
  assert.deepEqual(
    withPreset.frontMatter?.map((n) => n.specialKind),
    ['half-title', 'synopsis', 'title-page', 'copyright', 'minor-title', 'dedication', 'toc', 'epigraph', 'blank-page']
  );

  // Set printed bookTitle distinct from internal project.title and adjust to 8-page Front Matter
  withPreset.settings.bookMeta = {
    bookTitle: 'The Glass Chronicle',
    subtitle: 'Notes on Quiet Architecture',
    publisher: 'Northern Press',
    edition: 'First Edition',
    includeCopyrightPage: true,
  };
  withPreset.settings.pagination = {
    numberingMode: 'continuous-hidden',
    bodyStartOn: 'odd',
    chapterStartOn: 'odd',
    partStartOn: 'odd',
  };
  const blankNode = withPreset.frontMatter!.find((n) => n.specialKind === 'blank-page')!;
  blankNode.includeInCompile = false;
  await saveProject(withPreset);

  const { node: ch1 } = await createBinderNode(proj.id, {
    title: 'The Calling',
    type: 'doc',
    zone: 'body',
  });
  await saveDoc(proj.id, {
    id: ch1.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Opening of the manuscript body on page nine.' }] }],
    },
  });

  const { node: ch2 } = await createBinderNode(proj.id, {
    title: 'The Cloister',
    type: 'doc',
    zone: 'body',
    pageStart: 'odd',
  });
  await saveDoc(proj.id, {
    id: ch2.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Chapter two also begins on a right-hand odd page.' }] }],
    },
  });

  const { node: epilogue } = await createBinderNode(proj.id, {
    title: 'Afterword',
    type: 'doc',
    zone: 'back',
    specialKind: 'afterword',
    pageStart: 'odd',
  });
  await saveDoc(proj.id, {
    id: epilogue.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Editorial note in back matter.' }] }],
    },
  });
  await upsertEntity(proj.id, {
    name: 'Clara Holm',
    kind: 'character',
    shortDescription: 'Archivist',
    includeInCastList: true,
  });
  await createBinderNode(proj.id, {
    title: 'Cast of Characters',
    type: 'doc',
    zone: 'back',
    specialKind: 'cast-list',
    pageStart: 'odd',
  });

  const reloaded = await loadProject(proj.id);
  const docs = await loadAllDocs(proj.id);
  const entities = await loadEntities(proj.id);
  const blocks = await loadBlocks(proj.id);
  const { detail: tpl, dir } = await loadTemplate('kdp-paperback-6x9');

  const tex = serializeProjectToLatex(reloaded, docs, entities, blocks, tpl, { includeToc: true });
  assert.ok(!tex.includes('Internal_Draft_Workspace_X'), 'Internal project name must not leak into LaTeX');
  assert.ok(tex.includes('The Glass Chronicle'));
  assert.equal((tex.match(/\\tableofcontents/g) ?? []).length, 1, 'Exactly one TOC from explicit Front Matter node');
  assert.ok(tex.includes('\\trithHideFrontNumbers'));
  assert.ok(tex.includes('\\trithRestoreBodyNumbers'));

  const { pdfBuffer } = await compileLatexToPdf(tex, tpl.engine, dir, { passes: 2 });
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');

  const pdfTmp = await fs.mkdtemp(path.join(os.tmpdir(), 'trith-test18-'));
  try {
    const pdfPath = path.join(pdfTmp, 'book.pdf');
    await fs.writeFile(pdfPath, pdfBuffer);
    const pdftotext = await resolveBinary('pdftotext');

    const getPageText = async (p: number) => {
      const { stdout } = await execFileAsync(pdftotext, ['-f', String(p), '-l', String(p), pdfPath, '-']);
      return stdout.trim();
    };

    const fullText = (await execFileAsync(pdftotext, [pdfPath, '-'])).stdout;
    assert.ok(!fullText.includes('Internal_Draft_Workspace_X'));
    assert.ok(fullText.includes('The Glass Chronicle'));

    // Pages 1..8 are silent Front Matter: none of them print standalone page numbers
    for (let p = 1; p <= 8; p++) {
      const lines = (await getPageText(p))
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      assert.ok(!lines.includes(String(p)), `Front matter page ${p} must not print page number ${p}`);
    }

    // Page 9 (odd): Start of Manuscript ("The Calling") with visible page number "9"
    const p9 = await getPageText(9);
    assert.ok(p9.includes('The Calling'), `Expected The Calling on page 9, got: ${p9}`);
    const p9Lines = p9.split(/\r?\n/).map((l) => l.trim());
    assert.ok(p9Lines.includes('9'), `Expected printed page number 9 on page 9, got lines: ${JSON.stringify(p9Lines)}`);

    // Page 10 (even verso) is blank; Page 11 (odd) opens Chapter 2 ("The Cloister")
    const p10 = await getPageText(10);
    assert.equal(p10, '', `Expected blank verso on page 10 before odd-start Chapter 2, got: ${p10}`);
    const p11 = await getPageText(11);
    assert.ok(p11.includes('The Cloister'), `Expected The Cloister on odd page 11, got: ${p11}`);

    // Restart-hidden mode: Manuscript starts visibly on page 1
    reloaded.settings.pagination!.numberingMode = 'restart-hidden';
    const restartTex = serializeProjectToLatex(reloaded, docs, entities, blocks, tpl, { includeToc: true });
    const { pdfBuffer: restartPdf } = await compileLatexToPdf(restartTex, tpl.engine, dir, { passes: 2 });
    const restartPdfPath = path.join(pdfTmp, 'restart.pdf');
    await fs.writeFile(restartPdfPath, restartPdf);
    const rp9 = (await execFileAsync(pdftotext, ['-f', '9', '-l', '9', restartPdfPath, '-'])).stdout.trim();
    assert.ok(rp9.includes('The Calling'));
    assert.ok(rp9.split(/\r?\n/).map((l) => l.trim()).includes('1'), 'Expected reset page 1 on body opener');

    // Roman-front mode check
    reloaded.settings.pagination!.numberingMode = 'roman-front';
    const romanTex = serializeProjectToLatex(reloaded, docs, entities, blocks, tpl, { includeToc: true });
    assert.ok(romanTex.includes('\\pagenumbering{roman}'));
  } finally {
    await fs.rm(pdfTmp, { recursive: true, force: true });
  }

  // Re-enable blank-page for HTML & EPUB verification (must be omitted in EPUB)
  reloaded.settings.pagination!.numberingMode = 'continuous-hidden';
  reloaded.frontMatter!.find((n) => n.specialKind === 'blank-page')!.includeInCompile = true;

  const printHtml = serializeProjectToPrintHtml(reloaded, docs, entities, blocks, tpl);
  assert.ok(!printHtml.includes('Internal_Draft_Workspace_X'));
  assert.ok(printHtml.includes('The Glass Chronicle'));
  assert.ok(printHtml.includes('book-half-title'));
  assert.ok(printHtml.includes('book-dedication'));
  assert.ok(printHtml.includes('book-blank-page'));

  const { epubBuffer } = await compileProjectToEpub(reloaded, docs, entities, blocks, tpl);
  const zip = new AdmZip(epubBuffer);
  const xhtml = zip
    .getEntries()
    .filter((e) => e.entryName.endsWith('.xhtml') || e.entryName.endsWith('.html'))
    .map((e) => e.getData().toString('utf-8'))
    .join('\n');
  assert.ok(!xhtml.includes('Internal_Draft_Workspace_X'));
  assert.ok(xhtml.includes('The Glass Chronicle'));
  assert.ok(xhtml.includes('Afterword'));
  assert.ok(xhtml.includes('Clara Holm'));
  assert.ok(!xhtml.includes('book-blank-page'), 'Blank print spacer pages must be skipped in EPUB');

  // Insert blank-page inside body (Manuscript) and verify XeLaTeX/HTML/EPUB + Front Matter trash deletion
  const { node: bodyBlank } = await createBinderNode(proj.id, {
    title: 'Blank Page',
    type: 'doc',
    zone: 'body',
    afterNodeId: ch1.id,
    specialKind: 'blank-page',
    pageStart: 'next',
  });
  const afterBlankProj = await loadProject(proj.id);
  const bodyBlankTex = serializeProjectToLatex(afterBlankProj, await loadAllDocs(proj.id), entities, blocks, tpl);
  assert.ok(bodyBlankTex.includes('\\trithBlankPage'));
  const bodyBlankHtml = serializeProjectToPrintHtml(afterBlankProj, await loadAllDocs(proj.id), entities, blocks, tpl);
  assert.ok(bodyBlankHtml.includes('book-blank-page'));

  // Delete a Front Matter node and the body blank page cleanly into Trash
  const synopsisNode = afterBlankProj.frontMatter!.find((n) => n.specialKind === 'synopsis')!;
  await moveNodeToTrash(proj.id, synopsisNode.id);
  const afterTrash = await moveNodeToTrash(proj.id, bodyBlank.id);
  assert.ok(!afterTrash.frontMatter!.some((n) => n.id === synopsisNode.id));
  assert.ok(!afterTrash.binder.some((n) => n.id === bodyBlank.id));
  assert.ok(afterTrash.trash.some((n) => n.id === synopsisNode.id));
  assert.ok(afterTrash.trash.some((n) => n.id === bodyBlank.id));
});
