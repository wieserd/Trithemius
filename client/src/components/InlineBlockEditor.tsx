import { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Check,
  ExternalLink,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Quote,
  Underline as UnderlineIcon,
  X,
} from 'lucide-react';
import { api } from '../api';
import { ContentBlock, TipTapNode } from '../types';
import { EntityRefExtension } from './EntityRefExtension';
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
  const [folderDraft, setFolderDraft] = useState(block.folder ?? '');
  const [docDraft, setDocDraft] = useState<TipTapNode>(block.doc);
  const [saving, setSaving] = useState(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false }),
      Placeholder.configure({ placeholder: 'Edit reusable content block…' }),
      EntityRefExtension,
    ],
    content: block.doc,
    onUpdate: ({ editor: ed }) => {
      setDocDraft(ed.getJSON() as TipTapNode);
    },
  });

  const handleSave = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      const currentJson = editor ? (editor.getJSON() as TipTapNode) : docDraft;
      await api.updateBlock(projectId, block.id, {
        title: titleDraft.trim() || block.title,
        folder: folderDraft.trim(),
        doc: currentJson,
      });
      broadcastLocalSync(projectId, 'blocks');
      await onSaved();
    } finally {
      setSaving(false);
    }
  }, [saving, editor, docDraft, projectId, block.id, block.title, titleDraft, folderDraft, onSaved]);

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

  // Support Cmd+S / Ctrl+S while editing inline block
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        e.stopPropagation();
        void handleSave();
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleSave, onCancel]);

  return (
    <div
      className="inline-block-editor"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="inline-block-header">
        <input
          ref={titleInputRef}
          className="input"
          style={{ fontWeight: 600, fontSize: 13.5, padding: '4px 8px', flex: 1, minWidth: 140 }}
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
        <input
          className="input"
          style={{ fontSize: 12.5, padding: '4px 8px', width: 130 }}
          value={folderDraft}
          onChange={(e) => setFolderDraft(e.target.value)}
          placeholder="Folder (optional)"
        />
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <button
            type="button"
            className="btn btn-accent btn-sm"
            onClick={() => void handleSave()}
            disabled={saving}
            title="Save block changes everywhere (⌘S / Ctrl+S)"
          >
            <Check size={12} /> {saving ? 'Saving…' : 'Save (⌘S)'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} title="Cancel inline edit">
            <X size={12} /> Cancel
          </button>
          {onOpenWindow && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onOpenWindow}
              title="Open in dedicated Blocks window"
            >
              <ExternalLink size={12} />
            </button>
          )}
        </div>
      </div>

      {editor && (
        <div className="inline-block-toolbar">
          <button
            type="button"
            className={`tool-btn ${editor.isActive('bold') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleBold().run()}
            title="Bold"
          >
            <Bold size={13} />
          </button>
          <button
            type="button"
            className={`tool-btn ${editor.isActive('italic') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleItalic().run()}
            title="Italic"
          >
            <Italic size={13} />
          </button>
          <button
            type="button"
            className={`tool-btn ${editor.isActive('underline') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            title="Underline"
          >
            <UnderlineIcon size={13} />
          </button>
          <button
            type="button"
            className={`tool-btn ${editor.isActive('heading', { level: 2 }) ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            title="Heading"
          >
            <Heading2 size={13} />
          </button>
          <button
            type="button"
            className={`tool-btn ${editor.isActive('blockquote') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            title="Quote"
          >
            <Quote size={13} />
          </button>
          <button
            type="button"
            className={`tool-btn ${editor.isActive('bulletList') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            title="Bullet List"
          >
            <List size={13} />
          </button>
          <button
            type="button"
            className={`tool-btn ${editor.isActive('orderedList') ? 'active' : ''}`}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            title="Ordered List"
          >
            <ListOrdered size={13} />
          </button>
        </div>
      )}

      <div className="inline-block-canvas">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
