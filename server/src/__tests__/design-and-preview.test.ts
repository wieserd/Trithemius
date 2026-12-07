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
  saveProject,
  loadAllDocs,
  saveProjectTitleImage,
  getBookAssetPath,
  saveDoc,
  loadEntities,
  loadBlocks,
} = await import('../storage/projectStore.js');
const {
  ensureStarterTemplates,
  exportTemplateJson,
  importHtmlDesignUpload,
  loadTemplate,
  saveTemplate,
} = await import('../latex/templates.js');
const { BOOK_DESIGN_PRESETS } = await import('../latex/bookPresets.js');
const { serializeProjectToPrintHtml, compileHtmlToPdfNative } = await import('../print/htmlPrintEngine.js');
const { serializeProjectToLatex } = await import('../latex/serializer.js');
const { compileLatexToPdf } = await import('../latex/compiler.js');
const { createPdfPreview, renderPreviewPagePng, cleanupAllPreviews } = await import('../latex/previewService.js');
const { compileProjectToEpub } = await import('../epub/compiler.js');

test.after(async () => {
  await cleanupAllPreviews();
  await env.cleanup();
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
