/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Blocks,
  Bold,
  Check,
  ExternalLink,
  Heading2,
  Italic,
  List,
  Quote,
  Underline as UnderlineIcon,
  X,
} from 'lucide-react';
import { api } from '../api';
import { ContentBlock, TipTapNode } from '../types';
import { EntityRefExtension } from './EntityRefExtension';
import { EntityImageExtension } from './EntityImageExtension';
import { BlockRefExtension } from './BlockRefExtension';
import { broadcastLocalSync } from '../hooks/useProjectSync';

interface InlineBlockEditorProps {
  projectId: string;
  block: ContentBlock;
  focusTarget?: 'title' | 'body';
  onSaved: () => void | Promise<void>;
  onCancel: () => void;
  onOpenWindow?: () => void;
}

export function InlineBlockEditor({
  projectId,
  block,
  focusTarget = 'body',
  onSaved,
  onCancel,
  onOpenWindow,
}: InlineBlockEditorProps) {
  const [titleDraft, setTitleDraft] = useState(block.title);
  const [docDraft, setDocDraft] = useState<TipTapNode>(block.doc);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const savingRef = useRef(false);
  const hasEditedDocRef = useRef(false);
  const titleDraftRef = useRef(titleDraft);
  titleDraftRef.current = titleDraft;

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false }),
      Placeholder.configure({ placeholder: 'Edit reusable content block…' }),
      EntityRefExtension,
      EntityImageExtension,
      BlockRefExtension,
    ],
    content: block.doc,
    onUpdate: ({ editor: ed }) => {
      hasEditedDocRef.current = true;
      setDocDraft(ed.getJSON() as TipTapNode);
    },
  });

  const handleSave = useCallback(async () => {
    if (savingRef.current) return;
    const nextTitle = titleDraftRef.current.trim() || block.title;
    if (!hasEditedDocRef.current && nextTitle === block.title) {
      onCancel();
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const currentJson = editor ? (editor.getJSON() as TipTapNode) : docDraft;
      await api.updateBlock(projectId, block.id, {
        title: nextTitle,
        doc: currentJson,
      });
      broadcastLocalSync(projectId, 'blocks');
      await onSaved();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save content block');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [editor, docDraft, projectId, block.id, block.title, onSaved, onCancel]);

  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;

  // Focus title or body when inline editing begins
  useEffect(() => {
    if (focusTarget === 'title') {
      const id = window.setTimeout(() => {
        titleInputRef.current?.focus();
        titleInputRef.current?.select();
      }, 0);
      return () => window.clearTimeout(id);
    }
    if (focusTarget === 'body' && editor) {
      const id = window.setTimeout(() => {
        editor.commands.focus('end');
      }, 0);
      return () => window.clearTimeout(id);
    }
  }, [focusTarget, editor]);

  // Support Cmd+S / Ctrl+S and Esc while editing inline block
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        e.stopPropagation();
        void handleSaveRef.current();
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onCancel]);

  // Save and close edit mode automatically when clicking outside the block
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

  return (
    <div
      ref={containerRef}
      className="inline-block-editor"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="inline-block-header">
        <Blocks size={12} style={{ color: 'var(--block-accent)', flexShrink: 0 }} />
        <input
          ref={titleInputRef}
          className="inline-block-title-input"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              editor?.commands.focus('end');
            }
          }}
          placeholder="Block title"
        />

        {editor && (
          <div className="inline-block-mini-tools">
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
            <button
              type="button"
              className={`inline-block-icon-btn ${editor.isActive('heading', { level: 2 }) ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              title="Heading"
            >
              <Heading2 size={12} />
            </button>
            <button
              type="button"
              className={`inline-block-icon-btn ${editor.isActive('blockquote') ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              title="Quote"
            >
              <Quote size={12} />
            </button>
            <button
              type="button"
              className={`inline-block-icon-btn ${editor.isActive('bulletList') ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              title="Bullet List"
            >
              <List size={12} />
            </button>
          </div>
        )}

        <span className="inline-block-sep" />

        <div className="inline-block-actions">
          <button
            type="button"
            className="inline-block-icon-btn is-save"
            onClick={() => void handleSave()}
            disabled={saving}
            title="Save & close (⌘S or click outside)"
            aria-label="Save and close block"
          >
            <Check size={13} />
          </button>
          {onOpenWindow && (
            <button
              type="button"
              className="inline-block-icon-btn"
              onClick={onOpenWindow}
              title="Open in dedicated Blocks window"
              aria-label="Open in dedicated Blocks window"
            >
              <ExternalLink size={12} />
            </button>
          )}
          <button
            type="button"
            className="inline-block-icon-btn"
            onClick={onCancel}
            title="Discard changes (Esc)"
            aria-label="Discard inline changes"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      <div className="inline-block-canvas">
        <EditorContent editor={editor} />
      </div>

      {saveError && <div className="inline-block-error">{saveError}</div>}
    </div>
  );
}
