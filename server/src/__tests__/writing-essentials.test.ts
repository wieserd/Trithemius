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
import { setupTestEnv } from './helpers/testEnv.js';

const env = await setupTestEnv();

const {
  createProject,
  createBinderNode,
  loadProject,
  loadDoc,
  saveDoc,
  saveBlock,
  loadBlock,
  upsertEntity,
  saveFootnote,
} = await import('../storage/projectStore.js');
const { createApp } = await import('../app.js');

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
