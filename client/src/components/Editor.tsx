import { useEffect, useMemo, useRef, useState } from 'react';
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
import { BlockDisplayMode, ContentBlock, Entity, EntityKind, TipTapNode, UsageStat } from '../types';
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
  blockDisplayMode?: BlockDisplayMode;
  onChangeBlockDisplayMode?: (mode: BlockDisplayMode) => void;
  blockUsage?: Record<string, UsageStat>;
  onNavigateToDoc?: (docId: string) => void;
  onBlockUpdated?: () => void | Promise<void>;
  pendingInsertBlock?: { id: string; nonce: number } | null;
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
  blockDisplayMode = 'card',
  onChangeBlockDisplayMode,
  blockUsage,
  onNavigateToDoc,
  onBlockUpdated,
  pendingInsertBlock,
  fontFamily = 'serif',
  placeholder = 'Start writing…',
  autoFocus = false,
  onChange,
}: EditorProps) {
  const [seamlessEntities, setSeamlessEntities] = useState(false);
  const [pickerMode, setPickerMode] = useState<'entity' | 'block' | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [newEntityKind, setNewEntityKind] = useState<EntityKind>('character');
  const [newBlockFolder, setNewBlockFolder] = useState('');
  const lastInsertedNonce = useRef<number>(0);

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
      handleDrop: (view, event) => {
        const blockId = event.dataTransfer?.getData('application/x-trithemius-block');
        if (!blockId) return false;
        event.preventDefault();
        const blockType = view.state.schema.nodes.blockRef;
        if (!blockType) return false;
        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
        const insertPos = coords?.pos ?? view.state.selection.to;
        const tr = view.state.tr.insert(insertPos, blockType.create({ blockId }));
        view.dispatch(tr);
        return true;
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

  // Allow sidebar Blocks tab to insert a block reference at cursor
  useEffect(() => {
    if (!editor || !pendingInsertBlock || pendingInsertBlock.nonce === lastInsertedNonce.current) return;
    lastInsertedNonce.current = pendingInsertBlock.nonce;
    editor
      .chain()
      .focus()
      .insertContent({ type: 'blockRef', attrs: { blockId: pendingInsertBlock.id } })
      .run();
  }, [editor, pendingInsertBlock]);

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

  const createAndInsertBlock = async () => {
    const title = pickerQuery.trim();
    if (!title) return;
    const { block } = await api.createBlock(projectId, {
      title,
      folder: newBlockFolder.trim() || undefined,
    });
    broadcastLocalSync(projectId, 'blocks');
    setNewBlockFolder('');
    insertBlock(block);
  };

  const filteredEntities = entities.filter((e) =>
    e.name.toLowerCase().includes(pickerQuery.trim().toLowerCase())
  );
  const filteredBlocks = blocks.filter((b) => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return true;
    return b.title.toLowerCase().includes(q) || (b.folder ?? '').toLowerCase().includes(q);
  });

  if (!editor) return null;

  return (
    <EditorRegistryContext.Provider
      value={{
        projectId,
        entities: entityMap,
        blocks: blockMap,
        seamlessEntities,
        blockDisplayMode,
        blockUsage,
        currentDocId: docId,
        onOpenEntityWindow: () =>
          openDedicatedWindow(`/project/${projectId}/entities`, `trithemius-entities-${projectId}`, 960, 720),
        onOpenBlockWindow: (blkId) =>
          openDedicatedWindow(
            `/project/${projectId}/blocks?blockId=${encodeURIComponent(blkId)}`,
            `trithemius-blocks-${projectId}`,
            1020,
            740
          ),
        onNavigateToDoc,
        onBlockUpdated,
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
          <>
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
                  {filteredBlocks.map((blk) => {
                    const usage = blockUsage?.[blk.id];
                    const count = usage?.count ?? 0;
                    const usedHere = Boolean(usage?.docIds.includes(docId));
                    const locs = usage?.locations ?? [];
                    return (
                      <div
                        key={blk.id}
                        className="miller-item"
                        onClick={() => insertBlock(blk)}
                      >
                        <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <strong style={{ color: 'var(--block-accent)' }}>{blk.title}</strong>
                            {blk.folder && <span className="badge">{blk.folder}</span>}
                            {usedHere && (
                              <span className="block-used-pill is-reused">In this doc</span>
                            )}
                            {count > 0 ? (
                              <span className="block-used-pill">Used {count}×</span>
                            ) : (
                              <span className="badge">Unused</span>
                            )}
                          </span>
                          {locs.length > 0 && (
                            <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                              {locs.map((l) => `${l.path}${l.count > 1 ? ` (${l.count}×)` : ''}`).join(' · ')}
                            </span>
                          )}
                        </span>
                        <span style={{ fontSize: 12, color: 'var(--ink-muted)', flexShrink: 0 }}>Insert</span>
                      </div>
                    );
                  })}
                  {pickerQuery.trim() && !filteredBlocks.some((b) => b.title.toLowerCase() === pickerQuery.trim().toLowerCase()) && (
                    <div
                      style={{
                        padding: 12,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        background: 'var(--bg)',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 13 }}>Create block "{pickerQuery.trim()}" in folder</span>
                        <input
                          className="input"
                          style={{ width: 130, padding: '4px 8px', fontSize: 12.5 }}
                          placeholder="Folder (optional)"
                          value={newBlockFolder}
                          onChange={(e) => setNewBlockFolder(e.target.value)}
                        />
                      </div>
                      <button type="button" className="btn btn-accent btn-sm" onClick={createAndInsertBlock}>
                        Create & Insert
                      </button>
                    </div>
                  )}
                  {filteredBlocks.length === 0 && !pickerQuery.trim() && (
                    <div style={{ padding: 20, color: 'var(--ink-muted)', fontSize: 13 }}>
                      No reusable blocks yet. Type a block name above to create and insert one!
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
