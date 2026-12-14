/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useRef, useState } from 'react';
import type { Editor as TipTapEditor } from '@tiptap/react';
import {
  AtSign,
  Blocks,
  Bold,
  Check,
  Code,
  ExternalLink,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  MessageSquarePlus,
  MessageSquareQuote,
  Mic,
  Minus,
  Quote,
  Redo2,
  Square,
  Strikethrough,
  Table2,
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
} from 'lucide-react';
import { BlockDisplayMode } from '../../types';
import type { DictationLocale } from '../../utils/dictation';

interface EditorToolbarProps {
  editor: TipTapEditor;
  allowBlockInsertion: boolean;
  blockDisplayMode: BlockDisplayMode;
  onChangeBlockDisplayMode?: (mode: BlockDisplayMode) => void;
  seamlessEntities: boolean;
  onToggleSeamlessEntities: () => void;
  onOpenEntityPicker: () => void;
  onOpenBlockPicker: () => void;
  onCreateFootnote?: () => void;
  onCreateComment?: () => void;
  openLinkPopoverNonce?: number;
  onLinkPopoverOpenChange?: (open: boolean) => void;
  onUserAction?: () => void;
  dictationVisible?: boolean;
  dictationActive?: boolean;
  dictationLocale?: DictationLocale;
  onToggleDictation?: () => void;
  onChangeDictationLocale?: (locale: DictationLocale) => void;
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
  onCreateFootnote,
  onCreateComment,
  openLinkPopoverNonce = 0,
  onLinkPopoverOpenChange,
  onUserAction,
  dictationVisible = false,
  dictationActive = false,
  dictationLocale = 'en-US',
  onToggleDictation,
  onChangeDictationLocale,
}: EditorToolbarProps) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const linkWrapRef = useRef<HTMLDivElement | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const lastLinkNonce = useRef(0);

  const openLinkEditor = () => {
    const existingHref = String(editor.getAttributes('link')?.href ?? '');
    setLinkUrl(existingHref);
    setLinkOpen(true);
    setTimeout(() => {
      linkInputRef.current?.focus();
      linkInputRef.current?.select();
    }, 10);
  };

  useEffect(() => {
    if (openLinkPopoverNonce > 0 && openLinkPopoverNonce !== lastLinkNonce.current) {
      lastLinkNonce.current = openLinkPopoverNonce;
      openLinkEditor();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openLinkPopoverNonce]);

  useEffect(() => {
    if (!linkOpen) return;
    const onDown = (e: MouseEvent) => {
      if (linkWrapRef.current && !linkWrapRef.current.contains(e.target as Node)) {
        setLinkOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLinkOpen(false);
        editor.chain().focus().run();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [linkOpen, editor]);

  useEffect(() => {
    onLinkPopoverOpenChange?.(linkOpen);
  }, [linkOpen, onLinkPopoverOpenChange]);

  const applyLink = () => {
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setLinkOpen(false);
      return;
    }
    const normalized = /^(https?:\/\/|mailto:|#)/i.test(trimmed) ? trimmed : `https://${trimmed}`;
    editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
    setLinkOpen(false);
  };

  const canUndo = editor.can().undo();
  const canRedo = editor.can().redo();
  const hasActiveLink = editor.isActive('link');
  const activeHref = String(editor.getAttributes('link')?.href ?? '');

  return (
    <div
      className="editor-toolbar"
      onMouseDownCapture={() => onUserAction?.()}
      onClickCapture={() => onUserAction?.()}
    >
      <button
        type="button"
        className="tool-btn"
        disabled={!canUndo}
        onClick={() => editor.chain().focus().undo().run()}
        title="Undo (⌘Z)"
      >
        <Undo2 size={15} />
      </button>
      <button
        type="button"
        className="tool-btn"
        disabled={!canRedo}
        onClick={() => editor.chain().focus().redo().run()}
        title="Redo (⌘⇧Z)"
      >
        <Redo2 size={15} />
      </button>

      <span className="toolbar-sep" />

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
      <button
        type="button"
        className={`tool-btn ${editor.isActive('strike') ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleStrike().run()}
        title="Strikethrough"
      >
        <Strikethrough size={15} />
      </button>

      <div ref={linkWrapRef} className="toolbar-link-wrap">
        <button
          type="button"
          className={`tool-btn ${hasActiveLink || linkOpen ? 'active' : ''}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => (linkOpen ? setLinkOpen(false) : openLinkEditor())}
          title="Insert or Edit Link (⌘⇧K)"
        >
          <Link2 size={15} />
        </button>
        {linkOpen && (
          <div className="link-popover" onMouseDown={(e) => e.stopPropagation()}>
            <input
              ref={linkInputRef}
              type="url"
              className="input link-popover-input"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://example.com or mailto:..."
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  applyLink();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setLinkOpen(false);
                  editor.chain().focus().run();
                }
              }}
            />
            <button type="button" className="btn btn-primary btn-sm" onClick={applyLink} title="Apply link">
              <Check size={13} /> Apply
            </button>
            {activeHref && (
              <a
                href={activeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-sm"
                title="Open URL in browser"
              >
                <ExternalLink size={12} />
              </a>
            )}
            {hasActiveLink && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  editor.chain().focus().extendMarkRange('link').unsetLink().run();
                  setLinkOpen(false);
                }}
                title="Remove link"
              >
                <Unlink size={12} />
              </button>
            )}
          </div>
        )}
      </div>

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
      <button
        type="button"
        className="tool-btn"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().insertContent({ type: 'simpleTable' }).run()}
        title="Insert Table (or type /table)"
      >
        <Table2 size={15} />
      </button>
      <button
        type="button"
        className="tool-btn"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().insertContent({ type: 'docImage' }).run()}
        title="Insert Image / Illustration (or type /image)"
      >
        <ImagePlus size={15} />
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
          {onCreateFootnote && (
            <button
              type="button"
              className="tool-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onCreateFootnote}
              title="Attach Footnote (to selection or at cursor — or type /footnote)"
            >
              <MessageSquareQuote size={14} /> Footnote
            </button>
          )}
          {onCreateComment && (
            <button
              type="button"
              className="tool-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onCreateComment}
              title="Add Editorial Comment / TODO (private — never exports)"
            >
              <MessageSquarePlus size={14} /> Comment
            </button>
          )}
          {dictationVisible && onToggleDictation && (
            <>
              <span className="toolbar-sep" />
              <div className="dictation-toolbar-group">
                <button
                  type="button"
                  className={`tool-btn dictation-tool-btn ${dictationActive ? 'is-listening' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onToggleDictation}
                  title="Dictate Speech-to-Text (⌘⇧D · DE / EN)"
                >
                  {dictationActive ? (
                    <>
                      <Square size={12} /> Stop
                    </>
                  ) : (
                    <>
                      <Mic size={14} /> Dictate
                    </>
                  )}
                </button>
                {onChangeDictationLocale && (
                  <select
                    className="dictation-locale-select"
                    aria-label="Dictation language"
                    value={dictationLocale}
                    onChange={(e) => onChangeDictationLocale(e.target.value as DictationLocale)}
                    title="Dictation language (German / English US / English UK)"
                  >
                    <option value="de-DE">DE</option>
                    <option value="en-US">EN-US</option>
                    <option value="en-GB">EN-UK</option>
                  </select>
                )}
              </div>
            </>
          )}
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
