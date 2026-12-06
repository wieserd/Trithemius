import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import AdmZip from 'adm-zip';
import { setupTestEnv } from './helpers/testEnv.js';

const env = await setupTestEnv();

const {
  createProject,
  createBinderNode,
  loadProject,
  loadAllDocs,
  loadDoc,
  saveDoc,
  upsertEntity,
  loadEntities,
  saveEntityPortrait,
  clearEntityPortrait,
  getEntityPortraitPath,
  saveBlock,
  loadBlock,
  loadBlocks,
  exportBlocksJson,
  importBlocksJson,
  convertBinderNodeToBlock,
  computeUsageStats,
  buildResolveContext,
} = await import('../storage/projectStore.js');
const { tipTapToHtml, tipTapToPlainText } = await import('../convert/tiptapHtml.js');
const { scanUnlinkedEntityMentions, linkUnlinkedEntityMentions } = await import('../convert/entityMentions.js');
const { ensureStarterTemplates, loadTemplate } = await import('../latex/templates.js');
const { escapeLatex, serializeProjectToLatex } = await import('../latex/serializer.js');
const { compileLatexToPdf } = await import('../latex/compiler.js');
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
