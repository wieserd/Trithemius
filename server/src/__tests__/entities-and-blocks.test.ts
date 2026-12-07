/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import AdmZip from 'adm-zip';
import { setupTestEnv } from './helpers/testEnv.js';

const env = await setupTestEnv();

const {
  createProject,
  saveProject,
  createBinderNode,
  loadProject,
  loadAllDocs,
  loadDoc,
  saveDoc,
  upsertEntity,
  loadEntities,
  deleteEntity,
  saveEntityPortrait,
  clearEntityPortrait,
  getEntityPortraitPath,
  collectEntityPortraitAssets,
  saveBlock,
  loadBlock,
  loadBlocks,
  wouldBlockCreateCycle,
  exportBlocksJson,
  importBlocksJson,
  convertBinderNodeToBlock,
  saveFootnote,
  loadFootnotes,
  computeFootnoteLocations,
  computeUsageStats,
  buildResolveContext,
} = await import('../storage/projectStore.js');
const { tipTapToHtml, tipTapToPlainText } = await import('../convert/tiptapHtml.js');
const { scanUnlinkedEntityMentions, linkUnlinkedEntityMentions } = await import('../convert/entityMentions.js');
const { ensureStarterTemplates, loadTemplate } = await import('../latex/templates.js');
const { escapeLatex, serializeProjectToLatex } = await import('../latex/serializer.js');
const { compileLatexToPdf } = await import('../latex/compiler.js');
const { serializeProjectToPrintHtml } = await import('../print/htmlPrintEngine.js');
const { cleanupAllPreviews } = await import('../latex/previewService.js');
const { compileProjectToEpub } = await import('../epub/compiler.js');
const { createApp } = await import('../app.js');
const { runAddon } = await import('../addons/registry.js');

test.after(async () => {
  await cleanupAllPreviews();
  await env.cleanup();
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

test('20. Deleting a block removes all instances from manuscript docs and nested blocks, while removing a single ref keeps the block', async () => {
  const proj = await createProject({ title: 'Block Deletion Proof', author: 'Daniel', withStarterDoc: false });
  const { node: docA } = await createBinderNode(proj.id, { title: 'Section A', type: 'doc' });
  const { node: docB } = await createBinderNode(proj.id, { title: 'Section B', type: 'doc' });

  const blkTarget = await saveBlock(proj.id, {
    title: 'Target Axiom',
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Disposable axiom.' }] }],
    },
  });
  const blkParent = await saveBlock(proj.id, {
    title: 'Wrapper Axiom',
    doc: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Outer intro.' }] },
        { type: 'blockRef', attrs: { blockId: blkTarget.id, displayMode: 'full' } },
      ],
    },
  });

  // Insert blkTarget twice in docA (alongside prose) and once as the sole node in docB
  await saveDoc(proj.id, {
    id: docA.id,
    doc: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Keep this prose.' }] },
        { type: 'blockRef', attrs: { blockId: blkTarget.id, displayMode: 'full' } },
        { type: 'blockRef', attrs: { blockId: blkTarget.id, displayMode: 'link' } },
      ],
    },
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
  });
  await saveDoc(proj.id, {
    id: docB.id,
    doc: {
      type: 'doc',
      content: [{ type: 'blockRef', attrs: { blockId: blkTarget.id, displayMode: 'full' } }],
    },
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
  });

  const app = await createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Remove a single blockRef instance from docA via doc update -> blkTarget still exists in library and remaining sites
    const putDocRes = await fetch(`${baseUrl}/api/projects/${proj.id}/docs/${docA.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doc: {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Keep this prose.' }] },
            { type: 'blockRef', attrs: { blockId: blkTarget.id, displayMode: 'link' } },
          ],
        },
      }),
    });
    assert.equal(putDocRes.status, 200);

    const blocksBeforeDeleteRes = await fetch(`${baseUrl}/api/projects/${proj.id}/blocks`);
    assert.equal(blocksBeforeDeleteRes.status, 200);
    const blocksBeforeDelete = (await blocksBeforeDeleteRes.json()) as {
      blocks: Array<{ id: string }>;
      usage: Record<string, { count: number }>;
    };
    assert.ok(blocksBeforeDelete.blocks.some((b) => b.id === blkTarget.id));
    assert.equal(blocksBeforeDelete.usage[blkTarget.id]?.count, 3); // 1 in docA + 1 in docB + 1 in blkParent

    // 2. Permanently delete blkTarget -> removes all 3 remaining instances across docA, docB, and blkParent
    const delRes = await fetch(`${baseUrl}/api/projects/${proj.id}/blocks/${blkTarget.id}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);
    const delBody = (await delRes.json()) as {
      ok: boolean;
      removedInstances: number;
      updatedDocIds: string[];
      updatedBlockIds: string[];
    };
    assert.equal(delBody.ok, true);
    assert.equal(delBody.removedInstances, 3);
    assert.ok(delBody.updatedDocIds.includes(docA.id));
    assert.ok(delBody.updatedDocIds.includes(docB.id));
    assert.ok(delBody.updatedBlockIds.includes(blkParent.id));

    const loadedDocA = await loadDoc(proj.id, docA.id);
    assert.equal(loadedDocA.doc.content?.length, 1);
    assert.equal(loadedDocA.doc.content?.[0].content?.[0].text, 'Keep this prose.');

    const loadedDocB = await loadDoc(proj.id, docB.id);
    assert.deepEqual(loadedDocB.doc.content, [{ type: 'paragraph' }]);

    const loadedParent = await loadBlock(proj.id, blkParent.id);
    assert.ok(loadedParent);
    assert.equal(loadedParent.doc.content?.length, 1);
    assert.equal(loadedParent.doc.content?.[0].type, 'paragraph');

    const blocksAfterRes = await fetch(`${baseUrl}/api/projects/${proj.id}/blocks`);
    assert.equal(blocksAfterRes.status, 200);
    const blocksAfter = (await blocksAfterRes.json()) as {
      blocks: Array<{ id: string }>;
      usage: Record<string, { count: number }>;
    };
    assert.ok(!blocksAfter.blocks.some((b) => b.id === blkTarget.id));
    assert.equal(blocksAfter.usage[blkTarget.id], undefined);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('21. Rich Entity Fields (aliases, pronouns, attributes), live entityImage figures in PDF/EPUB, contextual pronoun scan, and safe plain-text entity deletion', async () => {
  const proj = await createProject({ title: 'Live Fields Test', author: 'Daniel', withStarterDoc: false });
  const { node: ch1 } = await createBinderNode(proj.id, { title: 'Chapter One', type: 'doc' });
  const { node: ch2 } = await createBinderNode(proj.id, { title: 'Chapter Two', type: 'doc' });

  const anna = await upsertEntity(proj.id, {
    name: 'Anna',
    kind: 'character',
    aliases: ['Ellie'],
    pronouns: {
      preset: 'she-her',
      genderLabel: 'Female',
      subject: 'she',
      object: 'her',
      possessive: 'her',
      possessivePronoun: 'hers',
      reflexive: 'herself',
    },
    attributes: [{ key: 'Eye Color', value: 'emerald' }],
  });

  // Real 1x1 PNG so XeLaTeX \includegraphics & EPUB succeed cleanly
  const valid1x1Png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  await saveEntityPortrait(proj.id, anna.id, 'anna.png', valid1x1Png);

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
            { type: 'entityRef', attrs: { entityId: anna.id, label: 'Anna', field: 'name' } },
            { type: 'text', text: ' (known as ' },
            { type: 'entityRef', attrs: { entityId: anna.id, label: 'Ellie', field: 'alias', aliasIndex: 0 } },
            { type: 'text', text: ') blinked ' },
            { type: 'entityRef', attrs: { entityId: anna.id, label: 'her', field: 'pronoun', pronounSlot: 'possessive' } },
            { type: 'text', text: ' ' },
            { type: 'entityRef', attrs: { entityId: anna.id, label: 'emerald', field: 'attribute', attributeKey: 'Eye Color' } },
            { type: 'text', text: ' eyes. ' },
            { type: 'entityRef', attrs: { entityId: anna.id, label: 'She', field: 'pronoun', pronounSlot: 'subject', capitalize: true } },
            { type: 'text', text: ' smiled.' },
          ],
        },
        {
          type: 'entityImage',
          attrs: { entityId: anna.id, size: 'medium', caption: 'Portrait of Anna', showCaption: true },
        },
      ],
    },
  });

  // Chapter Two has an unlinked contextual pronoun immediately following Anna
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
            { type: 'entityRef', attrs: { entityId: anna.id, label: 'Anna', field: 'name' } },
            { type: 'text', text: ' opened the notebook. She sighed.' },
          ],
        },
      ],
    },
  });

  // 1. Contextual pronoun scan & link on ch2
  const scanRes = await scanUnlinkedEntityMentions(proj.id, { includePronouns: true });
  assert.ok(scanRes.matches.some((m) => m.docId === ch2.id && m.field === 'pronoun' && m.matchedText === 'She'));
  const linkRes = await linkUnlinkedEntityMentions(proj.id, { docIds: [ch2.id], includePronouns: true });
  assert.ok(linkRes.linkedCount >= 1);

  // 2. Update pronouns (she -> he) and attribute (emerald -> amber) -> updates everywhere dynamically
  await upsertEntity(proj.id, {
    id: anna.id,
    name: 'Anna',
    kind: 'character',
    aliases: ['Julian'],
    pronouns: {
      preset: 'he-him',
      genderLabel: 'Male',
      subject: 'he',
      object: 'him',
      possessive: 'his',
      possessivePronoun: 'his',
      reflexive: 'himself',
    },
    attributes: [{ key: 'Eye Color', value: 'amber' }],
  });

  const entitiesAfter = await loadEntities(proj.id);
  const docsAfter = await loadAllDocs(proj.id);
  const blocksAfter = await loadBlocks(proj.id);
  const ctx = buildResolveContext(entitiesAfter, blocksAfter);

  const ch1Plain = tipTapToPlainText(docsAfter.get(ch1.id)!.doc, ctx);
  assert.ok(ch1Plain.includes('Julian'));
  assert.ok(ch1Plain.includes('blinked his amber eyes. He smiled.'), `Unexpected ch1 plain text: ${ch1Plain}`);

  const ch2Plain = tipTapToPlainText(docsAfter.get(ch2.id)!.doc, ctx);
  assert.ok(ch2Plain.includes('He sighed.'), `Expected contextual linked pronoun update in ch2, got: ${ch2Plain}`);

  const ch1Html = tipTapToHtml(docsAfter.get(ch1.id)!.doc, ctx);
  assert.ok(ch1Html.includes('<figure class="entity-figure size-medium">'));
  assert.ok(ch1Html.includes('<figcaption>Portrait of Anna</figcaption>'));

  // 3. Verify XeLaTeX PDF (with graphicx & portrait asset) + EPUB 3 export succeed cleanly
  const reloadedProj = await loadProject(proj.id);
  const { detail: tpl, dir } = await loadTemplate('minimal-manuscript');
  const tex = serializeProjectToLatex(reloadedProj, docsAfter, entitiesAfter, blocksAfter, tpl, { includeToc: false });
  assert.ok(tex.includes('\\usepackage{graphicx}'));
  assert.ok(tex.includes('\\includegraphics[width=0.55\\textwidth'));
  assert.ok(tex.includes('blinked his amber eyes. He smiled.'));

  const extraAssets = collectEntityPortraitAssets(proj.id, entitiesAfter);
  const { pdfBuffer } = await compileLatexToPdf(tex, tpl.engine, dir, { extraAssets });
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');

  const { epubBuffer } = await compileProjectToEpub(reloadedProj, docsAfter, entitiesAfter, blocksAfter, tpl, {
    includeToc: false,
  });
  const zip = new AdmZip(epubBuffer);
  assert.ok(zip.getEntries().some((e) => e.entryName.endsWith('.png')));

  // 4. Delete entity -> inline entityRef nodes flatten to resolved plain text & entityImage blocks are removed
  const delRes = await deleteEntity(proj.id, anna.id);
  assert.ok(delRes.flattenedRefs >= 5);
  assert.equal(delRes.removedImages, 1);
  assert.ok(delRes.updatedDocIds.includes(ch1.id));
  assert.ok(delRes.updatedDocIds.includes(ch2.id));

  const ch1AfterDelete = await loadDoc(proj.id, ch1.id);
  assert.equal(
    ch1AfterDelete.doc.content?.some((n) => n.type === 'entityImage'),
    false
  );
  const ch1ParagraphJson = JSON.stringify(ch1AfterDelete.doc.content?.[0]);
  assert.ok(!ch1ParagraphJson.includes('entityRef'), 'Expected entityRef nodes to flatten to plain text');
  const ch1FinalText = tipTapToPlainText(ch1AfterDelete.doc, buildResolveContext([], []));
  assert.ok(ch1FinalText.includes('Anna (known as Julian) blinked his amber eyes. He smiled.'));
});

test('22. Convert nested manuscript documents/folders to Content Blocks: nested modular, merge, parent-only promote, and copy-only', async () => {
  const proj = await createProject({ title: 'Nested Convert Test', author: 'Daniel', withStarterDoc: false });
  const { node: intro } = await createBinderNode(proj.id, { title: 'Intro', type: 'doc' });
  await saveDoc(proj.id, {
    id: intro.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Opening text.' }] }] },
  });

  // 3-level hierarchy: Root Folder -> Scene 1 -> [Grandchild 1a, Continuation 1b] + Scene 2
  const { node: rootFolder } = await createBinderNode(proj.id, { title: 'Arc One', type: 'folder' });
  const { node: scene1 } = await createBinderNode(proj.id, {
    title: 'Scene 1',
    type: 'doc',
    parentId: rootFolder.id,
  });
  const { node: grand1a } = await createBinderNode(proj.id, {
    title: 'Grandchild Detail',
    type: 'doc',
    parentId: scene1.id,
  });
  const { node: cont1b } = await createBinderNode(proj.id, {
    title: 'Working Sub-part',
    type: 'doc',
    parentId: scene1.id,
    compileRole: 'continuation',
  });
  const { node: scene2 } = await createBinderNode(proj.id, {
    title: 'Scene 2',
    type: 'doc',
    parentId: rootFolder.id,
  });

  const setPara = async (docId: string, text: string) =>
    saveDoc(proj.id, {
      id: docId,
      synopsis: '',
      notes: '',
      updatedAt: new Date().toISOString(),
      doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
    });

  await setPara(scene1.id, 'Scene one lead.');
  await setPara(grand1a.id, 'Grandchild detail prose.');
  await setPara(cont1b.id, 'Seamless continuation prose.');
  await setPara(scene2.id, 'Scene two finale.');

  // Case A: copy-only + nested + includeChildHeadings (creates 5 modular blocks, binder untouched)
  const nestedRes = await convertBinderNodeToBlock(proj.id, rootFolder.id, {
    folder: 'Part Pack',
    placement: 'copy-only',
    hierarchyMode: 'nested',
    includeChildHeadings: true,
  });
  assert.equal(nestedRes.placement, 'copy-only');
  assert.equal(nestedRes.hierarchyMode, 'nested');
  assert.equal(nestedRes.insertedIntoDocId, null);
  assert.equal(nestedRes.createdBlocks.length, 5);
  assert.ok(nestedRes.createdBlocks.every((b) => b.folder === 'Part Pack'));

  const projStillIntact = await loadProject(proj.id);
  assert.equal(projStillIntact.binder.length, 2);
  assert.equal(projStillIntact.binder[1].children?.length, 2);

  const ctxA = buildResolveContext([], await loadBlocks(proj.id));
  const resolvedRootPlain = tipTapToPlainText(nestedRes.block.doc, ctxA);
  assert.ok(resolvedRootPlain.includes('Scene 1'));
  assert.ok(resolvedRootPlain.includes('Scene one lead.'));
  assert.ok(resolvedRootPlain.includes('Grandchild Detail'));
  assert.ok(resolvedRootPlain.includes('Grandchild detail prose.'));
  assert.ok(resolvedRootPlain.includes('Seamless continuation prose.'));
  assert.ok(!resolvedRootPlain.includes('Working Sub-part'), 'Continuation child title must be skipped');
  assert.ok(resolvedRootPlain.includes('Scene 2'));
  assert.ok(resolvedRootPlain.includes('Scene two finale.'));

  // Case B: replace-in-place + merge on Root Folder -> folder becomes a single doc referencing merged block
  const mergedRes = await convertBinderNodeToBlock(proj.id, rootFolder.id, {
    folder: 'Merged Pack',
    placement: 'replace-in-place',
    hierarchyMode: 'merge',
    includeChildHeadings: true,
  });
  assert.equal(mergedRes.createdBlocks.length, 1);
  assert.equal(mergedRes.insertedIntoDocId, rootFolder.id);
  const projAfterReplace = await loadProject(proj.id);
  const replacedNode = projAfterReplace.binder.find((n) => n.id === rootFolder.id)!;
  assert.equal(replacedNode.type, 'doc');
  assert.equal(replacedNode.children, undefined);
  const replacedDocData = await loadDoc(proj.id, rootFolder.id);
  const ctxB = buildResolveContext([], await loadBlocks(proj.id));
  const replacedPlain = tipTapToPlainText(replacedDocData.doc, ctxB);
  assert.ok(replacedPlain.includes('Grandchild detail prose.'));
  assert.ok(!replacedPlain.includes('Working Sub-part'));

  // Case C: fold-previous + parent-only on a doc with 2 children -> promotes both children cleanly!
  const { node: parentDoc } = await createBinderNode(proj.id, { title: 'Parent Doc', type: 'doc' });
  const { node: childK1 } = await createBinderNode(proj.id, {
    title: 'Kept Child 1',
    type: 'doc',
    parentId: parentDoc.id,
  });
  const { node: childK2 } = await createBinderNode(proj.id, {
    title: 'Kept Child 2',
    type: 'doc',
    parentId: parentDoc.id,
  });
  await setPara(parentDoc.id, 'Parent prose only.');
  await setPara(childK1.id, 'Child one preserved.');
  await setPara(childK2.id, 'Child two preserved.');

  const parentOnlyRes = await convertBinderNodeToBlock(proj.id, parentDoc.id, {
    folder: 'Parent Folder',
    placement: 'fold-previous',
    hierarchyMode: 'parent-only',
  });
  assert.equal(parentOnlyRes.createdBlocks.length, 1);
  assert.equal(parentOnlyRes.insertedIntoDocId, rootFolder.id);
  const projAfterPromote = await loadProject(proj.id);
  assert.ok(!projAfterPromote.binder.some((n) => n.id === parentDoc.id));
  assert.ok(projAfterPromote.binder.some((n) => n.id === childK1.id));
  assert.ok(projAfterPromote.binder.some((n) => n.id === childK2.id));

  // Case D: Auto-special node rejection
  const { node: tocNode } = await createBinderNode(proj.id, {
    title: 'TOC',
    type: 'doc',
    zone: 'front',
    specialKind: 'toc',
  });
  await assert.rejects(
    () => convertBinderNodeToBlock(proj.id, tocNode.id),
    /Auto-generated special pages/i
  );
});

test('23. Nested Block Guardrails: API cycle rejection, transitive via-parent usage stats, and single-block JSON dependency bundling', async () => {
  const proj = await createProject({ title: 'Nested Guardrails Test', author: 'Daniel', withStarterDoc: false });
  const proj2 = await createProject({ title: 'Nested Import Target', author: 'Daniel', withStarterDoc: false });
  const { node: ch1 } = await createBinderNode(proj.id, { title: 'Chapter One', type: 'doc' });

  const blkC = await saveBlock(proj.id, {
    title: 'Block C Leaf',
    doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Deep leaf content' }] }] },
  });
  const blkB = await saveBlock(proj.id, {
    title: 'Block B Middle',
    doc: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Middle wrapper' }] },
        { type: 'blockRef', attrs: { blockId: blkC.id, displayMode: 'full' } },
      ],
    },
  });
  const blkA = await saveBlock(proj.id, {
    title: 'Block A Outer',
    doc: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Outer wrapper' }] },
        { type: 'blockRef', attrs: { blockId: blkB.id, displayMode: 'full' } },
      ],
    },
  });

  await saveDoc(proj.id, {
    id: ch1.id,
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
    doc: {
      type: 'doc',
      content: [{ type: 'blockRef', attrs: { blockId: blkA.id, displayMode: 'full' } }],
    },
  });

  const blockRefDoc = (targetId: string) => ({
    type: 'doc',
    content: [{ type: 'blockRef', attrs: { blockId: targetId, displayMode: 'full' } }],
  });

  // 1. Guardrail 1: Direct & transitive cycle detection helper + HTTP 400 API rejection
  assert.equal(await wouldBlockCreateCycle(proj.id, blkC.id, blockRefDoc(blkA.id)), true);
  assert.equal(await wouldBlockCreateCycle(proj.id, blkC.id, blockRefDoc(blkC.id)), true);
  assert.equal(await wouldBlockCreateCycle(proj.id, blkA.id, blockRefDoc(blkC.id)), false);

  const app = await createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const cycleRes = await fetch(`${baseUrl}/api/projects/${proj.id}/blocks/${blkC.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doc: blockRefDoc(blkA.id) }),
    });
    assert.equal(cycleRes.status, 400);
    const cycleBody = (await cycleRes.json()) as { error: string };
    assert.match(cycleBody.error, /circular/i);

    const validUpdateRes = await fetch(`${baseUrl}/api/projects/${proj.id}/blocks/${blkC.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: blkC.title,
        doc: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Deep leaf content' }] }],
        },
      }),
    });
    assert.equal(validUpdateRes.status, 200);

    // 2. Guardrail 2: Transitive via-parent usage stats
    const { blockUsage } = await computeUsageStats(proj.id);
    assert.ok(blockUsage[blkB.id].parentBlocks?.some((p) => p.blockId === blkA.id));
    assert.ok(
      blockUsage[blkB.id].indirectLocations?.some(
        (loc) => loc.docId === ch1.id && loc.viaBlockTitle.includes(blkA.title)
      )
    );
    assert.ok(blockUsage[blkC.id].parentBlocks?.some((p) => p.blockId === blkB.id));
    assert.ok(
      blockUsage[blkC.id].indirectLocations?.some(
        (loc) =>
          loc.docId === ch1.id &&
          loc.viaBlockTitle.includes(blkA.title) &&
          loc.viaBlockTitle.includes(blkB.title)
      )
    );

    // 3. Guardrail 3: Single-block JSON export bundles nested child blocks + clean re-import
    const exported = await exportBlocksJson(proj.id, { blockId: blkA.id });
    assert.equal(exported.count, 3);
    assert.equal(exported.bundledDependencyCount, 2);

    const exportHttpRes = await fetch(
      `${baseUrl}/api/projects/${proj.id}/blocks/export-json?blockId=${encodeURIComponent(blkA.id)}`
    );
    assert.equal(exportHttpRes.status, 200);
    assert.equal(exportHttpRes.headers.get('x-trithemius-bundled-dependencies'), '2');

    const imported = await importBlocksJson(proj2.id, exported.json, 'append');
    assert.equal(imported.importedCount, 3);
    const importedA = imported.blocks.find((b) => b.title === blkA.title);
    assert.ok(importedA);
    const ctx2 = buildResolveContext([], imported.blocks);
    const renderedPlain = tipTapToPlainText(importedA.doc, ctx2);
    assert.ok(renderedPlain.includes('Outer wrapper'));
    assert.ok(renderedPlain.includes('Middle wrapper'));
    assert.ok(renderedPlain.includes('Deep leaf content'));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('24. Selection-to-Block 3-word max title summarizer (English, German, headings, short text, and stopword fallbacks)', async () => {
  const {
    summarizeBlockTitle,
    makeUniqueBlockTitle,
    summarizeUniqueBlockTitle,
  } = await import('../../../client/src/utils/blockTitleSummary.ts');
  const wordCount = (title: string) => title.trim().split(/\s+/).filter(Boolean).length;

  // 1. English paragraph -> <= 3 meaningful words in reading order
  const enTitle = summarizeBlockTitle(
    'Regular morning writing habits build creative momentum over time. Even fifteen minutes of daily writing keeps the story alive.'
  );
  assert.ok(wordCount(enTitle) >= 1 && wordCount(enTitle) <= 3, `Expected 1..3 words, got "${enTitle}"`);
  assert.match(enTitle, /Writing/i);

  // 2. German paragraph with umlauts & capitalized nouns -> <= 3 words without stopwords
  const deTitle = summarizeBlockTitle(
    'Wenn wir täglich zwanzig Minuten lang tief konzentriert schreiben, entwickeln wir stabile Schreibgewohnheiten und vermeiden Ablenkungen.'
  );
  assert.ok(wordCount(deTitle) >= 1 && wordCount(deTitle) <= 3, `Expected 1..3 words, got "${deTitle}"`);
  assert.match(deTitle, /Schreibgewohnheiten/i);
  assert.ok(!/\b(wir|und|wenn|lang)\b/i.test(deTitle));

  // 3. Heading priority (clamped/summarized when > 3 words)
  assert.equal(
    summarizeBlockTitle('Long body paragraph about daily focus.', { headingText: 'Morning Ritual' }),
    'Morning Ritual'
  );
  const longHeadingTitle = summarizeBlockTitle('Body text.', {
    headingText: 'The Complete Morning Ritual Guide for Creative Writers',
  });
  assert.ok(wordCount(longHeadingTitle) >= 1 && wordCount(longHeadingTitle) <= 3);

  // 4. Short 1..3 word selection preserves words
  assert.equal(summarizeBlockTitle('creative focus'), 'Creative Focus');

  // 5. Stopword-only fallback still yields <= 3 non-empty words
  const stopOnly = summarizeBlockTitle('To be or not to be');
  assert.ok(wordCount(stopOnly) >= 1 && wordCount(stopOnly) <= 3);

  // 6. Empty input falls back cleanly
  assert.equal(summarizeBlockTitle('   \n  '), 'Untitled Block');

  // 7. Unique title deduplication stays strictly <= 3 words
  assert.equal(makeUniqueBlockTitle('Morning Writing Habits', ['Morning Writing Habits']), 'Morning Writing 2');
  assert.equal(
    makeUniqueBlockTitle('Morning Writing Habits', ['Morning Writing Habits', 'Morning Writing 2']),
    'Morning Writing 3'
  );
  assert.equal(makeUniqueBlockTitle('Morning Ritual', ['morning ritual']), 'Morning Ritual 2');

  const usedBatch: string[] = [];
  for (let i = 0; i < 3; i++) {
    const t = summarizeUniqueBlockTitle(
      'Morning writing habits create calm daily momentum for focused authors.',
      usedBatch
    );
    assert.ok(wordCount(t) >= 1 && wordCount(t) <= 3, `Expected 1..3 words, got "${t}"`);
    usedBatch.push(t);
  }
  assert.equal(new Set(usedBatch.map((s) => s.toLowerCase())).size, 3);
});

test('25. Footnotes: full anchorText, continuous vs per-chapter numbering, XeLaTeX/EPUB/HTML export, and non-destructive delete', async () => {
  const proj = await createProject({ title: 'Footnotes Test', author: 'Daniel', withStarterDoc: false });
  const { node: ch1 } = await createBinderNode(proj.id, { title: 'Chapter One', type: 'doc' });
  const { node: ch2 } = await createBinderNode(proj.id, { title: 'Chapter Two', type: 'doc' });

  const longPhrase = 'the complete marked passage with many words preserved intact';
  const fn1 = await saveFootnote(proj.id, {
    anchorText: longPhrase,
    doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'First scholarly note.' }] }] },
  });
  const fn2 = await saveFootnote(proj.id, {
    anchorText: 'second note phrase',
    doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Second scholarly note.' }] }] },
  });
  const fn3 = await saveFootnote(proj.id, {
    anchorText: 'third note phrase',
    doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Chapter two note.' }] }] },
  });

  assert.equal(fn1.anchorText, longPhrase);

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
            { type: 'text', text: 'Before ' },
            {
              type: 'text',
              text: longPhrase,
              marks: [{ type: 'footnoteAnchor', attrs: { footnoteId: fn1.id } }],
            },
            { type: 'footnoteRef', attrs: { footnoteId: fn1.id } },
            { type: 'text', text: ' middle ' },
            {
              type: 'text',
              text: 'second note phrase',
              marks: [{ type: 'footnoteAnchor', attrs: { footnoteId: fn2.id } }],
            },
            { type: 'footnoteRef', attrs: { footnoteId: fn2.id } },
            { type: 'text', text: '.' },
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
            {
              type: 'text',
              text: 'third note phrase',
              marks: [{ type: 'footnoteAnchor', attrs: { footnoteId: fn3.id } }],
            },
            { type: 'footnoteRef', attrs: { footnoteId: fn3.id } },
            { type: 'text', text: ' ends chapter two.' },
          ],
        },
      ],
    },
  });

  // 1. Continuous numbering -> [1, 2, 3]
  const locsContinuous = await computeFootnoteLocations(proj.id);
  assert.deepEqual(
    locsContinuous.map((l) => l.number),
    [1, 2, 3]
  );

  // 2. Per-chapter numbering -> [1, 2, 1]
  const latestForPerChap = await loadProject(proj.id);
  await saveProject({
    ...latestForPerChap,
    settings: { ...latestForPerChap.settings, footnoteNumbering: 'per-chapter' },
  });
  const locsPerChapter = await computeFootnoteLocations(proj.id);
  assert.deepEqual(
    locsPerChapter.map((l) => l.number),
    [1, 2, 1]
  );

  // 3. Export parity: HTML Print, XeLaTeX PDF, and EPUB 3
  const reloadedPerChap = await loadProject(proj.id);
  const allDocs = await loadAllDocs(proj.id);
  const allFootnotes = await loadFootnotes(proj.id);
  const { detail: tpl, dir } = await loadTemplate('classic-book');

  const htmlPerChap = serializeProjectToPrintHtml(reloadedPerChap, allDocs, [], [], tpl, { includeToc: false }, allFootnotes);
  assert.ok(htmlPerChap.includes('<section class="book-footnotes">'));
  assert.ok(htmlPerChap.includes('First scholarly note.'));
  assert.ok(htmlPerChap.includes('Chapter two note.'));
  assert.ok(htmlPerChap.includes(`id="fnref-${fn3.id}">1</sup>`));

  const texPerChap = serializeProjectToLatex(reloadedPerChap, allDocs, [], [], tpl, { includeToc: false }, allFootnotes);
  assert.ok(texPerChap.includes('\\counterwithin{footnote}{chapter}'));
  assert.ok(texPerChap.includes('\\footnote{First scholarly note.}'));
  const { pdfBuffer } = await compileLatexToPdf(texPerChap, tpl.engine, dir);
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');

  await saveProject({
    ...reloadedPerChap,
    settings: { ...reloadedPerChap.settings, footnoteNumbering: 'continuous' },
  });
  const reloadedCont = await loadProject(proj.id);
  const texCont = serializeProjectToLatex(reloadedCont, allDocs, [], [], tpl, { includeToc: false }, allFootnotes);
  assert.ok(texCont.includes('\\counterwithout{footnote}{chapter}'));
  const htmlCont = serializeProjectToPrintHtml(reloadedCont, allDocs, [], [], tpl, { includeToc: false }, allFootnotes);
  assert.ok(htmlCont.includes(`id="fnref-${fn3.id}">3</sup>`));

  const { epubBuffer } = await compileProjectToEpub(reloadedCont, allDocs, [], [], tpl, { includeToc: false }, allFootnotes);
  const zip = new AdmZip(epubBuffer);
  const xhtmlTexts = zip
    .getEntries()
    .filter((e) => /\.(xhtml|html|htm)$/i.test(e.entryName))
    .map((e) => e.getData().toString('utf-8'))
    .join('\n');
  assert.ok(xhtmlTexts.includes('noteref'), `Expected EPUB noteref inside compiled EPUB`);
  assert.ok(xhtmlTexts.includes('First scholarly note.'));

  // 4. Deleting fn1 via HTTP DELETE removes only footnote & markers while preserving the full marked passage!
  const app = await createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const delRes = await fetch(`${baseUrl}/api/projects/${proj.id}/footnotes/${fn1.id}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);
    const delBody = (await delRes.json()) as { ok: boolean; updatedDocIds: string[] };
    assert.equal(delBody.ok, true);
    assert.ok(delBody.updatedDocIds.includes(ch1.id));

    const remainingFootnotes = await loadFootnotes(proj.id);
    assert.ok(!remainingFootnotes.some((f) => f.id === fn1.id));

    const ch1After = await loadDoc(proj.id, ch1.id);
    const ch1JsonStr = JSON.stringify(ch1After.doc);
    assert.ok(!ch1JsonStr.includes(fn1.id), 'Expected fn1 footnoteRef and footnoteAnchor mark to be stripped');
    const ch1Plain = tipTapToPlainText(ch1After.doc, buildResolveContext([], [], remainingFootnotes));
    assert.ok(
      ch1Plain.includes(longPhrase),
      `Expected marked phrase "${longPhrase}" to remain completely untouched, got: ${ch1Plain}`
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
