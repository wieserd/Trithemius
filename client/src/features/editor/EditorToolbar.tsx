import type { Editor as TipTapEditor } from '@tiptap/react';
import {
  AtSign,
  Blocks,
  Bold,
  Code,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Underline as UnderlineIcon,
} from 'lucide-react';
import { BlockDisplayMode } from '../../types';

interface EditorToolbarProps {
  editor: TipTapEditor;
  allowBlockInsertion: boolean;
  blockDisplayMode: BlockDisplayMode;
  onChangeBlockDisplayMode?: (mode: BlockDisplayMode) => void;
  seamlessEntities: boolean;
  onToggleSeamlessEntities: () => void;
  onOpenEntityPicker: () => void;
  onOpenBlockPicker: () => void;
}

export function EditorToolbar({
  editor,
  allowBlockInsertion,
  blockDisplayMode,
  onChangeBlockDisplayMode,
  seamlessEntities,
  onToggleSeamlessEntities,
  onOpenEntityPicker,
  onOpenBlockPicker,
}: EditorToolbarProps) {
  return (
    <div className="editor-toolbar">
      <button
        type="button"
        className={`tool-btn ${editor.isActive('heading', { level: 1 }) ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        title="Heading 1"
      >
        <Heading1 size={15} />
      </button>
      <button
        type="button"
        className={`tool-btn ${editor.isActive('heading', { level: 2 }) ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        title="Heading 2"
      >
        <Heading2 size={15} />
      </button>
      <button
        type="button"
        className={`tool-btn ${editor.isActive('heading', { level: 3 }) ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        title="Heading 3"
      >
        <Heading3 size={15} />
      </button>

      <span className="toolbar-sep" />

      <button
        type="button"
        className={`tool-btn ${editor.isActive('bold') ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleBold().run()}
        title="Bold"
      >
        <Bold size={15} />
      </button>
      <button
        type="button"
        className={`tool-btn ${editor.isActive('italic') ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleItalic().run()}
        title="Italic"
      >
        <Italic size={15} />
      </button>
      <button
        type="button"
        className={`tool-btn ${editor.isActive('underline') ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        title="Underline"
      >
        <UnderlineIcon size={15} />
      </button>

      <span className="toolbar-sep" />

      <button
        type="button"
        className={`tool-btn ${editor.isActive('blockquote') ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
        title="Quote"
      >
        <Quote size={15} />
      </button>
      <button
        type="button"
        className={`tool-btn ${editor.isActive('bulletList') ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        title="Bullet List"
      >
        <List size={15} />
      </button>
      <button
        type="button"
        className={`tool-btn ${editor.isActive('orderedList') ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
        title="Ordered List"
      >
        <ListOrdered size={15} />
      </button>
      <button
        type="button"
        className={`tool-btn ${editor.isActive('codeBlock') ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        title="Code Block"
      >
        <Code size={15} />
      </button>
      <button
        type="button"
        className="tool-btn"
        onClick={() => editor.chain().focus().setHorizontalRule().run()}
        title="Divider"
      >
        <Minus size={15} />
      </button>

      <span className="toolbar-sep" />

      <button
        type="button"
        className="tool-btn"
        style={{ color: 'var(--accent)' }}
        onClick={onOpenEntityPicker}
        title="Insert Character / Entity Variable (or type @)"
      >
        <AtSign size={14} /> Entity
      </button>

      {allowBlockInsertion && (
        <>
          <button
            type="button"
            className="tool-btn"
            style={{ color: 'var(--block-accent)' }}
            onClick={onOpenBlockPicker}
            title="Insert Reusable Content Block"
          >
            <Blocks size={14} /> Block
          </button>
          {onChangeBlockDisplayMode && (
            <div className="segmented-control" title="Choose how embedded Content Blocks appear">
              <button
                type="button"
                className={`seg-btn ${blockDisplayMode === 'link' ? 'active' : ''}`}
                onClick={() => onChangeBlockDisplayMode('link')}
              >
                Link
              </button>
              <button
                type="button"
                className={`seg-btn ${blockDisplayMode === 'card' ? 'active' : ''}`}
                onClick={() => onChangeBlockDisplayMode('card')}
              >
                Full
              </button>
              <button
                type="button"
                className={`seg-btn ${blockDisplayMode === 'seamless' ? 'active' : ''}`}
                onClick={() => onChangeBlockDisplayMode('seamless')}
              >
                Flow
              </button>
            </div>
          )}
        </>
      )}

      <button
        type="button"
        className={`tool-btn ${seamlessEntities ? 'active' : ''}`}
        style={{ marginLeft: 'auto' }}
        onClick={onToggleSeamlessEntities}
        title="Toggle seamless text mode for entity chips"
      >
        <Eye size={14} /> {seamlessEntities ? 'Seamless' : 'Chips'}
      </button>
    </div>
  );
}
