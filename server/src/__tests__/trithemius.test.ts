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
  createProject,
  createBinderNode,
  updateBinderNode,
  batchUpdateBinderRole,
  loadProject,
  loadAllDocs,
  loadDoc,
  saveDoc,
  upsertEntity,
  loadEntities,
  saveBlock,
  loadBlocks,
  convertBinderNodeToBlock,
  computeUsageStats,
  buildResolveContext,
} = await import('../storage/projectStore.js');
const { tipTapToHtml, tipTapToPlainText } = await import('../convert/tiptapHtml.js');
const {
  ensureStarterTemplates,
  exportTemplateJson,
  exportTemplateZip,
  importTemplateJson,
  importTemplateZip,
  loadTemplate,
} = await import('../latex/templates.js');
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
