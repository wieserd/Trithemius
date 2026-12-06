import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor as TipTapEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import { AtSign, Blocks, Heading2, Minus, Plus, Quote, User } from 'lucide-react';
import { BlockDisplayMode, ContentBlock, Entity, EntityKind, TipTapNode, UsageStat } from '../types';
import { EditorRegistryContext, EntityRefExtension } from './EntityRefExtension';
import { BlockRefExtension } from './BlockRefExtension';
import { api, openDedicatedWindow } from '../api';
import { broadcastLocalSync } from '../hooks/useProjectSync';
import { BlockPickerModal } from '../features/editor/BlockPickerModal';
import { EditorToolbar } from '../features/editor/EditorToolbar';
import { EntityPickerModal } from '../features/editor/EntityPickerModal';
import { SlashCommandDef, SlashCommandMenu, SlashMenuState } from '../features/editor/SlashCommandMenu';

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
  const knownBlockIdsRef = useRef<Set<string>>(new Set(blocks.map((b) => b.id)));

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
            if (cmds.length > 0) setSlashIndex((idx) => (idx + 1) % cmds.length);
            return true;
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            if (cmds.length > 0) setSlashIndex((idx) => (idx - 1 + cmds.length) % cmds.length);
            return true;
          }
          if (event.key === 'Enter' || event.key === 'Tab') {
            if (cmds.length > 0) {
              event.preventDefault();
              const chosen = cmds[Math.min(slashIndexRef.current, cmds.length - 1)];
              if (chosen) void executeSlashCommandRef.current(chosen);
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

  useEffect(() => {
    if (!editor || !pendingInsertBlock || pendingInsertBlock.nonce === lastInsertedNonce.current) return;
    lastInsertedNonce.current = pendingInsertBlock.nonce;
    editor
      .chain()
      .focus()
      .insertContent({ type: 'blockRef', attrs: { blockId: pendingInsertBlock.id } })
      .run();
  }, [editor, pendingInsertBlock]);

  useEffect(() => {
    const currentIds = new Set(blocks.map((b) => b.id));
    const removedIds = new Set<string>();
    for (const prevId of knownBlockIdsRef.current) {
      if (!currentIds.has(prevId)) {
        removedIds.add(prevId);
      }
    }
    knownBlockIdsRef.current = currentIds;

    if (removedIds.size > 0 || currentIds.size > 0) {
      setLocalBlocks((prev) =>
        prev.filter((b) => !removedIds.has(b.id) && !currentIds.has(b.id))
      );
    }

    if (removedIds.size > 0 && editor && !editor.isDestroyed) {
      const ranges: Array<{ from: number; to: number }> = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'blockRef' && removedIds.has(String(node.attrs.blockId ?? ''))) {
          ranges.push({ from: pos, to: pos + node.nodeSize });
        }
      });
      if (ranges.length > 0) {
        const tr = editor.state.tr;
        for (let i = ranges.length - 1; i >= 0; i--) {
          tr.delete(ranges[i].from, ranges[i].to);
        }
        tr.setMeta('addToHistory', false);
        editor.view.dispatch(tr);
      }
    }
  }, [blocks, editor]);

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
      <EditorToolbar
        editor={editor}
        allowBlockInsertion={allowBlockInsertion}
        blockDisplayMode={blockDisplayMode}
        onChangeBlockDisplayMode={onChangeBlockDisplayMode}
        seamlessEntities={seamlessEntities}
        onToggleSeamlessEntities={() => setSeamlessEntities((v) => !v)}
        onOpenEntityPicker={() => {
          setPickerQuery('');
          setEntityKindFilter('all');
          setPickerMode('entity');
        }}
        onOpenBlockPicker={() => {
          setPickerQuery('');
          setPickerMode('block');
        }}
      />

      <EditorContent editor={editor} />

      {slashMenu && (
        <SlashCommandMenu
          menu={slashMenu}
          commands={filteredSlashCommands}
          selectedIndex={slashIndex}
          onHoverIndex={setSlashIndex}
          onSelect={(cmd) => void executeSlashCommand(cmd)}
        />
      )}

      {pickerMode === 'entity' && (
        <EntityPickerModal
          query={pickerQuery}
          onChangeQuery={setPickerQuery}
          entityKindFilter={entityKindFilter}
          onChangeKindFilter={setEntityKindFilter}
          newEntityKind={newEntityKind}
          onChangeNewEntityKind={setNewEntityKind}
          entities={filteredEntities}
          onInsert={insertEntity}
          onCreateAndInsert={createAndInsertEntity}
          onClose={() => setPickerMode(null)}
        />
      )}

      {pickerMode === 'block' && (
        <BlockPickerModal
          query={pickerQuery}
          onChangeQuery={setPickerQuery}
          newBlockFolder={newBlockFolder}
          onChangeNewBlockFolder={setNewBlockFolder}
          blocks={filteredBlocks}
          blockUsage={blockUsage}
          docId={docId}
          onInsert={insertBlock}
          onCreateAndInsert={createAndInsertBlock}
          onClose={() => setPickerMode(null)}
        />
      )}
    </EditorRegistryContext.Provider>
  );
}
