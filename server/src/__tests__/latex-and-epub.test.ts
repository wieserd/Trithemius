/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import AdmZip from 'adm-zip';
import { setupTestEnv } from './helpers/testEnv.js';

const env = await setupTestEnv();

const {
  createProject,
  createBinderNode,
  loadProject,
  loadAllDocs,
  saveDoc,
  upsertEntity,
  loadEntities,
  loadBlocks,
} = await import('../storage/projectStore.js');
const {
  ensureStarterTemplates,
  exportTemplateJson,
  exportTemplateZip,
  importTemplateJson,
  importTemplateZip,
  loadTemplate,
} = await import('../latex/templates.js');
const { serializeProjectToLatex } = await import('../latex/serializer.js');
const { compileLatexToPdf } = await import('../latex/compiler.js');
const { cleanupAllPreviews } = await import('../latex/previewService.js');
const { compileProjectToEpub } = await import('../epub/compiler.js');

test.after(async () => {
  await cleanupAllPreviews();
  await env.cleanup();
});

test('2. Real PDF compilation with XeLaTeX & template ZIP round-trip', async () => {
  await ensureStarterTemplates();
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
