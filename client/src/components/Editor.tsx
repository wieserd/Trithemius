import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { EditorContent, useEditor, type Editor as TipTapEditor } from '@tiptap/react';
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
  Plus,
  User,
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
  entityUsage?: Record<string, UsageStat>;
  orderedDocIds?: string[];
  onNavigateToDoc?: (docId: string) => void;
  onBlockUpdated?: () => void | Promise<void>;
  onEntityUpdated?: () => void | Promise<void>;
  pendingInsertBlock?: { id: string; nonce: number } | null;
  pendingInsertEntity?: { entityId: string; variantId?: string; nonce: number } | null;
  fontFamily?: 'serif' | 'sans' | 'mono';
  placeholder?: string;
  autoFocus?: boolean;
  onChange: (doc: TipTapNode, wordCount: number) => void;
}

interface SlashCommandDef {
  id: 'block' | 'insert-block' | 'character' | 'insert-character' | 'insert-entity' | 'heading' | 'quote' | 'divider';
  command: string;
  title: string;
  description: string;
  keywords: string[];
  icon: ReactNode;
}

interface SlashMenuState {
  from: number;
  to: number;
  query: string;
  left: number;
  top: number;
  placeAbove: boolean;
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
  entityUsage,
  orderedDocIds,
  onNavigateToDoc,
  onBlockUpdated,
  onEntityUpdated,
  pendingInsertBlock,
  pendingInsertEntity,
  fontFamily = 'serif',
  placeholder = 'Start writing… (type / for commands, @ for entities)',
  autoFocus = false,
  onChange,
}: EditorProps) {
  const [seamlessEntities, setSeamlessEntities] = useState(false);
  const [pickerMode, setPickerMode] = useState<'entity' | 'block' | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [entityKindFilter, setEntityKindFilter] = useState<'all' | EntityKind>('all');
  const [newEntityKind, setNewEntityKind] = useState<EntityKind>('character');
  const [newBlockFolder, setNewBlockFolder] = useState('');
  const [autoEditBlockId, setAutoEditBlockId] = useState<string | null>(null);
  const [autoEditEntityId, setAutoEditEntityId] = useState<string | null>(null);
  const [localBlocks, setLocalBlocks] = useState<ContentBlock[]>([]);
  const [localEntities, setLocalEntities] = useState<Entity[]>([]);
  const [slashMenu, setSlashMenu] = useState<SlashMenuState | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const lastInsertedNonce = useRef<number>(0);
  const lastInsertedEntityNonce = useRef<number>(0);
  const dismissedSlashPosRef = useRef<number | null>(null);

  const entityMap = useMemo(() => {
    const map = new Map<string, Entity>();
    for (const e of localEntities) map.set(e.id, e);
    for (const e of entities) map.set(e.id, e);
    return map;
  }, [entities, localEntities]);
  const blockMap = useMemo(() => {
    const map = new Map<string, ContentBlock>();
    for (const b of localBlocks) map.set(b.id, b);
    for (const b of blocks) map.set(b.id, b);
    return map;
  }, [blocks, localBlocks]);

  const slashCommands = useMemo<SlashCommandDef[]>(() => {
    const list: SlashCommandDef[] = [];
    if (allowBlockInsertion) {
      list.push(
        {
          id: 'block',
          command: '/block',
          title: 'Create Content Block',
          description: 'Create a new reusable block right here and edit inline',
          keywords: ['block', 'new', 'create', 'reusable', 'snippet'],
          icon: <Plus size={14} />,
        },
        {
          id: 'insert-block',
          command: '/insert-block',
          title: 'Insert Content Block',
          description: 'Insert an existing reusable block from your library',
          keywords: ['insert-block', 'insert', 'block', 'reuse', 'link'],
          icon: <Blocks size={14} />,
        }
      );
    }
    list.push(
      {
        id: 'character',
        command: '/character',
        title: 'Create Character',
        description: 'Create a new character right here and open quick-edit',
        keywords: ['character', 'new', 'create', 'person', 'cast'],
        icon: <Plus size={14} />,
      },
      {
        id: 'insert-character',
        command: '/insert-character',
        title: 'Insert Character',
        description: 'Insert an existing character or variant form',
        keywords: ['insert-character', 'character', 'person', 'cast', 'actor'],
        icon: <User size={14} />,
      },
      {
        id: 'insert-entity',
        command: '/insert-entity',
        title: 'Insert Entity',
        description: 'Insert a character, place, concept, or term',
        keywords: ['insert-entity', 'entity', 'place', 'concept', 'term', 'variable'],
        icon: <AtSign size={14} />,
      },
      {
        id: 'heading',
        command: '/heading',
        title: 'Heading',
        description: 'Format line as a section heading (H2)',
        keywords: ['heading', 'h2', 'title', 'section'],
        icon: <Heading2 size={14} />,
      },
      {
        id: 'quote',
        command: '/quote',
        title: 'Block Quote',
        description: 'Start a quotation block',
        keywords: ['quote', 'blockquote', 'citation'],
        icon: <Quote size={14} />,
      },
      {
        id: 'divider',
        command: '/divider',
        title: 'Scene Divider',
        description: 'Insert a horizontal scene divider',
        keywords: ['divider', 'hr', 'line', 'scene', 'break'],
        icon: <Minus size={14} />,
      }
    );
    return list;
  }, [allowBlockInsertion]);

  const filteredSlashCommands = useMemo(() => {
    if (!slashMenu) return [];
    const q = slashMenu.query.trim().toLowerCase();
    if (!q) return slashCommands;
    const matches = slashCommands.filter(
      (cmd) =>
        cmd.command.slice(1).includes(q) ||
        cmd.title.toLowerCase().includes(q) ||
        cmd.keywords.some((k) => k.includes(q))
    );
    matches.sort((a, b) => {
      const aStarts = a.command.slice(1).startsWith(q) ? 0 : 1;
      const bStarts = b.command.slice(1).startsWith(q) ? 0 : 1;
      return aStarts - bStarts;
    });
    return matches;
  }, [slashCommands, slashMenu]);

  const slashMenuRef = useRef<SlashMenuState | null>(null);
  slashMenuRef.current = slashMenu;
  const slashCommandsRef = useRef<SlashCommandDef[]>([]);
  slashCommandsRef.current = filteredSlashCommands;
  const slashIndexRef = useRef<number>(0);
  slashIndexRef.current = slashIndex;
  const executeSlashCommandRef = useRef<(cmd: SlashCommandDef) => Promise<void>>(async () => {});

  const detectSlashMenu = useCallback((ed: TipTapEditor) => {
    const { selection } = ed.state;
    if (!selection.empty || !selection.$from.parent.isTextblock || selection.$from.parent.type.name === 'codeBlock') {
      dismissedSlashPosRef.current = null;
      setSlashMenu(null);
      return;
    }

    const textBefore = selection.$from.parent.textBetween(0, selection.$from.parentOffset, '\uFFFC', '\uFFFC');
    const match = /(?:^|\s)(\/[a-zA-Z0-9-]*)$/.exec(textBefore);
    if (!match) {
      dismissedSlashPosRef.current = null;
      setSlashMenu(null);
      return;
    }

    const from = selection.$from.pos - match[1].length;
    const to = selection.$from.pos;
    const query = match[1].slice(1).toLowerCase();

    if (dismissedSlashPosRef.current === from) {
      setSlashMenu(null);
      return;
    }

    let left = 24;
    let top = 120;
    let placeAbove = false;
    try {
      const coords = ed.view.coordsAtPos(from);
      left = Math.min(window.innerWidth - 320, Math.max(12, coords.left));
      placeAbove = coords.bottom + 290 > window.innerHeight && coords.top > 290;
      top = placeAbove ? coords.top - 6 : coords.bottom + 6;
    } catch {
      // ignore fallback coords
    }

    setSlashMenu((prev) => {
      if (!prev || prev.from !== from || prev.query !== query) {
        setSlashIndex(0);
      }
      return { from, to, query, left, top, placeAbove };
    });
  }, []);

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
        const activeSlash = slashMenuRef.current;
        if (activeSlash) {
          const cmds = slashCommandsRef.current;
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            if (cmds.length > 0) {
              setSlashIndex((idx) => (idx + 1) % cmds.length);
            }
            return true;
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            if (cmds.length > 0) {
              setSlashIndex((idx) => (idx - 1 + cmds.length) % cmds.length);
            }
            return true;
          }
          if (event.key === 'Enter' || event.key === 'Tab') {
            if (cmds.length > 0) {
              event.preventDefault();
              const chosen = cmds[Math.min(slashIndexRef.current, cmds.length - 1)];
              if (chosen) {
                void executeSlashCommandRef.current(chosen);
              }
              return true;
            }
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            dismissedSlashPosRef.current = activeSlash.from;
            setSlashMenu(null);
            return true;
          }
        }

        if (event.key === '@' && !event.metaKey && !event.ctrlKey) {
          event.preventDefault();
          setSlashMenu(null);
          setPickerQuery('');
          setEntityKindFilter('all');
          setPickerMode('entity');
          return true;
        }
        return false;
      },
      handleDrop: (view, event) => {
        const entityRaw = event.dataTransfer?.getData('application/x-trithemius-entity');
        if (entityRaw) {
          event.preventDefault();
          const entityType = view.state.schema.nodes.entityRef;
          if (!entityType) return false;
          let entityId = entityRaw;
          let variantId = '';
          try {
            const parsed = JSON.parse(entityRaw) as { entityId?: string; variantId?: string };
            if (parsed.entityId) entityId = parsed.entityId;
            if (parsed.variantId) variantId = parsed.variantId;
          } catch {
            // plain id string
          }
          const ent = entityMap.get(entityId);
          const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
          const insertPos = coords?.pos ?? view.state.selection.to;
          const node = entityType.create({
            entityId,
            label: ent?.name ?? '@entity',
            ...(variantId ? { variantId } : {}),
          });
          let tr = view.state.tr.insert(insertPos, node);
          tr = tr.insertText(' ', insertPos + node.nodeSize);
          view.dispatch(tr);
          return true;
        }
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
      detectSlashMenu(ed);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      detectSlashMenu(ed);
    },
  });

  const executeSlashCommand = async (cmd: SlashCommandDef) => {
    if (!editor) return;
    const range = slashMenuRef.current;
    dismissedSlashPosRef.current = null;
    setSlashMenu(null);

    if (range) {
      editor.chain().focus().deleteRange({ from: range.from, to: range.to }).run();
    } else {
      editor.commands.focus();
    }

    switch (cmd.id) {
      case 'block': {
        const { block } = await api.createBlock(projectId, { title: 'Untitled Block' });
        setLocalBlocks((prev) => [...prev.filter((b) => b.id !== block.id), block]);
        broadcastLocalSync(projectId, 'blocks');
        setAutoEditBlockId(block.id);
        editor.chain().focus().insertContent({ type: 'blockRef', attrs: { blockId: block.id } }).run();
        await onBlockUpdated?.();
        break;
      }
      case 'insert-block': {
        setPickerQuery('');
        setPickerMode('block');
        break;
      }
      case 'character': {
        const { entity } = await api.createEntity(projectId, { name: 'New Character', kind: 'character' });
        setLocalEntities((prev) => [...prev.filter((e) => e.id !== entity.id), entity]);
        broadcastLocalSync(projectId, 'entities');
        setAutoEditEntityId(entity.id);
        editor
          .chain()
          .focus()
          .insertContent([
            { type: 'entityRef', attrs: { entityId: entity.id, label: entity.name } },
            { type: 'text', text: ' ' },
          ])
          .run();
        await onEntityUpdated?.();
        break;
      }
      case 'insert-character': {
        setPickerQuery('');
        setEntityKindFilter('character');
        setNewEntityKind('character');
        setPickerMode('entity');
        break;
      }
      case 'insert-entity': {
        setPickerQuery('');
        setEntityKindFilter('all');
        setPickerMode('entity');
        break;
      }
      case 'heading': {
        editor.chain().focus().toggleHeading({ level: 2 }).run();
        break;
      }
      case 'quote': {
        editor.chain().focus().toggleBlockquote().run();
        break;
      }
      case 'divider': {
        editor.chain().focus().setHorizontalRule().run();
        break;
      }
    }
  };
  executeSlashCommandRef.current = executeSlashCommand;

  useEffect(() => {
    if (!slashMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.slash-menu')) return;
      dismissedSlashPosRef.current = slashMenu.from;
      setSlashMenu(null);
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, [slashMenu]);

  // Reset editor content only when switching document ID
  useEffect(() => {
    if (!editor) return;
    setSlashMenu(null);
    dismissedSlashPosRef.current = null;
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

  // Allow sidebar Entities tab to insert an entity or variant at cursor
  useEffect(() => {
    if (!editor || !pendingInsertEntity || pendingInsertEntity.nonce === lastInsertedEntityNonce.current) return;
    lastInsertedEntityNonce.current = pendingInsertEntity.nonce;
    const ent = entityMap.get(pendingInsertEntity.entityId);
    editor
      .chain()
      .focus()
      .insertContent([
        {
          type: 'entityRef',
          attrs: {
            entityId: pendingInsertEntity.entityId,
            label: ent?.name ?? '@entity',
            ...(pendingInsertEntity.variantId ? { variantId: pendingInsertEntity.variantId } : {}),
          },
        },
        { type: 'text', text: ' ' },
      ])
      .run();
  }, [editor, pendingInsertEntity, entityMap]);

  const insertEntity = (entity: Entity, variantId?: string) => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .insertContent([
        {
          type: 'entityRef',
          attrs: {
            entityId: entity.id,
            label: entity.name,
            ...(variantId ? { variantId } : {}),
          },
        },
        { type: 'text', text: ' ' },
      ])
      .run();
    setPickerMode(null);
  };

  const createAndInsertEntity = async () => {
    const name = pickerQuery.trim();
    if (!name) return;
    const { entity } = await api.createEntity(projectId, { name, kind: newEntityKind });
    setLocalEntities((prev) => [...prev.filter((e) => e.id !== entity.id), entity]);
    broadcastLocalSync(projectId, 'entities');
    insertEntity(entity);
    await onEntityUpdated?.();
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
    setLocalBlocks((prev) => [...prev.filter((b) => b.id !== block.id), block]);
    broadcastLocalSync(projectId, 'blocks');
    setNewBlockFolder('');
    insertBlock(block);
    await onBlockUpdated?.();
  };

  const filteredEntities = entities.filter((e) => {
    if (entityKindFilter !== 'all' && e.kind !== entityKindFilter) return false;
    return e.name.toLowerCase().includes(pickerQuery.trim().toLowerCase());
  });
  const filteredBlocks = blocks.filter((b) => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return true;
    return b.title.toLowerCase().includes(q) || (b.folder ?? '').toLowerCase().includes(q);
  });

  const handleConsumeAutoEditBlock = useCallback((id: string) => {
    setAutoEditBlockId((prev) => (prev === id ? null : prev));
  }, []);

  const handleConsumeAutoEditEntity = useCallback((id: string) => {
    setAutoEditEntityId((prev) => (prev === id ? null : prev));
  }, []);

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
        entityUsage,
        currentDocId: docId,
        orderedDocIds,
        autoEditBlockId,
        autoEditEntityId,
        onConsumeAutoEditBlock: handleConsumeAutoEditBlock,
        onConsumeAutoEditEntity: handleConsumeAutoEditEntity,
        onOpenEntityWindow: (entId) =>
          openDedicatedWindow(
            `/project/${projectId}/entities${entId ? `?entityId=${encodeURIComponent(entId)}` : ''}`,
            `trithemius-entities-${projectId}`,
            1080,
            760
          ),
        onOpenBlockWindow: (blkId) =>
          openDedicatedWindow(
            `/project/${projectId}/blocks?blockId=${encodeURIComponent(blkId)}`,
            `trithemius-blocks-${projectId}`,
            1020,
            740
          ),
        onNavigateToDoc,
        onBlockUpdated,
        onEntityUpdated,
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
            setEntityKindFilter('all');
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

      {slashMenu && (
        <div
          className="slash-menu"
          style={{
            left: slashMenu.left,
            top: slashMenu.top,
            transform: slashMenu.placeAbove ? 'translateY(-100%)' : undefined,
          }}
        >
          <div className="slash-menu-header">
            <span>Slash Commands</span>
            <span className="slash-menu-hint">↑↓ · ↵ · Esc</span>
          </div>
          {filteredSlashCommands.length === 0 ? (
            <div className="slash-menu-empty">No matching command for "/{slashMenu.query}"</div>
          ) : (
            filteredSlashCommands.map((cmd, idx) => (
              <button
                key={cmd.id}
                type="button"
                className={`slash-menu-item ${idx === slashIndex ? 'active' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setSlashIndex(idx)}
                onClick={() => void executeSlashCommand(cmd)}
              >
                <span className="slash-menu-icon">{cmd.icon}</span>
                <span className="slash-menu-copy">
                  <span className="slash-menu-title">
                    <code>{cmd.command}</code>
                    <span>{cmd.title}</span>
                  </span>
                  <span className="slash-menu-desc">{cmd.description}</span>
                </span>
              </button>
            ))
          )}
        </div>
      )}

      {pickerMode && (
        <div className="modal-backdrop" onClick={() => setPickerMode(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                padding: 14,
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <input
                autoFocus
                className="input"
                placeholder={
                  pickerMode === 'entity'
                    ? entityKindFilter === 'character'
                      ? 'Search character or type a new character name…'
                      : 'Search entity or type a new name (e.g. Protagonist, Elena)…'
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
              {pickerMode === 'entity' && (
                <div className="segmented-control" style={{ alignSelf: 'flex-start' }}>
                  <button
                    type="button"
                    className={`seg-btn ${entityKindFilter === 'character' ? 'active' : ''}`}
                    onClick={() => {
                      setEntityKindFilter('character');
                      setNewEntityKind('character');
                    }}
                  >
                    Characters
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${entityKindFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setEntityKindFilter('all')}
                  >
                    All Entities
                  </button>
                </div>
              )}
            </div>

            <div style={{ maxHeight: 300, overflowY: 'auto' }}>
              {pickerMode === 'entity' ? (
                <>
                  {filteredEntities.map((ent) => (
                    <div
                      key={ent.id}
                      className="miller-item"
                      style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}
                      onClick={() => insertEntity(ent)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <span>
                          <strong style={{ color: ent.color }}>{ent.name}</strong>{' '}
                          <span className="badge">{ent.kind}</span>
                          {ent.folder && <span className="badge" style={{ marginLeft: 4 }}>{ent.folder}</span>}
                        </span>
                        <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Insert</span>
                      </div>
                      {(ent.variants?.length ?? 0) > 0 && (
                        <div
                          style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {ent.variants!.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              className="variant-pill"
                              onClick={() => insertEntity(ent, v.id)}
                            >
                              {v.label ? `${v.label}: ` : ''}
                              {v.value}
                            </button>
                          ))}
                        </div>
                      )}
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
