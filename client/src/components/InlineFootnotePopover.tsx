/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { Bold, Check, ExternalLink, Italic, Trash2, Underline as UnderlineIcon, X } from 'lucide-react';
import { api } from '../api';
import { Footnote, TipTapNode } from '../types';
import { EntityRefExtension } from './EntityRefExtension';
import { broadcastLocalSync } from '../hooks/useProjectSync';

interface InlineFootnotePopoverProps {
  projectId: string;
  footnote: Footnote;
  footnoteNumber?: number;
  anchorRect: { left: number; top: number; bottom: number };
  onSaved: () => void | Promise<void>;
  onClose: () => void;
  onDelete: () => void | Promise<void>;
  onOpenWindow?: () => void;
}

export function InlineFootnotePopover({
  projectId,
  footnote,
  footnoteNumber,
  anchorRect,
  onSaved,
  onClose,
  onDelete,
  onOpenWindow,
}: InlineFootnotePopoverProps) {
  const [docDraft, setDocDraft] = useState<TipTapNode>(footnote.doc);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const savingRef = useRef(false);
  const hasEditedRef = useRef(false);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false }),
      Placeholder.configure({ placeholder: 'Write footnote text…' }),
      EntityRefExtension,
    ],
    content: footnote.doc,
    onUpdate: ({ editor: ed }) => {
      hasEditedRef.current = true;
      setDocDraft(ed.getJSON() as TipTapNode);
    },
  });

  const handleSave = useCallback(async () => {
    if (savingRef.current) return;
    if (!hasEditedRef.current) {
      onClose();
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const currentJson = editor ? (editor.getJSON() as TipTapNode) : docDraft;
      await api.updateFootnote(projectId, footnote.id, {
        doc: currentJson,
      });
      broadcastLocalSync(projectId, 'footnotes');
      await onSaved();
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save footnote');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [editor, docDraft, projectId, footnote.id, onSaved, onClose]);

  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;

  useEffect(() => {
    if (!editor) return;
    const id = window.setTimeout(() => {
      editor.commands.focus('end');
    }, 0);
    return () => window.clearTimeout(id);
  }, [editor]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        e.stopPropagation();
        void handleSaveRef.current();
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  // Save and close automatically when clicking outside the footnote popover
  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (containerRef.current?.contains(target)) return;
      void handleSaveRef.current();
    };
    document.addEventListener('mousedown', onDocMouseDown, true);
    return () => document.removeEventListener('mousedown', onDocMouseDown, true);
  }, []);

  const left = Math.min(window.innerWidth - 380, Math.max(12, anchorRect.left - 24));
  const placeAbove = anchorRect.bottom + 240 > window.innerHeight && anchorRect.top > 220;
  const top = placeAbove ? anchorRect.top - 8 : anchorRect.bottom + 8;

  const content = (
    <div
      ref={containerRef}
      className="inline-footnote-popover"
      style={{
        left,
        top,
        transform: placeAbove ? 'translateY(-100%)' : undefined,
      }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="inline-footnote-header">
        <span className="footnote-num-badge">Footnote {footnoteNumber ?? '?'}</span>

        {editor && (
          <div className="inline-block-mini-tools" style={{ opacity: 1 }}>
            <button
              type="button"
              className={`inline-block-icon-btn ${editor.isActive('bold') ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleBold().run()}
              title="Bold"
            >
              <Bold size={12} />
            </button>
            <button
              type="button"
              className={`inline-block-icon-btn ${editor.isActive('italic') ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleItalic().run()}
              title="Italic"
            >
              <Italic size={12} />
            </button>
            <button
              type="button"
              className={`inline-block-icon-btn ${editor.isActive('underline') ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              title="Underline"
            >
              <UnderlineIcon size={12} />
            </button>
          </div>
        )}

        <div className="inline-block-actions" style={{ marginLeft: 'auto' }}>
          <button
            type="button"
            className="inline-block-icon-btn is-save"
            onClick={() => void handleSave()}
            disabled={saving}
            title="Save & close (⌘S or click outside)"
            aria-label="Save footnote"
          >
            <Check size={13} />
          </button>
          {onOpenWindow && (
            <button
              type="button"
              className="inline-block-icon-btn"
              onClick={onOpenWindow}
              title="Open in Footnotes window"
              aria-label="Open in Footnotes window"
            >
              <ExternalLink size={12} />
            </button>
          )}
          <button
            type="button"
            className="inline-block-icon-btn block-ref-remove-btn"
            onClick={() => void onDelete()}
            title="Delete footnote only (keeps marked manuscript text)"
            aria-label="Delete footnote"
          >
            <Trash2 size={12} />
          </button>
          <button
            type="button"
            className="inline-block-icon-btn"
            onClick={onClose}
            title="Close (Esc)"
            aria-label="Close footnote popover"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {footnote.anchorText && (
        <div className="inline-footnote-anchor-text" title="Marked manuscript passage (full text)">
          {footnote.anchorText}
        </div>
      )}

      <div className="inline-footnote-canvas">
        <EditorContent editor={editor} />
      </div>

      {saveError && <div className="inline-block-error">{saveError}</div>}
    </div>
  );

  return createPortal(content, document.body);
}
