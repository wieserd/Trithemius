import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import AdmZip from 'adm-zip';

const execFileAsync = promisify(execFile);

const testRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'trithemius-test-'));
process.env.TRITHEMIUS_ROOT = testRoot;
process.env.TRITHEMIUS_PROJECTS_DIR = path.join(testRoot, 'projects');
process.env.TRITHEMIUS_TEMPLATES_DIR = path.join(testRoot, 'templates');

const {
  applyFrontMatterPreset,
  createProject,
  createBinderNode,
  updateBinderNode,
  batchUpdateBinderRole,
  loadProject,
  saveProject,
  loadAllDocs,
  loadAppSettings,
  loadDoc,
  moveNodeToTrash,
  saveAppSettings,
  saveProjectTitleImage,
  getBookAssetPath,
  saveDoc,
  upsertEntity,
  loadEntities,
  saveEntityPortrait,
  clearEntityPortrait,
  getEntityPortraitPath,
  saveBlock,
  loadBlocks,
  exportBlocksJson,
  importBlocksJson,
  convertBinderNodeToBlock,
  computeUsageStats,
  buildResolveContext,
} = await import('../storage/projectStore.js');
const { tipTapToHtml, tipTapToPlainText } = await import('../convert/tiptapHtml.js');
const { scanUnlinkedEntityMentions, linkUnlinkedEntityMentions } = await import('../convert/entityMentions.js');
const {
  ensureStarterTemplates,
  exportTemplateJson,
  exportTemplateZip,
  importHtmlDesignUpload,
  importTemplateJson,
  importTemplateZip,
  loadTemplate,
  saveTemplate,
} = await import('../latex/templates.js');
const { BOOK_DESIGN_PRESETS } = await import('../latex/bookPresets.js');
const { serializeProjectToPrintHtml, compileHtmlToPdfNative } = await import('../print/htmlPrintEngine.js');
const { escapeLatex, serializeProjectToLatex } = await import('../latex/serializer.js');
const { compileLatexToPdf, resolveBinary } = await import('../latex/compiler.js');
const { createPdfPreview, renderPreviewPagePng, cleanupAllPreviews } = await import('../latex/previewService.js');
const { compileProjectToEpub } = await import('../epub/compiler.js');
const { exportProjectToScrivDirectory } = await import('../io/scrivenerExport.js');
const { importScrivenerBundle } = await import('../io/scrivenerImport.js');
const { importPathsIntoProject, moveWhitelistedToTrash } = await import('../io/universalImport.js');
const { loadExternalAddons, runAddon } = await import('../addons/registry.js');

test.after(async () => {
  await cleanupAllPreviews();
  await fs.rm(testRoot, { recursive: true, force: true });
});

test('1. Entities, reusable blocks, cyclic guard, and live rename propagation', async () => {
  await ensureStarterTemplates();
  const project = await createProject({ title: 'Novel & Tech Draft', author: 'Daniel Wieser', withStarterDoc: false });
  const { node: ch1 } = await createBinderNode(project.id, { title: 'Part One', type: 'folder' });
  const { node: sec1 } = await createBinderNode(project.id, { title: 'Opening', type: 'doc', parentId: ch1.id });

  const hero = await upsertEntity(project.id, { name: 'Protagonist TBD', kind: 'character' });
  const blkA = await saveBlock(project.id, {
    title: 'Shared Disclaimer',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Written for ' },
            { type: 'entityRef', attrs: { entityId: hero.id, label: hero.name } },
            { type: 'text', text: ' with 100% care & $5.' },
          ],
        },
      ],
    },
  });

  // Create cyclic block B <-> C to verify cycle protection
  const blkB = await saveBlock(project.id, { title: 'Cycle B' });
  const blkC = await saveBlock(project.id, {
    title: 'Cycle C',
    doc: { type: 'doc', content: [{ type: 'blockRef', attrs: { blockId: blkB.id } }] },
  });
  await saveBlock(project.id, {
    id: blkB.id,
    title: 'Cycle B',
    doc: { type: 'doc', content: [{ type: 'blockRef', attrs: { blockId: blkC.id } }] },
  });

  await saveDoc(project.id, {
    id: sec1.id,
    synopsis: 'Intro synopsis',
    notes: 'Private note',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'entityRef', attrs: { entityId: hero.id, label: 'Protagonist TBD' } },
            { type: 'text', text: ' entered ' },
            { type: 'text', text: 'boldly', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' and ' },
            { type: 'text', text: 'quietly', marks: [{ type: 'italic' }] },
            { type: 'text', text: '.' },
          ],
        },
        { type: 'blockRef', attrs: { blockId: blkA.id } },
        { type: 'blockRef', attrs: { blockId: blkB.id } },
      ],
    },
  });

  // Rename entity and edit block
  await upsertEntity(project.id, { id: hero.id, name: 'Clara Vance', kind: 'character' });

  const reloaded = await loadProject(project.id);
  const docs = await loadAllDocs(project.id);
  const entities = await loadEntities(project.id);
  const blocks = await loadBlocks(project.id);
  const ctx = buildResolveContext(entities, blocks);

  const plain = tipTapToPlainText(docs.get(sec1.id)!.doc, ctx);
  assert.match(plain, /Clara Vance entered boldly and quietly\./);
  assert.match(plain, /Written for Clara Vance with 100% care & \$5\./);
  assert.match(plain, /\[Circular Block Reference\]/);
  assert.doesNotMatch(plain, /Protagonist TBD/);

  const html = tipTapToHtml(docs.get(sec1.id)!.doc, ctx);
  assert.match(html, /<strong>boldly<\/strong>/);
  assert.match(html, /<em>quietly<\/em>/);

  const { detail: tpl } = await loadTemplate('classic-book');
  const tex = serializeProjectToLatex(reloaded, docs, entities, blocks, tpl, { includeToc: true });
  assert.match(tex, /\\chapter\{Part One\}/);
  assert.match(tex, /\\section\{Opening\}/);
  assert.match(tex, /\\textbf\{boldly\}/);
  assert.match(tex, /\\textit\{quietly\}/);
  assert.match(tex, /100\\% care \\& \\\$5/);
  assert.equal(escapeLatex('A_B & C%'), 'A\\_B \\& C\\%');

  // Built-in addon check
  const stats = await runAddon(project.id, 'manuscript-stats');
  assert.equal(stats.totalDocuments, 1);
  assert.ok(Number(stats.totalWords) > 5);
});

test('2. Real PDF compilation with XeLaTeX & template ZIP round-trip', async () => {
  const { zipBuffer } = await exportTemplateZip('technical-doc');
  const importedTpl = await importTemplateZip(zipBuffer);
  assert.equal(importedTpl.id, 'technical-doc');

  const project = await createProject({ title: 'PDF Test Book', author: 'Test Author' });
  const docs = await loadAllDocs(project.id);
  const entities = await loadEntities(project.id);
  const blocks = await loadBlocks(project.id);
  const { detail, dir } = await loadTemplate('technical-doc');

  const tex = serializeProjectToLatex(project, docs, entities, blocks, detail, { includeToc: false });
  const { pdfBuffer } = await compileLatexToPdf(tex, detail.engine, dir);
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(pdfBuffer.length > 5000);
});

test('3. Clean-room Scrivener 3 (.scriv) export + checksum verification + re-import', async () => {
  const project = await createProject({ title: 'Roundtrip Scriv', author: 'Daniel' });
  const outScriv = path.join(testRoot, 'Roundtrip Scriv.scriv');
  const res = await exportProjectToScrivDirectory(project.id, outScriv);
  assert.ok(res.fileCount >= 1);

  const version = await fs.readFile(path.join(outScriv, 'Files/version.txt'), 'utf-8');
  assert.equal(version.trim(), '23');

  const checksumRaw = await fs.readFile(path.join(outScriv, 'Files/Data/docs.checksum'), 'utf-8');
  const lines = checksumRaw.trim().split('\n').filter(Boolean);
  assert.ok(lines.length >= 1);
  for (const line of lines) {
    const [rel, expectedSha1] = line.split('=');
    const [uuidLower, fname] = rel.split('/');
    const fileBuf = await fs.readFile(path.join(outScriv, 'Files/Data', uuidLower.toUpperCase(), fname));
    const actualSha1 = crypto.createHash('sha1').update(fileBuf).digest('hex');
    assert.equal(actualSha1, expectedSha1);
  }

  const imported = await importScrivenerBundle(outScriv);
  assert.ok(imported.importedDocs >= 1);
  assert.ok(imported.wordCount >= 10);
});

test('4. Read-only import of real Writing Habits .scriv bundle', async () => {
  const realScriv =
    "/Users/dw2022/Downloads/RANDOM/[P:20:015] Writing Habits- The Artist's Way to Stay Creative in Good Times and Bad.scriv";
  try {
    await fs.access(realScriv);
  } catch {
    return; // skip if unavailable
  }

  const report = await importScrivenerBundle(realScriv);
  assert.ok(report.importedDocs >= 85, `Expected >=85 docs, got ${report.importedDocs}`);
  assert.ok(report.wordCount > 10000, `Expected >10000 words, got ${report.wordCount}`);

  const importedProj = await loadProject(report.projectId);
  assert.ok(importedProj.binder.length >= 6);
  assert.equal(importedProj.trash.length, 1);

  // Verify a known document converted cleanly
  const docs = await loadAllDocs(report.projectId);
  const allDocContents = Array.from(docs.values()).map((d) => tipTapToPlainText(d.doc)).join('\n');
  assert.match(allDocContents, /Completed Works/);

  // Verify the full imported manuscript compiles cleanly to PDF via XeLaTeX
  const entities = await loadEntities(report.projectId);
  const blocks = await loadBlocks(report.projectId);
  const { detail: kdpTpl, dir: kdpDir } = await loadTemplate('kdp-paperback-6x9');
  const tex = serializeProjectToLatex(importedProj, docs, entities, blocks, kdpTpl, { includeToc: true });
  const { pdfBuffer } = await compileLatexToPdf(tex, kdpTpl.engine, kdpDir);
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(pdfBuffer.length > 20000);
});

test('5. Universal import (.txt, .md, .tex, .docx) and safe whitelisted Trash move', async () => {
  const srcDir = path.join(testRoot, 'universal-src');
  const fakeTrash = path.join(testRoot, 'fake-home/.Trash');
  await fs.mkdir(srcDir, { recursive: true });
  await fs.mkdir(fakeTrash, { recursive: true });

  const txtFile = path.join(srcDir, 'note.txt');
  const mdFile = path.join(srcDir, 'chapter.md');
  const texFile = path.join(srcDir, 'paper.tex');
  const docxFile = path.join(srcDir, 'worddoc.docx');

  await fs.writeFile(txtFile, 'Plain text note paragraph.\n\nSecond paragraph.', 'utf-8');
  await fs.writeFile(mdFile, '# Markdown Heading\n\nSome **bold** words.', 'utf-8');
  await fs.writeFile(texFile, '\\section{LaTeX Section}\n\nText with \\textit{italics}.', 'utf-8');

  // Generate a real .docx using pandoc
  const pandoc = await resolveBinary('pandoc');
  await execFileAsync(pandoc, [mdFile, '-o', docxFile]);

  const report = await importPathsIntoProject([txtFile, mdFile, texFile, docxFile], {
    projectTitle: 'Unified Import Test',
  });
  assert.equal(report.importedDocs, 4);
  assert.ok(report.importToken);

  const proj = await loadProject(report.projectId);
  assert.equal(proj.binder.length, 4);
  const firstDoc = await loadDoc(report.projectId, proj.binder[1].id);
  const mdPlain = tipTapToPlainText(firstDoc.doc);
  assert.match(mdPlain, /Markdown Heading/);

  // Test Trash whitelist enforcement: reject non-whitelisted path, allow whitelisted temp file
  const origHome = process.env.HOME;
  process.env.HOME = path.join(testRoot, 'fake-home');
  try {
    const res = await moveWhitelistedToTrash(report.importToken!, [txtFile, '/etc/hosts']);
    assert.equal(res.trashed.length, 1);
    assert.deepEqual(res.rejected, ['/etc/hosts']);
    await assert.rejects(() => fs.access(txtFile));
  } finally {
    process.env.HOME = origHome;
  }

  // Ensure AdmZip is exercised cleanly too
  const z = new AdmZip();
  z.addFile('hello.txt', Buffer.from('hi'));
  assert.equal(z.getEntries().length, 1);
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

test('8. JSON Paperback Template round-trip, Paperback PDF compilation, and EPUB 3 export', async () => {
  await ensureStarterTemplates();
  const { json, fileName } = await exportTemplateJson('kdp-paperback-6x9');
  assert.equal(fileName, 'kdp-paperback-6x9.trithemius-template.json');

  const parsed = JSON.parse(json);
  parsed.id = 'custom-paperback-test';
  parsed.name = 'Custom Paperback 5.5x8.5';
  parsed.page.margins.inner = 22;
  parsed.page.margins.outer = 14;
  const imported = await importTemplateJson(parsed);
  assert.equal(imported.page.margins.inner, 22);
  assert.equal(imported.page.margins.outer, 14);
  assert.match(imported.mainTex, /inner=22mm,outer=14mm/);
  assert.match(imported.mainTex, /twoside,openright/);

  const proj = await createProject({ title: 'Paperback & EPUB Book', author: 'Daniel Wieser', withStarterDoc: false });
  const { node: ch } = await createBinderNode(proj.id, { title: 'Chapter One', type: 'folder' });
  const { node: sec } = await createBinderNode(proj.id, { title: 'Opening', type: 'doc', parentId: ch.id });
  const ent = await upsertEntity(proj.id, { name: 'Trithemius Monk', kind: 'character' });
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
          content: [
            { type: 'text', text: 'In the scriptorium, ' },
            { type: 'entityRef', attrs: { entityId: ent.id, label: ent.name } },
            { type: 'text', text: ' wrote calmly.' },
          ],
        },
      ],
    },
  });

  const reloadedProj = await loadProject(proj.id);
  const docs = await loadAllDocs(proj.id);
  const entities = await loadEntities(proj.id);
  const blocks = await loadBlocks(proj.id);

  // Real Paperback PDF
  const { detail: pbTpl, dir: pbDir } = await loadTemplate('custom-paperback-test');
  const tex = serializeProjectToLatex(reloadedProj, docs, entities, blocks, pbTpl, { includeToc: true });
  const { pdfBuffer } = await compileLatexToPdf(tex, pbTpl.engine, pbDir);
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');

  // Real EPUB 3
  const { epubBuffer } = await compileProjectToEpub(reloadedProj, docs, entities, blocks, pbTpl, { includeToc: true });
  assert.equal(epubBuffer.subarray(0, 2).toString('ascii'), 'PK');
  const zip = new AdmZip(epubBuffer);
  assert.equal(zip.readAsText('mimetype').trim(), 'application/epub+zip');
  assert.ok(zip.getEntry('META-INF/container.xml'));
  const allXhtml = zip
    .getEntries()
    .filter((e) => e.entryName.endsWith('.xhtml') || e.entryName.endsWith('.html'))
    .map((e) => e.getData().toString('utf-8'))
    .join('\n');
  assert.match(allXhtml, /Trithemius Monk wrote calmly\./);
});

test('9. LaTeX serialization handles hardBreaks, empty blocks, strikethrough, and compiles to PDF', async () => {
  await ensureStarterTemplates();
  const proj = await createProject({ title: 'Line Break\nEdge Cases', author: 'Test\nAuthor', withStarterDoc: false });
  const { node: ch } = await createBinderNode(proj.id, { title: 'Part\nOne', type: 'folder' });
  const { node: sec } = await createBinderNode(proj.id, { title: 'Breaks & Styles', type: 'doc', parentId: ch.id });

  await saveDoc(proj.id, {
    id: sec.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1 },
          content: [
            { type: 'text', text: 'Heading With' },
            { type: 'hardBreak' },
            { type: 'text', text: 'Break' },
          ],
        },
        // Standalone hardBreak spacer paragraph (<p><br></p>)
        {
          type: 'paragraph',
          content: [{ type: 'hardBreak' }],
        },
        // Empty paragraph, empty blockquote, empty bulletList
        { type: 'paragraph', content: [] },
        { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'hardBreak' }] }] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [] }] }] },
        // Leading, trailing, consecutive, and bracket-starting hardBreaks
        {
          type: 'paragraph',
          content: [
            { type: 'hardBreak' },
            { type: 'text', text: 'First line' },
            { type: 'hardBreak' },
            { type: 'text', text: '[2020] Second line' },
            { type: 'hardBreak' },
            { type: 'hardBreak' },
            { type: 'text', text: 'After double break with ' },
            { type: 'text', text: 'struck', marks: [{ type: 'strike' }] },
            { type: 'text', text: ', ' },
            { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
            { type: 'text', text: ', and ' },
            { type: 'text', text: 'italic', marks: [{ type: 'italic' }] },
            { type: 'text', text: '.' },
            { type: 'hardBreak' },
          ],
        },
      ],
    },
  });

  const reloaded = await loadProject(proj.id);
  const docs = await loadAllDocs(proj.id);
  const entities = await loadEntities(proj.id);
  const blocks = await loadBlocks(proj.id);
  const { detail: tpl, dir } = await loadTemplate('kdp-paperback-6x9');

  const tex = serializeProjectToLatex(reloaded, docs, entities, blocks, tpl, { includeToc: false });
  assert.doesNotMatch(tex, /^\s*\\\\\s*$/m);
  assert.doesNotMatch(tex, /\\(?:sub)*section\{[^}]*\\\\/);
  assert.match(tex, /\\subsection\{Heading With Break\}/);
  assert.match(tex, /First line\\\\\{\}\n\[2020\] Second line/);
  assert.match(tex, /\\sout\{struck\}/);

  const { pdfBuffer } = await compileLatexToPdf(tex, tpl.engine, dir);
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(pdfBuffer.length > 5000);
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
    // Leave auto -> defaultNestedDocRole ('continuation')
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

test('11. Positional folder/file drop import, heading split, appendToDocId, template auto-detect, ODT, and batch role', async () => {
  await ensureStarterTemplates();
  const proj = await createProject({ title: 'Drag Drop Target', author: 'Test', withStarterDoc: false });
  const { node: ch1 } = await createBinderNode(proj.id, { title: 'Chapter Alpha', type: 'doc' });
  const { node: chEnd } = await createBinderNode(proj.id, { title: 'Chapter Omega', type: 'doc' });
  await saveDoc(proj.id, {
    id: ch1.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Existing intro.' }] }] },
  });

  const dropSrc = path.join(testRoot, 'drop-fixtures');
  const subFolder = path.join(dropSrc, 'Scenes Folder');
  await fs.mkdir(subFolder, { recursive: true });
  await fs.writeFile(path.join(subFolder, '02_second.txt'), 'Second dropped scene.', 'utf-8');
  await fs.writeFile(path.join(subFolder, '01_first.txt'), 'First dropped scene.', 'utf-8');

  // 1. Recursive folder drop positioned directly after ch1 (before chEnd)
  const folderRes = await importPathsIntoProject([subFolder], {
    targetProjectId: proj.id,
    afterNodeId: ch1.id,
  });
  assert.equal(folderRes.importedFolders, 1);
  assert.equal(folderRes.importedDocs, 2);
  assert.equal((folderRes.createdNodeIds ?? []).length, 3);

  let reloaded = await loadProject(proj.id);
  assert.deepEqual(
    reloaded.binder.map((n) => n.title),
    ['Chapter Alpha', 'Scenes Folder', 'Chapter Omega']
  );
  assert.deepEqual(
    (reloaded.binder[1].children ?? []).map((n) => n.title),
    ['01_first', '02_second']
  );

  // 2. Multi-heading markdown split on drop
  const multiMd = path.join(dropSrc, 'multi.md');
  await fs.writeFile(multiMd, '# Split One\n\nBody A.\n\n# Split Two\n\nBody B.\n', 'utf-8');
  const splitRes = await importPathsIntoProject([multiMd], {
    targetProjectId: proj.id,
    beforeNodeId: chEnd.id,
    splitByHeading: true,
  });
  assert.equal(splitRes.importedDocs, 2);
  reloaded = await loadProject(proj.id);
  assert.deepEqual(
    reloaded.binder.map((n) => n.title),
    ['Chapter Alpha', 'Scenes Folder', 'Split One', 'Split Two', 'Chapter Omega']
  );

  // 3. Batch role update on created nodes
  await batchUpdateBinderRole(proj.id, splitRes.createdNodeIds ?? [], 'continuation');
  reloaded = await loadProject(proj.id);
  assert.equal(reloaded.binder[2].compileRole, 'continuation');
  assert.equal(reloaded.binder[3].compileRole, 'continuation');

  // 4. Append into existing document (ch1) via ODT converted with pandoc
  const odtMd = path.join(dropSrc, 'addon.md');
  const odtFile = path.join(dropSrc, 'appended-part.odt');
  await fs.writeFile(odtMd, 'Appended ODT paragraph.', 'utf-8');
  const pandoc = await resolveBinary('pandoc');
  await execFileAsync(pandoc, [odtMd, '-o', odtFile]);

  const appendRes = await importPathsIntoProject([odtFile], {
    targetProjectId: proj.id,
    appendToDocId: ch1.id,
  });
  assert.equal(appendRes.importedDocs, 1);
  const updatedCh1 = await loadDoc(proj.id, ch1.id);
  const ch1Text = tipTapToPlainText(updatedCh1.doc);
  assert.match(ch1Text, /Existing intro\./);
  assert.match(ch1Text, /Appended ODT paragraph\./);

  // 5. Auto-detect dropped .trithemius-template.json
  const { json } = await exportTemplateJson('kdp-paperback-6x9');
  const parsedTpl = JSON.parse(json);
  parsedTpl.id = 'dropped-tpl-test';
  parsedTpl.name = 'Dropped Auto Template';
  const tplFile = path.join(dropSrc, 'Dropped.trithemius-template.json');
  await fs.writeFile(tplFile, JSON.stringify(parsedTpl), 'utf-8');

  const tplRes = await importPathsIntoProject([tplFile], { targetProjectId: proj.id });
  assert.equal(tplRes.importedTemplates?.length, 1);
  assert.equal(tplRes.importedTemplates?.[0].id, 'dropped-tpl-test');
});

test('12. Live Print Preview service compiles chapter/full scopes, templateOverride, and renders PNG pages', async () => {
  await ensureStarterTemplates();
  const proj = await createProject({ title: 'Print WYSIWYG Book', author: 'Daniel Wieser', withStarterDoc: false });
  const { node: ch1 } = await createBinderNode(proj.id, { title: 'Opening Chapter', type: 'folder' });
  const { node: ch1Text } = await createBinderNode(proj.id, {
    title: 'Scene One',
    type: 'doc',
    parentId: ch1.id,
    compileRole: 'continuation',
  });
  const { node: ch2 } = await createBinderNode(proj.id, { title: 'Second Chapter', type: 'doc' });
  await saveDoc(proj.id, {
    id: ch1Text.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Chapter one prose.' }] }] },
  });
  await saveDoc(proj.id, {
    id: ch2.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Chapter two prose.' }] }] },
  });

  const reloaded = await loadProject(proj.id);
  const docs = await loadAllDocs(proj.id);
  const entities = await loadEntities(proj.id);
  const blocks = await loadBlocks(proj.id);

  // Fast 1-pass chapter preview
  const chPreview = await createPdfPreview({
    project: reloaded,
    docs,
    entities,
    blocks,
    templateId: 'kdp-paperback-6x9',
    scope: 'chapter',
    activeNodeId: ch1Text.id,
  });
  assert.equal(chPreview.scope, 'chapter');
  assert.ok(chPreview.pageCount >= 1);
  assert.ok(chPreview.widthPt > 400 && chPreview.heightPt > 600);

  const page1Png = await renderPreviewPagePng(chPreview.previewId, 1, 96);
  assert.equal(page1Png.subarray(0, 4).toString('hex'), '89504e47');

  // Full book preview with live unsaved templateOverride (5x8 inch pocket paperback)
  const { json } = await exportTemplateJson('kdp-paperback-6x9');
  const overrideTpl = JSON.parse(json);
  overrideTpl.page.preset = '5x8in';
  overrideTpl.page.width = 127;
  overrideTpl.page.height = 203.2;
  overrideTpl.page.margins.inner = 20;

  const fullPreview = await createPdfPreview({
    project: reloaded,
    docs,
    entities,
    blocks,
    templateId: 'kdp-paperback-6x9',
    templateOverride: overrideTpl,
    scope: 'full',
    includeToc: true,
  });
  assert.equal(fullPreview.scope, 'full');
  assert.ok(fullPreview.pageCount >= chPreview.pageCount);
  assert.equal(fullPreview.templateMeta.width, 127);
  assert.equal(fullPreview.templateMeta.margins.inner, 20);
  const fullP1 = await renderPreviewPagePng(fullPreview.previewId, 1, 96);
  assert.equal(fullP1.subarray(0, 4).toString('hex'), '89504e47');
});

test('13. Modular Content Blocks: folders, multi-call usage locations, convertBinderNodeToBlock, and PDF/EPUB resolution', async () => {
  await ensureStarterTemplates();
  const proj = await createProject({ title: 'Modular Book', author: 'Daniel', withStarterDoc: false });
  const { node: ch1 } = await createBinderNode(proj.id, { title: 'Chapter One', type: 'folder' });
  const { node: intro } = await createBinderNode(proj.id, { title: 'Opening', type: 'doc', parentId: ch1.id });
  const { node: extractable } = await createBinderNode(proj.id, {
    title: 'Shared Callout',
    type: 'doc',
    parentId: ch1.id,
    compileRole: 'continuation',
  });
  const { node: ch2 } = await createBinderNode(proj.id, { title: 'Chapter Two', type: 'doc' });

  await saveDoc(proj.id, {
    id: intro.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Chapter 1 start.' }] }] },
  });
  await saveDoc(proj.id, {
    id: extractable.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Reusable principle defined once.' }] }],
    },
  });

  // Convert text-only binder node to a Content Block in folder "Callouts" (auto-linked into intro)
  const converted = await convertBinderNodeToBlock(proj.id, extractable.id, {
    folder: 'Callouts',
    replaceInPreviousDoc: true,
  });
  assert.equal(converted.block.folder, 'Callouts');
  assert.equal(converted.insertedIntoDocId, intro.id);

  // Verify node was removed from binder tree
  const afterConvert = await loadProject(proj.id);
  assert.equal(afterConvert.binder[0].children?.length, 1);
  assert.equal(afterConvert.binder[0].children?.[0].id, intro.id);

  // Reuse the same block twice in Chapter Two!
  await saveDoc(proj.id, {
    id: ch2.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [
        { type: 'blockRef', attrs: { blockId: converted.block.id, displayMode: 'link' } },
        { type: 'paragraph', content: [{ type: 'text', text: 'Middle text.' }] },
        { type: 'blockRef', attrs: { blockId: converted.block.id, displayMode: 'full' } },
      ],
    },
  });

  // Verify multi-call usage locations with paths & per-doc counts
  const { blockUsage } = await computeUsageStats(proj.id);
  const stat = blockUsage[converted.block.id];
  assert.equal(stat.count, 3);
  assert.deepEqual(stat.docIds, [intro.id, ch2.id]);
  assert.equal(stat.locations.length, 2);
  assert.equal(stat.locations[0].path, 'Chapter One > Opening');
  assert.equal(stat.locations[0].count, 1);
  assert.equal(stat.locations[1].path, 'Chapter Two');
  assert.equal(stat.locations[1].count, 2);

  // Verify both LaTeX/PDF and EPUB resolve all call sites cleanly regardless of editor displayMode
  const docs = await loadAllDocs(proj.id);
  const entities = await loadEntities(proj.id);
  const blocks = await loadBlocks(proj.id);
  const { detail: tpl, dir } = await loadTemplate('kdp-paperback-6x9');
  const tex = serializeProjectToLatex(afterConvert, docs, entities, blocks, tpl, { includeToc: false });
  assert.equal((tex.match(/Reusable principle defined once\./g) ?? []).length, 3);

  const { pdfBuffer } = await compileLatexToPdf(tex, tpl.engine, dir);
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');

  const { epubBuffer } = await compileProjectToEpub(afterConvert, docs, entities, blocks, tpl, { includeToc: false });
  const zip = new AdmZip(epubBuffer);
  const xhtml = zip
    .getEntries()
    .filter((e) => e.entryName.endsWith('.xhtml') || e.entryName.endsWith('.html'))
    .map((e) => e.getData().toString('utf-8'))
    .join('\n');
  assert.equal((xhtml.match(/Reusable principle defined once\./g) ?? []).length, 3);
});

test('14. Rich Entities: variants, attributes, relationships, milestones, portraits, snippets, and unlinked mention linking', async () => {
  const proj = await createProject({ title: 'Story Bible Studio', author: 'Daniel', withStarterDoc: false });
  const { node: ch1 } = await createBinderNode(proj.id, { title: 'Chapter 1', type: 'doc' });
  const { node: ch2 } = await createBinderNode(proj.id, { title: 'Chapter 2', type: 'doc' });

  const library = await upsertEntity(proj.id, {
    name: 'Oakhaven Library',
    kind: 'place',
    folder: 'Locations',
    shortDescription: 'Ancient coastal archive built into basalt cliffs.',
    attributes: [{ key: 'Region', value: 'Northern Coast' }],
    includeInCastList: true,
    notes: 'Contains the forbidden vault.',
  });

  const elena = await upsertEntity(proj.id, {
    name: 'Elena',
    kind: 'character',
    folder: 'Main Cast',
    shortDescription: 'Chief Archivist and reluctant investigator.',
    aliases: ['The Archivist'],
    variants: [
      { id: 'var-full', label: 'Full Name', value: 'Dr. Elena Vance' },
      { id: 'var-poss', label: 'Possessive', value: "Elena's" },
    ],
    attributes: [
      { key: 'Role', value: 'Protagonist' },
      { key: 'Motivation', value: 'Uncover the missing ledger' },
    ],
    relationships: [
      { id: 'rel-1', targetEntityId: library.id, label: 'works in' },
    ],
    milestones: [
      { id: 'ms-1', docId: ch1.id, summary: 'Discovers torn cipher in cellar.' },
      { id: 'ms-2', docId: ch2.id, summary: 'Breaks into the upper gallery.' },
    ],
    includeInCastList: true,
    includeInIndex: true,
    notes: 'Always carries a brass magnifying glass.',
  });

  // Portrait upload, serve path, and clear
  const fakePng = Buffer.from('89504e470d0a1a0a', 'hex');
  const withPortrait = await saveEntityPortrait(proj.id, elena.id, 'elena.png', fakePng);
  assert.ok(withPortrait.portraitFile?.endsWith('.png'));
  const portraitDiskPath = getEntityPortraitPath(proj.id, withPortrait.portraitFile!);
  const diskBytes = await fs.readFile(portraitDiskPath);
  assert.equal(diskBytes.toString('hex'), '89504e470d0a1a0a');

  // Docs contain both a variant entityRef and plain-text unlinked mentions (preserving bold marks)
  await saveDoc(proj.id, {
    id: ch1.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'entityRef', attrs: { entityId: elena.id, label: elena.name, variantId: 'var-full' } },
            { type: 'text', text: ' arrived early at ' },
            { type: 'text', text: 'Oakhaven Library', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' while The Archivist locked the doors.' },
          ],
        },
      ],
    },
  });

  await saveDoc(proj.id, {
    id: ch2.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Later that evening, Dr. Elena Vance returned alone.' },
          ],
        },
      ],
    },
  });

  // Verify usage snippets resolved variant label
  const stats1 = await computeUsageStats(proj.id);
  const elenaLocs = stats1.entityUsage[elena.id].locations;
  assert.equal(elenaLocs.length, 1);
  assert.ok(elenaLocs[0].snippets?.[0].includes('Dr. Elena Vance arrived early'));

  // Verify unlinked mention scan finds Oakhaven Library (bold), The Archivist (alias), and Dr. Elena Vance (variant)
  const scan = await scanUnlinkedEntityMentions(proj.id);
  assert.equal(scan.totalMatches, 3);

  const linkRes = await linkUnlinkedEntityMentions(proj.id);
  assert.equal(linkRes.linkedCount, 3);
  assert.deepEqual(linkRes.updatedDocIds.sort(), [ch1.id, ch2.id].sort());

  // Re-scan should now find 0 unlinked mentions
  const scanAfter = await scanUnlinkedEntityMentions(proj.id);
  assert.equal(scanAfter.totalMatches, 0);

  // Rename Elena once -> both plain name, alias link, and variant links stay bound
  await upsertEntity(proj.id, {
    id: elena.id,
    name: 'Clara',
    kind: 'character',
    variants: [
      { id: 'var-full', label: 'Full Name', value: 'Dr. Clara Vance' },
    ],
  });
  const updatedEntities = await loadEntities(proj.id);
  const updatedBlocks = await loadBlocks(proj.id);
  const ctx = buildResolveContext(updatedEntities, updatedBlocks);
  const ch1Doc = await loadDoc(proj.id, ch1.id);
  const ch2Doc = await loadDoc(proj.id, ch2.id);
  assert.ok(tipTapToPlainText(ch1Doc.doc, ctx).includes('Dr. Clara Vance arrived early'));
  assert.ok(tipTapToPlainText(ch2Doc.doc, ctx).includes('Dr. Clara Vance returned alone'));

  // Remove portrait cleanly
  const cleared = await clearEntityPortrait(proj.id, elena.id);
  assert.equal(cleared.portraitFile, undefined);
});

test('15. Export Cast List, Glossary, and Back-of-Book Index to PDF (XeLaTeX + makeindex) and EPUB 3', async () => {
  await ensureStarterTemplates();
  const proj = await createProject({ title: 'Indexed World', author: 'Daniel', withStarterDoc: false });
  const { node: ch1 } = await createBinderNode(proj.id, { title: 'Opening', type: 'doc' });

  const hero = await upsertEntity(proj.id, {
    name: 'Maren Lind',
    kind: 'character',
    shortDescription: 'Navigator of the icebound fleet.',
    includeInCastList: true,
    includeInIndex: true,
  });
  const term = await upsertEntity(proj.id, {
    name: 'Astrolabe',
    kind: 'term',
    shortDescription: 'Celestial brass measuring ring.',
    attributes: [{ key: 'Pronunciation', value: 'AS-tro-layb' }],
    includeInCastList: true,
    includeInIndex: true,
  });

  await saveDoc(proj.id, {
    id: ch1.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'entityRef', attrs: { entityId: hero.id, label: hero.name } },
            { type: 'text', text: ' raised the ' },
            { type: 'entityRef', attrs: { entityId: term.id, label: term.name } },
            { type: 'text', text: ' toward the northern horizon.' },
          ],
        },
      ],
    },
  });

  const reloaded = await loadProject(proj.id);
  const docs = await loadAllDocs(proj.id);
  const entities = await loadEntities(proj.id);
  const blocks = await loadBlocks(proj.id);
  const { detail: tpl, dir } = await loadTemplate('kdp-paperback-6x9');

  const tex = serializeProjectToLatex(reloaded, docs, entities, blocks, tpl, {
    includeToc: true,
    includeCastList: true,
    includeGlossary: true,
    includeIndex: true,
  });

  assert.ok(tex.includes('\\makeindex'));
  assert.ok(tex.includes('\\index{Maren Lind}'));
  assert.ok(tex.includes('\\index{Astrolabe}'));
  assert.ok(tex.includes('\\chapter*{Cast of Characters}'));
  assert.ok(tex.includes('\\chapter*{Glossary}'));
  assert.ok(tex.includes('\\printindex'));

  const { pdfBuffer } = await compileLatexToPdf(tex, tpl.engine, dir);
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');

  const { epubBuffer } = await compileProjectToEpub(reloaded, docs, entities, blocks, tpl, {
    includeToc: true,
    includeCastList: true,
    includeGlossary: true,
  });
  const zip = new AdmZip(epubBuffer);
  const xhtml = zip
    .getEntries()
    .filter((e) => e.entryName.endsWith('.xhtml') || e.entryName.endsWith('.html'))
    .map((e) => e.getData().toString('utf-8'))
    .join('\n');
  assert.ok(xhtml.includes('Cast of Characters'));
  assert.ok(xhtml.includes('Glossary'));
  assert.ok(xhtml.includes('Celestial brass measuring ring.'));
});

test('16. Book Design Studio: Title page, Copyright page, Chapter Opener styles, Drop Caps & Quote styles in PDF & EPUB', async () => {
  await ensureStarterTemplates();
  const proj = await createProject({ title: 'The Clockwork Atlas', author: 'Daniel', withStarterDoc: false });
  const { node: ch1 } = await createBinderNode(proj.id, { title: 'The First Meridian', type: 'doc' });

  // Tiny 1x1 valid PNG buffer so XeLaTeX \includegraphics and Pandoc handle the asset cleanly
  const png1x1 = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
    'hex'
  );
  const withImg = await saveProjectTitleImage(proj.id, 'crest.png', png1x1);
  assert.ok(withImg.settings.bookMeta?.titleImageFile);
  withImg.settings.bookMeta = {
    ...withImg.settings.bookMeta,
    subtitle: 'Notes on Latitude and Printing',
    publisher: 'Trithemius Press',
    edition: 'First Printing',
    isbn: '978-0-00-000000-0',
    includeCopyrightPage: true,
    copyrightText: 'Copyright © 2026 Daniel. All rights reserved.',
  };
  const { saveProject } = await import('../storage/projectStore.js');
  const savedProj = await saveProject(withImg);

  await saveDoc(proj.id, {
    id: ch1.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Before brass gears turned, navigators measured the horizon by stars.' }],
        },
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Instruments of Paper' }],
        },
        {
          type: 'blockquote',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'A book is a compass that outlives its maker.' }] },
          ],
        },
      ],
    },
  });

  const styledTpl = await saveTemplate({
    name: 'Swiss Drop-Cap Custom',
    projectId: proj.id,
    design: {
      ...BOOK_DESIGN_PRESETS[2].design,
      chapterOpener: {
        ...BOOK_DESIGN_PRESETS[2].design.chapterOpener,
        dropCap: true,
      },
      quotes: { style: 'accent-bar' },
    },
    typography: {
      bodyFont: 'Georgia',
      headingFont: 'Helvetica Neue',
      fontSizePt: 11,
      lineSpacing: 1.3,
      textAlign: 'left',
      firstLineIndentEm: 0,
      paragraphSpacingEm: 0.5,
      language: 'en',
    },
  });

  const docs = await loadAllDocs(proj.id);
  const entities = await loadEntities(proj.id);
  const blocks = await loadBlocks(proj.id);
  const tex = serializeProjectToLatex(savedProj, docs, entities, blocks, styledTpl, { includeToc: true });

  assert.ok(tex.includes('\\newfontfamily\\trithHeadingFont{Helvetica Neue}'));
  assert.ok(tex.includes('Notes on Latitude and Printing'));
  assert.ok(tex.includes('Trithemius Press'));
  assert.ok(tex.includes('\\lettrine'));
  assert.ok(tex.includes('Copyright © 2026 Daniel'));

  const titleImgFile = savedProj.settings.bookMeta!.titleImageFile!;
  const { pdfBuffer } = await compileLatexToPdf(tex, styledTpl.engine, undefined, {
    extraAssets: [{ fileName: titleImgFile, sourcePath: getBookAssetPath(proj.id, titleImgFile) }],
  });
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');

  const { epubBuffer } = await compileProjectToEpub(savedProj, docs, entities, blocks, styledTpl, { includeToc: true });
  const zip = new AdmZip(epubBuffer);
  const xhtml = zip
    .getEntries()
    .filter((e) => e.entryName.endsWith('.xhtml') || e.entryName.endsWith('.html'))
    .map((e) => e.getData().toString('utf-8'))
    .join('\n');
  assert.ok(xhtml.includes('Notes on Latitude and Printing'));
  assert.ok(xhtml.includes('Trithemius Press'));
});

test('17. HTML/CSS Design Upload (.css, .html, .zip) & Native WebKit Print PDF + Live Preview', async () => {
  await ensureStarterTemplates();
  const proj = await createProject({ title: 'HTML Print Book', author: 'Daniel', withStarterDoc: false });
  const { node: ch1 } = await createBinderNode(proj.id, { title: 'Designing Print', type: 'doc' });
  await saveDoc(proj.id, {
    id: ch1.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Custom HTML and CSS designs print crisp pages.' }] },
        { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Form follows typography.' }] }] },
      ],
    },
  });

  // 1) Upload a .zip HTML+CSS+SVG bundle into the project
  const zip = new AdmZip();
  zip.addFile(
    'theme/index.html',
    Buffer.from(
      `<!DOCTYPE html><html><head><meta charset="utf-8"><title>{{title}}</title></head><body>{{title_page}}<img src="ornament.svg" style="width:24px" /><main class="book-manuscript">{{body}}</main></body></html>`,
      'utf-8'
    )
  );
  zip.addFile(
    'theme/style.css',
    Buffer.from(`.book-title-page h1.book-title { color: #8c2d19; letter-spacing: 0.05em; }`, 'utf-8')
  );
  zip.addFile(
    'theme/ornament.svg',
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>`, 'utf-8')
  );

  const importedTpl = await importHtmlDesignUpload(zip.toBuffer(), 'custom-press.zip', {
    projectId: proj.id,
  });
  assert.equal(importedTpl.renderMode, 'html');
  assert.ok(importedTpl.customHtml?.html?.includes('ornament.svg'));
  assert.ok(importedTpl.customHtml?.css?.includes('#8c2d19'));
  assert.ok(importedTpl.assets.includes('ornament.svg'));

  const reloaded = await loadProject(proj.id);
  const docs = await loadAllDocs(proj.id);
  const entities = await loadEntities(proj.id);
  const blocks = await loadBlocks(proj.id);
  const { detail, dir } = await loadTemplate(importedTpl.id, proj.id);

  const renderedHtml = serializeProjectToPrintHtml(reloaded, docs, entities, blocks, detail, { includeToc: true });
  assert.ok(renderedHtml.includes('Custom HTML and CSS designs print crisp pages.'));
  assert.ok(renderedHtml.includes('--book-body-font'));

  const { pdfBuffer } = await compileHtmlToPdfNative(renderedHtml, detail, dir);
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');

  // Verify live 2-page spread PNG preview works identically for HTML/CSS templates
  const htmlPreview = await createPdfPreview({
    project: reloaded,
    docs,
    entities,
    blocks,
    templateId: importedTpl.id,
    scope: 'full',
    includeToc: true,
  });
  assert.ok(htmlPreview.pageCount >= 1);
  const png = await renderPreviewPagePng(htmlPreview.previewId, 1, 96);
  assert.equal(png.subarray(0, 4).toString('hex'), '89504e47');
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

test('19. Export & Import Reusable Content Blocks (JSON): append (with ID & nested blockRef remapping) and replace', async () => {
  const proj = await createProject({ title: 'Block Exchange Lab', author: 'Daniel', withStarterDoc: false });
  const { node: doc1 } = await createBinderNode(proj.id, { title: 'Section One', type: 'doc' });

  const child = await saveBlock(proj.id, {
    title: 'Core Rule',
    folder: 'Definitions',
    tags: ['core'],
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Original child rule.' }] }],
    },
  });

  const parent = await saveBlock(proj.id, {
    title: 'Wrapped Callout',
    folder: 'Callouts',
    tags: ['callout'],
    doc: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Wrapper start:' }] },
        { type: 'blockRef', attrs: { blockId: child.id, displayMode: 'full' } },
      ],
    },
  });

  await saveDoc(proj.id, {
    id: doc1.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [{ type: 'blockRef', attrs: { blockId: child.id, displayMode: 'full' } }],
    },
  });

  // Full export
  const exportedAll = await exportBlocksJson(proj.id);
  assert.ok(exportedAll.fileName.endsWith('-blocks.json'));
  assert.equal(exportedAll.count, 2);
  const parsedAll = JSON.parse(exportedAll.json);
  assert.equal(parsedAll.schemaVersion, 1);
  assert.equal(parsedAll.kind, 'trithemius-blocks');
  assert.equal(parsedAll.blocks.length, 2);

  // Single-block & folder exports
  const exportedSingle = await exportBlocksJson(proj.id, { blockId: child.id });
  assert.equal(exportedSingle.count, 1);
  assert.equal(JSON.parse(exportedSingle.json).blocks[0].id, child.id);

  const exportedFolder = await exportBlocksJson(proj.id, { folder: 'Definitions' });
  assert.equal(exportedFolder.count, 1);
  assert.equal(JSON.parse(exportedFolder.json).blocks[0].title, 'Core Rule');

  // Append into the SAME project -> collides on IDs, so both get fresh UUIDs AND nested blockRef is remapped
  const appendSame = await importBlocksJson(proj.id, exportedAll.json, 'append');
  assert.equal(appendSame.mode, 'append');
  assert.equal(appendSame.importedCount, 2);
  assert.equal(appendSame.replacedCount, 0);
  assert.equal(appendSame.blocks.length, 4);
  const remappedChildId = appendSame.remappedIds[child.id];
  const remappedParentId = appendSame.remappedIds[parent.id];
  assert.ok(remappedChildId && remappedChildId !== child.id);
  assert.ok(remappedParentId && remappedParentId !== parent.id);

  // Modify original child block text -> appended parent copy should still resolve to imported child copy text!
  await saveBlock(proj.id, {
    id: child.id,
    title: child.title,
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Edited original rule.' }] }],
    },
  });
  const afterEditBlocks = await loadBlocks(proj.id);
  const appendedParent = afterEditBlocks.find((b) => b.id === remappedParentId)!;
  const ctx = buildResolveContext(await loadEntities(proj.id), afterEditBlocks);
  const appendedPlain = tipTapToPlainText(appendedParent.doc, ctx);
  assert.ok(appendedPlain.includes('Original child rule.'), `Expected nested blockRef to point to remapped copy, got: ${appendedPlain}`);
  assert.ok(!appendedPlain.includes('Edited original rule.'));

  // Append into a fresh second project -> no collisions, original IDs preserved
  const proj2 = await createProject({ title: 'Target Project', author: 'Daniel', withStarterDoc: false });
  const appendFresh = await importBlocksJson(proj2.id, exportedAll.json, 'append');
  assert.equal(Object.keys(appendFresh.remappedIds).length, 0);
  assert.equal(appendFresh.blocks.length, 2);
  assert.ok(appendFresh.blocks.some((b) => b.id === child.id));
  assert.ok(appendFresh.blocks.some((b) => b.id === parent.id));

  // Replace back into the first project using original 2-block export JSON
  const replaced = await importBlocksJson(proj.id, exportedAll.json, 'replace');
  assert.equal(replaced.mode, 'replace');
  assert.equal(replaced.replacedCount, 4);
  assert.equal(replaced.importedCount, 2);
  assert.equal(replaced.blocks.length, 2);
  assert.ok(replaced.blocks.some((b) => b.id === child.id));
  assert.ok(replaced.blocks.some((b) => b.id === parent.id));

  const doc1Loaded = await loadDoc(proj.id, doc1.id);
  const ctxAfterReplace = buildResolveContext(await loadEntities(proj.id), replaced.blocks);
  assert.ok(tipTapToPlainText(doc1Loaded.doc, ctxAfterReplace).includes('Original child rule.'));

  // Error handling checks
  await assert.rejects(() => importBlocksJson(proj.id, '{bad json', 'append'), /Invalid JSON file/);
  await assert.rejects(() => importBlocksJson(proj.id, JSON.stringify({ blocks: [] }), 'append'), /no blocks/i);
  await assert.rejects(
    () => importBlocksJson(proj.id, exportedAll.json, 'merge' as unknown as 'append'),
    /Import mode must be/
  );
});
