import { useEffect, useMemo, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Heading1,
  Heading2,
  Heading3,
  Quote,
  List,
  ListOrdered,
  Code,
  Minus,
  AtSign,
  Blocks,
  Eye,
} from 'lucide-react';
import { ContentBlock, Entity, EntityKind, TipTapNode } from '../types';
import { EditorRegistryContext, EntityRefExtension } from './EntityRefExtension';
import { BlockRefExtension } from './BlockRefExtension';
import { api, openDedicatedWindow } from '../api';
import { broadcastLocalSync } from '../hooks/useProjectSync';

interface EditorProps {
  projectId: string;
  docId: string;
  initialContent: TipTapNode;
  entities: Entity[];
  blocks: ContentBlock[];
  allowBlockInsertion?: boolean;
  fontFamily?: 'serif' | 'sans' | 'mono';
  placeholder?: string;
  autoFocus?: boolean;
  onChange: (doc: TipTapNode, wordCount: number) => void;
}

export function Editor({
  projectId,
  docId,
  initialContent,
  entities,
  blocks,
  allowBlockInsertion = true,
  fontFamily = 'serif',
  placeholder = 'Start writing…',
  autoFocus = false,
  onChange,
}: EditorProps) {
  const [seamlessEntities, setSeamlessEntities] = useState(false);
  const [pickerMode, setPickerMode] = useState<'entity' | 'block' | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [newEntityKind, setNewEntityKind] = useState<EntityKind>('character');

  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const blockMap = useMemo(() => new Map(blocks.map((b) => [b.id, b])), [blocks]);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false }),
      Placeholder.configure({ placeholder }),
      CharacterCount,
      EntityRefExtension,
      BlockRefExtension,
    ],
    content: initialContent,
    editorProps: {
      attributes: {
        class: fontFamily === 'sans' ? 'font-sans' : '',
      },
      handleKeyDown: (_view, event) => {
        if (event.key === '@' && !event.metaKey && !event.ctrlKey) {
          event.preventDefault();
          setPickerQuery('');
          setPickerMode('entity');
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const json = ed.getJSON() as TipTapNode;
      const words = ed.storage.characterCount?.words() ?? 0;
      onChange(json, words);
    },
  });

  // Reset editor content only when switching document ID
  useEffect(() => {
    if (!editor) return;
    editor.commands.setContent(initialContent, false);
    if (autoFocus) {
      editor.commands.focus('end');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId, editor]);

  const insertEntity = (entity: Entity) => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .insertContent([
        { type: 'entityRef', attrs: { entityId: entity.id, label: entity.name } },
        { type: 'text', text: ' ' },
      ])
      .run();
    setPickerMode(null);
  };

  const createAndInsertEntity = async () => {
    const name = pickerQuery.trim();
    if (!name) return;
    const { entity } = await api.createEntity(projectId, { name, kind: newEntityKind });
    broadcastLocalSync(projectId, 'entities');
    insertEntity(entity);
  };

  const insertBlock = (blk: ContentBlock) => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .insertContent({ type: 'blockRef', attrs: { blockId: blk.id } })
      .run();
    setPickerMode(null);
  };

  const filteredEntities = entities.filter((e) =>
    e.name.toLowerCase().includes(pickerQuery.trim().toLowerCase())
  );
  const filteredBlocks = blocks.filter((b) =>
    b.title.toLowerCase().includes(pickerQuery.trim().toLowerCase())
  );

  if (!editor) return null;

  return (
    <EditorRegistryContext.Provider
      value={{
        projectId,
        entities: entityMap,
        blocks: blockMap,
        seamlessEntities,
        onOpenEntityWindow: () =>
          openDedicatedWindow(`/project/${projectId}/entities`, `trithemius-entities-${projectId}`, 960, 720),
        onOpenBlockWindow: (blkId) =>
          openDedicatedWindow(
            `/project/${projectId}/blocks?blockId=${encodeURIComponent(blkId)}`,
            `trithemius-blocks-${projectId}`,
            1020,
            740
          ),
      }}
    >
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
          onClick={() => {
            setPickerQuery('');
            setPickerMode('entity');
          }}
          title="Insert Character / Entity Variable (or type @)"
        >
          <AtSign size={14} /> Entity
        </button>

        {allowBlockInsertion && (
          <button
            type="button"
            className="tool-btn"
            style={{ color: 'var(--block-accent)' }}
            onClick={() => {
              setPickerQuery('');
              setPickerMode('block');
            }}
            title="Insert Reusable Content Block"
          >
            <Blocks size={14} /> Block
          </button>
        )}

        <button
          type="button"
          className={`tool-btn ${seamlessEntities ? 'active' : ''}`}
          style={{ marginLeft: 'auto' }}
          onClick={() => setSeamlessEntities((v) => !v)}
          title="Toggle seamless text mode for entity chips"
        >
          <Eye size={14} /> {seamlessEntities ? 'Seamless' : 'Chips'}
        </button>
      </div>

      <EditorContent editor={editor} />

      {pickerMode && (
        <div className="modal-backdrop" onClick={() => setPickerMode(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: 14, borderBottom: '1px solid var(--border)' }}>
              <input
                autoFocus
                className="input"
                placeholder={
                  pickerMode === 'entity'
                    ? 'Search entity or type a new name (e.g. Protagonist, Elena)…'
                    : 'Search reusable content blocks…'
                }
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setPickerMode(null);
                  if (e.key === 'Enter' && pickerMode === 'entity') {
                    if (filteredEntities.length > 0) insertEntity(filteredEntities[0]);
                    else createAndInsertEntity();
                  } else if (e.key === 'Enter' && pickerMode === 'block' && filteredBlocks.length > 0) {
                    insertBlock(filteredBlocks[0]);
                  }
                }}
              />
            </div>

            <div style={{ maxHeight: 300, overflowY: 'auto' }}>
              {pickerMode === 'entity' ? (
                <>
                  {filteredEntities.map((ent) => (
                    <div
                      key={ent.id}
                      className="miller-item"
                      onClick={() => insertEntity(ent)}
                    >
                      <span>
                        <strong style={{ color: ent.color }}>{ent.name}</strong>{' '}
                        <span className="badge">{ent.kind}</span>
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Insert</span>
                    </div>
                  ))}
                  {pickerQuery.trim() && !filteredEntities.some((e) => e.name.toLowerCase() === pickerQuery.trim().toLowerCase()) && (
                    <div
                      style={{
                        padding: 12,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        background: 'var(--bg)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 13 }}>Create "{pickerQuery.trim()}" as</span>
                        <select
                          className="select"
                          style={{ width: 'auto', padding: '4px 8px' }}
                          value={newEntityKind}
                          onChange={(e) => setNewEntityKind(e.target.value as EntityKind)}
                        >
                          <option value="character">Character</option>
                          <option value="place">Place</option>
                          <option value="concept">Concept</option>
                          <option value="term">Term</option>
                        </select>
                      </div>
                      <button type="button" className="btn btn-accent btn-sm" onClick={createAndInsertEntity}>
                        Create & Insert
                      </button>
                    </div>
                  )}
                  {filteredEntities.length === 0 && !pickerQuery.trim() && (
                    <div style={{ padding: 20, color: 'var(--ink-muted)', fontSize: 13 }}>
                      No entities yet. Type a name above to create one on the fly!
                    </div>
                  )}
                </>
              ) : (
                <>
                  {filteredBlocks.map((blk) => (
                    <div
                      key={blk.id}
                      className="miller-item"
                      onClick={() => insertBlock(blk)}
                    >
                      <span>
                        <strong style={{ color: 'var(--block-accent)' }}>{blk.title}</strong>
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Insert Block</span>
                    </div>
                  ))}
                  {filteredBlocks.length === 0 && (
                    <div style={{ padding: 20, color: 'var(--ink-muted)', fontSize: 13 }}>
                      No matching reusable blocks. Open the Blocks window to define one.
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </EditorRegistryContext.Provider>
  );
}
