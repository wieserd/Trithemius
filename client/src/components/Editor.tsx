/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor as TipTapEditor } from '@tiptap/react';
import type { Mark as PMMark } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import {
  AtSign,
  Blocks,
  Heading2,
  ImagePlus,
  MessageSquarePlus,
  MessageSquareQuote,
  Mic,
  Minus,
  Plus,
  Quote,
  Scissors,
  Square,
  Table2,
  User,
  X,
} from 'lucide-react';
import {
  BlockDisplayMode,
  ContentBlock,
  EditorialComment,
  Entity,
  EntityInsertSpec,
  EntityKind,
  Footnote,
  TipTapNode,
  UsageStat,
} from '../types';
import { EditorRegistryContext, EntityRefExtension } from './EntityRefExtension';
import { DocImageExtension } from './DocImageExtension';
import { EntityImageExtension } from './EntityImageExtension';
import { BlockRefExtension } from './BlockRefExtension';
import { SimpleTableExtension } from './SimpleTableExtension';
import { FootnoteAnchorMark, FootnoteRefExtension } from './FootnoteExtension';
import {
  CommentAnchorMark,
  stripCommentMarkFromEditor,
  updateCommentMarkAttrsInEditor,
} from './CommentExtension';
import { InlineCommentPopover } from './InlineCommentPopover';
import {
  ResolvedSmartTypographyPreset,
  SmartTypographyExtension,
} from './SmartTypographyExtension';
import {
  EditorSearchController,
  SearchHighlightExtension,
  compileClientSearchRegex,
  findMatchRangesInPmDoc,
  searchHighlightPluginKey,
} from './SearchHighlightExtension';
import {
  ProseLensExtension,
  proseLensPluginKey,
} from './ProseLensExtension';
import {
  EditorEditingController,
  RevDeleteMark,
  RevInsertMark,
  TrackChangesExtension,
  acceptAllRevisions,
  acceptRevision,
  listRevisionsInEditor,
  rejectAllRevisions,
  rejectRevision,
} from './RevisionMarkExtension';
import type { ProseLensConfig, ResolvedProseLang } from '../utils/proseAnalyzer';
import { api, openDedicatedWindow } from '../api';
import { useI18n } from '../i18n';
import { broadcastLocalSync } from '../hooks/useProjectSync';
import {
  DictationLocale,
  DictationSessionHandle,
  LiveDictationCursor,
  isDictationSupported,
  resolveDictationLocale,
  startDictationSession,
} from '../utils/dictation';
import { buildEntityRefAttrs, resolveEntityLabel } from '../utils/entityHelpers';
import { getCycleCreatingBlockIds } from '../utils/blockGraph';
import { summarizeUniqueBlockTitle } from '../utils/blockTitleSummary';
import {
  BLOCK_MOVE_MIME,
  BlockMovePayload,
  isBlockDrag,
  isBlockMoveDrag,
} from '../utils/binderTree';
import { BlockPickerModal } from '../features/editor/BlockPickerModal';
import { EditorToolbar } from '../features/editor/EditorToolbar';
import { EntityPickerModal } from '../features/editor/EntityPickerModal';
import {
  SelectionBlockAction,
  SelectionBlockPill,
  detectSelectionBlockAction,
  extractSelectionToTipTapDoc,
} from '../features/editor/SelectionBlockPill';
import {
  PronounAssistCandidate,
  PronounAssistHint,
  PronounAssistPill,
  collectRecentEntityIds,
  detectPronounAssistCandidate,
} from '../features/editor/PronounAssistPill';
import {
  SlashBlockOption,
  SlashCommandDef,
  SlashCommandMenu,
  SlashMenuState,
} from '../features/editor/SlashCommandMenu';

interface EditorProps {
  projectId: string;
  docId: string;
  initialContent: TipTapNode;
  entities: Entity[];
  blocks: ContentBlock[];
  footnotes?: Footnote[];
  footnoteNumbers?: Map<string, number>;
  comments?: EditorialComment[];
  focusCommentRequest?: { commentId: string; nonce: number } | null;
  allowBlockInsertion?: boolean;
  showToolbar?: boolean;
  floatingToolbar?: boolean;
  onChangeShowToolbar?: (open: boolean) => void;
  blockDisplayMode?: BlockDisplayMode;
  onChangeBlockDisplayMode?: (mode: BlockDisplayMode) => void;
  blockUsage?: Record<string, UsageStat>;
  entityUsage?: Record<string, UsageStat>;
  orderedDocIds?: string[];
  onNavigateToDoc?: (docId: string) => void;
  onBlockUpdated?: () => void | Promise<void>;
  onEntityUpdated?: () => void | Promise<void>;
  onFootnoteUpdated?: () => void | Promise<void>;
  onCommentUpdated?: () => void | Promise<void>;
  onBlockMovedFromOtherDoc?: (
    sourceDocId: string,
    blockId: string,
    occurrenceIndex: number
  ) => void | Promise<void>;
  onSplitAtCursor?: (beforeDoc: TipTapNode, afterDoc: TipTapNode) => void | Promise<void>;
  splitRequest?: { docId: string; nonce: number } | null;
  onConsumeSplitRequest?: () => void;
  onRegisterSearchController?: (ctrl: EditorSearchController | null) => void;
  trackChangesEnabled?: boolean;
  proseLensState?: { enabled: boolean; lang: ResolvedProseLang; lens: ProseLensConfig };
  onRegisterEditingController?: (ctrl: EditorEditingController | null) => void;
  pendingInsertBlock?: { id: string; nonce: number } | null;
  pendingInsertEntity?: (EntityInsertSpec & { nonce: number }) | null;
  fontFamily?: 'serif' | 'sans' | 'mono';
  smartTypographyEnabled?: boolean;
  smartTypographyPreset?: ResolvedSmartTypographyPreset;
  preferredDictationLocale?: DictationLocale;
  typewriterScroll?: boolean;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  placeholder?: string;
  autoFocus?: boolean;
  onChange: (doc: TipTapNode, wordCount: number) => void;
}

interface BlockDropIndicator {
  left: number;
  top: number;
  width: number;
}

function resolveBlockDropTarget(
  view: EditorView,
  clientX: number,
  clientY: number
): { pos: number; indicator: BlockDropIndicator | null } {
  const doc = view.state.doc;
  if (doc.childCount === 0) {
    return { pos: doc.content.size, indicator: null };
  }

  const coords = view.posAtCoords({ left: clientX, top: clientY });
  if (!coords) {
    return { pos: doc.content.size, indicator: null };
  }

  const $pos = doc.resolve(coords.pos);
  let blockStart: number;
  let blockEnd: number;
  if ($pos.depth >= 1) {
    blockStart = $pos.before(1);
    blockEnd = $pos.after(1);
  } else {
    const childIdx = Math.min($pos.index(0), doc.childCount - 1);
    let offset = 0;
    for (let i = 0; i < childIdx; i++) {
      offset += doc.child(i).nodeSize;
    }
    blockStart = offset;
    blockEnd = offset + doc.child(childIdx).nodeSize;
  }

  const domNode = view.nodeDOM(blockStart);
  if (domNode instanceof HTMLElement) {
    const rect = domNode.getBoundingClientRect();
    const before = clientY < rect.top + rect.height / 2;
    return {
      pos: before ? blockStart : blockEnd,
      indicator: {
        left: rect.left,
        top: before ? rect.top - 2 : rect.bottom + 2,
        width: rect.width,
      },
    };
  }

  return { pos: blockEnd, indicator: null };
}

export function Editor({
  projectId,
  docId,
  initialContent,
  entities,
  blocks,
  footnotes = [],
  footnoteNumbers,
  comments = [],
  focusCommentRequest = null,
  allowBlockInsertion = true,
  showToolbar = true,
  floatingToolbar = false,
  onChangeShowToolbar,
  blockDisplayMode = 'card',
  onChangeBlockDisplayMode,
  blockUsage,
  entityUsage,
  orderedDocIds,
  onNavigateToDoc,
  onBlockUpdated,
  onEntityUpdated,
  onFootnoteUpdated,
  onCommentUpdated,
  onBlockMovedFromOtherDoc,
  onSplitAtCursor,
  splitRequest = null,
  onConsumeSplitRequest,
  onRegisterSearchController,
  trackChangesEnabled = false,
  proseLensState,
  onRegisterEditingController,
  pendingInsertBlock,
  pendingInsertEntity,
  fontFamily = 'serif',
  smartTypographyEnabled = true,
  smartTypographyPreset = 'en',
  preferredDictationLocale,
  typewriterScroll = false,
  scrollContainerRef,
  placeholder = 'Start writing… (type / for commands, @ for entities)',
  autoFocus = false,
  onChange,
}: EditorProps) {
  const { settings: appSettings, updateSettings } = useI18n();
  const dictationVisible = appSettings.dictationEnabled !== false && isDictationSupported();
  const [dictationLocale, setDictationLocale] = useState<DictationLocale>(() =>
    resolveDictationLocale(appSettings.dictationLanguage, appSettings.language, preferredDictationLocale)
  );
  const [dictationActive, setDictationActive] = useState(false);
  const [dictationLevel, setDictationLevel] = useState(0);
  const [dictationOnDevice, setDictationOnDevice] = useState(false);
  const [dictationError, setDictationError] = useState<string | null>(null);
  const dictationSessionRef = useRef<DictationSessionHandle | null>(null);
  const liveDictationRef = useRef<LiveDictationCursor>(new LiveDictationCursor());
  const dictationActiveRef = useRef(false);
  dictationActiveRef.current = dictationActive;
  const dictationVisibleRef = useRef(false);
  dictationVisibleRef.current = dictationVisible;
  const toggleDictationRef = useRef<() => void>(() => {});
  const stopDictationRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    setDictationLocale(
      resolveDictationLocale(appSettings.dictationLanguage, appSettings.language, preferredDictationLocale)
    );
  }, [appSettings.dictationLanguage, appSettings.language, preferredDictationLocale]);

  const [seamlessEntities, setSeamlessEntities] = useState(false);
  const [pickerMode, setPickerMode] = useState<'entity' | 'block' | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [entityKindFilter, setEntityKindFilter] = useState<'all' | EntityKind>('all');
  const [newEntityKind, setNewEntityKind] = useState<EntityKind>('character');
  const [newBlockFolder, setNewBlockFolder] = useState('');
  const [autoEditBlockId, setAutoEditBlockId] = useState<string | null>(null);
  const [autoEditEntityId, setAutoEditEntityId] = useState<string | null>(null);
  const [autoEditFootnoteId, setAutoEditFootnoteId] = useState<string | null>(null);
  const [localBlocks, setLocalBlocks] = useState<ContentBlock[]>([]);
  const [localEntities, setLocalEntities] = useState<Entity[]>([]);
  const [localFootnotes, setLocalFootnotes] = useState<Footnote[]>([]);
  const [localComments, setLocalComments] = useState<EditorialComment[]>([]);
  const [activeCommentPopover, setActiveCommentPopover] = useState<{
    commentId: string;
    rect: { left: number; top: number; bottom: number };
  } | null>(null);
  const [slashMenu, setSlashMenu] = useState<SlashMenuState | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [pronounHint, setPronounHint] = useState<PronounAssistHint | null>(null);
  const [selectionBlockAction, setSelectionBlockAction] = useState<SelectionBlockAction | null>(null);
  const [convertingSelectionMode, setConvertingSelectionMode] = useState<'single' | 'split' | 'footnote' | 'comment' | null>(null);
  const [blockDropIndicator, setBlockDropIndicator] = useState<BlockDropIndicator | null>(null);
  const [linkPopoverNonce, setLinkPopoverNonce] = useState(0);
  const editorContainerRef = useRef<HTMLDivElement | null>(null);
  const [floatingAnchor, setFloatingAnchor] = useState<{ left: number; top: number } | null>(null);
  const [toolbarFading, setToolbarFading] = useState(false);
  const [floatingOpenFallback, setFloatingOpenFallback] = useState(false);
  const toolbarIdleTimerRef = useRef<number | null>(null);
  const toolbarCollapseTimerRef = useRef<number | null>(null);
  const toolbarLinkOpenRef = useRef(false);
  const lastToolbarActionAtRef = useRef(0);
  const isToolbarOpen = onChangeShowToolbar ? showToolbar : showToolbar || floatingOpenFallback;
  const isToolbarOpenRef = useRef(isToolbarOpen);
  isToolbarOpenRef.current = isToolbarOpen;
  const floatingToolbarRef = useRef(floatingToolbar);
  floatingToolbarRef.current = floatingToolbar;
  const onChangeShowToolbarRef = useRef(onChangeShowToolbar);
  onChangeShowToolbarRef.current = onChangeShowToolbar;

  const setToolbarOpen = useCallback((open: boolean) => {
    if (onChangeShowToolbarRef.current) {
      onChangeShowToolbarRef.current(open);
    } else {
      setFloatingOpenFallback(open);
    }
  }, []);

  const clearToolbarTimers = useCallback(() => {
    if (toolbarIdleTimerRef.current !== null) {
      window.clearTimeout(toolbarIdleTimerRef.current);
      toolbarIdleTimerRef.current = null;
    }
    if (toolbarCollapseTimerRef.current !== null) {
      window.clearTimeout(toolbarCollapseTimerRef.current);
      toolbarCollapseTimerRef.current = null;
    }
  }, []);

  const beginToolbarFadeOut = useCallback(() => {
    if (!floatingToolbarRef.current || !isToolbarOpenRef.current) return;
    if (toolbarIdleTimerRef.current !== null) {
      window.clearTimeout(toolbarIdleTimerRef.current);
      toolbarIdleTimerRef.current = null;
    }
    setToolbarFading(true);
    if (toolbarCollapseTimerRef.current !== null) return;
    toolbarCollapseTimerRef.current = window.setTimeout(() => {
      toolbarCollapseTimerRef.current = null;
      setToolbarFading(false);
      setFloatingAnchor(null);
      setToolbarOpen(false);
    }, 620);
  }, [setToolbarOpen]);

  const scheduleToolbarIdleFade = useCallback(() => {
    if (!floatingToolbarRef.current || !isToolbarOpenRef.current) return;
    if (toolbarIdleTimerRef.current !== null) {
      window.clearTimeout(toolbarIdleTimerRef.current);
      toolbarIdleTimerRef.current = null;
    }
    if (toolbarCollapseTimerRef.current !== null) {
      window.clearTimeout(toolbarCollapseTimerRef.current);
      toolbarCollapseTimerRef.current = null;
    }
    setToolbarFading(false);
    if (toolbarLinkOpenRef.current) return;
    toolbarIdleTimerRef.current = window.setTimeout(() => {
      toolbarIdleTimerRef.current = null;
      beginToolbarFadeOut();
    }, 3000);
  }, [beginToolbarFadeOut]);

  const markToolbarAction = useCallback(() => {
    lastToolbarActionAtRef.current = Date.now();
    scheduleToolbarIdleFade();
  }, [scheduleToolbarIdleFade]);

  const handleLinkPopoverOpenChange = useCallback(
    (open: boolean) => {
      toolbarLinkOpenRef.current = open;
      if (!floatingToolbarRef.current || !isToolbarOpenRef.current) return;
      if (open) {
        clearToolbarTimers();
        setToolbarFading(false);
      } else {
        scheduleToolbarIdleFade();
      }
    },
    [clearToolbarTimers, scheduleToolbarIdleFade]
  );

  const computeFloatingAnchorFromView = useCallback((view: EditorView): { left: number; top: number } => {
    const widthEstimate = Math.min(720, Math.max(320, window.innerWidth - 24));
    let left = Math.max(12, Math.round((window.innerWidth - widthEstimate) / 2));
    let top = 76;
    try {
      const { from, to } = view.state.selection;
      const startCoords = view.coordsAtPos(from);
      const endCoords = view.coordsAtPos(to);
      const centerX = (startCoords.left + Math.max(startCoords.left, endCoords.right)) / 2;
      left = Math.round(
        Math.min(window.innerWidth - widthEstimate - 12, Math.max(12, centerX - widthEstimate / 2))
      );
      const aboveTop = startCoords.top - 64;
      top = Math.round(
        aboveTop >= 60
          ? aboveTop
          : Math.min(window.innerHeight - 96, Math.max(60, endCoords.bottom + 12))
      );
    } catch {
      // fallback coords
    }
    return { left, top };
  }, []);

  const computeDefaultFloatingAnchor = useCallback((): { left: number; top: number } => {
    const widthEstimate = Math.min(720, Math.max(320, window.innerWidth - 24));
    const rect = editorContainerRef.current?.getBoundingClientRect();
    if (!rect) {
      return {
        left: Math.max(12, Math.round((window.innerWidth - widthEstimate) / 2)),
        top: 76,
      };
    }
    const centerX = rect.left + rect.width / 2;
    const left = Math.round(
      Math.min(window.innerWidth - widthEstimate - 12, Math.max(12, centerX - widthEstimate / 2))
    );
    const top = Math.round(Math.min(window.innerHeight - 96, Math.max(66, rect.top + 8)));
    return { left, top };
  }, []);

  const beginToolbarFadeOutRef = useRef(beginToolbarFadeOut);
  beginToolbarFadeOutRef.current = beginToolbarFadeOut;
  const computeFloatingAnchorFromViewRef = useRef(computeFloatingAnchorFromView);
  computeFloatingAnchorFromViewRef.current = computeFloatingAnchorFromView;
  const setToolbarOpenRef = useRef(setToolbarOpen);
  setToolbarOpenRef.current = setToolbarOpen;

  useEffect(() => {
    if (!floatingToolbar) {
      clearToolbarTimers();
      setToolbarFading(false);
      setFloatingAnchor(null);
      return;
    }
    if (isToolbarOpen) {
      setFloatingAnchor((prev) => prev ?? computeDefaultFloatingAnchor());
      scheduleToolbarIdleFade();
    } else {
      clearToolbarTimers();
      setToolbarFading(false);
      setFloatingAnchor(null);
    }
    return () => {
      clearToolbarTimers();
    };
  }, [floatingToolbar, isToolbarOpen, clearToolbarTimers, computeDefaultFloatingAnchor, scheduleToolbarIdleFade]);
  const docIdRef = useRef(docId);
  docIdRef.current = docId;
  const smartTypoEnabledRef = useRef(smartTypographyEnabled);
  smartTypoEnabledRef.current = smartTypographyEnabled;
  const smartTypoPresetRef = useRef<ResolvedSmartTypographyPreset>(smartTypographyPreset);
  smartTypoPresetRef.current = smartTypographyPreset;
  const typewriterScrollRef = useRef(typewriterScroll);
  typewriterScrollRef.current = typewriterScroll;
  const scrollContainerRefStable = useRef(scrollContainerRef);
  scrollContainerRefStable.current = scrollContainerRef;
  const onBlockMovedFromOtherDocRef = useRef(onBlockMovedFromOtherDoc);
  onBlockMovedFromOtherDocRef.current = onBlockMovedFromOtherDoc;
  const lastInsertedNonce = useRef<number>(0);
  const lastInsertedEntityNonce = useRef<number>(0);
  const lastSplitNonceRef = useRef<number>(0);
  const splittingRef = useRef(false);
  const onSplitAtCursorRef = useRef(onSplitAtCursor);
  onSplitAtCursorRef.current = onSplitAtCursor;
  const onConsumeSplitRequestRef = useRef(onConsumeSplitRequest);
  onConsumeSplitRequestRef.current = onConsumeSplitRequest;
  const onRegisterSearchControllerRef = useRef(onRegisterSearchController);
  onRegisterSearchControllerRef.current = onRegisterSearchController;
  const trackChangesEnabledRef = useRef(trackChangesEnabled);
  trackChangesEnabledRef.current = trackChangesEnabled;
  const onRegisterEditingControllerRef = useRef(onRegisterEditingController);
  onRegisterEditingControllerRef.current = onRegisterEditingController;
  const dismissedSlashPosRef = useRef<number | null>(null);
  const knownBlockIdsRef = useRef<Set<string>>(new Set(blocks.map((b) => b.id)));
  const knownEntitiesRef = useRef<Map<string, Entity>>(new Map(entities.map((e) => [e.id, e])));
  const knownEntityIdsRef = knownEntitiesRef; // keep naming alignment cleanly
  const knownFootnoteIdsRef = useRef<Set<string>>(new Set(footnotes.map((f) => f.id)));
  const knownCommentIdsRef = useRef<Set<string>>(new Set(comments.map((c) => c.id)));
  const lastFocusCommentNonceRef = useRef<number>(0);

  const commentMap = useMemo(() => {
    const map = new Map<string, EditorialComment>();
    for (const c of localComments) map.set(c.id, c);
    for (const c of comments) map.set(c.id, c);
    return map;
  }, [comments, localComments]);
  const commentMapRef = useRef(commentMap);
  commentMapRef.current = commentMap;

  const entityMap = useMemo(() => {
    const map = new Map<string, Entity>();
    for (const e of localEntities) map.set(e.id, e);
    for (const e of entities) map.set(e.id, e);
    return map;
  }, [entities, localEntities]);
  const entityMapRef = useRef(entityMap);
  entityMapRef.current = entityMap;

  const blockMap = useMemo(() => {
    const map = new Map<string, ContentBlock>();
    for (const b of localBlocks) map.set(b.id, b);
    for (const b of blocks) map.set(b.id, b);
    return map;
  }, [blocks, localBlocks]);

  const footnoteMap = useMemo(() => {
    const map = new Map<string, Footnote>();
    for (const f of localFootnotes) map.set(f.id, f);
    for (const f of footnotes) map.set(f.id, f);
    return map;
  }, [footnotes, localFootnotes]);

  const effectiveFootnoteNumbers = useMemo(() => {
    const map = new Map<string, number>(footnoteNumbers ?? []);
    let nextNum = map.size + 1;
    for (const f of localFootnotes) {
      if (!map.has(f.id)) {
        map.set(f.id, nextNum++);
      }
    }
    return map;
  }, [footnoteNumbers, localFootnotes]);

  const allKnownBlocks = useMemo(() => Array.from(blockMap.values()), [blockMap]);
  const blockMapRef = useRef(blockMap);
  blockMapRef.current = blockMap;
  const allowBlockInsertionRef = useRef(allowBlockInsertion);
  allowBlockInsertionRef.current = allowBlockInsertion;
  const selectionBlockActionRef = useRef<SelectionBlockAction | null>(null);
  selectionBlockActionRef.current = selectionBlockAction;
  const currentEditingBlockId = useMemo(
    () => allKnownBlocks.find((b) => docId.startsWith(`block-${b.id}-`))?.id ?? null,
    [allKnownBlocks, docId]
  );
  const cycleBlockedIds = useMemo(
    () => getCycleCreatingBlockIds(currentEditingBlockId, allKnownBlocks),
    [currentEditingBlockId, allKnownBlocks]
  );
  const cycleBlockedIdsRef = useRef<Set<string>>(new Set());
  cycleBlockedIdsRef.current = cycleBlockedIds;

  const slashCommands = useMemo<SlashCommandDef[]>(() => {
    const list: SlashCommandDef[] = [];
    if (allowBlockInsertion) {
      list.push(
        {
          id: 'block',
          command: '/block',
          title: 'Content Block',
          description: 'Insert or create a reusable block — or type /block.name',
          keywords: ['block', 'insert', 'reuse', 'link', 'new', 'create', 'snippet'],
          icon: <Blocks size={14} />,
        },
        {
          id: 'footnote',
          command: '/footnote',
          title: 'Footnote',
          description: 'Attach a spot footnote at cursor (deletes safely without touching prose)',
          keywords: ['footnote', 'note', 'citation', 'reference', 'fußnote'],
          icon: <MessageSquareQuote size={14} />,
        },
        {
          id: 'comment',
          command: '/comment',
          title: 'Comment / TODO',
          description: 'Attach a private editorial comment or TODO note (never exports)',
          keywords: ['comment', 'todo', 'note', 'review', 'kommentar', 'notiz'],
          icon: <MessageSquarePlus size={14} />,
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
      },
      {
        id: 'table',
        command: '/table',
        title: 'Insert Table',
        description: 'Insert an editable structured table',
        keywords: ['table', 'grid', 'rows', 'columns', 'tabelle'],
        icon: <Table2 size={14} />,
      },
      {
        id: 'image',
        command: '/image',
        title: 'Insert Image',
        description: 'Upload and insert an inline illustration or photo',
        keywords: ['image', 'picture', 'photo', 'illustration', 'bild'],
        icon: <ImagePlus size={14} />,
      }
    );
    if (onSplitAtCursor) {
      list.push({
        id: 'split',
        command: '/split',
        title: 'Split Section Here',
        description: 'Split this section into two right at the cursor',
        keywords: ['split', 'break', 'chapter', 'divide', 'separate'],
        icon: <Scissors size={14} />,
      });
    }
    if (dictationVisible) {
      list.push({
        id: 'dictate',
        command: '/dictate',
        title: 'Dictate (Voice to Text)',
        description: 'Start native Speech-to-Text dictation (DE / EN · ⌘⇧D)',
        keywords: ['dictate', 'speech', 'voice', 'mic', 'diktieren', 'sprache'],
        icon: <Mic size={14} />,
      });
    }
    return list;
  }, [allowBlockInsertion, onSplitAtCursor, dictationVisible]);

  const filteredSlashCommands = useMemo(() => {
    if (!slashMenu || slashMenu.mode !== 'commands') return [];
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

  const slashBlockOptions = useMemo<SlashBlockOption[]>(() => {
    if (!slashMenu || slashMenu.mode !== 'blocks') return [];

    const q = slashMenu.query.trim().toLowerCase();
    const candidates = allKnownBlocks.filter((b) => {
      if (cycleBlockedIds.has(b.id)) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        (b.folder ?? '').toLowerCase().includes(q) ||
        (b.tags ?? []).some((t) => t.toLowerCase().includes(q))
      );
    });
    candidates.sort((a, b) => {
      if (q) {
        const aStarts = a.title.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.title.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
      }
      return a.title.localeCompare(b.title);
    });

    const out: SlashBlockOption[] = candidates.map((block) => ({ kind: 'existing', block }));
    const trimmed = slashMenu.query.trim();
    const hasExact = candidates.some((b) => b.title.trim().toLowerCase() === q);
    if (trimmed && !hasExact) {
      out.push({ kind: 'create', title: trimmed });
    }
    return out;
  }, [slashMenu, allKnownBlocks, cycleBlockedIds]);

  const slashMenuRef = useRef<SlashMenuState | null>(null);
  slashMenuRef.current = slashMenu;
  const slashCommandsRef = useRef<SlashCommandDef[]>([]);
  slashCommandsRef.current = filteredSlashCommands;
  const slashBlockOptionsRef = useRef<SlashBlockOption[]>([]);
  slashBlockOptionsRef.current = slashBlockOptions;
  const slashIndexRef = useRef<number>(0);
  slashIndexRef.current = slashIndex;
  const pronounHintRef = useRef<PronounAssistHint | null>(null);
  pronounHintRef.current = pronounHint;
  const pickerModeRef = useRef<'entity' | 'block' | null>(null);
  pickerModeRef.current = pickerMode;
  const executeSlashCommandRef = useRef<(cmd: SlashCommandDef) => Promise<void>>(async () => {});
  const executeSlashBlockOptionRef = useRef<(opt: SlashBlockOption) => Promise<void>>(async () => {});
  const acceptPronounHintRef = useRef<(hint: PronounAssistHint, candidate: PronounAssistCandidate) => void>(() => {});

  const performSplitAtCursor = useCallback(
    async (ed: TipTapEditor) => {
      if (!onSplitAtCursorRef.current || splittingRef.current) return;
      splittingRef.current = true;
      try {
        const { from } = ed.state.selection;
        const pmDoc = ed.state.doc;
        const rawBefore = pmDoc.cut(0, from).toJSON() as TipTapNode;
        const rawAfter = pmDoc.cut(from).toJSON() as TipTapNode;
        const ensureContent = (d: TipTapNode): TipTapNode => ({
          type: 'doc',
          content: Array.isArray(d.content) && d.content.length > 0 ? d.content : [{ type: 'paragraph' }],
        });
        await onSplitAtCursorRef.current(ensureContent(rawBefore), ensureContent(rawAfter));
      } finally {
        splittingRef.current = false;
      }
    },
    []
  );

  const detectSlashMenu = useCallback(
    (ed: TipTapEditor) => {
      const { selection } = ed.state;
      if (!selection.empty || !selection.$from.parent.isTextblock || selection.$from.parent.type.name === 'codeBlock') {
        dismissedSlashPosRef.current = null;
        setSlashMenu(null);
        return;
      }

      const textBefore = selection.$from.parent.textBetween(0, selection.$from.parentOffset, '\uFFFC', '\uFFFC');
      const blockMatch = allowBlockInsertion ? /(?:^|\s)(\/block\.[^\n]*)$/i.exec(textBefore) : null;
      let mode: 'commands' | 'blocks' = 'commands';
      let rawToken = '';
      let query = '';

      if (blockMatch && blockMatch[1].length <= 68 && !/\s{2}/.test(blockMatch[1])) {
        mode = 'blocks';
        rawToken = blockMatch[1];
        query = rawToken.slice('/block.'.length);
      } else {
        const match = /(?:^|\s)(\/[a-zA-Z0-9-]*)$/.exec(textBefore);
        if (!match) {
          dismissedSlashPosRef.current = null;
          setSlashMenu(null);
          return;
        }
        rawToken = match[1];
        query = rawToken.slice(1).toLowerCase();
      }

      const from = selection.$from.pos - rawToken.length;
      const to = selection.$from.pos;

      if (dismissedSlashPosRef.current === from) {
        setSlashMenu(null);
        return;
      }

      let left = 24;
      let top = 120;
      let placeAbove = false;
      try {
        const coords = ed.view.coordsAtPos(from);
        left = Math.min(window.innerWidth - 360, Math.max(12, coords.left));
        placeAbove = coords.bottom + 290 > window.innerHeight && coords.top > 290;
        top = placeAbove ? coords.top - 6 : coords.bottom + 6;
      } catch {
        // ignore fallback coords
      }

      setSlashMenu((prev) => {
        if (!prev || prev.from !== from || prev.query !== query || prev.mode !== mode) {
          setSlashIndex(0);
        }
        return { mode, from, to, query, left, top, placeAbove };
      });
    },
    [allowBlockInsertion]
  );

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false }),
      Placeholder.configure({ placeholder }),
      CharacterCount,
      EntityRefExtension,
      EntityImageExtension,
      DocImageExtension,
      SimpleTableExtension,
      BlockRefExtension,
      FootnoteAnchorMark,
      FootnoteRefExtension,
      CommentAnchorMark,
      SmartTypographyExtension.configure({
        enabledRef: smartTypoEnabledRef,
        presetRef: smartTypoPresetRef,
      }),
      SearchHighlightExtension,
      ProseLensExtension,
      RevInsertMark,
      RevDeleteMark,
      TrackChangesExtension.configure({
        enabledRef: trackChangesEnabledRef,
      }),
    ],
    content: initialContent,
    editorProps: {
      attributes: {
        class: fontFamily === 'sans' ? 'font-sans' : '',
      },
      handleKeyDown: (view, event) => {
        const activeSlash = slashMenuRef.current;
        if (activeSlash) {
          const itemCount =
            activeSlash.mode === 'blocks'
              ? slashBlockOptionsRef.current.length
              : slashCommandsRef.current.length;
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            if (itemCount > 0) setSlashIndex((idx) => (idx + 1) % itemCount);
            return true;
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            if (itemCount > 0) setSlashIndex((idx) => (idx - 1 + itemCount) % itemCount);
            return true;
          }
          if (event.key === 'Enter' || event.key === 'Tab') {
            if (itemCount > 0) {
              event.preventDefault();
              if (activeSlash.mode === 'blocks') {
                const chosen = slashBlockOptionsRef.current[Math.min(slashIndexRef.current, itemCount - 1)];
                if (chosen) void executeSlashBlockOptionRef.current(chosen);
              } else {
                const chosen = slashCommandsRef.current[Math.min(slashIndexRef.current, itemCount - 1)];
                if (chosen) void executeSlashCommandRef.current(chosen);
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

        const activeHint = pronounHintRef.current;
        if (activeHint && !pickerModeRef.current && !event.metaKey && !event.ctrlKey && !event.altKey) {
          if (event.key === 'Tab' && activeHint.candidates.length === 1) {
            event.preventDefault();
            acceptPronounHintRef.current(activeHint, activeHint.candidates[0]);
            return true;
          }
          if ((event.key === '1' || event.key === '2') && activeHint.candidates.length > 1) {
            const picked = activeHint.candidates[Number(event.key) - 1];
            if (picked) {
              event.preventDefault();
              acceptPronounHintRef.current(activeHint, picked);
              return true;
            }
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            setPronounHint(null);
            return true;
          }
        }

        if (event.key === 'Escape' && selectionBlockActionRef.current) {
          event.preventDefault();
          setSelectionBlockAction(null);
          return true;
        }

        if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'k') {
          event.preventDefault();
          if (floatingToolbarRef.current && !isToolbarOpenRef.current) {
            setFloatingAnchor(computeFloatingAnchorFromViewRef.current(view));
            lastToolbarActionAtRef.current = Date.now();
            setToolbarFading(false);
            setToolbarOpenRef.current(true);
          }
          setLinkPopoverNonce((n) => n + 1);
          return true;
        }

        if (
          dictationVisibleRef.current &&
          (event.metaKey || event.ctrlKey) &&
          event.shiftKey &&
          event.key.toLowerCase() === 'd'
        ) {
          event.preventDefault();
          toggleDictationRef.current();
          return true;
        }

        if (event.key === 'Escape' && dictationActiveRef.current) {
          event.preventDefault();
          void stopDictationRef.current();
          return true;
        }

        if (event.key === '@' && !event.metaKey && !event.ctrlKey) {
          event.preventDefault();
          setSlashMenu(null);
          setPronounHint(null);
          setPickerQuery('');
          setEntityKindFilter('all');
          setPickerMode('entity');
          return true;
        }

        if (
          floatingToolbarRef.current &&
          isToolbarOpenRef.current &&
          !toolbarLinkOpenRef.current
        ) {
          if (event.key === 'Escape') {
            event.preventDefault();
            beginToolbarFadeOutRef.current();
            return true;
          }
          const isTypingKey =
            (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) ||
            event.key === 'Enter' ||
            event.key === 'Backspace' ||
            event.key === 'Delete';
          if (isTypingKey) {
            beginToolbarFadeOutRef.current();
          }
        }
        return false;
      },
      handleDOMEvents: {
        dragover: (view, event) => {
          if (isBlockMoveDrag(event.dataTransfer) || isBlockDrag(event.dataTransfer)) {
            event.preventDefault();
            if (event.dataTransfer) {
              event.dataTransfer.dropEffect = isBlockMoveDrag(event.dataTransfer) ? 'move' : 'copy';
            }
            const { indicator } = resolveBlockDropTarget(view, event.clientX, event.clientY);
            setBlockDropIndicator(indicator);
            return true;
          }
          return false;
        },
        dragleave: (view, event) => {
          const related = event.relatedTarget as Node | null;
          if (!related || !view.dom.contains(related)) {
            setBlockDropIndicator(null);
          }
          return false;
        },
      },
      handleDrop: (view, event) => {
        setBlockDropIndicator(null);
        const moveRaw = event.dataTransfer?.getData(BLOCK_MOVE_MIME);
        if (moveRaw) {
          event.preventDefault();
          let payload: BlockMovePayload | null = null;
          try {
            payload = JSON.parse(moveRaw) as BlockMovePayload;
          } catch {
            return false;
          }
          if (!payload?.blockId || cycleBlockedIdsRef.current.has(payload.blockId)) {
            return true;
          }
          const blockType = view.state.schema.nodes.blockRef;
          if (!blockType) return false;

          const { pos: dropPos } = resolveBlockDropTarget(view, event.clientX, event.clientY);
          const attrs = {
            blockId: payload.blockId,
            displayMode: payload.displayMode || 'inherit',
          };

          if (payload.sourceDocId === docIdRef.current) {
            let srcFrom: number | null = null;
            let srcTo: number | null = null;

            if (typeof payload.sourcePos === 'number') {
              const maybe = view.state.doc.nodeAt(payload.sourcePos);
              if (maybe?.type.name === 'blockRef' && String(maybe.attrs.blockId ?? '') === payload.blockId) {
                srcFrom = payload.sourcePos;
                srcTo = payload.sourcePos + maybe.nodeSize;
              }
            }

            if (srcFrom === null) {
              let seen = 0;
              view.state.doc.descendants((node, pos) => {
                if (srcFrom !== null) return false;
                if (node.type.name === 'blockRef' && String(node.attrs.blockId ?? '') === payload.blockId) {
                  if (seen === payload.occurrenceIndex) {
                    srcFrom = pos;
                    srcTo = pos + node.nodeSize;
                    return false;
                  }
                  seen++;
                }
              });
            }

            if (srcFrom !== null && srcTo !== null) {
              if (dropPos >= srcFrom && dropPos <= srcTo) {
                return true;
              }
              const tr = view.state.tr;
              if (dropPos > srcTo) {
                tr.insert(dropPos, blockType.create(attrs));
                tr.delete(srcFrom, srcTo);
              } else {
                tr.delete(srcFrom, srcTo);
                tr.insert(dropPos, blockType.create(attrs));
              }
              view.dispatch(tr);
              return true;
            }
          }

          view.dispatch(view.state.tr.insert(dropPos, blockType.create(attrs)));
          if (payload.sourceDocId && payload.sourceDocId !== docIdRef.current) {
            void onBlockMovedFromOtherDocRef.current?.(
              payload.sourceDocId,
              payload.blockId,
              payload.occurrenceIndex
            );
          }
          return true;
        }

        const entityRaw = event.dataTransfer?.getData('application/x-trithemius-entity');
        if (entityRaw) {
          event.preventDefault();
          let spec: EntityInsertSpec = { entityId: entityRaw };
          try {
            const parsed = JSON.parse(entityRaw) as Partial<EntityInsertSpec>;
            if (parsed.entityId) {
              spec = { entityId: parsed.entityId, ...parsed };
            }
          } catch {
            // plain id string
          }
          const ent = entityMapRef.current.get(spec.entityId);
          const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
          const insertPos = coords?.pos ?? view.state.selection.to;
          if (spec.insertImage) {
            const imageType = view.state.schema.nodes.entityImage;
            if (!imageType) return false;
            const imgNode = imageType.create({ entityId: spec.entityId, size: 'medium', showCaption: true });
            view.dispatch(view.state.tr.insert(insertPos, imgNode));
            return true;
          }
          const entityType = view.state.schema.nodes.entityRef;
          if (!entityType) return false;
          const attrs = ent
            ? buildEntityRefAttrs(ent, spec)
            : { entityId: spec.entityId, label: '@entity', ...(spec.variantId ? { variantId: spec.variantId } : {}) };
          const node = entityType.create(attrs);
          let tr = view.state.tr.insert(insertPos, node);
          tr = tr.insertText(' ', insertPos + node.nodeSize);
          view.dispatch(tr);
          return true;
        }
        const blockId = event.dataTransfer?.getData('application/x-trithemius-block');
        if (!blockId) return false;
        event.preventDefault();
        if (cycleBlockedIdsRef.current.has(blockId)) return true;
        const blockType = view.state.schema.nodes.blockRef;
        if (!blockType) return false;
        const { pos: insertPos } = resolveBlockDropTarget(view, event.clientX, event.clientY);
        const tr = view.state.tr.insert(insertPos, blockType.create({ blockId }));
        view.dispatch(tr);
        return true;
      },
    },
    onUpdate: ({ editor: ed, transaction }) => {
      if (transaction.getMeta('trithemiusDictationPartial')) {
        return;
      }
      if (liveDictationRef.current.hasActiveRange()) {
        liveDictationRef.current.mapThroughTransaction(transaction);
      }
      if (
        floatingToolbarRef.current &&
        isToolbarOpenRef.current &&
        !toolbarLinkOpenRef.current &&
        Date.now() - lastToolbarActionAtRef.current > 280
      ) {
        beginToolbarFadeOutRef.current();
      }

      const presentFootnoteRefs = new Set<string>();
      const anchorMarkType = ed.state.schema.marks.footnoteAnchor;
      const anchorHits: Array<{ footnoteId: string; from: number; to: number; mark: PMMark }> = [];
      ed.state.doc.descendants((node, pos) => {
        if (node.type.name === 'footnoteRef' && node.attrs?.footnoteId) {
          presentFootnoteRefs.add(String(node.attrs.footnoteId));
        } else if (node.isText && anchorMarkType) {
          for (const m of node.marks) {
            if (m.type === anchorMarkType && m.attrs?.footnoteId) {
              anchorHits.push({
                footnoteId: String(m.attrs.footnoteId),
                from: pos,
                to: pos + node.nodeSize,
                mark: m,
              });
            }
          }
        }
      });
      const orphanedAnchors = anchorHits.filter((a) => !presentFootnoteRefs.has(a.footnoteId));
      if (orphanedAnchors.length > 0) {
        const tr = ed.state.tr;
        for (const orph of orphanedAnchors) {
          tr.removeMark(orph.from, orph.to, orph.mark);
        }
        tr.setMeta('addToHistory', false);
        ed.view.dispatch(tr);
        return;
      }

      const json = ed.getJSON() as TipTapNode;
      const words = ed.storage.characterCount?.words() ?? 0;
      onChange(json, words);
      detectSlashMenu(ed);
      setPronounHint(detectPronounAssistCandidate(ed, entityMapRef.current));
      setSelectionBlockAction(
        detectSelectionBlockAction(ed, entityMapRef.current, blockMapRef.current, allowBlockInsertionRef.current)
      );
    },
    onSelectionUpdate: ({ editor: ed }) => {
      detectSlashMenu(ed);
      setPronounHint(null);
      setSelectionBlockAction(
        detectSelectionBlockAction(ed, entityMapRef.current, blockMapRef.current, allowBlockInsertionRef.current)
      );
      const container = scrollContainerRefStable.current?.current;
      if (typewriterScrollRef.current && ed.isFocused && container) {
        try {
          const coords = ed.view.coordsAtPos(ed.state.selection.head);
          const rect = container.getBoundingClientRect();
          const desiredY = rect.top + rect.height * 0.45;
          if (Math.abs(coords.top - desiredY) > 18) {
            container.scrollBy({ top: coords.top - desiredY, behavior: 'smooth' });
          }
        } catch {
          // ignore invalid coords
        }
      }
    },
    onBlur: () => {
      setPronounHint(null);
      setSelectionBlockAction(null);
    },
  });

  useEffect(() => {
    if (!editor || !splitRequest || splitRequest.docId !== docId) return;
    if (splitRequest.nonce <= 0 || splitRequest.nonce === lastSplitNonceRef.current) return;
    lastSplitNonceRef.current = splitRequest.nonce;
    onConsumeSplitRequestRef.current?.();
    void performSplitAtCursor(editor);
  }, [editor, docId, splitRequest, performSplitAtCursor]);

  useEffect(() => {
    const register = onRegisterSearchControllerRef.current;
    if (!register) return;
    if (!editor || editor.isDestroyed) {
      register(null);
      return;
    }

    const scrollPosIntoView = (pos: number) => {
      try {
        const resolvedDom = editor.view.domAtPos(pos).node;
        const el = resolvedDom instanceof Element ? resolvedDom : resolvedDom.parentElement;
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch {
        // ignore invalid DOM position
      }
    };

    const controller: EditorSearchController = {
      docId,
      getSelectedText: () => {
        const { from, to } = editor.state.selection;
        if (from === to) return '';
        return editor.state.doc.textBetween(from, to, ' ', ' ').trim();
      },
      setHighlight: (opts) => {
        const { ranges, error } = findMatchRangesInPmDoc(editor.state.doc, opts);
        const clampedIdx =
          ranges.length === 0 ? -1 : Math.max(0, Math.min(opts.activeIndex, ranges.length - 1));
        const tr = editor.state.tr
          .setMeta(searchHighlightPluginKey, {
            query: opts.query,
            matchCase: opts.matchCase,
            wholeWord: opts.wholeWord,
            regex: opts.regex,
            activeIndex: clampedIdx,
          })
          .setMeta('addToHistory', false);
        editor.view.dispatch(tr);
        if (opts.scrollIntoView && clampedIdx >= 0 && ranges[clampedIdx]) {
          scrollPosIntoView(ranges[clampedIdx].from);
        }
        return { matchCount: ranges.length, error };
      },
      replaceAt: (opts, activeIndex, replacement) => {
        const { ranges } = findMatchRangesInPmDoc(editor.state.doc, opts);
        if (ranges.length === 0) return { nextCount: 0, nextIndex: -1 };
        const idx = Math.max(0, Math.min(activeIndex, ranges.length - 1));
        const target = ranges[idx];
        const { re } = compileClientSearchRegex(opts);
        const singleRe = opts.regex && re ? new RegExp(re.source, re.flags.replace(/g/g, '')) : null;
        const repText = singleRe ? target.text.replace(singleRe, replacement) : replacement;

        const tr = editor.state.tr.insertText(repText, target.from, target.to);
        editor.view.dispatch(tr);

        const after = findMatchRangesInPmDoc(editor.state.doc, opts).ranges;
        const nextIndex = after.length === 0 ? -1 : idx % after.length;
        const metaTr = editor.state.tr
          .setMeta(searchHighlightPluginKey, {
            query: opts.query,
            matchCase: opts.matchCase,
            wholeWord: opts.wholeWord,
            regex: opts.regex,
            activeIndex: nextIndex,
          })
          .setMeta('addToHistory', false);
        editor.view.dispatch(metaTr);
        if (nextIndex >= 0 && after[nextIndex]) {
          scrollPosIntoView(after[nextIndex].from);
        }
        return { nextCount: after.length, nextIndex };
      },
      replaceAll: (opts, replacement) => {
        const { ranges } = findMatchRangesInPmDoc(editor.state.doc, opts);
        if (ranges.length === 0) return 0;
        const { re } = compileClientSearchRegex(opts);
        const singleRe = opts.regex && re ? new RegExp(re.source, re.flags.replace(/g/g, '')) : null;
        const tr = editor.state.tr;
        for (let i = ranges.length - 1; i >= 0; i--) {
          const r = ranges[i];
          const repText = singleRe ? r.text.replace(singleRe, replacement) : replacement;
          tr.insertText(repText, r.from, r.to);
        }
        tr.setMeta(searchHighlightPluginKey, {
          query: opts.query,
          matchCase: opts.matchCase,
          wholeWord: opts.wholeWord,
          regex: opts.regex,
          activeIndex: -1,
        });
        editor.view.dispatch(tr);
        return ranges.length;
      },
    };

    onRegisterSearchControllerRef.current?.(controller);
    return () => {
      onRegisterSearchControllerRef.current?.(null);
    };
  }, [editor, docId]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const nextMeta = proseLensState ?? {
      enabled: false,
      lang: 'en' as ResolvedProseLang,
      lens: {
        filler: false,
        repetition: false,
        passive: false,
        longSentence: false,
        adverb: false,
        dialogueTag: false,
      },
    };
    editor.view.dispatch(
      editor.state.tr.setMeta(proseLensPluginKey, nextMeta).setMeta('addToHistory', false)
    );
  }, [editor, proseLensState]);

  useEffect(() => {
    const register = onRegisterEditingControllerRef.current;
    if (!register) return;
    if (!editor || editor.isDestroyed) {
      register(null);
      return;
    }

    const scrollPosIntoView = (pos: number) => {
      try {
        const resolvedDom = editor.view.domAtPos(pos).node;
        const el = resolvedDom instanceof Element ? resolvedDom : resolvedDom.parentElement;
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch {
        // ignore invalid pos
      }
    };

    const editingCtrl: EditorEditingController = {
      docId,
      jumpToSnippet: (snippet, occurrenceIndex = 0) => {
        const clean = snippet.endsWith('…') ? snippet.slice(0, -1).trim() : snippet.trim();
        if (!clean) return false;
        const { ranges } = findMatchRangesInPmDoc(editor.state.doc, {
          query: clean,
          matchCase: false,
          wholeWord: false,
          regex: false,
        });
        if (ranges.length === 0) return false;
        const hit = ranges[Math.max(0, Math.min(occurrenceIndex, ranges.length - 1))];
        editor.chain().focus().setTextSelection({ from: hit.from, to: hit.to }).run();
        scrollPosIntoView(hit.from);
        return true;
      },
      jumpToRange: (from, to) => {
        const maxPos = editor.state.doc.content.size;
        const safeFrom = Math.max(1, Math.min(from, maxPos));
        const safeTo = Math.max(safeFrom, Math.min(to, maxPos));
        editor.chain().focus().setTextSelection({ from: safeFrom, to: safeTo }).run();
        scrollPosIntoView(safeFrom);
      },
      listRevisions: () => listRevisionsInEditor(editor),
      acceptRevision: (entry) => acceptRevision(editor, entry),
      rejectRevision: (entry) => rejectRevision(editor, entry),
      acceptAllRevisions: () => acceptAllRevisions(editor),
      rejectAllRevisions: () => rejectAllRevisions(editor),
    };

    register(editingCtrl);
    return () => {
      register(null);
    };
  }, [editor, docId]);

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
        setPickerQuery('');
        setPickerMode('block');
        break;
      }
      case 'footnote': {
        await createFootnoteAtSelectionRef.current();
        break;
      }
      case 'comment': {
        await createCommentAtSelectionRef.current();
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
      case 'table': {
        editor.chain().focus().insertContent({ type: 'simpleTable' }).run();
        break;
      }
      case 'image': {
        editor.chain().focus().insertContent({ type: 'docImage' }).run();
        break;
      }
      case 'split': {
        await performSplitAtCursor(editor);
        break;
      }
      case 'dictate': {
        toggleDictationRef.current();
        break;
      }
    }
  };
  executeSlashCommandRef.current = executeSlashCommand;

  const executeSlashBlockOption = async (opt: SlashBlockOption) => {
    if (!editor) return;
    const range = slashMenuRef.current;
    dismissedSlashPosRef.current = null;
    setSlashMenu(null);

    if (range) {
      editor.chain().focus().deleteRange({ from: range.from, to: range.to }).run();
    } else {
      editor.commands.focus();
    }

    if (opt.kind === 'existing') {
      editor.chain().focus().insertContent({ type: 'blockRef', attrs: { blockId: opt.block.id } }).run();
      return;
    }

    const { block } = await api.createBlock(projectId, { title: opt.title });
    setLocalBlocks((prev) => [...prev.filter((b) => b.id !== block.id), block]);
    broadcastLocalSync(projectId, 'blocks');
    setAutoEditBlockId(block.id);
    editor.chain().focus().insertContent({ type: 'blockRef', attrs: { blockId: block.id } }).run();
    await onBlockUpdated?.();
  };
  executeSlashBlockOptionRef.current = executeSlashBlockOption;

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
    setSelectionBlockAction(null);
    dismissedSlashPosRef.current = null;
    editor.commands.setContent(initialContent, false);
    if (autoFocus) {
      editor.commands.focus('end');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId, editor]);

  useEffect(() => {
    if (!selectionBlockAction) return;
    const clear = () => setSelectionBlockAction(null);
    window.addEventListener('scroll', clear, true);
    window.addEventListener('resize', clear);
    return () => {
      window.removeEventListener('scroll', clear, true);
      window.removeEventListener('resize', clear);
    };
  }, [selectionBlockAction]);

  useEffect(() => {
    if (!blockDropIndicator) return;
    const clear = () => setBlockDropIndicator(null);
    window.addEventListener('dragend', clear);
    window.addEventListener('drop', clear);
    return () => {
      window.removeEventListener('dragend', clear);
      window.removeEventListener('drop', clear);
    };
  }, [blockDropIndicator]);

  useEffect(() => {
    if (!editor || !pendingInsertBlock || pendingInsertBlock.nonce === lastInsertedNonce.current) return;
    lastInsertedNonce.current = pendingInsertBlock.nonce;
    if (cycleBlockedIds.has(pendingInsertBlock.id)) return;
    editor
      .chain()
      .focus()
      .insertContent({ type: 'blockRef', attrs: { blockId: pendingInsertBlock.id } })
      .run();
  }, [editor, pendingInsertBlock, cycleBlockedIds]);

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
    const currentMap = new Map(entities.map((e) => [e.id, e]));
    const removedMap = new Map<string, Entity>();
    for (const [prevId, prevEnt] of knownEntitiesRef.current.entries()) {
      if (!currentMap.has(prevId)) {
        removedMap.set(prevId, prevEnt);
      }
    }
    knownEntitiesRef.current = currentMap;

    if (removedMap.size > 0 || currentMap.size > 0) {
      setLocalEntities((prev) =>
        prev.filter((e) => !removedMap.has(e.id) && !currentMap.has(e.id))
      );
    }

    if (removedMap.size > 0 && editor && !editor.isDestroyed) {
      const ops: Array<
        | { kind: 'flatten'; from: number; to: number; text: string }
        | { kind: 'remove'; from: number; to: number }
      > = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'entityRef') {
          const eid = String(node.attrs.entityId ?? '');
          const prevEnt = removedMap.get(eid);
          if (prevEnt) {
            ops.push({
              kind: 'flatten',
              from: pos,
              to: pos + node.nodeSize,
              text: resolveEntityLabel(prevEnt, node.attrs),
            });
          }
        } else if (node.type.name === 'entityImage') {
          const eid = String(node.attrs.entityId ?? '');
          if (removedMap.has(eid)) {
            ops.push({ kind: 'remove', from: pos, to: pos + node.nodeSize });
          }
        }
      });
      if (ops.length > 0) {
        const tr = editor.state.tr;
        for (let i = ops.length - 1; i >= 0; i--) {
          const op = ops[i];
          if (op.kind === 'flatten') {
            tr.replaceWith(op.from, op.to, editor.state.schema.text(op.text));
          } else {
            tr.delete(op.from, op.to);
          }
        }
        tr.setMeta('addToHistory', false);
        editor.view.dispatch(tr);
      }
    }
  }, [entities, editor]);

  useEffect(() => {
    const currentIds = new Set(footnotes.map((f) => f.id));
    const removedIds = new Set<string>();
    for (const prevId of knownFootnoteIdsRef.current) {
      if (!currentIds.has(prevId)) {
        removedIds.add(prevId);
      }
    }
    knownFootnoteIdsRef.current = currentIds;

    if (removedIds.size > 0 || currentIds.size > 0) {
      setLocalFootnotes((prev) =>
        prev.filter((f) => !removedIds.has(f.id) && !currentIds.has(f.id))
      );
    }

    if (removedIds.size > 0 && editor && !editor.isDestroyed) {
      const nodeRanges: Array<{ from: number; to: number }> = [];
      const markOps: Array<{ from: number; to: number; mark: PMMark }> = [];
      const anchorType = editor.state.schema.marks.footnoteAnchor;

      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'footnoteRef' && removedIds.has(String(node.attrs.footnoteId ?? ''))) {
          nodeRanges.push({ from: pos, to: pos + node.nodeSize });
        } else if (node.isText && anchorType) {
          for (const m of node.marks) {
            if (m.type === anchorType && removedIds.has(String(m.attrs.footnoteId ?? ''))) {
              markOps.push({ from: pos, to: pos + node.nodeSize, mark: m });
            }
          }
        }
      });

      if (nodeRanges.length > 0 || markOps.length > 0) {
        const tr = editor.state.tr;
        for (const op of markOps) {
          tr.removeMark(op.from, op.to, op.mark);
        }
        for (let i = nodeRanges.length - 1; i >= 0; i--) {
          tr.delete(nodeRanges[i].from, nodeRanges[i].to);
        }
        tr.setMeta('addToHistory', false);
        editor.view.dispatch(tr);
      }
    }
  }, [footnotes, editor]);

  const insertEntitySpec = useCallback(
    (spec: EntityInsertSpec) => {
      if (!editor) return;
      if (spec.insertImage) {
        editor
          .chain()
          .focus()
          .insertContent({
            type: 'entityImage',
            attrs: { entityId: spec.entityId, size: 'medium', showCaption: true },
          })
          .run();
        setPickerMode(null);
        return;
      }
      const ent = entityMapRef.current.get(spec.entityId);
      const attrs = ent
        ? buildEntityRefAttrs(ent, spec)
        : {
            entityId: spec.entityId,
            label: '@entity',
            field: spec.field || 'name',
            ...(spec.variantId ? { variantId: spec.variantId } : {}),
          };
      editor
        .chain()
        .focus()
        .insertContent([
          {
            type: 'entityRef',
            attrs,
          },
          { type: 'text', text: ' ' },
        ])
        .run();
      setPickerMode(null);
    },
    [editor]
  );

  useEffect(() => {
    if (!editor || !pendingInsertEntity || pendingInsertEntity.nonce === lastInsertedEntityNonce.current) return;
    lastInsertedEntityNonce.current = pendingInsertEntity.nonce;
    insertEntitySpec(pendingInsertEntity);
  }, [editor, pendingInsertEntity, insertEntitySpec]);

  const acceptPronounHint = useCallback(
    (hint: PronounAssistHint, candidate: PronounAssistCandidate) => {
      if (!editor || editor.isDestroyed) return;
      const entityType = editor.state.schema.nodes.entityRef;
      if (!entityType) return;
      const attrs = buildEntityRefAttrs(candidate.entity, {
        entityId: candidate.entity.id,
        field: 'pronoun',
        pronounSlot: candidate.slot,
        capitalize: hint.capitalize,
      });
      const node = entityType.create(attrs);
      const tr = editor.state.tr.replaceWith(hint.wordFrom, hint.wordTo, node);
      editor.view.dispatch(tr);
      setPronounHint(null);
    },
    [editor]
  );
  acceptPronounHintRef.current = acceptPronounHint;

  const createAndInsertEntity = async () => {
    const raw = pickerQuery.trim();
    const name = raw.includes('.') ? raw.split('.')[0].trim() : raw;
    if (!name) return;
    const { entity } = await api.createEntity(projectId, { name, kind: newEntityKind });
    setLocalEntities((prev) => [...prev.filter((e) => e.id !== entity.id), entity]);
    broadcastLocalSync(projectId, 'entities');
    insertEntitySpec({ entityId: entity.id, field: 'name' });
    await onEntityUpdated?.();
  };

  const insertBlock = (blk: ContentBlock) => {
    if (!editor || cycleBlockedIds.has(blk.id)) return;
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

  const convertSelectionToBlock = useCallback(
    async (mode: 'single' | 'split') => {
      if (!editor || convertingSelectionMode || !allowBlockInsertion) return;
      const extracted = extractSelectionToTipTapDoc(editor, entityMapRef.current, blockMapRef.current);
      if (!extracted) {
        setSelectionBlockAction(null);
        return;
      }

      const { from, to, $from, $to } = editor.state.selection;
      const replaceFrom = $from.depth === 1 && $from.parentOffset === 0 ? $from.before(1) : from;
      const replaceTo = $to.depth === 1 && $to.parentOffset === $to.parent.content.size ? $to.after(1) : to;
      const usedTitles = Array.from(blockMapRef.current.values()).map((b) => b.title);

      setConvertingSelectionMode(mode);
      try {
        if (mode === 'split' && extracted.unitCount >= 2) {
          const createdBlocks: ContentBlock[] = [];
          const replacementNodes: TipTapNode[] = [];
          for (const item of extracted.splitItems) {
            if (item.kind === 'passthrough') {
              replacementNodes.push(item.node);
              continue;
            }
            const title = summarizeUniqueBlockTitle(item.unit.plainText, usedTitles, {
              headingText: item.unit.headingText,
              maxWords: 3,
            });
            usedTitles.push(title);
            const { block } = await api.createBlock(projectId, {
              title,
              doc: item.unit.doc,
            });
            createdBlocks.push(block);
            replacementNodes.push({ type: 'blockRef', attrs: { blockId: block.id } });
          }

          setLocalBlocks((prev) => {
            const createdIds = new Set(createdBlocks.map((b) => b.id));
            return [...prev.filter((b) => !createdIds.has(b.id)), ...createdBlocks];
          });
          broadcastLocalSync(projectId, 'blocks');
          editor
            .chain()
            .focus()
            .insertContentAt({ from: replaceFrom, to: replaceTo }, replacementNodes)
            .run();
        } else {
          const title = summarizeUniqueBlockTitle(extracted.plainText, usedTitles, {
            headingText: extracted.headingText,
            maxWords: 3,
          });
          const { block } = await api.createBlock(projectId, {
            title,
            doc: extracted.doc,
          });
          setLocalBlocks((prev) => [...prev.filter((b) => b.id !== block.id), block]);
          broadcastLocalSync(projectId, 'blocks');
          editor
            .chain()
            .focus()
            .insertContentAt({ from: replaceFrom, to: replaceTo }, { type: 'blockRef', attrs: { blockId: block.id } })
            .run();
        }
        setSelectionBlockAction(null);
        await onBlockUpdated?.();
      } finally {
        setConvertingSelectionMode(null);
      }
    },
    [editor, convertingSelectionMode, allowBlockInsertion, projectId, onBlockUpdated]
  );

  const allKnownEntities = useMemo(() => {
    const merged = new Map<string, Entity>();
    for (const e of entities) merged.set(e.id, e);
    for (const e of localEntities) {
      if (!merged.has(e.id)) merged.set(e.id, e);
    }
    return Array.from(merged.values());
  }, [entities, localEntities]);
  const recentEntityIds = useMemo(
    () => (editor && pickerMode === 'entity' ? collectRecentEntityIds(editor, entityMap) : []),
    [editor, pickerMode, entityMap]
  );
  const filteredBlocks = blocks.filter((b) => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return true;
    return b.title.toLowerCase().includes(q) || (b.folder ?? '').toLowerCase().includes(q);
  });

  const createFootnoteAtSelection = useCallback(async () => {
    if (!editor || convertingSelectionMode || !allowBlockInsertion) return;
    const { empty, from, to } = editor.state.selection;
    let anchorText = '';
    if (!empty) {
      const extracted = extractSelectionToTipTapDoc(editor, entityMapRef.current, blockMapRef.current);
      anchorText = extracted?.plainText || editor.state.doc.textBetween(from, to, ' ').replace(/\s+/g, ' ').trim();
    }

    setConvertingSelectionMode('footnote');
    try {
      const { footnote } = await api.createFootnote(projectId, { anchorText });
      setLocalFootnotes((prev) => [...prev.filter((f) => f.id !== footnote.id), footnote]);
      broadcastLocalSync(projectId, 'footnotes');
      setAutoEditFootnoteId(footnote.id);

      if (!empty) {
        editor
          .chain()
          .focus()
          .setTextSelection({ from, to })
          .setMark('footnoteAnchor', { footnoteId: footnote.id })
          .insertContentAt(to, { type: 'footnoteRef', attrs: { footnoteId: footnote.id } })
          .run();
      } else {
        editor
          .chain()
          .focus()
          .insertContent({ type: 'footnoteRef', attrs: { footnoteId: footnote.id } })
          .run();
      }
      setSelectionBlockAction(null);
      await onFootnoteUpdated?.();
    } finally {
      setConvertingSelectionMode(null);
    }
  }, [editor, convertingSelectionMode, allowBlockInsertion, projectId, onFootnoteUpdated]);

  const createFootnoteAtSelectionRef = useRef<() => Promise<void>>(async () => {});
  createFootnoteAtSelectionRef.current = createFootnoteAtSelection;

  const createCommentAtSelection = useCallback(async () => {
    if (!editor || convertingSelectionMode || !allowBlockInsertion) return;
    let { empty, from, to } = editor.state.selection;
    const { $from } = editor.state.selection;

    if (empty && $from.parent.isTextblock) {
      const parentStart = $from.start();
      const parentText = $from.parent.textContent;
      let startOff = $from.parentOffset;
      let endOff = $from.parentOffset;
      while (startOff > 0 && /\S/.test(parentText[startOff - 1])) startOff--;
      while (endOff < parentText.length && /\S/.test(parentText[endOff])) endOff++;
      if (endOff > startOff) {
        from = parentStart + startOff;
        to = parentStart + endOff;
        empty = false;
      }
    }

    let anchorText = '';
    if (!empty) {
      const extracted = extractSelectionToTipTapDoc(editor, entityMapRef.current, blockMapRef.current);
      anchorText =
        extracted?.plainText ||
        editor.state.doc.textBetween(from, to, ' ').replace(/\s+/g, ' ').trim();
    }

    setConvertingSelectionMode('comment');
    try {
      const { comment } = await api.createComment(projectId, { anchorText: anchorText || 'Note' });
      setLocalComments((prev) => [...prev.filter((c) => c.id !== comment.id), comment]);
      broadcastLocalSync(projectId, 'comments');

      if (!empty) {
        editor
          .chain()
          .focus()
          .setTextSelection({ from, to })
          .setMark('commentAnchor', {
            commentId: comment.id,
            color: comment.color,
            resolved: comment.resolved,
          })
          .run();
      } else {
        const insertFrom = editor.state.selection.from;
        const placeholderText = '[Note]';
        editor
          .chain()
          .focus()
          .insertContentAt(insertFrom, {
            type: 'text',
            text: placeholderText,
            marks: [
              {
                type: 'commentAnchor',
                attrs: {
                  commentId: comment.id,
                  color: comment.color,
                  resolved: comment.resolved,
                },
              },
            ],
          })
          .run();
      }

      window.requestAnimationFrame(() => {
        if (!editor.isDestroyed) {
          const el = editor.view.dom.querySelector(`[data-comment-id="${comment.id}"]`);
          if (el instanceof HTMLElement) {
            const rect = el.getBoundingClientRect();
            setActiveCommentPopover({
              commentId: comment.id,
              rect: { left: rect.left, top: rect.top, bottom: rect.bottom },
            });
          }
        }
      });

      setSelectionBlockAction(null);
      await onCommentUpdated?.();
    } finally {
      setConvertingSelectionMode(null);
    }
  }, [editor, convertingSelectionMode, allowBlockInsertion, projectId, onCommentUpdated]);

  const createCommentAtSelectionRef = useRef<() => Promise<void>>(async () => {});
  createCommentAtSelectionRef.current = createCommentAtSelection;

  // Sync comment deletion and color/resolved attribute changes into active editor
  useEffect(() => {
    const currentIds = new Set(comments.map((c) => c.id));
    const removedIds = new Set<string>();
    for (const prevId of knownCommentIdsRef.current) {
      if (!currentIds.has(prevId)) removedIds.add(prevId);
    }
    knownCommentIdsRef.current = currentIds;

    if (removedIds.size > 0 || currentIds.size > 0) {
      setLocalComments((prev) =>
        prev.filter((c) => !removedIds.has(c.id) && !currentIds.has(c.id))
      );
    }

    if (editor && !editor.isDestroyed) {
      for (const rid of removedIds) {
        stripCommentMarkFromEditor(editor, rid);
        setActiveCommentPopover((prev) => (prev?.commentId === rid ? null : prev));
      }
      for (const c of comments) {
        updateCommentMarkAttrsInEditor(editor, c.id, {
          color: c.color,
          resolved: c.resolved,
        });
      }
    }
  }, [comments, editor]);

  // Handle click/jump from Inspector panel to a comment inside this editor
  useEffect(() => {
    if (!focusCommentRequest || !editor || editor.isDestroyed) return;
    if (focusCommentRequest.nonce === lastFocusCommentNonceRef.current) return;
    lastFocusCommentNonceRef.current = focusCommentRequest.nonce;

    const targetId = focusCommentRequest.commentId;
    const timer = window.setTimeout(() => {
      if (editor.isDestroyed) return;
      const el = editor.view.dom.querySelector(`[data-comment-id="${targetId}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const rect = el.getBoundingClientRect();
        setActiveCommentPopover({
          commentId: targetId,
          rect: { left: rect.left, top: rect.top, bottom: rect.bottom },
        });
      }
    }, 50);
    return () => window.clearTimeout(timer);
  }, [focusCommentRequest, editor]);

  const handleConsumeAutoEditBlock = useCallback((id: string) => {
    setAutoEditBlockId((prev) => (prev === id ? null : prev));
  }, []);

  const handleConsumeAutoEditEntity = useCallback((id: string) => {
    setAutoEditEntityId((prev) => (prev === id ? null : prev));
  }, []);

  const handleConsumeAutoEditFootnote = useCallback((id: string) => {
    setAutoEditFootnoteId((prev) => (prev === id ? null : prev));
  }, []);

  const stopDictation = useCallback(async () => {
    const sess = dictationSessionRef.current;
    dictationSessionRef.current = null;
    if (sess) {
      try {
        await sess.stop();
      } catch {
        // ignore stop errors
      }
    }
    setDictationActive(false);
    setDictationLevel(0);
  }, []);
  stopDictationRef.current = stopDictation;

  const startDictation = useCallback(
    async (localeOverride?: DictationLocale) => {
      if (!editor || editor.isDestroyed) return;
      const targetLocale = localeOverride ?? dictationLocale;
      await stopDictation();
      liveDictationRef.current.reset();
      setDictationError(null);
      setDictationLevel(0);
      editor.commands.focus();

      try {
        const session = await startDictationSession(
          { locale: targetLocale, preferOnDevice: true },
          (ev) => {
            switch (ev.phase) {
              case 'started':
                setDictationActive(true);
                setDictationOnDevice(Boolean(ev.onDevice));
                break;
              case 'level':
                setDictationLevel(typeof ev.level === 'number' ? ev.level : 0);
                break;
              case 'partial':
                if (typeof ev.onDevice === 'boolean') setDictationOnDevice(ev.onDevice);
                if (!editor.isDestroyed) {
                  liveDictationRef.current.updatePartial(editor, ev.text ?? '');
                }
                break;
              case 'final':
                if (!editor.isDestroyed && ev.text) {
                  liveDictationRef.current.commitFinal(editor, ev.text);
                } else {
                  liveDictationRef.current.reset();
                }
                break;
              case 'error':
                liveDictationRef.current.reset();
                setDictationError(ev.error || 'Dictation error.');
                break;
              case 'stopped':
                liveDictationRef.current.reset();
                dictationSessionRef.current = null;
                setDictationActive(false);
                setDictationLevel(0);
                break;
            }
          }
        );
        dictationSessionRef.current = session;
      } catch (err) {
        liveDictationRef.current.reset();
        dictationSessionRef.current = null;
        setDictationActive(false);
        setDictationError(err instanceof Error ? err.message : String(err));
      }
    },
    [editor, dictationLocale, stopDictation]
  );

  const toggleDictation = useCallback(() => {
    if (dictationActiveRef.current) {
      void stopDictation();
    } else {
      void startDictation();
    }
  }, [startDictation, stopDictation]);
  toggleDictationRef.current = toggleDictation;

  const handleChangeDictationLocale = useCallback(
    (nextLocale: DictationLocale) => {
      setDictationLocale(nextLocale);
      void updateSettings({ dictationLanguage: nextLocale });
      if (dictationActiveRef.current) {
        void startDictation(nextLocale);
      }
    },
    [startDictation, updateSettings]
  );

  useEffect(() => {
    return () => {
      void stopDictation();
    };
  }, [docId, stopDictation]);

  if (!editor) return null;

  return (
    <EditorRegistryContext.Provider
      value={{
        projectId,
        entities: entityMap,
        blocks: blockMap,
        footnotes: footnoteMap,
        footnoteNumbers: effectiveFootnoteNumbers,
        seamlessEntities,
        blockDisplayMode,
        blockUsage,
        entityUsage,
        currentDocId: docId,
        orderedDocIds,
        autoEditBlockId,
        autoEditEntityId,
        autoEditFootnoteId,
        onConsumeAutoEditBlock: handleConsumeAutoEditBlock,
        onConsumeAutoEditEntity: handleConsumeAutoEditEntity,
        onConsumeAutoEditFootnote: handleConsumeAutoEditFootnote,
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
        onOpenFootnoteWindow: (fnId) =>
          openDedicatedWindow(
            `/project/${projectId}/footnotes?footnoteId=${encodeURIComponent(fnId)}`,
            `trithemius-footnotes-${projectId}`,
            980,
            720
          ),
        onNavigateToDoc,
        onBlockUpdated,
        onEntityUpdated,
        onFootnoteUpdated,
        onDeleteFootnote: async (fnId) => {
          await api.deleteFootnote(projectId, fnId);
          setLocalFootnotes((prev) => prev.filter((f) => f.id !== fnId));
          broadcastLocalSync(projectId, 'footnotes');
          await onFootnoteUpdated?.();
        },
      }}
    >
      {isToolbarOpen && (() => {
        const toolbarNode = (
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
            onCreateFootnote={allowBlockInsertion ? () => void createFootnoteAtSelection() : undefined}
            onCreateComment={allowBlockInsertion ? () => void createCommentAtSelection() : undefined}
            openLinkPopoverNonce={linkPopoverNonce}
            onLinkPopoverOpenChange={handleLinkPopoverOpenChange}
            onUserAction={markToolbarAction}
            dictationVisible={dictationVisible}
            dictationActive={dictationActive}
            dictationLocale={dictationLocale}
            onToggleDictation={toggleDictation}
            onChangeDictationLocale={handleChangeDictationLocale}
          />
        );
        if (!floatingToolbar) return toolbarNode;
        return (
          <div
            className={`floating-format-toolbar-wrap${toolbarFading ? ' is-fading' : ''}`}
            style={
              floatingAnchor
                ? { left: `${floatingAnchor.left}px`, top: `${floatingAnchor.top}px` }
                : undefined
            }
            onMouseEnter={() => scheduleToolbarIdleFade()}
          >
            {toolbarNode}
          </div>
        );
      })()}

      {(dictationActive || dictationError) && (
        <div className={`dictation-live-bar ${dictationError ? 'is-error' : ''}`}>
          {dictationError ? (
            <>
              <span className="dictation-error-text">{dictationError}</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setDictationError(null)}
                title="Dismiss"
              >
                <X size={12} />
              </button>
            </>
          ) : (
            <>
              <span className="dictation-dot" aria-hidden="true" />
              <span className="dictation-level-meter" aria-hidden="true">
                <span
                  className="dictation-level-fill"
                  style={{ transform: `scaleX(${Math.max(0.08, Math.min(1, dictationLevel)).toFixed(2)})` }}
                />
              </span>
              <span className="badge">
                {dictationLocale === 'de-DE' ? 'DE' : dictationLocale === 'en-GB' ? 'EN-UK' : 'EN-US'}
              </span>
              {dictationOnDevice && <span className="dictation-offline-pill">Offline</span>}
              <span className="dictation-interim-text">
                {dictationLocale === 'de-DE'
                  ? 'Nimmt auf · schreibt direkt am Cursor · übernimmt nach 3s Pause (Esc = Stop)'
                  : 'Recording · typing live at cursor · finalizes after 3s pause (Esc = Stop)'}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void stopDictation()}
              >
                <Square size={11} /> Stop
              </button>
            </>
          )}
        </div>
      )}

      <div
        ref={editorContainerRef}
        onClick={(e) => {
          const target = e.target as HTMLElement | null;
          const anchor = target?.closest?.('span[data-comment-id]');
          if (anchor instanceof HTMLElement && anchor.dataset.commentId) {
            const cid = anchor.dataset.commentId;
            if (commentMapRef.current.has(cid)) {
              const rect = anchor.getBoundingClientRect();
              setActiveCommentPopover({
                commentId: cid,
                rect: { left: rect.left, top: rect.top, bottom: rect.bottom },
              });
            }
          }
        }}
      >
        <EditorContent editor={editor} />
      </div>

      {activeCommentPopover && (() => {
        const cObj = commentMap.get(activeCommentPopover.commentId);
        if (!cObj) return null;
        return (
          <InlineCommentPopover
            projectId={projectId}
            comment={cObj}
            anchorRect={activeCommentPopover.rect}
            onSaved={async (updated) => {
              setLocalComments((prev) => [...prev.filter((x) => x.id !== updated.id), updated]);
              if (editor && !editor.isDestroyed) {
                updateCommentMarkAttrsInEditor(editor, updated.id, {
                  color: updated.color,
                  resolved: updated.resolved,
                });
              }
              await onCommentUpdated?.();
            }}
            onClose={() => setActiveCommentPopover(null)}
            onDelete={async () => {
              const cid = cObj.id;
              setActiveCommentPopover(null);
              if (editor && !editor.isDestroyed) {
                stripCommentMarkFromEditor(editor, cid);
              }
              await api.deleteComment(projectId, cid);
              setLocalComments((prev) => prev.filter((x) => x.id !== cid));
              broadcastLocalSync(projectId, 'comments');
              await onCommentUpdated?.();
            }}
          />
        );
      })()}

      {blockDropIndicator && (
        <div
          className="block-drop-indicator"
          style={{
            left: blockDropIndicator.left,
            top: blockDropIndicator.top,
            width: blockDropIndicator.width,
          }}
        />
      )}

      {pronounHint && !slashMenu && !pickerMode && (
        <PronounAssistPill
          hint={pronounHint}
          onAccept={(cand) => acceptPronounHint(pronounHint, cand)}
          onDismiss={() => setPronounHint(null)}
        />
      )}

      {selectionBlockAction && !slashMenu && !pickerMode && !(floatingToolbar && isToolbarOpen) && (
        <SelectionBlockPill
          action={selectionBlockAction}
          busyMode={convertingSelectionMode}
          onConvertSingle={() => void convertSelectionToBlock('single')}
          onConvertSplit={() => void convertSelectionToBlock('split')}
          onCreateFootnote={() => void createFootnoteAtSelection()}
          onCreateComment={() => void createCommentAtSelection()}
          onOpenFormat={() => {
            if (editor && !editor.isDestroyed) {
              setFloatingAnchor(computeFloatingAnchorFromView(editor.view));
              lastToolbarActionAtRef.current = Date.now();
              setToolbarFading(false);
              setSelectionBlockAction(null);
              setToolbarOpen(true);
              editor.chain().focus().run();
            }
          }}
          onDismiss={() => setSelectionBlockAction(null)}
        />
      )}

      {slashMenu && (
        <SlashCommandMenu
          menu={slashMenu}
          commands={filteredSlashCommands}
          selectedIndex={slashIndex}
          onHoverIndex={setSlashIndex}
          onSelect={(cmd) => void executeSlashCommand(cmd)}
          blockOptions={slashBlockOptions}
          blockUsage={blockUsage}
          docId={docId}
          onSelectBlock={(opt) => void executeSlashBlockOption(opt)}
        />
      )}

      {pickerMode === 'entity' && (
        <EntityPickerModal
          projectId={projectId}
          query={pickerQuery}
          onChangeQuery={setPickerQuery}
          entityKindFilter={entityKindFilter}
          onChangeKindFilter={setEntityKindFilter}
          newEntityKind={newEntityKind}
          onChangeNewEntityKind={setNewEntityKind}
          entities={allKnownEntities}
          recentEntityIds={recentEntityIds}
          onInsert={insertEntitySpec}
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
          disabledBlockIds={cycleBlockedIds}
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
