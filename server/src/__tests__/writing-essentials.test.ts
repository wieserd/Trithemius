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
  saveBlock,
  loadBlock,
  loadBlocks,
  upsertEntity,
  loadEntities,
  saveFootnote,
  createDocSnapshot,
  listDocSnapshots,
  collectDocImageAssets,
} = await import('../storage/projectStore.js');
const { createApp } = await import('../app.js');
const { ensureStarterTemplates, loadTemplate } = await import('../latex/templates.js');
const { serializeProjectToLatex } = await import('../latex/serializer.js');
const { tipTapToPlainText } = await import('../convert/tiptapHtml.js');
const { serializeProjectToPrintHtml } = await import('../print/htmlPrintEngine.js');
const { compileProjectToEpub } = await import('../epub/compiler.js');

async function startTestServer() {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { server, baseUrl };
}

test.after(async () => {
  await env.cleanup();
});

test('26. Find & Replace protects entities/footnotes, respects German whole-word & regex, and guards Reusable Blocks', async () => {
  const project = await createProject({ title: 'Find Replace Test', author: 'Test', withStarterDoc: false });
  const hero = await upsertEntity(project.id, { name: 'Fuchs', kind: 'character' });
  const fn = await saveFootnote(project.id, {
    anchorText: 'Fußnote',
    doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Fuchs in note' }] }] },
  });

  const { node: doc1 } = await createBinderNode(project.id, { title: 'Kapitel 1', type: 'doc' });
  await saveDoc(project.id, {
    id: doc1.id,
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Der alte Fuchs sah den ' },
            { type: 'entityRef', attrs: { entityId: hero.id, label: 'Fuchs' } },
            { type: 'text', text: ' und die ' },
            { type: 'text', text: 'große', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' größe neben dem ' },
            { type: 'text', text: 'groß', marks: [{ type: 'footnoteAnchor', attrs: { footnoteId: fn.id } }] },
            { type: 'footnoteRef', attrs: { footnoteId: fn.id } },
            { type: 'text', text: ' Haus-Nr. 12.' },
          ],
        },
      ],
    },
    synopsis: '',
    notes: '',
    updatedAt: new Date().toISOString(),
  });

  const blk = await saveBlock(project.id, {
    title: 'Prologue Block',
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ein Fuchs im Block.' }] }],
    },
  });

  const { server, baseUrl } = await startTestServer();
  try {
    // 1. Default search excludes Reusable Blocks
    const findDefaultRes = await fetch(`${baseUrl}/api/projects/${project.id}/find`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Fuchs', wholeWord: true }),
    });
    assert.equal(findDefaultRes.status, 200);
    const findDefault = (await findDefaultRes.json()) as {
      totalMatches: number;
      items: Array<{ id: string; kind: string; matches: Array<{ matchText: string }> }>;
    };
    assert.equal(findDefault.totalMatches, 1);
    assert.equal(findDefault.items.length, 1);
    assert.equal(findDefault.items[0].kind, 'doc');

    // 2. German whole-word matching ("groß" matches "groß", NOT "große")
    const findUmlautRes = await fetch(`${baseUrl}/api/projects/${project.id}/find`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'groß', matchCase: true, wholeWord: true }),
    });
    assert.equal(findUmlautRes.status, 200);
    const findUmlaut = (await findUmlautRes.json()) as { totalMatches: number };
    assert.equal(findUmlaut.totalMatches, 1);

    // 3. Invalid regex returns HTTP 400
    const badRegexRes = await fetch(`${baseUrl}/api/projects/${project.id}/find`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '[unclosed', regex: true }),
    });
    assert.equal(badRegexRes.status, 400);

    // 4. Replace across manuscript without includeBlocks preserves entityRef & footnoteRef & block
    const repDocRes = await fetch(`${baseUrl}/api/projects/${project.id}/replace`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'Fuchs',
        replacement: 'Wolf',
        wholeWord: true,
        includeBlocks: false,
      }),
    });
    assert.equal(repDocRes.status, 200);
    const repDoc = (await repDocRes.json()) as {
      replacedCount: number;
      affectedDocIds: string[];
      affectedBlockIds: string[];
    };
    assert.equal(repDoc.replacedCount, 1);
    assert.deepEqual(repDoc.affectedDocIds, [doc1.id]);
    assert.deepEqual(repDoc.affectedBlockIds, []);

    const updatedDoc = await loadDoc(project.id, doc1.id);
    const paraContent = updatedDoc.doc.content?.[0]?.content ?? [];
    assert.equal(paraContent[0]?.text, 'Der alte Wolf sah den ');
    assert.equal(paraContent[1]?.type, 'entityRef');
    assert.equal(paraContent[1]?.attrs?.entityId, hero.id);
    assert.ok(paraContent.some((n) => n.type === 'footnoteRef' && n.attrs?.footnoteId === fn.id));

    const untouchedBlock = await loadBlock(project.id, blk.id);
    assert.equal(untouchedBlock?.doc.content?.[0]?.content?.[0]?.text, 'Ein Fuchs im Block.');

    // 5. Regex capture replacement + includeBlocks: true updates block too
    const repWithBlocksRes = await fetch(`${baseUrl}/api/projects/${project.id}/replace`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'Fuchs',
        replacement: 'Luchs',
        includeBlocks: true,
      }),
    });
    assert.equal(repWithBlocksRes.status, 200);
    const repWithBlocks = (await repWithBlocksRes.json()) as {
      replacedCount: number;
      affectedBlockIds: string[];
    };
    assert.equal(repWithBlocks.replacedCount, 1);
    assert.deepEqual(repWithBlocks.affectedBlockIds, [blk.id]);
    const updatedBlock = await loadBlock(project.id, blk.id);
    assert.equal(updatedBlock?.doc.content?.[0]?.content?.[0]?.text, 'Ein Luchs im Block.');

    // 6. Regex capture group replacement ($1)
    const repRegexRes = await fetch(`${baseUrl}/api/projects/${project.id}/replace`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'Nr\\. (\\d+)',
        replacement: 'Nummer $1',
        regex: true,
      }),
    });
    assert.equal(repRegexRes.status, 200);
    const afterRegexDoc = await loadDoc(project.id, doc1.id);
    const lastText = afterRegexDoc.doc.content?.[0]?.content?.at(-1)?.text ?? '';
    assert.ok(lastText.includes('Nummer 12'));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('27. Split section at cursor & merge with next section (safe Trash)', async () => {
  const project = await createProject({ title: 'Split Merge Test', author: 'Test', withStarterDoc: false });
  const { node: sec } = await createBinderNode(project.id, {
    title: 'Long Chapter',
    type: 'doc',
    compileRole: 'chapter',
  });
  await saveDoc(project.id, {
    id: sec.id,
    doc: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'First half.' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Second half.' }] },
      ],
    },
    synopsis: 'Initial synopsis',
    notes: 'Initial note',
    updatedAt: new Date().toISOString(),
  });

  const { server, baseUrl } = await startTestServer();
  try {
    // 1. Split
    const splitRes = await fetch(`${baseUrl}/api/projects/${project.id}/nodes/${sec.id}/split`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        beforeDoc: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'First half.' }] }],
        },
        afterDoc: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Second half.' }] }],
        },
      }),
    });
    assert.equal(splitRes.status, 201);
    const splitBody = (await splitRes.json()) as {
      project: { binder: Array<{ id: string; title: string; compileRole?: string }> };
      newNode: { id: string; title: string };
    };
    assert.equal(splitBody.newNode.title, 'Long Chapter (Part 2)');
    assert.equal(splitBody.project.binder.length, 2);
    assert.equal(splitBody.project.binder[0].id, sec.id);
    assert.equal(splitBody.project.binder[1].id, splitBody.newNode.id);
    assert.equal(splitBody.project.binder[1].compileRole, 'chapter');

    const firstAfterSplit = await loadDoc(project.id, sec.id);
    const secondAfterSplit = await loadDoc(project.id, splitBody.newNode.id);
    assert.equal(firstAfterSplit.doc.content?.[0]?.content?.[0]?.text, 'First half.');
    assert.equal(secondAfterSplit.doc.content?.[0]?.content?.[0]?.text, 'Second half.');

    // Add synopsis/notes on part 2, then merge back
    await saveDoc(project.id, {
      ...secondAfterSplit,
      synopsis: 'Part 2 synopsis',
      notes: 'Part 2 note',
    });

    // 2. Merge
    const mergeRes = await fetch(`${baseUrl}/api/projects/${project.id}/nodes/${sec.id}/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetDocId: splitBody.newNode.id }),
    });
    assert.equal(mergeRes.status, 200);
    const mergeBody = (await mergeRes.json()) as {
      project: { binder: Array<{ id: string }>; trash: Array<{ id: string }> };
      mergedDoc: { doc: { content?: Array<{ content?: Array<{ text?: string }> }> }; synopsis: string; notes: string };
    };
    assert.equal(mergeBody.project.binder.length, 1);
    assert.equal(mergeBody.project.binder[0].id, sec.id);
    assert.ok(mergeBody.project.trash.some((t) => t.id === splitBody.newNode.id));
    assert.equal(mergeBody.mergedDoc.doc.content?.length, 2);
    assert.equal(mergeBody.mergedDoc.doc.content?.[0]?.content?.[0]?.text, 'First half.');
    assert.equal(mergeBody.mergedDoc.doc.content?.[1]?.content?.[0]?.text, 'Second half.');
    assert.ok(mergeBody.mergedDoc.synopsis.includes('Initial synopsis'));
    assert.ok(mergeBody.mergedDoc.synopsis.includes('Part 2 synopsis'));
    assert.ok(mergeBody.mergedDoc.notes.includes('Part 2 note'));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('28. AppSettings theme/typewriter/smartTypography & project goals/status/wordTarget persist', async () => {
  const project = await createProject({ title: 'Goals & Prefs Test', author: 'Test', withStarterDoc: true });
  const docId = project.binder[0].children![0].id;
  const { server, baseUrl } = await startTestServer();
  try {
    // AppSettings update
    const appRes = await fetch(`${baseUrl}/api/app-settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        theme: 'sepia',
        typewriterScroll: true,
        smartTypography: false,
      }),
    });
    assert.equal(appRes.status, 200);
    const appData = (await appRes.json()) as {
      settings: { theme: string; typewriterScroll: boolean; smartTypography: boolean };
    };
    assert.equal(appData.settings.theme, 'sepia');
    assert.equal(appData.settings.typewriterScroll, true);
    assert.equal(appData.settings.smartTypography, false);

    // Switch to dark and re-fetch
    await fetch(`${baseUrl}/api/app-settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: 'dark' }),
    });
    const getApp = await (await fetch(`${baseUrl}/api/app-settings`)).json();
    assert.equal(getApp.settings.theme, 'dark');

    // Project goals & smart typography preset
    const projRes = await fetch(`${baseUrl}/api/projects/${project.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        settings: {
          ...project.settings,
          smartTypographyPreset: 'guillemets-de',
          smartTypographyEnabled: true,
          goals: {
            bookWordTarget: 75000,
            dailySessionTarget: 750,
            wordsPerPage: 300,
          },
        },
      }),
    });
    assert.equal(projRes.status, 200);
    const reloadedProject = await loadProject(project.id);
    assert.equal(reloadedProject.settings.smartTypographyPreset, 'guillemets-de');
    assert.equal(reloadedProject.settings.smartTypographyEnabled, true);
    assert.equal(reloadedProject.settings.goals?.bookWordTarget, 75000);
    assert.equal(reloadedProject.settings.goals?.dailySessionTarget, 750);
    assert.equal(reloadedProject.settings.goals?.wordsPerPage, 300);

    // Doc status & wordTarget
    const docRes = await fetch(`${baseUrl}/api/projects/${project.id}/docs/${docId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'revised',
        wordTarget: 2500,
      }),
    });
    assert.equal(docRes.status, 200);
    const reloadedDoc = await loadDoc(project.id, docId);
    assert.equal(reloadedDoc.status, 'revised');
    assert.equal(reloadedDoc.wordTarget, 2500);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('29. Snapshots / Version History: manual, daily auto, safety triggers, auto-pruning & undoable restore', async () => {
  const project = await createProject({ title: 'Snapshots Test', author: 'Test', withStarterDoc: false });
  const { node: sec1 } = await createBinderNode(project.id, { title: 'Chapter One', type: 'doc' });

  await saveDoc(project.id, {
    id: sec1.id,
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Original alpha text.' }] }],
    },
    synopsis: 'Alpha synopsis',
    notes: 'Alpha notes',
    status: 'draft',
    wordTarget: 1200,
    updatedAt: new Date().toISOString(),
  });

  const { server, baseUrl } = await startTestServer();
  try {
    // 1. Manual snapshot
    const manualRes = await fetch(`${baseUrl}/api/projects/${project.id}/docs/${sec1.id}/snapshots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: 'First milestone' }),
    });
    assert.equal(manualRes.status, 201);
    const { snapshot: manualSnap } = (await manualRes.json()) as {
      snapshot: { id: string; label: string; auto?: boolean; wordCount: number };
    };
    assert.equal(manualSnap.label, 'First milestone');
    assert.ok(!manualSnap.auto);
    assert.equal(manualSnap.wordCount, 3);

    // 2. Daily auto-snapshot on first edit via PUT /docs/:docId
    const edit1Res = await fetch(`${baseUrl}/api/projects/${project.id}/docs/${sec1.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doc: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Updated beta text.' }] }],
        },
      }),
    });
    assert.equal(edit1Res.status, 200);

    const list1 = (await (await fetch(`${baseUrl}/api/projects/${project.id}/docs/${sec1.id}/snapshots`)).json()) as {
      snapshots: Array<{ id: string; label: string; auto?: boolean }>;
    };
    const dailySnaps = list1.snapshots.filter((s) => s.auto === true && s.label.startsWith('Daily — '));
    assert.equal(dailySnaps.length, 1);
    const dailyDetailRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/docs/${sec1.id}/snapshots/${dailySnaps[0].id}`
    );
    assert.equal(dailyDetailRes.status, 200);
    const dailyDetail = (await dailyDetailRes.json()) as {
      snapshot: { doc: { content?: Array<{ content?: Array<{ text?: string }> }> } };
    };
    assert.equal(dailyDetail.snapshot.doc.content?.[0]?.content?.[0]?.text, 'Original alpha text.');

    // 3. Second edit same day does NOT duplicate daily snapshot
    const edit2Res = await fetch(`${baseUrl}/api/projects/${project.id}/docs/${sec1.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doc: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Third gamma text.' }] }],
        },
      }),
    });
    assert.equal(edit2Res.status, 200);
    const list2 = (await (await fetch(`${baseUrl}/api/projects/${project.id}/docs/${sec1.id}/snapshots`)).json()) as {
      snapshots: Array<{ id: string; label: string; auto?: boolean }>;
    };
    assert.equal(list2.snapshots.filter((s) => s.auto === true && s.label.startsWith('Daily — ')).length, 1);

    // 4. Replace All creates "Before Replace All" safety snapshot
    const replaceRes = await fetch(`${baseUrl}/api/projects/${project.id}/replace`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'gamma', replacement: 'delta' }),
    });
    assert.equal(replaceRes.status, 200);
    const list3 = (await (await fetch(`${baseUrl}/api/projects/${project.id}/docs/${sec1.id}/snapshots`)).json()) as {
      snapshots: Array<{ id: string; label: string; auto?: boolean }>;
    };
    assert.ok(list3.snapshots.some((s) => s.auto === true && s.label === 'Before Replace All'));

    // 5. Split & Merge safety snapshots
    const splitRes = await fetch(`${baseUrl}/api/projects/${project.id}/nodes/${sec1.id}/split`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        beforeDoc: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Third' }] }],
        },
        afterDoc: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'delta text.' }] }],
        },
      }),
    });
    assert.equal(splitRes.status, 201);
    const splitBody = (await splitRes.json()) as { newNode: { id: string } };
    const list4 = (await (await fetch(`${baseUrl}/api/projects/${project.id}/docs/${sec1.id}/snapshots`)).json()) as {
      snapshots: Array<{ id: string; label: string; auto?: boolean }>;
    };
    assert.ok(list4.snapshots.some((s) => s.auto === true && s.label === 'Before split'));

    const mergeRes = await fetch(`${baseUrl}/api/projects/${project.id}/nodes/${sec1.id}/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetDocId: splitBody.newNode.id }),
    });
    assert.equal(mergeRes.status, 200);
    const list5 = (await (await fetch(`${baseUrl}/api/projects/${project.id}/docs/${sec1.id}/snapshots`)).json()) as {
      snapshots: Array<{ id: string; label: string; auto?: boolean }>;
    };
    assert.ok(list5.snapshots.some((s) => s.auto === true && s.label === 'Before merge'));

    // 6. Undoable Restore
    const restoreRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/docs/${sec1.id}/snapshots/${manualSnap.id}/restore`,
      { method: 'POST' }
    );
    assert.equal(restoreRes.status, 200);
    const restoreBody = (await restoreRes.json()) as {
      backupSnapshot: { label: string; auto?: boolean };
    };
    assert.equal(restoreBody.backupSnapshot.label, 'Before restore');
    assert.equal(restoreBody.backupSnapshot.auto, true);

    const restoredDoc = await loadDoc(project.id, sec1.id);
    assert.equal(restoredDoc.doc.content?.[0]?.content?.[0]?.text, 'Original alpha text.');
    assert.equal(restoredDoc.synopsis, 'Alpha synopsis');
    assert.equal(restoredDoc.notes, 'Alpha notes');
    assert.equal(restoredDoc.status, 'draft');
    assert.equal(restoredDoc.wordTarget, 1200);

    // 7. Auto-pruning (>20 auto snapshots) preserves manual snapshots
    for (let i = 1; i <= 22; i += 1) {
      await createDocSnapshot(project.id, sec1.id, { label: `Auto #${i}`, auto: true });
    }
    const afterPrune = await listDocSnapshots(project.id, sec1.id);
    const autoCount = afterPrune.filter((s) => s.auto === true).length;
    assert.equal(autoCount, 20);
    assert.ok(afterPrune.some((s) => s.id === manualSnap.id && s.label === 'First milestone'));

    // 8. Delete snapshot
    const delRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/docs/${sec1.id}/snapshots/${manualSnap.id}`,
      { method: 'DELETE' }
    );
    assert.equal(delRes.status, 200);
    const delBody = (await delRes.json()) as { ok: boolean };
    assert.equal(delBody.ok, true);

    const missingRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/docs/${sec1.id}/snapshots/${manualSnap.id}`
    );
    assert.equal(missingRes.status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('30. Inline Editorial Comments: CRUD, locations, strict non-printing across LaTeX/HTML/EPUB, non-destructive delete', async () => {
  await ensureStarterTemplates();
  const project = await createProject({ title: 'Comments Test', author: 'Test', withStarterDoc: false });
  const { node: sec } = await createBinderNode(project.id, { title: 'Opening Scene', type: 'doc' });

  const { server, baseUrl } = await startTestServer();
  try {
    // 1. Create comment
    const createRes = await fetch(`${baseUrl}/api/projects/${project.id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        anchorText: 'secret phrase',
        body: 'TODO_DO_NOT_PRINT_CHECK_FACT',
        color: 'rose',
      }),
    });
    assert.equal(createRes.status, 201);
    const { comment } = (await createRes.json()) as {
      comment: { id: string; color: string; resolved: boolean };
    };
    assert.equal(comment.color, 'rose');
    assert.equal(comment.resolved, false);

    // 2. Attach commentAnchor mark in doc
    await saveDoc(project.id, {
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
              { type: 'text', text: 'Before ' },
              {
                type: 'text',
                text: 'secret phrase',
                marks: [{ type: 'commentAnchor', attrs: { commentId: comment.id, color: 'rose', resolved: false } }],
              },
              { type: 'text', text: ' after.' },
            ],
          },
        ],
      },
    });

    // 3. Verify GET /comments + locations
    const listRes = await fetch(`${baseUrl}/api/projects/${project.id}/comments`);
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as {
      comments: Array<{ id: string }>;
      locations: Array<{ commentId: string; docId: string }>;
    };
    assert.ok(listBody.comments.some((c) => c.id === comment.id));
    const loc = listBody.locations.find((l) => l.commentId === comment.id);
    assert.ok(loc);
    assert.equal(loc.docId, sec.id);

    // 4. Update comment (resolve + change color & body)
    const updateRes = await fetch(`${baseUrl}/api/projects/${project.id}/comments/${comment.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resolved: true,
        body: 'TODO_DO_NOT_PRINT_UPDATED',
        color: 'green',
      }),
    });
    assert.equal(updateRes.status, 200);
    const { comment: updatedComment } = (await updateRes.json()) as {
      comment: { resolved: boolean; color: string; body: string };
    };
    assert.equal(updatedComment.resolved, true);
    assert.equal(updatedComment.color, 'green');
    assert.equal(updatedComment.body, 'TODO_DO_NOT_PRINT_UPDATED');

    // 5. Strict non-printing check across LaTeX, Print HTML, and EPUB
    const reloadedProject = await loadProject(project.id);
    const docs = await loadAllDocs(project.id);
    const entities = await loadEntities(project.id);
    const blocks = await loadBlocks(project.id);
    const { detail: tpl } = await loadTemplate('kdp-paperback-6x9');

    const tex = serializeProjectToLatex(reloadedProject, docs, entities, blocks, tpl, { includeToc: false });
    assert.ok(tex.includes('Before secret phrase after.'));
    assert.ok(!tex.includes('TODO_DO_NOT_PRINT'));
    assert.ok(!tex.includes('commentAnchor'));
    assert.ok(!tex.includes(comment.id));

    const html = serializeProjectToPrintHtml(reloadedProject, docs, entities, blocks, tpl, { includeToc: false });
    assert.ok(html.includes('Before secret phrase after.'));
    assert.ok(!html.includes('TODO_DO_NOT_PRINT'));
    assert.ok(!html.includes('commentAnchor'));
    assert.ok(!html.includes(comment.id));

    const { epubBuffer } = await compileProjectToEpub(reloadedProject, docs, entities, blocks, tpl, {
      includeToc: false,
    });
    const zip = new AdmZip(epubBuffer);
    const allXhtml = zip
      .getEntries()
      .filter((e) => e.entryName.endsWith('.xhtml') || e.entryName.endsWith('.html'))
      .map((e) => e.getData().toString('utf-8'))
      .join('\n');
    assert.ok(allXhtml.includes('Before secret phrase after.'));
    assert.ok(!allXhtml.includes('TODO_DO_NOT_PRINT'));
    assert.ok(!allXhtml.includes('commentAnchor'));
    assert.ok(!allXhtml.includes(comment.id));

    // 6. Non-destructive DELETE preserves prose and removes commentAnchor mark
    const delRes = await fetch(`${baseUrl}/api/projects/${project.id}/comments/${comment.id}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);
    const delBody = (await delRes.json()) as {
      deleted: boolean;
      removedMarkers: number;
      updatedDocIds: string[];
    };
    assert.equal(delBody.deleted, true);
    assert.equal(delBody.removedMarkers, 1);
    assert.deepEqual(delBody.updatedDocIds, [sec.id]);

    const afterDeleteDoc = await loadDoc(project.id, sec.id);
    const paraNodes = afterDeleteDoc.doc.content?.[0]?.content ?? [];
    assert.equal(paraNodes.map((n) => n.text ?? '').join(''), 'Before secret phrase after.');
    const middleNode = paraNodes.find((n) => n.text === 'secret phrase');
    assert.ok(middleNode);
    assert.ok(!middleNode.marks?.some((m) => m.type === 'commentAnchor'));

    const missingCommentRes = await fetch(`${baseUrl}/api/projects/${project.id}/comments/${comment.id}`);
    assert.equal(missingCommentRes.status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('31. Section Inspector Metadata: synopsis, notes, draft status & wordTarget round-trip across save, snapshot restore & merge', async () => {
  const project = await createProject({ title: 'Inspector Metadata Test', author: 'Test', withStarterDoc: false });
  const { node: d1 } = await createBinderNode(project.id, { title: 'Section 1', type: 'doc' });
  const { node: d2 } = await createBinderNode(project.id, { title: 'Section 2', type: 'doc' });

  const { server, baseUrl } = await startTestServer();
  try {
    // 1. Save metadata on d1
    const put1Res = await fetch(`${baseUrl}/api/projects/${project.id}/docs/${d1.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        synopsis: 'Chapter 1 summary',
        notes: 'Check date 1499',
        status: 'outline',
        wordTarget: 1500,
        doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Part A.' }] }] },
      }),
    });
    assert.equal(put1Res.status, 200);

    // 2. Take manual snapshot s1
    const snapRes = await fetch(`${baseUrl}/api/projects/${project.id}/docs/${d1.id}/snapshots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: 'Outline State' }),
    });
    assert.equal(snapRes.status, 201);
    const { snapshot: s1 } = (await snapRes.json()) as { snapshot: { id: string } };

    // 3. Mutate d1 metadata
    const put2Res = await fetch(`${baseUrl}/api/projects/${project.id}/docs/${d1.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'final',
        wordTarget: 3000,
        synopsis: 'Changed',
        notes: 'Changed notes',
      }),
    });
    assert.equal(put2Res.status, 200);
    const mutated = await loadDoc(project.id, d1.id);
    assert.equal(mutated.status, 'final');
    assert.equal(mutated.wordTarget, 3000);
    assert.equal(mutated.synopsis, 'Changed');
    assert.equal(mutated.notes, 'Changed notes');

    // 4. Restore s1 & verify metadata restored
    const restoreRes = await fetch(`${baseUrl}/api/projects/${project.id}/docs/${d1.id}/snapshots/${s1.id}/restore`, {
      method: 'POST',
    });
    assert.equal(restoreRes.status, 200);
    const restored = await loadDoc(project.id, d1.id);
    assert.equal(restored.status, 'outline');
    assert.equal(restored.wordTarget, 1500);
    assert.equal(restored.synopsis, 'Chapter 1 summary');
    assert.equal(restored.notes, 'Check date 1499');

    // 5. Save d2 & merge d1 + d2
    const putD2Res = await fetch(`${baseUrl}/api/projects/${project.id}/docs/${d2.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        synopsis: 'Chapter 2 summary',
        notes: 'Add quote',
        status: 'draft',
        wordTarget: 800,
        doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Part B.' }] }] },
      }),
    });
    assert.equal(putD2Res.status, 200);

    const mergeRes = await fetch(`${baseUrl}/api/projects/${project.id}/nodes/${d1.id}/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetDocId: d2.id }),
    });
    assert.equal(mergeRes.status, 200);
    const { mergedDoc } = (await mergeRes.json()) as {
      mergedDoc: { status?: string; wordTarget?: number; synopsis: string; notes: string };
    };
    assert.equal(mergedDoc.status, 'outline');
    assert.equal(mergedDoc.wordTarget, 1500);
    assert.ok(mergedDoc.synopsis.includes('Chapter 1 summary'));
    assert.ok(mergedDoc.synopsis.includes('Chapter 2 summary'));
    assert.ok(mergedDoc.notes.includes('Check date 1499'));
    assert.ok(mergedDoc.notes.includes('Add quote'));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('32. AppSettings Speech-to-Text dictationEnabled defaults to true and dictationLanguage persists & normalizes', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    // 1. Defaults (note: Test 28 mutated other settings, so reset via PATCH first or check initial defaults directly if fresh)
    const { getDefaultAppSettings, normalizeAppSettings } = await import('../storage/appSettingsStore.js');
    const defaults = getDefaultAppSettings();
    assert.equal(defaults.dictationEnabled, true);
    assert.equal(defaults.dictationLanguage, 'auto');

    // Normalize invalid locale safely back to 'auto'
    const normalizedInvalid = normalizeAppSettings({
      dictationEnabled: true,
      dictationLanguage: 'fr-FR' as never,
    });
    assert.equal(normalizedInvalid.dictationLanguage, 'auto');

    // 2. Round-trip via GET & PATCH /api/app-settings
    const initialRes = await fetch(`${baseUrl}/api/app-settings`);
    assert.equal(initialRes.status, 200);
    const initialJson = (await initialRes.json()) as {
      settings: { dictationEnabled: boolean; dictationLanguage: string };
    };
    assert.equal(typeof initialJson.settings.dictationEnabled, 'boolean');
    assert.equal(initialJson.settings.dictationLanguage, 'auto');

    const patchDeRes = await fetch(`${baseUrl}/api/app-settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dictationEnabled: false, dictationLanguage: 'de-DE' }),
    });
    assert.equal(patchDeRes.status, 200);
    const afterDe = (await patchDeRes.json()) as {
      settings: { dictationEnabled: boolean; dictationLanguage: string };
    };
    assert.equal(afterDe.settings.dictationEnabled, false);
    assert.equal(afterDe.settings.dictationLanguage, 'de-DE');

    // Switch back on with en-GB and confirm GET persists
    const patchGbRes = await fetch(`${baseUrl}/api/app-settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dictationEnabled: true, dictationLanguage: 'en-GB' }),
    });
    assert.equal(patchGbRes.status, 200);

    const getAgain = (await (await fetch(`${baseUrl}/api/app-settings`)).json()) as {
      settings: { dictationEnabled: boolean; dictationLanguage: string };
    };
    assert.equal(getAgain.settings.dictationEnabled, true);
    assert.equal(getAgain.settings.dictationLanguage, 'en-GB');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('33. Batch Trash moves multiple selected nodes & folders atomically with ancestor deduplication', async () => {
  const project = await createProject({ title: 'Batch Trash Test', author: 'Test', withStarterDoc: false });
  const { node: keepDoc } = await createBinderNode(project.id, { title: 'Keep Me', type: 'doc' });
  const { node: dropDoc } = await createBinderNode(project.id, { title: 'Drop Doc', type: 'doc' });
  const { node: chFolder } = await createBinderNode(project.id, { title: 'Drop Chapter', type: 'folder' });
  const { node: nestedDoc } = await createBinderNode(project.id, {
    title: 'Nested Scene',
    type: 'doc',
    parentId: chFolder.id,
  });

  const { server, baseUrl } = await startTestServer();
  try {
    // 1. Empty array returns HTTP 400
    const badRes = await fetch(`${baseUrl}/api/projects/${project.id}/nodes/batch-trash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodeIds: [] }),
    });
    assert.equal(badRes.status, 400);

    // 2. Selecting dropDoc, chFolder, and nestedDoc (child of chFolder) moves chFolder intact once
    const res = await fetch(`${baseUrl}/api/projects/${project.id}/nodes/batch-trash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodeIds: [dropDoc.id, chFolder.id, nestedDoc.id] }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      trashedCount: number;
      project: {
        binder: Array<{ id: string }>;
        trash: Array<{ id: string; children?: Array<{ id: string }> }>;
      };
    };

    assert.equal(body.trashedCount, 2);
    assert.deepEqual(
      body.project.binder.map((n) => n.id),
      [keepDoc.id]
    );
    assert.equal(body.project.trash.length, 2);
    const trashedFolder = body.project.trash.find((n) => n.id === chFolder.id);
    assert.ok(trashedFolder);
    assert.equal(trashedFolder.children?.length, 1);
    assert.equal(trashedFolder.children?.[0]?.id, nestedDoc.id);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('34. Inline Images (docImage), Tables (simpleTable), PlainText/LaTeX/HTML/EPUB Serialization & WritingHistory', async () => {
  await ensureStarterTemplates();
  const project = await createProject({ title: 'Phase 1 Test', author: 'Daniel Wieser', withStarterDoc: false });
  const { node: ch1 } = await createBinderNode(project.id, { title: 'Chapter One', type: 'doc' });
  const { server, baseUrl } = await startTestServer();
  try {
    // 1. Upload inline PNG image via multipart POST /assets/image
    const pngBytes = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63606060000000040001f61738550000000049454e44ae426082',
      'hex'
    );
    const form = new FormData();
    form.append('file', new Blob([pngBytes], { type: 'image/png' }), 'diagram.png');
    const upRes = await fetch(`${baseUrl}/api/projects/${project.id}/assets/image`, {
      method: 'POST',
      body: form,
    });
    assert.equal(upRes.status, 200);
    const uploaded = (await upRes.json()) as { filename: string; url: string };
    assert.match(uploaded.filename, /^img-.*\.png$/);

    const fetchImg = await fetch(`${baseUrl}${uploaded.url}`);
    assert.equal(fetchImg.status, 200);
    const fetchedBuf = Buffer.from(await fetchImg.arrayBuffer());
    assert.deepEqual(fetchedBuf, pngBytes);

    // 2. Save document with docImage + simpleTable (including special LaTeX chars)
    await saveDoc(project.id, {
      id: ch1.id,
      synopsis: '',
      notes: '',
      updatedAt: new Date().toISOString(),
      doc: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Opening text before visual artifacts.' }] },
          {
            type: 'docImage',
            attrs: {
              filename: uploaded.filename,
              size: 'medium',
              caption: 'Diagram & Schema #1',
              showCaption: true,
            },
          },
          {
            type: 'simpleTable',
            attrs: {
              hasHeader: true,
              caption: 'Metrics 100% Complete',
              rows: [
                ['Scene & Beat', 'Words & %'],
                ['Prologue', '1,200'],
              ],
            },
          },
        ],
      },
    });

    const compiledProject = await loadProject(project.id);
    const docs = await loadAllDocs(project.id);
    const blocks = await loadBlocks(project.id);
    const entities = await loadEntities(project.id);
    const { detail: tpl } = await loadTemplate(compiledProject.settings.defaultTemplateId, project.id);

    const collected = collectDocImageAssets(project.id, docs, blocks);
    assert.equal(collected.length, 1);
    assert.equal(collected[0].fileName, uploaded.filename);

    // 3. Plain text includes table cell text
    const chDoc = docs.get(ch1.id);
    assert.ok(chDoc);
    const plain = tipTapToPlainText(chDoc.doc);
    assert.match(plain, /Prologue \| 1,200/);

    // 4. LaTeX output contains \includegraphics and escaped \begin{tabular}
    const tex = serializeProjectToLatex(compiledProject, docs, entities, blocks, tpl, {});
    assert.ok(tex.includes(`\\includegraphics[width=0.55\\textwidth,height=0.45\\textheight,keepaspectratio]{${uploaded.filename}}`));
    assert.ok(tex.includes('\\begin{tabular}{|l|l|}'));
    assert.ok(tex.includes('\\textbf{Scene \\& Beat} & \\textbf{Words \\& \\%}'));
    assert.ok(tex.includes('Prologue & 1,200'));

    // 5. HTML output contains doc-image-figure & doc-table
    const html = serializeProjectToPrintHtml(compiledProject, docs, entities, blocks, tpl, {});
    assert.ok(html.includes(`class="entity-figure doc-image-figure size-medium"`));
    assert.ok(html.includes(uploaded.filename));
    assert.ok(html.includes(`<table class="doc-table"><thead><tr><th>Scene &amp; Beat</th><th>Words &amp; %</th></tr></thead>`));

    // 6. EPUB bundles image asset + table HTML
    const { epubBuffer } = await compileProjectToEpub(compiledProject, docs, entities, blocks, tpl, {});
    const epubZip = new AdmZip(epubBuffer);
    const names = epubZip.getEntries().map((e) => e.entryName);
    assert.ok(names.some((n) => n.endsWith('.png')), `EPUB should include inline docImage (.png), got: ${names.join(', ')}`);
    const epubHtml = epubZip
      .getEntries()
      .filter((e) => e.entryName.endsWith('.xhtml') || e.entryName.endsWith('.html'))
      .map((e) => e.getData().toString('utf-8'))
      .join('\n');
    assert.ok(epubHtml.includes('doc-table') && epubHtml.includes('Prologue'));

    // 7. WritingHistory persists on project.settings.goals via PATCH /api/projects/:id
    const fresh = await loadProject(project.id);
    const patchRes = await fetch(`${baseUrl}/api/projects/${project.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        settings: {
          ...fresh.settings,
          goals: {
            dailySessionTarget: 500,
            bookWordTarget: 60000,
            wordsPerPage: 275,
            writingHistory: [
              { date: '2026-12-13', wordsAdded: 620, totalWords: 1200 },
              { date: '2026-12-14', wordsAdded: 540, totalWords: 1740 },
            ],
          },
        },
      }),
    });
    assert.equal(patchRes.status, 200);
    const reloaded = await loadProject(project.id);
    assert.equal(reloaded.settings.goals?.writingHistory?.length, 2);
    assert.equal(reloaded.settings.goals?.writingHistory?.[1]?.wordsAdded, 540);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('35. Phase 2 Editing Studio: DE/EN Prose Analyzer, Track Changes Export Safety, Checklists & AppSettings', async () => {
  const { analyzeProse } = await import('../../../client/src/utils/proseAnalyzer.ts');

  // 1. German prose analysis (auto-detect DE, fillers, repetition, passive, long sentences, readability)
  const deSample =
    'Der alte Chronist saß eigentlich am Tisch und dachte irgendwie über den Tisch nach. ' +
    'Das Manuskript wurde von dem Schreiber sorgfältig geschrieben, bevor er plötzlich leise flüsterte: ' +
    'Dies ist ein ungewöhnlich langer und verschachtelter Satz über mittelalterliche Klöster, Pergamente, geheime Schriften, ' +
    'bibliothekarische Ordnung, verborgene Kammern und die lange Geschichte Europas im späten fünfzehnten Jahrhundert.';
  const deReport = analyzeProse(deSample, 'auto');
  assert.equal(deReport.language, 'de');
  assert.ok(deReport.counts.filler >= 2, 'Expected DE filler detections');
  assert.ok(deReport.counts.repetition >= 1, 'Expected DE proximity repetition');
  assert.ok(deReport.counts.passive >= 1, 'Expected DE passive voice');
  assert.ok(deReport.counts.longSentence >= 1, 'Expected DE long sentence detection');
  assert.ok(deReport.counts.dialogueTag >= 1, 'Expected DE dialogue tag detection');
  assert.ok(deReport.fleschScore >= 0 && deReport.fleschScore <= 100);
  assert.ok(deReport.secondaryLabel.includes('WSTF'));
  assert.ok(deReport.topWords.length > 0);

  // 2. English prose analysis (auto-detect EN, fillers, passive, weak adverbs, dialogue tags)
  const enSample =
    'She actually walked into the quiet room, which was cleaned by the caretakers, and quickly whispered softly. ' +
    'The quiet corridor looked very empty, and basically every lantern was extinguished before midnight.';
  const enReport = analyzeProse(enSample, 'auto');
  assert.equal(enReport.language, 'en');
  assert.ok(enReport.counts.filler >= 2);
  assert.ok(enReport.counts.passive >= 1);
  assert.ok(enReport.counts.adverb >= 2);
  assert.ok(enReport.counts.dialogueTag >= 1);
  assert.ok(enReport.secondaryLabel.includes('Flesch-Kincaid'));

  // 3. Track Changes export safety: revDelete omitted in PlainText/LaTeX/HTML, revInsert kept cleanly
  await ensureStarterTemplates();
  const project = await createProject({ title: 'Editing Studio Test', author: 'Editor', withStarterDoc: false });
  const { node: ch1 } = await createBinderNode(project.id, { title: 'Draft One', type: 'doc' });

  await saveDoc(project.id, {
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
            { type: 'text', text: 'Keep ' },
            {
              type: 'text',
              text: 'SCRAPPED_WORD ',
              marks: [{ type: 'revDelete', attrs: { revId: 'r1', at: '2026-12-14T00:00:00Z' } }],
            },
            {
              type: 'text',
              text: 'REVISED_WORD',
              marks: [{ type: 'revInsert', attrs: { revId: 'r2', at: '2026-12-14T00:00:01Z' } }],
            },
            { type: 'text', text: ' end.' },
          ],
        },
      ],
    },
  });

  const updatedProject = await loadProject(project.id);
  const docs = await loadAllDocs(project.id);
  const blocks = await loadBlocks(project.id);
  const entities = await loadEntities(project.id);
  const { detail: tpl } = await loadTemplate(updatedProject.settings.defaultTemplateId, project.id);

  const plain = tipTapToPlainText(docs.get(ch1.id)!.doc);
  assert.ok(plain.includes('REVISED_WORD'));
  assert.ok(!plain.includes('SCRAPPED_WORD'), 'revDelete text must not appear in plain text');

  const tex = serializeProjectToLatex(updatedProject, docs, entities, blocks, tpl, {});
  assert.ok(tex.includes('REVISED\\_WORD'));
  assert.ok(!tex.includes('SCRAPPED'), 'revDelete text must not appear in LaTeX');

  const html = serializeProjectToPrintHtml(updatedProject, docs, entities, blocks, tpl, {});
  assert.ok(html.includes('REVISED_WORD'));
  assert.ok(!html.includes('SCRAPPED_WORD'), 'revDelete text must not appear in print HTML');

  // 4. Editorial checklists & AppSettings editingStudioEnabled persist over HTTP
  const { server, baseUrl } = await startTestServer();
  try {
    const patchProj = await fetch(`${baseUrl}/api/projects/${project.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        settings: {
          ...updatedProject.settings,
          editorialChecklists: [
            { id: 'c1', pass: 'prose', label: 'Cut redundant qualifiers', done: true, docId: ch1.id },
          ],
        },
      }),
    });
    assert.equal(patchProj.status, 200);
    const reloadedProj = await loadProject(project.id);
    assert.equal(reloadedProj.settings.editorialChecklists?.length, 1);
    assert.equal(reloadedProj.settings.editorialChecklists?.[0]?.done, true);

    const patchSettings = await fetch(`${baseUrl}/api/app-settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ editingStudioEnabled: false }),
    });
    assert.equal(patchSettings.status, 200);
    const body = (await patchSettings.json()) as { settings: { editingStudioEnabled: boolean } };
    assert.equal(body.settings.editingStudioEnabled, false);

    // Restore default enabled state
    await fetch(`${baseUrl}/api/app-settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ editingStudioEnabled: true }),
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
