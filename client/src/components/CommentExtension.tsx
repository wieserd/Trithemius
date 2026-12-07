/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { Mark, mergeAttributes } from '@tiptap/core';
import type { Editor as TipTapEditor } from '@tiptap/react';
import type { Mark as PMMark } from '@tiptap/pm/model';
import { CommentColor } from '../types';

export const CommentAnchorMark = Mark.create({
  name: 'commentAnchor',
  inclusive: false,
  excludes: '',

  addAttributes() {
    return {
      commentId: {
        default: '',
        parseHTML: (el) => (typeof el === 'string' ? '' : el.getAttribute('data-comment-id') || ''),
        renderHTML: (attrs) =>
          attrs.commentId ? { 'data-comment-id': String(attrs.commentId) } : {},
      },
      color: {
        default: 'amber',
        parseHTML: (el) =>
          typeof el === 'string' ? 'amber' : el.getAttribute('data-comment-color') || 'amber',
        renderHTML: (attrs) => ({
          'data-comment-color': String(attrs.color || 'amber'),
        }),
      },
      resolved: {
        default: false,
        parseHTML: (el) =>
          typeof el === 'string' ? false : el.getAttribute('data-comment-resolved') === 'true',
        renderHTML: (attrs) => ({
          'data-comment-resolved': attrs.resolved ? 'true' : 'false',
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-comment-id]' }];
  },

  renderHTML({ HTMLAttributes }) {
    const color = String(HTMLAttributes['data-comment-color'] || 'amber');
    const resolved = HTMLAttributes['data-comment-resolved'] === 'true';
    const cls = `comment-anchor comment-color-${color}${resolved ? ' is-resolved' : ''}`;
    return ['span', mergeAttributes(HTMLAttributes, { class: cls }), 0];
  },
});

export function stripCommentMarkFromEditor(editor: TipTapEditor, commentId: string): boolean {
  if (!editor || editor.isDestroyed) return false;
  const { state } = editor;
  const markType = state.schema.marks.commentAnchor;
  if (!markType) return false;
  const ops: Array<{ from: number; to: number; mark: PMMark }> = [];

  state.doc.descendants((node, pos) => {
    if (!node.isText) return;
    for (const m of node.marks) {
      if (m.type === markType && String(m.attrs?.commentId ?? '') === commentId) {
        ops.push({ from: pos, to: pos + node.nodeSize, mark: m });
      }
    }
  });

  if (ops.length === 0) return false;
  const tr = state.tr;
  for (const op of ops) {
    tr.removeMark(op.from, op.to, op.mark);
  }
  editor.view.dispatch(tr);
  return true;
}

export function updateCommentMarkAttrsInEditor(
  editor: TipTapEditor,
  commentId: string,
  patch: { color?: CommentColor; resolved?: boolean }
): boolean {
  if (!editor || editor.isDestroyed) return false;
  const { state } = editor;
  const markType = state.schema.marks.commentAnchor;
  if (!markType) return false;

  const ops: Array<{ from: number; to: number; oldMark: PMMark; newMark: PMMark }> = [];
  state.doc.descendants((node, pos) => {
    if (!node.isText) return;
    for (const m of node.marks) {
      if (m.type === markType && String(m.attrs?.commentId ?? '') === commentId) {
        const nextAttrs = {
          ...m.attrs,
          ...(patch.color !== undefined ? { color: patch.color } : {}),
          ...(patch.resolved !== undefined ? { resolved: patch.resolved } : {}),
        };
        if (
          nextAttrs.color !== m.attrs.color ||
          Boolean(nextAttrs.resolved) !== Boolean(m.attrs.resolved)
        ) {
          ops.push({
            from: pos,
            to: pos + node.nodeSize,
            oldMark: m,
            newMark: markType.create(nextAttrs),
          });
        }
      }
    }
  });

  if (ops.length === 0) return false;
  const tr = state.tr;
  for (const op of ops) {
    tr.removeMark(op.from, op.to, op.oldMark);
    tr.addMark(op.from, op.to, op.newMark);
  }
  tr.setMeta('addToHistory', false);
  editor.view.dispatch(tr);
  return true;
}
