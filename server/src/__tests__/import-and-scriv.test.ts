/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import AdmZip from 'adm-zip';
import { setupTestEnv } from './helpers/testEnv.js';

const execFileAsync = promisify(execFile);
const env = await setupTestEnv();
const { testRoot } = env;

const {
  createProject,
  createBinderNode,
  batchUpdateBinderRole,
  loadProject,
  loadAllDocs,
  loadDoc,
  saveDoc,
  loadEntities,
  loadBlocks,
} = await import('../storage/projectStore.js');
const { tipTapToPlainText } = await import('../convert/tiptapHtml.js');
const { ensureStarterTemplates, exportTemplateJson, loadTemplate } = await import('../latex/templates.js');
const { serializeProjectToLatex } = await import('../latex/serializer.js');
const { compileLatexToPdf, resolveBinary } = await import('../latex/compiler.js');
const { cleanupAllPreviews } = await import('../latex/previewService.js');
const { exportProjectToScrivDirectory } = await import('../io/scrivenerExport.js');
const { importScrivenerBundle } = await import('../io/scrivenerImport.js');
const { importPathsIntoProject, moveWhitelistedToTrash } = await import('../io/universalImport.js');

test.after(async () => {
  await cleanupAllPreviews();
  await env.cleanup();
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
  await ensureStarterTemplates();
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
