/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { Extension, Mark, mergeAttributes } from '@tiptap/core';
import type { Editor as TipTapEditor } from '@tiptap/react';
import type { MarkType } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';

export interface RevisionEntry {
  id: string;
  kind: 'insert' | 'delete';
  from: number;
  to: number;
  text: string;
  at: string;
}

export interface EditorEditingController {
  docId: string;
  jumpToSnippet: (snippet: string, occurrenceIndex?: number) => boolean;
  jumpToRange: (from: number, to: number) => void;
  listRevisions: () => RevisionEntry[];
  acceptRevision: (entry: RevisionEntry) => void;
  rejectRevision: (entry: RevisionEntry) => void;
  acceptAllRevisions: () => void;
  rejectAllRevisions: () => void;
}

export const RevInsertMark = Mark.create({
  name: 'revInsert',
  inclusive: false,

  addAttributes() {
    return {
      revId: { default: '' },
      at: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'ins[data-rev-insert]',
        getAttrs: (el) => {
          if (typeof el === 'string') return false;
          return {
            revId: el.getAttribute('data-rev-id') || '',
            at: el.getAttribute('data-rev-at') || '',
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'ins',
      mergeAttributes(HTMLAttributes, {
        class: 'rev-insert',
        'data-rev-insert': '1',
        'data-rev-id': HTMLAttributes.revId || '',
        'data-rev-at': HTMLAttributes.at || '',
      }),
      0,
    ];
  },
});

export const RevDeleteMark = Mark.create({
  name: 'revDelete',
  inclusive: false,

  addAttributes() {
    return {
      revId: { default: '' },
      at: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'del[data-rev-delete]',
        getAttrs: (el) => {
          if (typeof el === 'string') return false;
          return {
            revId: el.getAttribute('data-rev-id') || '',
            at: el.getAttribute('data-rev-at') || '',
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'del',
      mergeAttributes(HTMLAttributes, {
        class: 'rev-delete',
        'data-rev-delete': '1',
        'data-rev-id': HTMLAttributes.revId || '',
        'data-rev-at': HTMLAttributes.at || '',
      }),
      0,
    ];
  },
});

function genRevId(): string {
  return `rev-${Math.random().toString(36).slice(2, 10)}`;
}

const trackChangesPluginKey = new PluginKey('trithemiusTrackChanges');

export interface TrackChangesOptions {
  enabledRef: { current: boolean };
}

export const TrackChangesExtension = Extension.create<TrackChangesOptions>({
  name: 'trackChanges',

  addOptions() {
    return {
      enabledRef: { current: false },
    };
  },

  addProseMirrorPlugins() {
    const enabledRef = this.options.enabledRef;

    return [
      new Plugin({
        key: trackChangesPluginKey,
        props: {
          handleTextInput(view, from, to, text) {
            if (!enabledRef.current) return false;
            const { state } = view;
            const revInsType = state.schema.marks.revInsert;
            const revDelType = state.schema.marks.revDelete;
            if (!revInsType || !revDelType) return false;

            const tr = state.tr;
            const now = new Date().toISOString();

            // Determine revId (coalesce adjacent revInsert characters cleanly)
            let revId = genRevId();
            if (from === to) {
              const $from = state.doc.resolve(from);
              const before = $from.nodeBefore;
              const existingIns = before?.marks.find((m) => m.type === revInsType);
              if (existingIns && existingIns.attrs?.revId) {
                revId = String(existingIns.attrs.revId);
              }
            }

            if (from === to) {
              tr.insertText(text, from, to);
              tr.addMark(from, from + text.length, revInsType.create({ revId, at: now }));
              view.dispatch(tr);
              return true;
            }

            // Selection replacement: delete already-inserted spans genuinely, mark untouched text as revDelete
            const delSegments: Array<{ from: number; to: number }> = [];
            const trueDeleteSegments: Array<{ from: number; to: number }> = [];
            state.doc.nodesBetween(from, to, (node, pos) => {
              if (!node.isText) return true;
              const sFrom = Math.max(from, pos);
              const sTo = Math.min(to, pos + node.nodeSize);
              if (sTo <= sFrom) return false;
              if (node.marks.some((m) => m.type === revInsType)) {
                trueDeleteSegments.push({ from: sFrom, to: sTo });
              } else if (!node.marks.some((m) => m.type === revDelType)) {
                delSegments.push({ from: sFrom, to: sTo });
              }
              return false;
            });

            const delId = genRevId();
            for (const seg of delSegments) {
              tr.addMark(seg.from, seg.to, revDelType.create({ revId: delId, at: now }));
            }
            for (const seg of [...trueDeleteSegments].sort((a, b) => b.from - a.from)) {
              tr.delete(seg.from, seg.to);
            }
            const mappedInsertPos = tr.mapping.map(to);
            tr.insertText(text, mappedInsertPos, mappedInsertPos);
            tr.addMark(
              mappedInsertPos,
              mappedInsertPos + text.length,
              revInsType.create({ revId, at: now })
            );
            tr.setSelection(TextSelection.create(tr.doc, mappedInsertPos + text.length));
            view.dispatch(tr);
            return true;
          },

          handleKeyDown(view, event) {
            if (!enabledRef.current) return false;
            if (event.metaKey || event.ctrlKey || event.altKey) return false;
            if (event.key !== 'Backspace' && event.key !== 'Delete') return false;

            const { state } = view;
            const { selection } = state;
            const revInsType = state.schema.marks.revInsert;
            const revDelType = state.schema.marks.revDelete;
            if (!revInsType || !revDelType) return false;

            const now = new Date().toISOString();

            if (!selection.empty) {
              const tr = state.tr;
              const delId = genRevId();
              const delSegs: Array<{ from: number; to: number }> = [];
              const trueDelSegs: Array<{ from: number; to: number }> = [];
              state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
                if (!node.isText) return true;
                const sFrom = Math.max(selection.from, pos);
                const sTo = Math.min(selection.to, pos + node.nodeSize);
                if (sTo <= sFrom) return false;
                if (node.marks.some((m) => m.type === revInsType)) {
                  trueDelSegs.push({ from: sFrom, to: sTo });
                } else if (!node.marks.some((m) => m.type === revDelType)) {
                  delSegs.push({ from: sFrom, to: sTo });
                }
                return false;
              });
              for (const seg of delSegs) {
                tr.addMark(seg.from, seg.to, revDelType.create({ revId: delId, at: now }));
              }
              for (const seg of [...trueDelSegs].sort((a, b) => b.from - a.from)) {
                tr.delete(seg.from, seg.to);
              }
              const collapsePos = tr.mapping.map(selection.from);
              tr.setSelection(TextSelection.create(tr.doc, collapsePos));
              view.dispatch(tr);
              return true;
            }

            const $pos = selection.$from;
            if (!$pos.parent.isTextblock) return false;
            const blockStart = $pos.start();
            const blockEnd = $pos.end();

            if (event.key === 'Backspace') {
              if ($pos.pos <= blockStart) return false;
              let cursor = $pos.pos;
              // Skip past adjacent revDelete chars so backspacing feels smooth
              while (cursor > blockStart) {
                const resolved = state.doc.resolve(cursor);
                const prev = resolved.nodeBefore;
                if (!prev || !prev.isText) break;
                if (prev.marks.some((m) => m.type === revDelType)) {
                  cursor = Math.max(blockStart, cursor - 1);
                  continue;
                }
                if (prev.marks.some((m) => m.type === revInsType)) {
                  const tr = state.tr.delete(cursor - 1, cursor);
                  view.dispatch(tr);
                  return true;
                }
                const after = resolved.nodeAfter;
                const existingDel = after?.marks.find((m) => m.type === revDelType);
                const revId =
                  existingDel && existingDel.attrs?.revId
                    ? String(existingDel.attrs.revId)
                    : genRevId();
                const tr = state.tr.addMark(
                  cursor - 1,
                  cursor,
                  revDelType.create({ revId, at: now })
                );
                tr.setSelection(TextSelection.create(tr.doc, cursor - 1));
                view.dispatch(tr);
                return true;
              }
              const tr = state.tr.setSelection(TextSelection.create(state.doc, cursor));
              view.dispatch(tr);
              return true;
            }

            if (event.key === 'Delete') {
              if ($pos.pos >= blockEnd) return false;
              let cursor = $pos.pos;
              while (cursor < blockEnd) {
                const resolved = state.doc.resolve(cursor);
                const next = resolved.nodeAfter;
                if (!next || !next.isText) break;
                if (next.marks.some((m) => m.type === revDelType)) {
                  cursor = Math.min(blockEnd, cursor + 1);
                  continue;
                }
                if (next.marks.some((m) => m.type === revInsType)) {
                  const tr = state.tr.delete(cursor, cursor + 1);
                  view.dispatch(tr);
                  return true;
                }
                const before = resolved.nodeBefore;
                const existingDel = before?.marks.find((m) => m.type === revDelType);
                const revId =
                  existingDel && existingDel.attrs?.revId
                    ? String(existingDel.attrs.revId)
                    : genRevId();
                const tr = state.tr.addMark(
                  cursor,
                  cursor + 1,
                  revDelType.create({ revId, at: now })
                );
                tr.setSelection(TextSelection.create(tr.doc, cursor + 1));
                view.dispatch(tr);
                return true;
              }
              const tr = state.tr.setSelection(TextSelection.create(state.doc, cursor));
              view.dispatch(tr);
              return true;
            }

            return false;
          },
        },
      }),
    ];
  },
});

export function listRevisionsInEditor(editor: TipTapEditor | null): RevisionEntry[] {
  if (!editor || editor.isDestroyed) return [];
  const revInsType: MarkType | undefined = editor.state.schema.marks.revInsert;
  const revDelType: MarkType | undefined = editor.state.schema.marks.revDelete;
  const entries: RevisionEntry[] = [];

  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return true;
    const revIns = revInsType ? node.marks.find((m) => m.type === revInsType) : undefined;
    const revDel = revDelType ? node.marks.find((m) => m.type === revDelType) : undefined;
    if (!revIns && !revDel) return false;

    const kind: 'insert' | 'delete' = revDel ? 'delete' : 'insert';
    const mark = revDel ?? revIns!;
    const revId = String(mark.attrs?.revId || `span-${pos}`);
    const at = String(mark.attrs?.at || '');
    const from = pos;
    const to = pos + node.nodeSize;
    const prev = entries[entries.length - 1];
    if (prev && prev.kind === kind && prev.id === revId && prev.to === from) {
      prev.to = to;
      prev.text += node.text;
    } else {
      entries.push({ id: revId, kind, from, to, text: node.text, at });
    }
    return false;
  });

  return entries;
}

export function acceptRevision(editor: TipTapEditor | null, entry: RevisionEntry): void {
  if (!editor || editor.isDestroyed) return;
  const { state } = editor;
  const tr = state.tr;
  if (entry.kind === 'insert') {
    const revIns = state.schema.marks.revInsert;
    if (revIns) tr.removeMark(entry.from, entry.to, revIns);
  } else {
    tr.delete(entry.from, entry.to);
  }
  editor.view.dispatch(tr);
}

export function rejectRevision(editor: TipTapEditor | null, entry: RevisionEntry): void {
  if (!editor || editor.isDestroyed) return;
  const { state } = editor;
  const tr = state.tr;
  if (entry.kind === 'insert') {
    tr.delete(entry.from, entry.to);
  } else {
    const revDel = state.schema.marks.revDelete;
    if (revDel) tr.removeMark(entry.from, entry.to, revDel);
  }
  editor.view.dispatch(tr);
}

export function acceptAllRevisions(editor: TipTapEditor | null): void {
  if (!editor || editor.isDestroyed) return;
  const entries = listRevisionsInEditor(editor).sort((a, b) => b.from - a.from);
  if (entries.length === 0) return;
  const { state } = editor;
  const tr = state.tr;
  const revIns = state.schema.marks.revInsert;
  for (const e of entries) {
    if (e.kind === 'insert') {
      if (revIns) tr.removeMark(e.from, e.to, revIns);
    } else {
      tr.delete(e.from, e.to);
    }
  }
  editor.view.dispatch(tr);
}

export function rejectAllRevisions(editor: TipTapEditor | null): void {
  if (!editor || editor.isDestroyed) return;
  const entries = listRevisionsInEditor(editor).sort((a, b) => b.from - a.from);
  if (entries.length === 0) return;
  const { state } = editor;
  const tr = state.tr;
  const revDel = state.schema.marks.revDelete;
  for (const e of entries) {
    if (e.kind === 'insert') {
      tr.delete(e.from, e.to);
    } else {
      if (revDel) tr.removeMark(e.from, e.to, revDel);
    }
  }
  editor.view.dispatch(tr);
}
