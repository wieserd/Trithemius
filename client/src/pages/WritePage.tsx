/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlignCenterVertical,
  Search,
  ChevronRight,
  Columns2,
  PanelLeft,
  ScrollText,
  FileText,
  BookOpen,
  ClipboardList,
  Keyboard,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Moon,
  Plus,
  FolderPlus,
  Blocks,
  Replace,
  Sparkles,
  Sun,
  Users,
  MessageSquareQuote,
} from 'lucide-react';
import { api, openDedicatedWindow, tipTapToPreviewText } from '../api';
import {
  AppTheme,
  BinderNode,
  BlockDisplayMode,
  BookZone,
  DocumentData,
  EditorialChecklistItem,
  EntityInsertSpec,
  ImportReport,
  PageStartRule,
  SectionRole,
  SectionStatus,
  SpecialPageKind,
  TemplateDetail,
  TipTapNode,
  WritingGoals,
} from '../types';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { useI18n } from '../i18n';
import { ProjectTopBar } from '../components/ProjectTopBar';
import {
  CommandPaletteAction,
  QuickJumpModal,
  ShortcutsModal,
} from '../components/QuickJumpModal';
import { ImportToast } from '../components/ImportToast';
import { PrintPreviewPane } from '../components/PrintPreviewPane';
import {
  ConvertToBlockModal,
  computeNodeConversionContext,
} from '../components/ConvertToBlockModal';
import { InsertNodePayload } from '../components/SectionActionMenu';
import { resolveClientRole } from '../utils/sectionRoles';
import { resolveBookTitle } from '../utils/bookStructure';
import { buildEntityRefAttrs } from '../utils/entityHelpers';
import { DropImportPayload, NativeDragDetail, hasExternalFiles } from '../utils/binderTree';
import {
  DockSide,
  DockState,
  PanelKey,
  countTipTapChars,
  countWordsSimple,
  flattenBinder,
  loadInitialDockState,
  removeSingleBlockRefFromTipTap,
} from '../features/write/writeHelpers';
import { DockSidebarRail, DockSnapOverlay } from '../features/write/DockSidebarRail';
import { DropImportOverlay } from '../features/write/DropImportOverlay';
import { SplitEditorPane, pickSplitCandidateDocId } from '../features/write/SplitEditorPane';
import { CorkboardView } from '../features/write/CorkboardView';
import { WritingStatsBar } from '../features/write/WritingStatsBar';
import { WriteSectionItem } from '../features/write/WriteSectionItem';
import { FindReplacePanel } from '../components/FindReplacePanel';
import type { EditorSearchController } from '../components/SearchHighlightExtension';
import type { EditorEditingController } from '../components/RevisionMarkExtension';
import type { ResolvedSmartTypographyPreset } from '../components/SmartTypographyExtension';
import {
  DEFAULT_PROSE_LENS,
  ProseIssueCategory,
  ProseLang,
  ProseLensConfig,
  detectProseLanguage,
} from '../utils/proseAnalyzer';

export function WritePage() {
  const { projectId, docId } = useParams<{ projectId: string; docId?: string }>();
  const navigate = useNavigate();
  const { t, settings: appSettings, updateSettings } = useI18n();
  const {
    project,
    entities,
    blocks,
    footnotes,
    footnoteLocations,
    comments,
    commentLocations,
    entityUsage,
    blockUsage,
    loading,
    error,
    refreshAll,
  } = useProjectSync(projectId);

  const [docsMap, setDocsMap] = useState<Record<string, DocumentData>>({});
  const [docsLoaded, setDocsLoaded] = useState(false);
  const [activeTemplate, setActiveTemplate] = useState<TemplateDetail | null>(null);
  const [viewMode, setViewMode] = useState<'continuous' | 'single' | 'print' | 'corkboard'>('continuous');
  const [splitDocId, setSplitDocId] = useState<string | null>(null);
  const [distractionFree, setDistractionFree] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [dockState, setDockState] = useState<DockState>(loadInitialDockState);
  const [leftTab, setLeftTab] = useState<PanelKey>('structure');
  const [rightTab, setRightTab] = useState<PanelKey>('inspector');
  const [draggingPanel, setDraggingPanel] = useState<PanelKey | null>(null);
  const [hoverSnapSide, setHoverSnapSide] = useState<'left' | 'right' | null>(null);
  const [blockDisplayMode, setBlockDisplayMode] = useState<BlockDisplayMode>(() => {
    try {
      const saved = localStorage.getItem('trithemius-block-display-mode');
      if (saved === 'link' || saved === 'card' || saved === 'seamless') return saved;
    } catch {
      // ignore
    }
    return 'card';
  });
  const [pendingInsertBlock, setPendingInsertBlock] = useState<{ id: string; nonce: number } | null>(null);
  const [pendingInsertEntity, setPendingInsertEntity] = useState<
    (EntityInsertSpec & { nonce: number }) | null
  >(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [activeId, setActiveId] = useState<string | null>(docId ?? null);
  const [autoFocusEditor, setAutoFocusEditor] = useState(false);
  const [titleDrafts, setTitleDrafts] = useState<Record<string, string>>({});
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const [jumpOpen, setJumpOpen] = useState(false);
  const [docVersions, setDocVersions] = useState<Record<string, number>>({});
  const [importReport, setImportReport] = useState<ImportReport | null>(null);
  const [dropError, setDropError] = useState<string | null>(null);
  const [canvasDropAfterId, setCanvasDropAfterId] = useState<string | null>(null);
  const [canvasDropDocId, setCanvasDropDocId] = useState<string | null>(null);
  const [pendingDocDrop, setPendingDocDrop] = useState<{
    docId: string;
    docTitle: string;
    files?: File[];
    paths?: string[];
  } | null>(null);
  const [splitOnDrop, setSplitOnDrop] = useState(false);
  const [importingDrop, setImportingDrop] = useState(false);
  const [convertModalNode, setConvertModalNode] = useState<BinderNode | null>(null);
  const [splitRequest, setSplitRequest] = useState<{ docId: string; nonce: number } | null>(null);
  const [showFormattingBar, setShowFormattingBar] = useState(false);
  const [focusTitleNodeId, setFocusTitleNodeId] = useState<string | null>(null);
  const [focusCommentRequest, setFocusCommentRequest] = useState<{
    docId: string;
    commentId: string;
    nonce: number;
  } | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findScope, setFindScope] = useState<'doc' | 'manuscript'>('doc');
  const [findFocusNonce, setFindFocusNonce] = useState(0);
  const [findInitialQuery, setFindInitialQuery] = useState<string>('');
  const [searchController, setSearchController] = useState<EditorSearchController | null>(null);
  const [trackChangesEnabled, setTrackChangesEnabled] = useState(false);
  const [proseLensLang, setProseLensLang] = useState<ProseLang>('auto');
  const [proseLens, setProseLens] = useState<ProseLensConfig>(DEFAULT_PROSE_LENS);
  const [editingController, setEditingController] = useState<EditorEditingController | null>(null);
  const [revisionNonce, setRevisionNonce] = useState(0);
  const pendingFindJumpRef = useRef<{
    docId: string;
    matchIndex: number;
    query: string;
    matchCase: boolean;
    wholeWord: boolean;
    regex: boolean;
  } | null>(null);

  const saveTimers = useRef<Record<string, number>>({});
  const dirtyDocs = useRef<Set<string>>(new Set());
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const programmaticScrollUntil = useRef<number>(0);
  const docsMapRef = useRef(docsMap);
  docsMapRef.current = docsMap;
  const knownBlockIdsRef = useRef<Set<string>>(new Set());
  const knownEntityIdsRef = useRef<Set<string>>(new Set());
  const knownFootnoteIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    try {
      localStorage.setItem('trithemius-panel-dock', JSON.stringify(dockState));
    } catch {
      // ignore
    }
  }, [dockState]);

  const movePanel = (panel: PanelKey, side: DockSide) => {
    setDockState((prev) => ({
      ...prev,
      [panel]: side,
      lastSide:
        side === 'left' || side === 'right'
          ? { ...prev.lastSide, [panel]: side }
          : prev.lastSide,
    }));
    if (side === 'left') setLeftTab(panel);
    if (side === 'right') setRightTab(panel);
  };

  const togglePanel = (panel: PanelKey) => {
    setDockState((prev) => {
      const isVisible = prev[panel] !== 'hidden';
      const targetSide = isVisible ? 'hidden' : prev.lastSide[panel];
      if (!isVisible) {
        if (targetSide === 'left') setLeftTab(panel);
        else setRightTab(panel);
      }
      return { ...prev, [panel]: targetSide };
    });
  };

  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const blockMap = useMemo(() => new Map(blocks.map((b) => [b.id, b])), [blocks]);
  const footnoteNumberMap = useMemo(
    () => new Map(footnoteLocations.map((loc) => [loc.footnoteId, loc.number])),
    [footnoteLocations]
  );

  const flatItems = useMemo(() => {
    if (!project) return [];
    return [
      ...flattenBinder(project.frontMatter ?? [], 'front'),
      ...flattenBinder(project.binder, 'body'),
      ...flattenBinder(project.backMatter ?? [], 'back'),
    ];
  }, [project]);

  const orderedDocIds = useMemo(
    () => flatItems.filter((f) => f.node.type === 'doc').map((f) => f.node.id),
    [flatItems]
  );

  const firstEditableId = useMemo(() => {
    const firstDoc = flatItems.find((f) => f.node.type === 'doc');
    return firstDoc?.node.id ?? flatItems[0]?.node.id ?? null;
  }, [flatItems]);

  const effectiveActiveId = activeId ?? docId ?? firstEditableId;

  const activeItem = useMemo(
    () => flatItems.find((f) => f.node.id === effectiveActiveId) ?? null,
    [flatItems, effectiveActiveId]
  );

  // Fetch all docs for the project (supports continuous scroll cleanly)
  const loadDocs = useCallback(async () => {
    if (!projectId) return;
    const res = await api.getAllDocs(projectId);
    setDocsMap((prev) => {
      const next = { ...res.docs };
      // Never clobber an unsaved doc currently being typed in
      for (const dirtyId of dirtyDocs.current) {
        if (prev[dirtyId]) next[dirtyId] = prev[dirtyId];
      }
      return next;
    });
    setDocsLoaded(true);
  }, [projectId]);

  useEffect(() => {
    loadDocs();
  }, [loadDocs, project?.updatedAt]);

  useEffect(() => {
    const currentIds = new Set(blocks.map((b) => b.id));
    let anyRemoved = false;
    for (const prevId of knownBlockIdsRef.current) {
      if (!currentIds.has(prevId)) {
        anyRemoved = true;
        break;
      }
    }
    knownBlockIdsRef.current = currentIds;
    if (anyRemoved) {
      void loadDocs();
      setPreviewNonce((n) => n + 1);
    }
  }, [blocks, loadDocs]);

  useEffect(() => {
    const currentIds = new Set(entities.map((e) => e.id));
    let anyRemoved = false;
    for (const prevId of knownEntityIdsRef.current) {
      if (!currentIds.has(prevId)) {
        anyRemoved = true;
        break;
      }
    }
    knownEntityIdsRef.current = currentIds;
    if (anyRemoved) {
      void loadDocs();
      setPreviewNonce((n) => n + 1);
    }
  }, [entities, loadDocs]);

  useEffect(() => {
    const currentIds = new Set(footnotes.map((f) => f.id));
    let anyRemoved = false;
    for (const prevId of knownFootnoteIdsRef.current) {
      if (!currentIds.has(prevId)) {
        anyRemoved = true;
        break;
      }
    }
    knownFootnoteIdsRef.current = currentIds;
    if (anyRemoved) {
      void loadDocs();
      setPreviewNonce((n) => n + 1);
    }
  }, [footnotes, loadDocs]);

  useEffect(() => {
    if (!projectId || !project) return;
    const tplId = project.settings.defaultTemplateId || 'kdp-paperback-6x9';
    api.getTemplate(tplId, projectId).then((res) => setActiveTemplate(res.template)).catch(() => {});
  }, [projectId, project?.settings.defaultTemplateId, project?.updatedAt]);

  // Sync URL param docId -> activeId + scroll to it
  useEffect(() => {
    if (docId) {
      setActiveId(docId);
      setTimeout(() => {
        const el = sectionRefs.current[docId];
        if (el) {
          programmaticScrollUntil.current = Date.now() + 700;
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 60);
    }
  }, [docId]);

  const docStatusMap = useMemo(() => {
    const map: Record<string, SectionStatus> = {};
    for (const [dId, d] of Object.entries(docsMap)) {
      if (d.status) map[dId] = d.status;
    }
    return map;
  }, [docsMap]);

  const activeDocData =
    activeItem?.node.type === 'doc' ? docsMap[activeItem.node.id] ?? null : null;

  const activeDocWords = useMemo(() => {
    if (!activeDocData) return 0;
    return countWordsSimple(tipTapToPreviewText(activeDocData.doc, entityMap));
  }, [activeDocData, entityMap]);

  const { chars: activeDocChars, charsNoSpaces: activeDocCharsNoSpaces } = useMemo(
    () => countTipTapChars(activeDocData?.doc, entityMap, blockMap),
    [activeDocData, entityMap, blockMap]
  );

  const editableItems = useMemo(
    () => flatItems.filter((f) => f.node.type === 'doc'),
    [flatItems]
  );

  const docWordCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of editableItems) {
      const d = docsMap[item.node.id];
      if (d) map.set(item.node.id, countWordsSimple(tipTapToPreviewText(d.doc, entityMap)));
    }
    return map;
  }, [editableItems, docsMap, entityMap]);

  const handleUpdateDocMeta = useCallback(
    async (
      targetDocId: string,
      patch: {
        synopsis?: string;
        notes?: string;
        status?: SectionStatus;
        wordTarget?: number | null;
      }
    ) => {
      if (!projectId) return;
      const body: Record<string, unknown> = {};
      if (patch.synopsis !== undefined) body.synopsis = patch.synopsis;
      if (patch.notes !== undefined) body.notes = patch.notes;
      if (patch.status !== undefined) body.status = patch.status;
      if (patch.wordTarget !== undefined) body.wordTarget = patch.wordTarget;

      await api.saveDoc(projectId, targetDocId, body as Partial<DocumentData>);
      setDocsMap((prev) => {
        const cur = prev[targetDocId];
        if (!cur) return prev;
        return {
          ...prev,
          [targetDocId]: {
            ...cur,
            ...(patch.synopsis !== undefined ? { synopsis: patch.synopsis } : {}),
            ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
            ...(patch.status !== undefined ? { status: patch.status } : {}),
            ...(patch.wordTarget !== undefined
              ? { wordTarget: patch.wordTarget ?? undefined }
              : {}),
          },
        };
      });
      broadcastLocalSync(projectId, 'doc');
    },
    [projectId]
  );

  const handleFocusComment = useCallback((targetDocId: string, commentId: string) => {
    setFocusCommentRequest({ docId: targetDocId, commentId, nonce: Date.now() });
    scrollToAndActivate(targetDocId, true);
  }, []);

  const handleSnapshotRestored = useCallback(
    async (targetDocId: string, restoredDoc: DocumentData) => {
      if (saveTimers.current[targetDocId]) {
        window.clearTimeout(saveTimers.current[targetDocId]);
        delete saveTimers.current[targetDocId];
      }
      dirtyDocs.current.delete(targetDocId);
      setDocsMap((prev) => ({ ...prev, [targetDocId]: restoredDoc }));
      setDocVersions((prev) => ({ ...prev, [targetDocId]: (prev[targetDocId] ?? 0) + 1 }));
      if (projectId) {
        broadcastLocalSync(projectId, 'doc');
        broadcastLocalSync(projectId, 'snapshots');
      }
      await refreshAll();
      setPreviewNonce((n) => n + 1);
      setSaveState('saved');
    },
    [projectId, refreshAll]
  );

  const handleUpdateProjectGoals = async (goals: WritingGoals) => {
    if (!projectId || !project) return;
    await api.updateProject(projectId, {
      settings: { ...project.settings, goals },
    });
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
  };

  const handleUpdateDocTarget = async (targetDocId: string, wordTarget: number | undefined) => {
    if (!projectId) return;
    await api.saveDoc(projectId, targetDocId, {
      wordTarget: wordTarget ?? (null as unknown as undefined),
    });
    setDocsMap((prev) => {
      const cur = prev[targetDocId];
      if (!cur) return prev;
      return { ...prev, [targetDocId]: { ...cur, wordTarget } };
    });
    broadcastLocalSync(projectId, 'doc');
  };

  // Total manuscript word count
  const totalWords = useMemo(() => {
    let sum = 0;
    for (const count of docWordCounts.values()) {
      sum += count;
    }
    return sum;
  }, [docWordCounts]);

  // Scroll-spy: update highlighted section in sidebar + breadcrumb as user scrolls
  useEffect(() => {
    if (viewMode === 'single' || !scrollContainerRef.current) return;
    const root = scrollContainerRef.current;

    const handleScroll = () => {
      if (Date.now() < programmaticScrollUntil.current) return;
      const rootTop = root.getBoundingClientRect().top;
      const anchorY = rootTop + 140;

      let bestId: string | null = null;
      let bestDist = Infinity;
      for (const item of flatItems) {
        const el = sectionRefs.current[item.node.id];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= anchorY && rect.bottom >= anchorY) {
          bestId = item.node.id;
          break;
        }
        const dist = Math.abs(rect.top - anchorY);
        if (dist < bestDist) {
          bestDist = dist;
          bestId = item.node.id;
        }
      }
      if (bestId && bestId !== effectiveActiveId) {
        setAutoFocusEditor(false);
        setActiveId(bestId);
      }
    };

    root.addEventListener('scroll', handleScroll, { passive: true });
    return () => root.removeEventListener('scroll', handleScroll);
  }, [viewMode, flatItems, effectiveActiveId]);

  const flushAllPendingSaves = useCallback(async () => {
    if (!projectId) return;
    const pending = Array.from(dirtyDocs.current);
    if (pending.length === 0) return;
    setSaveState('saving');
    for (const dId of pending) {
      if (saveTimers.current[dId]) {
        window.clearTimeout(saveTimers.current[dId]);
        delete saveTimers.current[dId];
      }
      const data = docsMapRef.current[dId];
      if (data) {
        await api.saveDoc(projectId, dId, { doc: data.doc });
        dirtyDocs.current.delete(dId);
      }
    }
    broadcastLocalSync(projectId, 'doc');
    setSaveState('saved');
    setPreviewNonce((n) => n + 1);
  }, [projectId]);

  const searchControllerRef = useRef<EditorSearchController | null>(null);
  searchControllerRef.current = searchController;

  const handleRegisterSearchController = useCallback((ctrl: EditorSearchController | null) => {
    setSearchController(ctrl);
    if (ctrl && pendingFindJumpRef.current?.docId === ctrl.docId) {
      const pending = pendingFindJumpRef.current;
      pendingFindJumpRef.current = null;
      setTimeout(() => {
        ctrl.setHighlight({
          query: pending.query,
          matchCase: pending.matchCase,
          wholeWord: pending.wholeWord,
          regex: pending.regex,
          activeIndex: pending.matchIndex,
          scrollIntoView: true,
        });
      }, 40);
    }
  }, []);

  const handleRegisterEditingController = useCallback((ctrl: EditorEditingController | null) => {
    setEditingController(ctrl);
  }, []);

  const handleToggleProseLens = useCallback((category: ProseIssueCategory) => {
    setProseLens((prev) => ({ ...prev, [category]: !prev[category] }));
  }, []);

  const handleClearProseLens = useCallback(() => {
    setProseLens(DEFAULT_PROSE_LENS);
  }, []);

  const handleUpdateEditorialChecklists = useCallback(
    async (items: EditorialChecklistItem[]) => {
      if (!projectId || !project) return;
      await api.updateProject(projectId, {
        settings: { ...project.settings, editorialChecklists: items },
      });
      broadcastLocalSync(projectId, 'project');
      await refreshAll();
    },
    [projectId, project, refreshAll]
  );

  const handleClearFocusTitle = useCallback(() => {
    setFocusTitleNodeId(null);
  }, []);

  const handleConsumeSplitRequest = useCallback(() => {
    setSplitRequest(null);
  }, []);

  const openFindPanel = useCallback((targetScope: 'doc' | 'manuscript') => {
    const sel = searchControllerRef.current?.getSelectedText() || window.getSelection()?.toString().trim() || '';
    if (sel && !sel.includes('\n') && sel.length <= 120) {
      setFindInitialQuery(sel);
    }
    setFindScope(targetScope);
    setFindOpen(true);
    setFindFocusNonce((n) => n + 1);
  }, []);

  const toggleSplitView = useCallback(() => {
    setSplitDocId((prev) => {
      if (prev) return null;
      return pickSplitCandidateDocId(flatItems, effectiveActiveId ?? null, prev);
    });
  }, [flatItems, effectiveActiveId]);

  const toggleDistractionFree = useCallback(() => {
    setDistractionFree((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      return next;
    });
  }, []);

  // Keyboard shortcuts: Cmd+K (Command Palette), Cmd+F / Cmd+Shift+F (Find), Cmd+\ (Structure), Cmd+Shift+\ (Split), Cmd+Shift+E (Focus), Cmd+S (Save), ? (Shortcuts)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setJumpOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        openFindPanel(e.shiftKey ? 'manuscript' : 'doc');
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === '\\') {
        e.preventDefault();
        toggleSplitView();
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === '\\') {
        e.preventDefault();
        togglePanel('structure');
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        toggleDistractionFree();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void flushAllPendingSaves();
      } else if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const ae = document.activeElement;
        const isEditing =
          ae instanceof HTMLElement &&
          (ae.tagName === 'INPUT' ||
            ae.tagName === 'TEXTAREA' ||
            ae.tagName === 'SELECT' ||
            ae.isContentEditable ||
            Boolean(ae.closest('.ProseMirror')));
        if (!isEditing) {
          e.preventDefault();
          setShortcutsOpen((v) => !v);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flushAllPendingSaves, openFindPanel, toggleSplitView, toggleDistractionFree]);

  const scheduleDocSave = (targetId: string, nextTipTap: TipTapNode) => {
    if (!projectId) return;
    dirtyDocs.current.add(targetId);
    setDocsMap((prev) => ({
      ...prev,
      [targetId]: {
        ...(prev[targetId] ?? { id: targetId, synopsis: '', notes: '', updatedAt: new Date().toISOString() }),
        doc: nextTipTap,
      },
    }));
    setRevisionNonce((n) => n + 1);
    setSaveState('dirty');

    if (saveTimers.current[targetId]) {
      window.clearTimeout(saveTimers.current[targetId]);
    }
    saveTimers.current[targetId] = window.setTimeout(async () => {
      setSaveState('saving');
      await api.saveDoc(projectId, targetId, { doc: nextTipTap });
      dirtyDocs.current.delete(targetId);
      broadcastLocalSync(projectId, 'doc');
      setSaveState('saved');
      setPreviewNonce((n) => n + 1);
    }, 450);
  };

  const handleTitleBlur = async (node: BinderNode) => {
    if (!projectId) return;
    const draft = titleDrafts[node.id];
    if (draft === undefined) return;
    const trimmed = draft.trim();
    if (!trimmed || trimmed === node.title) return;
    await api.updateNode(projectId, node.id, { title: trimmed });
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
  };

  const scrollToAndActivate = (nodeId: string, focusEditor = false) => {
    setAutoFocusEditor(focusEditor);
    setActiveId(nodeId);
    setViewMode((cur) => (cur === 'corkboard' ? 'continuous' : cur));
    programmaticScrollUntil.current = Date.now() + 700;
    requestAnimationFrame(() => {
      const el = sectionRefs.current[nodeId];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  };

  const handleInsertAfter = async (afterNodeId: string) => {
    if (!projectId) return;
    const { node } = await api.createNode(projectId, {
      title: 'Untitled Section',
      type: 'doc',
      afterNodeId,
    });
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
    await loadDocs();
    setTimeout(() => scrollToAndActivate(node.id, true), 50);
  };

  const handleInsertInside = async (folderId: string | null, type: 'doc' | 'folder') => {
    if (!projectId) return;
    const { node } = await api.createNode(projectId, {
      title: type === 'folder' ? 'New Chapter' : 'Untitled Section',
      type,
      parentId: folderId,
    });
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
    await loadDocs();
    setTimeout(() => scrollToAndActivate(node.id, type === 'doc'), 50);
  };

  const handleChangeRole = async (node: BinderNode, compileRole: SectionRole) => {
    if (!projectId) return;
    await api.updateNode(projectId, node.id, { compileRole });
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
    setPreviewNonce((n) => n + 1);
  };


  const handleTogglePageBreak = async (node: BinderNode, pageBreakBefore: boolean) => {
    if (!projectId) return;
    await api.updateNode(projectId, node.id, { pageBreakBefore });
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
    setPreviewNonce((n) => n + 1);
  };


  const handleReorderBinder = async (nextBinder: BinderNode[]) => {
    if (!projectId) return;
    await api.replaceBinder(projectId, nextBinder);
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
    setPreviewNonce((n) => n + 1);
  };


  const handleReorderZones = async (nextZones: {
    frontMatter: BinderNode[];
    binder: BinderNode[];
    backMatter: BinderNode[];
  }) => {
    if (!projectId) return;
    await api.replaceBookZones(projectId, nextZones);
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
    setPreviewNonce((n) => n + 1);
  };


  const handleChangePageStart = async (node: BinderNode, pageStart: PageStartRule) => {
    if (!projectId) return;
    await api.updateNode(projectId, node.id, { pageStart, pageBreakBefore: pageStart === 'next' });
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
    setPreviewNonce((n) => n + 1);
  };


  const handleCreateZoneNode = async (
    zone: BookZone,
    specialKind: SpecialPageKind,
    title: string,
    pageStart: PageStartRule
  ) => {
    if (!projectId) return;
    const { node } = await api.createNode(projectId, {
      title,
      type: 'doc',
      zone,
      compileRole: 'frontmatter',
      specialKind,
      pageStart,
    });
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
    await loadDocs();
    setTimeout(() => scrollToAndActivate(node.id, true), 50);
  };

  const handleInsertItem = async (payload: InsertNodePayload) => {
    if (!projectId) return;
    const { node } = await api.createNode(projectId, {
      title: payload.title,
      type: payload.type,
      zone: payload.zone,
      parentId: payload.parentId ?? null,
      afterNodeId: payload.afterNodeId ?? null,
      compileRole: payload.compileRole,
      specialKind: payload.specialKind,
      pageStart: payload.pageStart,
    });
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
    await loadDocs();
    setPreviewNonce((n) => n + 1);
    setTimeout(() => scrollToAndActivate(node.id, payload.type === 'doc'), 50);
  };

  const handleTrashNode = async (node: BinderNode) => {
    if (!projectId) return;
    await api.trashNode(projectId, node.id);
    if (activeId === node.id) {
      setActiveId(null);
    }
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
    setPreviewNonce((n) => n + 1);
  };

  const handleBatchTrashNodes = async (nodeIds: string[]) => {
    if (!projectId || nodeIds.length === 0) return;
    await api.batchTrashNodes(projectId, nodeIds);
    if (activeId && nodeIds.includes(activeId)) {
      setActiveId(null);
    }
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
    setPreviewNonce((n) => n + 1);
  };


  const handleApplyFrontPreset = async (presetId: 'classic-literary' | 'compact-novel' | 'nonfiction') => {
    if (!projectId) return;
    const updated = await api.applyFrontMatterPreset(projectId, presetId, true);
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
    await loadDocs();
    const firstFront = updated.project.frontMatter?.[0];
    if (firstFront) setTimeout(() => scrollToAndActivate(firstFront.id, false), 50);
    setPreviewNonce((n) => n + 1);
  };

  const handleChangeBlockDisplayMode = (mode: BlockDisplayMode) => {
    setBlockDisplayMode(mode);
    try {
      localStorage.setItem('trithemius-block-display-mode', mode);
    } catch {
      // ignore
    }
  };

  const handleInsertBlockIntoActive = (blockId: string) => {
    const targetDocId = activeItem?.node.type === 'doc' ? activeItem.node.id : firstEditableId;
    if (!targetDocId) return;
    if (effectiveActiveId !== targetDocId) {
      scrollToAndActivate(targetDocId, true);
    } else {
      setAutoFocusEditor(true);
    }
    setPendingInsertBlock({ id: blockId, nonce: Date.now() });
  };

  const handleInsertEntityIntoActive = (spec: EntityInsertSpec) => {
    const targetDocId = activeItem?.node.type === 'doc' ? activeItem.node.id : firstEditableId;
    if (!targetDocId) return;
    if (effectiveActiveId !== targetDocId) {
      scrollToAndActivate(targetDocId, true);
    } else {
      setAutoFocusEditor(true);
    }
    setPendingInsertEntity({ ...spec, nonce: Date.now() });
  };

  const handleAppendEntityToDoc = async (targetDocId: string, spec: EntityInsertSpec) => {
    if (!projectId) return;
    const ent = entityMap.get(spec.entityId);
    const existing = docsMapRef.current[targetDocId] ?? (await api.getDoc(projectId, targetDocId)).doc;
    const content = [...(existing.doc.content ?? [])];
    if (spec.insertImage) {
      content.push({
        type: 'entityImage',
        attrs: { entityId: spec.entityId, size: 'medium', showCaption: true },
      });
    } else {
      const attrs = ent
        ? buildEntityRefAttrs(ent, spec)
        : {
            entityId: spec.entityId,
            label: '@entity',
            field: spec.field || 'name',
            ...(spec.variantId ? { variantId: spec.variantId } : {}),
          };
      const refNode: TipTapNode = { type: 'entityRef', attrs };
      if (content.length === 0) {
        content.push({ type: 'paragraph', content: [refNode, { type: 'text', text: ' ' }] });
      } else {
        const last = content[content.length - 1];
        if (last.type === 'paragraph') {
          content[content.length - 1] = {
            ...last,
            content: [...(last.content ?? []), { type: 'text', text: ' ' }, refNode, { type: 'text', text: ' ' }],
          };
        } else {
          content.push({ type: 'paragraph', content: [refNode, { type: 'text', text: ' ' }] });
        }
      }
    }
    await api.saveDoc(projectId, targetDocId, { doc: { type: 'doc', content } });
    dirtyDocs.current.delete(targetDocId);
    setDocVersions((prev) => ({ ...prev, [targetDocId]: (prev[targetDocId] ?? 0) + 1 }));
    broadcastLocalSync(projectId, 'doc');
    await refreshAll();
    await loadDocs();
    scrollToAndActivate(targetDocId, true);
  };

  const handleAppendBlockToDoc = async (targetDocId: string, blockId: string) => {
    if (!projectId) return;
    const existing = docsMapRef.current[targetDocId] ?? (await api.getDoc(projectId, targetDocId)).doc;
    const content = [...(existing.doc.content ?? [])];
    const isSingleEmpty =
      content.length === 1 && content[0].type === 'paragraph' && !(content[0].content?.length);
    const nextContent = isSingleEmpty
      ? [{ type: 'blockRef', attrs: { blockId } }]
      : [...content, { type: 'blockRef', attrs: { blockId } }];
    const nextTipTap: TipTapNode = { type: 'doc', content: nextContent };
    await api.saveDoc(projectId, targetDocId, { doc: nextTipTap });
    dirtyDocs.current.delete(targetDocId);
    setDocVersions((prev) => ({ ...prev, [targetDocId]: (prev[targetDocId] ?? 0) + 1 }));
    broadcastLocalSync(projectId, 'doc');
    await refreshAll();
    await loadDocs();
    setPreviewNonce((n) => n + 1);
    scrollToAndActivate(targetDocId, true);
  };

  const handleRemoveBlockRefFromDoc = async (
    targetDocId: string,
    blockId: string,
    occurrenceIndex: number
  ) => {
    if (!projectId) return;
    const existing = docsMapRef.current[targetDocId] ?? (await api.getDoc(projectId, targetDocId)).doc;
    const { doc: nextTipTap, removed } = removeSingleBlockRefFromTipTap(
      existing.doc,
      blockId,
      occurrenceIndex
    );
    if (!removed) return;
    await api.saveDoc(projectId, targetDocId, { doc: nextTipTap });
    dirtyDocs.current.delete(targetDocId);
    setDocsMap((prev) => ({
      ...prev,
      [targetDocId]: {
        ...(prev[targetDocId] ?? existing),
        doc: nextTipTap,
      },
    }));
    setDocVersions((prev) => ({ ...prev, [targetDocId]: (prev[targetDocId] ?? 0) + 1 }));
    broadcastLocalSync(projectId, 'doc');
    await refreshAll();
    setPreviewNonce((n) => n + 1);
  };


  const handleMoveBlockToDoc = async (
    sourceDocId: string,
    targetDocId: string,
    blockId: string,
    occurrenceIndex: number,
    displayMode?: string
  ) => {
    if (!projectId || sourceDocId === targetDocId) return;
    const [srcExisting, tgtExisting] = await Promise.all([
      docsMapRef.current[sourceDocId]
        ? Promise.resolve(docsMapRef.current[sourceDocId])
        : api.getDoc(projectId, sourceDocId).then((r) => r.doc),
      docsMapRef.current[targetDocId]
        ? Promise.resolve(docsMapRef.current[targetDocId])
        : api.getDoc(projectId, targetDocId).then((r) => r.doc),
    ]);

    const { doc: nextSrc, removed } = removeSingleBlockRefFromTipTap(
      srcExisting.doc,
      blockId,
      occurrenceIndex
    );
    if (!removed) return;

    const tgtContent = [...(tgtExisting.doc.content ?? [])];
    const isSingleEmpty =
      tgtContent.length === 1 && tgtContent[0].type === 'paragraph' && !(tgtContent[0].content?.length);
    const insertedNode: TipTapNode = {
      type: 'blockRef',
      attrs: { blockId, ...(displayMode ? { displayMode } : {}) },
    };
    const nextTgt: TipTapNode = {
      type: 'doc',
      content: isSingleEmpty ? [insertedNode] : [...tgtContent, insertedNode],
    };

    await Promise.all([
      api.saveDoc(projectId, sourceDocId, { doc: nextSrc }),
      api.saveDoc(projectId, targetDocId, { doc: nextTgt }),
    ]);

    dirtyDocs.current.delete(sourceDocId);
    dirtyDocs.current.delete(targetDocId);
    setDocsMap((prev) => ({
      ...prev,
      [sourceDocId]: { ...(prev[sourceDocId] ?? srcExisting), doc: nextSrc },
      [targetDocId]: { ...(prev[targetDocId] ?? tgtExisting), doc: nextTgt },
    }));
    setDocVersions((prev) => ({
      ...prev,
      [sourceDocId]: (prev[sourceDocId] ?? 0) + 1,
      [targetDocId]: (prev[targetDocId] ?? 0) + 1,
    }));
    broadcastLocalSync(projectId, 'doc');
    await refreshAll();
    setPreviewNonce((n) => n + 1);
    scrollToAndActivate(targetDocId, false);
  };

  const handleConvertNodeToBlock = (node: BinderNode) => {
    setConvertModalNode(node);
  };

  const handleSplitAtCursor = async (
    targetDocId: string,
    beforeDoc: TipTapNode,
    afterDoc: TipTapNode
  ) => {
    if (!projectId) return;
    if (saveTimers.current[targetDocId]) {
      window.clearTimeout(saveTimers.current[targetDocId]);
      delete saveTimers.current[targetDocId];
    }
    const res = await api.splitNode(projectId, targetDocId, { beforeDoc, afterDoc });
    dirtyDocs.current.delete(targetDocId);
    setDocVersions((prev) => ({
      ...prev,
      [targetDocId]: (prev[targetDocId] ?? 0) + 1,
      [res.newNode.id]: (prev[res.newNode.id] ?? 0) + 1,
    }));
    broadcastLocalSync(projectId, 'project');
    broadcastLocalSync(projectId, 'doc');
    await refreshAll();
    await loadDocs();
    setPreviewNonce((n) => n + 1);
    setSaveState('saved');
    setFocusTitleNodeId(res.newNode.id);
    setTimeout(() => scrollToAndActivate(res.newNode.id, false), 60);
  };

  const getNextMergeTarget = useCallback(
    (nodeId: string): BinderNode | null => {
      const idx = orderedDocIds.indexOf(nodeId);
      if (idx < 0 || idx >= orderedDocIds.length - 1) return null;
      const nextId = orderedDocIds[idx + 1];
      return flatItems.find((f) => f.node.id === nextId)?.node ?? null;
    },
    [orderedDocIds, flatItems]
  );

  const handleMergeWithNext = async (node: BinderNode) => {
    if (!projectId) return;
    const nextNode = getNextMergeTarget(node.id);
    if (!nextNode) return;
    const ok = window.confirm(
      `Merge "${nextNode.title}" into "${node.title}"?\n\n"${nextNode.title}" will be moved safely to Trash (reversible anytime).`
    );
    if (!ok) return;
    await flushAllPendingSaves();
    await api.mergeNodes(projectId, node.id, nextNode.id);
    dirtyDocs.current.delete(node.id);
    dirtyDocs.current.delete(nextNode.id);
    setDocVersions((prev) => ({
      ...prev,
      [node.id]: (prev[node.id] ?? 0) + 1,
    }));
    broadcastLocalSync(projectId, 'project');
    broadcastLocalSync(projectId, 'doc');
    await refreshAll();
    await loadDocs();
    setPreviewNonce((n) => n + 1);
    scrollToAndActivate(node.id, true);
  };

  const handleDropImport = useCallback(
    async (payload: DropImportPayload) => {
      if (!projectId) return;
      setDropError(null);
      setImportingDrop(true);
      try {
        let res;
        if (payload.paths && payload.paths.length > 0) {
          res = await api.importPaths({
            paths: payload.paths,
            targetProjectId: projectId,
            parentFolderId: payload.parentFolderId,
            afterNodeId: payload.afterNodeId,
            beforeNodeId: payload.beforeNodeId,
            appendToDocId: payload.appendToDocId,
            splitByHeading: payload.splitByHeading,
          });
        } else if (payload.files && payload.files.length > 0) {
          res = await api.importFiles(payload.files, {
            targetProjectId: projectId,
            parentFolderId: payload.parentFolderId,
            afterNodeId: payload.afterNodeId,
            beforeNodeId: payload.beforeNodeId,
            appendToDocId: payload.appendToDocId,
            splitByHeading: payload.splitByHeading,
          });
        } else {
          return;
        }

        if (payload.appendToDocId) {
          dirtyDocs.current.delete(payload.appendToDocId);
          setDocVersions((prev) => ({
            ...prev,
            [payload.appendToDocId!]: (prev[payload.appendToDocId!] ?? 0) + 1,
          }));
        }

        setImportReport(res.report);
        broadcastLocalSync(projectId, 'project');
        await refreshAll();
        await loadDocs();
        setPreviewNonce((n) => n + 1);

        const firstCreated = res.report.createdNodeIds?.[0];
        if (firstCreated) {
          setTimeout(() => scrollToAndActivate(firstCreated, false), 80);
        }
      } catch (err) {
        setDropError(err instanceof Error ? err.message : String(err));
      } finally {
        setImportingDrop(false);
      }
    },
    [projectId, refreshAll, loadDocs]
  );

  // Native macOS WKWebView Finder drops targeting canvas dividers, doc bodies, or open canvas
  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeDragDetail>).detail;
      if (!detail) return;

      if (detail.phase === 'leave') {
        setCanvasDropAfterId(null);
        setCanvasDropDocId(null);
        return;
      }

      const x = detail.x ?? 0;
      const y = detail.y ?? 0;
      const hitEls = document.elementsFromPoint(x, y);

      // Let StructureSidebar handle drops over the sidebar
      if (hitEls.some((el) => el instanceof HTMLElement && (el.dataset.sidebarNodeId || el.dataset.sidebarRootDrop))) {
        setCanvasDropAfterId(null);
        setCanvasDropDocId(null);
        return;
      }

      const afterEl = hitEls.find((el) => el instanceof HTMLElement && el.dataset.dropAfterId) as
        | HTMLElement
        | undefined;
      const docEl = hitEls.find((el) => el instanceof HTMLElement && el.dataset.dropDocId) as
        | HTMLElement
        | undefined;
      const mainEl = hitEls.find((el) => el instanceof HTMLElement && el.classList.contains('write-main')) as
        | HTMLElement
        | undefined;

      if (detail.phase === 'over') {
        setCanvasDropAfterId(afterEl?.dataset.dropAfterId ?? null);
        setCanvasDropDocId(!afterEl ? docEl?.dataset.dropDocId ?? null : null);
        return;
      }

      if (detail.phase === 'drop') {
        setCanvasDropAfterId(null);
        setCanvasDropDocId(null);
        const paths = detail.paths ?? [];
        if (paths.length === 0) return;

        if (afterEl?.dataset.dropAfterId) {
          handleDropImport({ paths, afterNodeId: afterEl.dataset.dropAfterId });
        } else if (docEl?.dataset.dropDocId) {
          setPendingDocDrop({
            docId: docEl.dataset.dropDocId,
            docTitle: docEl.dataset.dropDocTitle || 'Document',
            paths,
          });
        } else if (mainEl) {
          handleDropImport({ paths });
        }
      }
    };

    window.addEventListener('trithemius-native-drag', handler);
    return () => window.removeEventListener('trithemius-native-drag', handler);
  }, [handleDropImport]);

  const activeLensLangResolved = useMemo(() => {
    if (proseLensLang === 'de' || proseLensLang === 'en') return proseLensLang;
    const text = activeDocData ? tipTapToPreviewText(activeDocData.doc, entityMap) : '';
    return detectProseLanguage(text);
  }, [proseLensLang, activeDocData, entityMap]);

  const proseLensState = useMemo(() => {
    const enabled =
      appSettings.editingStudioEnabled !== false &&
      (proseLens.filler ||
        proseLens.repetition ||
        proseLens.passive ||
        proseLens.longSentence ||
        proseLens.adverb ||
        proseLens.dialogueTag);
    return {
      enabled,
      lang: activeLensLangResolved,
      lens: proseLens,
    };
  }, [appSettings.editingStudioEnabled, activeLensLangResolved, proseLens]);

  const commandPaletteActions = useMemo<CommandPaletteAction[]>(() => {
    const pId = project?.id ?? '';
    return [
      {
        id: 'split-view',
        label: splitDocId ? 'Close Split Editor' : 'Open Split Editor Side-by-Side',
        group: 'Workspace',
        shortcut: '⌘⇧\\',
        keywords: 'split compare side by side dual editor',
        run: () => toggleSplitView(),
      },
      {
        id: 'focus-zen',
        label: distractionFree ? 'Exit Distraction-Free Focus Mode' : 'Enter Distraction-Free Focus Mode',
        group: 'Workspace',
        shortcut: '⌘⇧E',
        keywords: 'zen fullscreen focus distraction free mode',
        run: () => toggleDistractionFree(),
      },
      {
        id: 'view-corkboard',
        label: 'Switch to Visual Corkboard / Index Cards',
        group: 'View',
        keywords: 'corkboard index cards outline board grid',
        run: () => setViewMode('corkboard'),
      },
      {
        id: 'view-continuous',
        label: 'Switch to All (Continuous Manuscript)',
        group: 'View',
        keywords: 'all continuous scroll manuscript',
        run: () => setViewMode('continuous'),
      },
      {
        id: 'view-single',
        label: 'Switch to Focus (Single Section)',
        group: 'View',
        keywords: 'single focus section view',
        run: () => setViewMode('single'),
      },
      {
        id: 'view-print',
        label: 'Switch to Paperback Print Drafting View',
        group: 'View',
        keywords: 'print paperback layout view',
        run: () => setViewMode('print'),
      },
      {
        id: 'toggle-format',
        label: showFormattingBar ? 'Hide Floating Formatting Toolbar' : 'Show Floating Formatting Toolbar',
        group: 'Editor',
        keywords: 'format bold italic headings font toolbar',
        run: () => setShowFormattingBar((v) => !v),
      },
      {
        id: 'find-manuscript',
        label: 'Find & Replace Across Entire Manuscript',
        group: 'Search',
        shortcut: '⌘⇧F',
        keywords: 'find replace search project regex',
        run: () => openFindPanel('manuscript'),
      },
      {
        id: 'new-section',
        label: 'Create New Section in Manuscript',
        group: 'Structure',
        keywords: 'add new section scene document',
        run: () => void handleInsertInside(null, 'doc'),
      },
      {
        id: 'new-chapter',
        label: 'Create New Chapter Folder',
        group: 'Structure',
        keywords: 'add new chapter folder',
        run: () => void handleInsertInside(null, 'folder'),
      },
      {
        id: 'toggle-inspector',
        label: 'Toggle Section Inspector Panel (Synopsis, Comments, Snapshots)',
        group: 'Panels',
        keywords: 'inspector synopsis comments snapshots notes',
        run: () => togglePanel('inspector'),
      },
      {
        id: 'toggle-editing-studio',
        label: 'Toggle Editing Studio (DE/EN Style, Track Changes & Checklists)',
        group: 'Panels',
        keywords: 'editing studio style readability passive filler track changes checklists',
        run: () => togglePanel('editing'),
      },
      {
        id: 'toggle-track-changes',
        label: trackChangesEnabled ? 'Turn OFF Track Changes Mode' : 'Turn ON Track Changes Mode',
        group: 'Editor',
        keywords: 'track changes revisions redline accept reject',
        run: () => setTrackChangesEnabled((v) => !v),
      },
      {
        id: 'toggle-preview',
        label: 'Toggle Live PDF Print Proof Split Pane',
        group: 'Panels',
        keywords: 'pdf preview xelatex print proof',
        run: () => setPreviewOpen((v) => !v),
      },
      {
        id: 'toggle-typewriter',
        label: 'Toggle Typewriter Scroll',
        group: 'Editor',
        keywords: 'typewriter scroll center line',
        run: () => void updateSettings({ typewriterScroll: !appSettings.typewriterScroll }),
      },
      {
        id: 'cycle-theme',
        label: 'Cycle Color Theme (Light / Sepia / Dark)',
        group: 'Appearance',
        keywords: 'theme dark sepia light mode',
        run: () => {
          const cur: AppTheme = appSettings.theme ?? 'light';
          const next: AppTheme = cur === 'light' ? 'sepia' : cur === 'sepia' ? 'dark' : 'light';
          void updateSettings({ theme: next });
        },
      },
      {
        id: 'open-design-studio',
        label: 'Open Book Design Studio',
        group: 'Navigate',
        keywords: 'design studio typography templates fonts cover',
        run: () => pId && navigate(`/project/${pId}/design`),
      },
      {
        id: 'open-export',
        label: 'Open Export & Page Setup',
        group: 'Navigate',
        keywords: 'export pdf epub latex page setup fonts margins',
        run: () => pId && navigate(`/project/${pId}/export`),
      },
      {
        id: 'shortcuts-help',
        label: 'Show Keyboard Shortcuts Cheat Sheet',
        group: 'Help',
        shortcut: '?',
        keywords: 'keyboard shortcuts hotkeys help reference',
        run: () => setShortcutsOpen(true),
      },
    ];
  }, [
    project?.id,
    splitDocId,
    distractionFree,
    showFormattingBar,
    trackChangesEnabled,
    appSettings.typewriterScroll,
    appSettings.theme,
    toggleSplitView,
    toggleDistractionFree,
    openFindPanel,
    updateSettings,
    navigate,
  ]);

  if (loading || !docsLoaded) {
    return <div style={{ padding: 40, color: 'var(--ink-muted)' }}>Loading writing studio…</div>;
  }
  if (error || !project) {
    return <div style={{ padding: 40, color: 'var(--danger)' }}>{error || 'Project not found'}</div>;
  }

  const trail = activeItem?.trail ?? [];
  const itemsToRender =
    viewMode === 'single'
      ? activeItem
        ? [activeItem]
        : []
      : viewMode === 'print'
      ? flatItems.filter((f) => f.node.includeInCompile)
      : flatItems;

  const pbUnitScale = activeTemplate?.page.unit === 'in' ? 96 : 3.7795;
  const pbWidthPx = Math.max(360, Math.round((activeTemplate?.page.width ?? 152.4) * pbUnitScale));
  const pbStyle = {
    '--pb-width': `${pbWidthPx}px`,
    '--pb-pad-top': `${Math.max(24, Math.round((activeTemplate?.page.margins.top ?? 18) * pbUnitScale * 0.85))}px`,
    '--pb-pad-bottom': `${Math.max(24, Math.round((activeTemplate?.page.margins.bottom ?? 20) * pbUnitScale * 0.85))}px`,
    '--pb-pad-inner': `${Math.max(26, Math.round((activeTemplate?.page.margins.inner ?? 19) * pbUnitScale * 0.95))}px`,
    '--pb-pad-outer': `${Math.max(24, Math.round((activeTemplate?.page.margins.outer ?? 15) * pbUnitScale * 0.95))}px`,
    '--pb-font': `"${activeTemplate?.typography.bodyFont || 'Baskerville'}", "Georgia", serif`,
    '--pb-font-size': `${((activeTemplate?.typography.fontSizePt ?? 11) * 1.38).toFixed(1)}px`,
    '--pb-line-height': `${activeTemplate?.typography.lineSpacing ?? 1.3}`,
    '--pb-align': activeTemplate?.typography.textAlign ?? 'justify',
    '--pb-indent': `${activeTemplate?.typography.firstLineIndentEm ?? 1.2}em`,
    '--pb-para-gap': `${activeTemplate?.typography.paragraphSpacingEm ?? 0}em`,
    '--pb-chapter-drop': `${Math.max(16, Math.round((activeTemplate?.chapters.dropSpaceMm ?? 24) * 1.8))}px`,
  } as React.CSSProperties;

  const resolveHeaderToken = (raw: string | undefined) => {
    const bookTitle = resolveBookTitle(project);
    return (raw ?? '')
      .replaceAll('{{author}}', project.author || 'Author')
      .replaceAll('{{title}}', bookTitle)
      .replaceAll('{{chapter}}', trail[0]?.title || bookTitle)
      .trim();
  };

  return (
    <div className={`app-shell write-app-shell${distractionFree ? ' is-distraction-free' : ''}`}>
      <ProjectTopBar
        projectId={project.id}
        active="write"
        subBarLeft={
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              className={`btn btn-ghost btn-sm ${dockState.structure !== 'hidden' ? 'active-pill' : ''}`}
              onClick={() => togglePanel('structure')}
              title={`Toggle Structure Panel (⌘\\) — currently ${dockState.structure}`}
            >
              <PanelLeft size={14} /> {t('write.structurePanel')}
            </button>
            <button
              type="button"
              className={`btn btn-ghost btn-sm ${dockState.blocks !== 'hidden' ? 'active-pill' : ''}`}
              onClick={() => togglePanel('blocks')}
              title={`Toggle Content Blocks Panel — currently ${dockState.blocks}`}
            >
              <Blocks size={14} /> {t('write.blocksPanel')} ({blocks.length})
            </button>
            <button
              type="button"
              className={`btn btn-ghost btn-sm ${dockState.entities !== 'hidden' ? 'active-pill' : ''}`}
              onClick={() => togglePanel('entities')}
              title={`Toggle Characters & Entities Panel — currently ${dockState.entities}`}
            >
              <Users size={14} /> {t('write.entitiesPanel')} ({entities.length})
            </button>
            <button
              type="button"
              className={`btn btn-ghost btn-sm ${dockState.footnotes !== 'hidden' ? 'active-pill' : ''}`}
              onClick={() => togglePanel('footnotes')}
              title={`Toggle Footnotes Panel — currently ${dockState.footnotes}`}
            >
              <MessageSquareQuote size={14} /> Footnotes ({footnotes.length})
            </button>
            <button
              type="button"
              className={`btn btn-ghost btn-sm ${dockState.inspector !== 'hidden' ? 'active-pill' : ''}`}
              onClick={() => togglePanel('inspector')}
              title={`Toggle Section Inspector (Notes, Comments & Snapshots) — currently ${dockState.inspector}`}
            >
              <ClipboardList size={14} /> Inspector
              {comments.filter((c) => !c.resolved).length > 0
                ? ` (${comments.filter((c) => !c.resolved).length})`
                : ''}
            </button>
            {appSettings.editingStudioEnabled !== false && (
              <button
                type="button"
                className={`btn btn-ghost btn-sm ${dockState.editing !== 'hidden' ? 'active-pill' : ''}`}
                onClick={() => togglePanel('editing')}
                title="Toggle Zero-AI Editing Studio (Style Analyzer, Track Changes & Checklists)"
              >
                <Sparkles size={14} /> Editing
                {(trackChangesEnabled || proseLensState.enabled) && (
                  <span className="editing-active-dot" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        }
        breadcrumb={
          <>
            <span>{project.title}</span>
            {trail.map((node, idx) => (
              <span key={node.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <ChevronRight size={13} />
                {idx === trail.length - 1 ? <strong>{node.title}</strong> : <span>{node.title}</span>}
              </span>
            ))}
          </>
        }
        rightExtra={
          <>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)', marginRight: 6 }}>
              {totalWords.toLocaleString()} {t('write.words')} ·{' '}
              {saveState === 'saved' ? t('write.saved') : saveState === 'saving' ? t('write.saving') : t('write.editing')}
            </span>
            <div className="segmented-control" title="Switch between All, Focus, and Paperback Print drafting modes">
              <button
                type="button"
                className={`seg-btn ${viewMode === 'continuous' ? 'active' : ''}`}
                onClick={() => setViewMode('continuous')}
              >
                <ScrollText size={12} /> {t('write.all')}
              </button>
              <button
                type="button"
                className={`seg-btn ${viewMode === 'single' ? 'active' : ''}`}
                onClick={() => setViewMode('single')}
              >
                <FileText size={12} /> {t('write.focus')}
              </button>
              <button
                type="button"
                className={`seg-btn ${viewMode === 'print' ? 'active' : ''}`}
                onClick={() => setViewMode('print')}
              >
                <BookOpen size={12} /> {t('write.print')}
              </button>
              <button
                type="button"
                className={`seg-btn ${viewMode === 'corkboard' ? 'active' : ''}`}
                onClick={() => setViewMode('corkboard')}
                title="Visual Corkboard / Index Cards"
              >
                <LayoutGrid size={12} /> Cards
              </button>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${splitDocId ? 'btn-accent' : ''}`}
              onClick={toggleSplitView}
              title="Toggle Split Editor Side-by-Side (⌘⇧\)"
            >
              <Columns2 size={13} /> Split
            </button>
            <button
              type="button"
              className={`btn btn-sm ${distractionFree ? 'btn-accent' : ''}`}
              onClick={toggleDistractionFree}
              title="Distraction-Free Fullscreen Focus Mode (⌘⇧E)"
            >
              <Maximize2 size={13} />
            </button>
            <button
              type="button"
              className={`btn btn-sm ${appSettings.typewriterScroll ? 'btn-accent' : ''}`}
              onClick={() => void updateSettings({ typewriterScroll: !appSettings.typewriterScroll })}
              title="Typewriter Scroll — keep active typing line vertically centered"
            >
              <AlignCenterVertical size={13} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const cur: AppTheme = appSettings.theme ?? 'light';
                const next: AppTheme = cur === 'light' ? 'sepia' : cur === 'sepia' ? 'dark' : 'light';
                void updateSettings({ theme: next });
              }}
              title={`Theme: ${appSettings.theme ?? 'light'} (click to cycle Light / Sepia / Dark)`}
            >
              {(appSettings.theme ?? 'light') === 'dark' ? (
                <Moon size={13} />
              ) : (appSettings.theme ?? 'light') === 'sepia' ? (
                <BookOpen size={13} />
              ) : (
                <Sun size={13} />
              )}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${previewOpen ? 'btn-accent' : ''}`}
              onClick={() => setPreviewOpen((v) => !v)}
              title="Toggle live real XeLaTeX PDF print preview split pane"
            >
              <BookOpen size={13} /> {t('write.pdfPreview')}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${findOpen ? 'btn-accent' : ''}`}
              onClick={() => (findOpen ? setFindOpen(false) : openFindPanel('doc'))}
              title="Find & Replace (⌘F section · ⌘⇧F manuscript)"
            >
              <Replace size={13} /> Find
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setJumpOpen(true)} title="Command Palette & Quick Jump (⌘K)">
              <Search size={13} /> {t('write.jump')}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setShortcutsOpen(true)} title="Keyboard Shortcuts (?)">
              <Keyboard size={13} />
            </button>
          </>
        }
      />

      {distractionFree && (
        <div className="zen-exit-hud">
          <span>{totalWords.toLocaleString()} words</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              const cur: AppTheme = appSettings.theme ?? 'light';
              const next: AppTheme = cur === 'light' ? 'sepia' : cur === 'sepia' ? 'dark' : 'light';
              void updateSettings({ theme: next });
            }}
            title="Cycle Light / Sepia / Dark"
          >
            {(appSettings.theme ?? 'light') === 'dark' ? <Moon size={12} /> : <Sun size={12} />}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={toggleDistractionFree}>
            <Minimize2 size={12} /> Exit Focus (⌘⇧E)
          </button>
        </div>
      )}

      <div className="write-layout">
        {!distractionFree && (
          <DockSidebarRail
          side="left"
          dockState={dockState}
          activeTab={leftTab}
          setActiveTab={setLeftTab}
          setDraggingPanel={setDraggingPanel}
          setHoverSnapSide={setHoverSnapSide}
          movePanel={movePanel}
          project={project}
          entities={entities}
          entityMap={entityMap}
          blocks={blocks}
          blockMap={blockMap}
          flatItems={flatItems}
          docsMap={docsMap}
          footnotes={footnotes}
          footnoteLocations={footnoteLocations}
          comments={comments}
          commentLocations={commentLocations}
          docStatusMap={docStatusMap}
          activeDocData={activeDocData}
          activeDocTitle={activeItem?.node.type === 'doc' ? activeItem.node.title : undefined}
          activeDocWords={activeDocWords}
          entityUsage={entityUsage}
          blockUsage={blockUsage}
          effectiveActiveId={effectiveActiveId}
          activeEditableDocId={activeItem?.node.type === 'doc' ? activeItem.node.id : firstEditableId}
          orderedDocIds={orderedDocIds}
          totalWords={totalWords}
          activeTemplate={activeTemplate}
          onSelectNode={(node) => scrollToAndActivate(node.id, node.type === 'doc')}
          onInsertAfter={handleInsertAfter}
          onInsertInside={handleInsertInside}
          onCreateZoneNode={handleCreateZoneNode}
          onInsertItem={handleInsertItem}
          onConvertToBlock={handleConvertNodeToBlock}
          onSplitNode={(n) => setSplitRequest({ docId: n.id, nonce: Date.now() })}
          canSplitNode={(n) => n.type === 'doc' && n.id === effectiveActiveId}
          onMergeWithNext={(n) => void handleMergeWithNext(n)}
          canMergeWithNext={(n) => Boolean(getNextMergeTarget(n.id))}
          onTrashNode={handleTrashNode}
          onBatchTrashNodes={handleBatchTrashNodes}
          onApplyFrontPreset={handleApplyFrontPreset}
          onChangeRole={handleChangeRole}
          onChangePageStart={handleChangePageStart}
          onReorderBinder={handleReorderBinder}
          onReorderZones={handleReorderZones}
          onDropFiles={handleDropImport}
          onInsertBlock={handleInsertBlockIntoActive}
          onInsertEntity={handleInsertEntityIntoActive}
          onNavigateToDoc={(dId) => scrollToAndActivate(dId, true)}
          onFlushSaves={flushAllPendingSaves}
          onUpdateDocMeta={handleUpdateDocMeta}
          onFocusComment={handleFocusComment}
          onSnapshotRestored={handleSnapshotRestored}
          onRefresh={refreshAll}
          trackChangesEnabled={trackChangesEnabled}
          onToggleTrackChanges={() => setTrackChangesEnabled((v) => !v)}
          proseLensLang={proseLensLang}
          onChangeProseLensLang={setProseLensLang}
          proseLens={proseLens}
          onToggleProseLens={handleToggleProseLens}
          onClearProseLens={handleClearProseLens}
          editingController={editingController}
          revisionNonce={revisionNonce}
          onUpdateChecklists={handleUpdateEditorialChecklists}
        />
        )}

        <main
          className={`write-main${splitDocId && !distractionFree ? ' is-split-main' : ''}`}
          ref={scrollContainerRef}
          onDragOver={(e) => {
            if (!hasExternalFiles(e.dataTransfer)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }}
          onDrop={(e) => {
            if (!hasExternalFiles(e.dataTransfer)) return;
            e.preventDefault();
            setCanvasDropAfterId(null);
            setCanvasDropDocId(null);
            const files = Array.from(e.dataTransfer.files);
            if (files.length > 0) handleDropImport({ files });
          }}
        >
          {viewMode === 'corkboard' ? (
            <CorkboardView
              project={project}
              items={flatItems}
              docsMap={docsMap}
              docWordCounts={docWordCounts}
              activeId={effectiveActiveId}
              onOpenDoc={(targetDocId) => scrollToAndActivate(targetDocId, true)}
              onUpdateTitle={async (node, nextTitle) => {
                await api.updateNode(project.id, node.id, { title: nextTitle });
                broadcastLocalSync(project.id, 'project');
                await refreshAll();
              }}
              onUpdateDocMeta={handleUpdateDocMeta}
              onInsertCard={async (targetZone) => {
                const { node } = await api.createNode(project.id, {
                  title: 'Untitled Card',
                  type: 'doc',
                  zone: targetZone,
                });
                broadcastLocalSync(project.id, 'project');
                await refreshAll();
                await loadDocs();
                setActiveId(node.id);
              }}
              onReorderZones={handleReorderZones}
            />
          ) : flatItems.length === 0 ? (
            <div className="card" style={{ maxWidth: 520, margin: '60px auto', textAlign: 'center' }}>
              <p style={{ color: 'var(--ink-muted)' }}>This project has no sections yet.</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleInsertInside(null, 'doc')}
              >
                Create First Section
              </button>
            </div>
          ) : (
            (() => {
              let chapterCounter = 0;
              let hasPrintContent = false;

              const renderedItems = itemsToRender.map(({ node, zone, depth }, idx) => {
                const isActive = node.id === effectiveActiveId;
                const currentTitle = titleDrafts[node.id] ?? node.title;
                const showDividerAfter = viewMode === 'continuous' && idx < itemsToRender.length - 1;
                const effectiveRole = zone === 'body' ? resolveClientRole(node, depth, activeTemplate) : 'frontmatter';
                const isContinuation = zone === 'body' && effectiveRole === 'continuation';
                if (zone === 'body' && effectiveRole === 'chapter') {
                  chapterCounter++;
                }
                const thisChapterNumber = chapterCounter;
                const hadContentBefore = hasPrintContent;
                hasPrintContent = true;

                const docData = docsMap[node.id] ?? {
                  id: node.id,
                  doc: { type: 'doc', content: [{ type: 'paragraph' }] },
                  synopsis: '',
                  notes: '',
                  updatedAt: node.updatedAt,
                };

                return (
                  <WriteSectionItem
                    key={node.id}
                    project={project}
                    node={node}
                    zone={zone}
                    depth={depth}
                    viewMode={viewMode}
                    isActive={isActive}
                    currentTitle={currentTitle}
                    showDividerAfter={showDividerAfter}
                    effectiveRole={effectiveRole}
                    isContinuation={isContinuation}
                    chapterNumber={thisChapterNumber}
                    hadContentBefore={hadContentBefore}
                    activeTemplate={activeTemplate}
                    docData={docData}
                    docVersion={docVersions[node.id] ?? 0}
                    entities={entities}
                    entityMap={entityMap}
                    blocks={blocks}
                    blockMap={blockMap}
                    footnotes={footnotes}
                    footnoteNumberMap={footnoteNumberMap}
                    comments={comments}
                    focusCommentRequest={
                      focusCommentRequest?.docId === node.id ? focusCommentRequest : null
                    }
                    blockDisplayMode={blockDisplayMode}
                    blockUsage={blockUsage}
                    entityUsage={entityUsage}
                    orderedDocIds={orderedDocIds}
                    pendingInsertBlock={pendingInsertBlock}
                    pendingInsertEntity={pendingInsertEntity}
                    editorFontFamily={appSettings.defaultEditorFont || project.settings.fontFamily}
                    smartTypographyEnabled={
                      project.settings.smartTypographyEnabled ?? appSettings.smartTypography !== false
                    }
                    smartTypographyPreset={(() => {
                      const p = project.settings.smartTypographyPreset;
                      if (p && p !== 'auto') return p;
                      if (appSettings.language === 'de' || activeTemplate?.typography.language === 'de') {
                        return 'de';
                      }
                      return 'en';
                    })()}
                    preferredDictationLocale={
                      activeTemplate?.typography.language === 'de' ? 'de-DE' : undefined
                    }
                    typewriterScroll={Boolean(appSettings.typewriterScroll)}
                    scrollContainerRef={scrollContainerRef}
                    autoFocusEditor={autoFocusEditor}
                    canvasDropAfterId={canvasDropAfterId}
                    canvasDropDocId={canvasDropDocId}
                    setSectionRef={(nId, el) => {
                      sectionRefs.current[nId] = el;
                    }}
                    setActiveId={setActiveId}
                    setAutoFocusEditor={setAutoFocusEditor}
                    setTitleDraft={(nId, title) =>
                      setTitleDrafts((prev) => ({ ...prev, [nId]: title }))
                    }
                    onTitleBlur={handleTitleBlur}
                    onInsertAfter={handleInsertAfter}
                    onInsertInside={handleInsertInside}
                    onChangeRole={handleChangeRole}
                    onChangePageStart={handleChangePageStart}
                    onTogglePageBreak={handleTogglePageBreak}
                    onConvertNodeToBlock={handleConvertNodeToBlock}
                    onSplitAtCursor={handleSplitAtCursor}
                    onTriggerSplit={(targetId) => setSplitRequest({ docId: targetId, nonce: Date.now() })}
                    splitRequest={splitRequest?.docId === node.id ? splitRequest : null}
                    onConsumeSplitRequest={handleConsumeSplitRequest}
                    showFormattingBar={showFormattingBar}
                    onToggleFormattingBar={() => setShowFormattingBar((v) => !v)}
                    onSetShowFormattingBar={setShowFormattingBar}
                    onRegisterSearchController={handleRegisterSearchController}
                    trackChangesEnabled={trackChangesEnabled}
                    proseLensState={proseLensState}
                    onRegisterEditingController={handleRegisterEditingController}
                    onMergeWithNext={(n) => void handleMergeWithNext(n)}
                    canMergeWithNext={Boolean(getNextMergeTarget(node.id))}
                    shouldFocusTitle={focusTitleNodeId === node.id}
                    onClearFocusTitle={handleClearFocusTitle}
                    onChangeBlockDisplayMode={handleChangeBlockDisplayMode}
                    onScrollToAndActivate={scrollToAndActivate}
                    onScheduleDocSave={scheduleDocSave}
                    onRefreshAll={refreshAll}
                    onBumpPreviewNonce={() => setPreviewNonce((n) => n + 1)}
                    setCanvasDropAfterId={setCanvasDropAfterId}
                    setCanvasDropDocId={setCanvasDropDocId}
                    onDropImportAfter={(files, afterNodeId) => handleDropImport({ files, afterNodeId })}
                    onAppendEntityToDoc={handleAppendEntityToDoc}
                    onAppendBlockToDoc={handleAppendBlockToDoc}
                    onRemoveBlockRefFromDoc={handleRemoveBlockRefFromDoc}
                    onMoveBlockToDoc={handleMoveBlockToDoc}
                    onPendingDocDrop={(dId, dTitle, files) =>
                      setPendingDocDrop({ docId: dId, docTitle: dTitle, files })
                    }
                  />
                );
              });

              return (
                <div className={`manuscript-column ${viewMode === 'continuous' ? 'is-continuous' : ''} ${viewMode === 'print' ? 'is-print-mode' : ''}`}>
                  {viewMode === 'continuous' ? (
                    <div className="continuous-paper">{renderedItems}</div>
                  ) : viewMode === 'print' ? (
                    <div
                      className={`paperback-sheet ${
                        activeTemplate?.chapters.stripContinuationHeadings !== false ? 'strip-cont-headings' : ''
                      }`}
                      style={pbStyle}
                    >
                      <div className="paperback-running-header">
                        <span>{resolveHeaderToken(activeTemplate?.runningFurniture.headerLeft)}</span>
                        <span className="paperback-spec-pill">
                          {activeTemplate?.name || 'Paperback'} · {activeTemplate?.page.width ?? 152.4}×
                          {activeTemplate?.page.height ?? 228.6} {activeTemplate?.page.unit ?? 'mm'}
                        </span>
                        <span>{resolveHeaderToken(activeTemplate?.runningFurniture.headerRight)}</span>
                      </div>
                      {renderedItems}
                    </div>
                  ) : (
                    renderedItems
                  )}

                  {viewMode === 'continuous' && (
                    <div className="manuscript-end-actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => handleInsertInside(null, 'folder')}
                      >
                        <FolderPlus size={13} /> Add Chapter at End
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleInsertInside(null, 'doc')}
                      >
                        <Plus size={13} /> Add Section at End
                      </button>
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </main>

        {splitDocId && !distractionFree && (
          <SplitEditorPane
            project={project}
            splitDocId={splitDocId}
            activeDocId={activeItem?.node.type === 'doc' ? activeItem.node.id : null}
            editableItems={editableItems}
            docsMap={docsMap}
            docVersions={docVersions}
            entities={entities}
            entityMap={entityMap}
            blocks={blocks}
            blockMap={blockMap}
            footnotes={footnotes}
            footnoteNumberMap={footnoteNumberMap}
            comments={comments}
            blockDisplayMode={blockDisplayMode}
            blockUsage={blockUsage}
            entityUsage={entityUsage}
            orderedDocIds={orderedDocIds}
            editorFontFamily={appSettings.defaultEditorFont ?? project.settings.fontFamily}
            smartTypographyEnabled={
              appSettings.smartTypography !== false && project.settings.smartTypographyEnabled !== false
            }
            smartTypographyPreset={
              project.settings.smartTypographyPreset && project.settings.smartTypographyPreset !== 'auto'
                ? project.settings.smartTypographyPreset
                : appSettings.language === 'de'
                ? 'de'
                : 'en'
            }
            preferredDictationLocale={appSettings.language === 'de' ? 'de-DE' : 'en-US'}
            typewriterScroll={Boolean(appSettings.typewriterScroll)}
            onSelectSplitDoc={setSplitDocId}
            onSwapWithMain={() => {
              const curMain = activeItem?.node.type === 'doc' ? activeItem.node.id : null;
              if (!curMain || curMain === splitDocId) return;
              const targetMain = splitDocId;
              setSplitDocId(curMain);
              scrollToAndActivate(targetMain, true);
            }}
            onOpenInMain={(targetDocId) => scrollToAndActivate(targetDocId, true)}
            onClose={() => setSplitDocId(null)}
            onScheduleDocSave={scheduleDocSave}
            onRefreshAll={refreshAll}
            onBumpPreviewNonce={() => setPreviewNonce((n) => n + 1)}
            onChangeBlockDisplayMode={handleChangeBlockDisplayMode}
            onRemoveBlockRefFromDoc={handleRemoveBlockRefFromDoc}
          />
        )}

        {!distractionFree && (
          <DockSidebarRail
          side="right"
          dockState={dockState}
          activeTab={rightTab}
          setActiveTab={setRightTab}
          setDraggingPanel={setDraggingPanel}
          setHoverSnapSide={setHoverSnapSide}
          movePanel={movePanel}
          project={project}
          entities={entities}
          entityMap={entityMap}
          blocks={blocks}
          blockMap={blockMap}
          flatItems={flatItems}
          docsMap={docsMap}
          footnotes={footnotes}
          footnoteLocations={footnoteLocations}
          comments={comments}
          commentLocations={commentLocations}
          docStatusMap={docStatusMap}
          activeDocData={activeDocData}
          activeDocTitle={activeItem?.node.type === 'doc' ? activeItem.node.title : undefined}
          activeDocWords={activeDocWords}
          entityUsage={entityUsage}
          blockUsage={blockUsage}
          effectiveActiveId={effectiveActiveId}
          activeEditableDocId={activeItem?.node.type === 'doc' ? activeItem.node.id : firstEditableId}
          orderedDocIds={orderedDocIds}
          totalWords={totalWords}
          activeTemplate={activeTemplate}
          onSelectNode={(node) => scrollToAndActivate(node.id, node.type === 'doc')}
          onInsertAfter={handleInsertAfter}
          onInsertInside={handleInsertInside}
          onCreateZoneNode={handleCreateZoneNode}
          onInsertItem={handleInsertItem}
          onConvertToBlock={handleConvertNodeToBlock}
          onSplitNode={(n) => setSplitRequest({ docId: n.id, nonce: Date.now() })}
          canSplitNode={(n) => n.type === 'doc' && n.id === effectiveActiveId}
          onMergeWithNext={(n) => void handleMergeWithNext(n)}
          canMergeWithNext={(n) => Boolean(getNextMergeTarget(n.id))}
          onTrashNode={handleTrashNode}
          onBatchTrashNodes={handleBatchTrashNodes}
          onApplyFrontPreset={handleApplyFrontPreset}
          onChangeRole={handleChangeRole}
          onChangePageStart={handleChangePageStart}
          onReorderBinder={handleReorderBinder}
          onReorderZones={handleReorderZones}
          onDropFiles={handleDropImport}
          onInsertBlock={handleInsertBlockIntoActive}
          onInsertEntity={handleInsertEntityIntoActive}
          onNavigateToDoc={(dId) => scrollToAndActivate(dId, true)}
          onFlushSaves={flushAllPendingSaves}
          onUpdateDocMeta={handleUpdateDocMeta}
          onFocusComment={handleFocusComment}
          onSnapshotRestored={handleSnapshotRestored}
          onRefresh={refreshAll}
          trackChangesEnabled={trackChangesEnabled}
          onToggleTrackChanges={() => setTrackChangesEnabled((v) => !v)}
          proseLensLang={proseLensLang}
          onChangeProseLensLang={setProseLensLang}
          proseLens={proseLens}
          onToggleProseLens={handleToggleProseLens}
          onClearProseLens={handleClearProseLens}
          editingController={editingController}
          revisionNonce={revisionNonce}
          onUpdateChecklists={handleUpdateEditorialChecklists}
        />
        )}

        {previewOpen && !distractionFree && (
          <PrintPreviewPane
            projectId={project.id}
            templateId={project.settings.defaultTemplateId || 'kdp-paperback-6x9'}
            activeNodeId={effectiveActiveId ?? undefined}
            includeToc={project.settings.includeToc ?? true}
            includeCastList={project.settings.includeCastList ?? false}
            includeGlossary={project.settings.includeGlossary ?? false}
            includeIndex={project.settings.includeIndex ?? false}
            exportDate={project.settings.exportDate}
            refreshTrigger={previewNonce}
            defaultScope="chapter"
            title="Live Print Proof"
            onClose={() => setPreviewOpen(false)}
          />
        )}

        <DockSnapOverlay
          draggingPanel={draggingPanel}
          hoverSnapSide={hoverSnapSide}
          setDraggingPanel={setDraggingPanel}
          setHoverSnapSide={setHoverSnapSide}
          movePanel={movePanel}
        />

        <FindReplacePanel
          open={findOpen}
          scope={findScope}
          onChangeScope={setFindScope}
          initialQuery={findInitialQuery}
          focusNonce={findFocusNonce}
          projectId={project.id}
          activeDocId={activeItem?.node.type === 'doc' ? activeItem.node.id : null}
          activeDocTitle={activeItem?.node.type === 'doc' ? activeItem.node.title : undefined}
          searchController={searchController}
          onFlushSaves={flushAllPendingSaves}
          onNavigateToDocMatch={(targetDocId, matchIndex, queryOpts) => {
            if (searchControllerRef.current?.docId === targetDocId) {
              searchControllerRef.current.setHighlight({
                ...queryOpts,
                activeIndex: matchIndex,
                scrollIntoView: true,
              });
            } else {
              pendingFindJumpRef.current = { docId: targetDocId, matchIndex, ...queryOpts };
              scrollToAndActivate(targetDocId, true);
            }
          }}
          onReplaceCompleted={async (affectedDocIds) => {
            for (const dId of affectedDocIds) {
              dirtyDocs.current.delete(dId);
            }
            setDocVersions((prev) => {
              const next = { ...prev };
              for (const dId of affectedDocIds) {
                next[dId] = (next[dId] ?? 0) + 1;
              }
              return next;
            });
            await refreshAll();
            await loadDocs();
            setPreviewNonce((n) => n + 1);
          }}
          onClose={() => setFindOpen(false)}
        />
      </div>

      <WritingStatsBar
        projectId={project.id}
        project={project}
        docsLoaded={docsLoaded}
        activeDocData={activeDocData}
        activeDocTitle={activeItem?.node.type === 'doc' ? activeItem.node.title : undefined}
        activeDocWords={activeDocWords}
        activeDocChars={activeDocChars}
        activeDocCharsNoSpaces={activeDocCharsNoSpaces}
        totalWords={totalWords}
        onUpdateProjectGoals={handleUpdateProjectGoals}
        onUpdateDocTarget={handleUpdateDocTarget}
      />

      <QuickJumpModal
        projectId={project.id}
        open={jumpOpen}
        commands={commandPaletteActions}
        onClose={() => setJumpOpen(false)}
        onSelect={(hit) => {
          if (hit.kind === 'doc') {
            scrollToAndActivate(hit.id, true);
          } else if (hit.kind === 'entity') {
            openDedicatedWindow(`/project/${project.id}/entities`, `trithemius-entities-${project.id}`, 960, 720);
          } else {
            openDedicatedWindow(
              `/project/${project.id}/blocks?blockId=${encodeURIComponent(hit.id)}`,
              `trithemius-blocks-${project.id}`,
              1020,
              740
            );
          }
        }}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <DropImportOverlay
        pendingDocDrop={pendingDocDrop}
        splitOnDrop={splitOnDrop}
        setSplitOnDrop={setSplitOnDrop}
        importingDrop={importingDrop}
        dropError={dropError}
        onClearPendingDrop={() => setPendingDocDrop(null)}
        onClearDropError={() => setDropError(null)}
        onDropImport={handleDropImport}
      />

      {importReport && (
        <ImportToast
          report={importReport}
          projectId={project.id}
          onUpdated={refreshAll}
          onDismiss={() => setImportReport(null)}
        />
      )}

      {convertModalNode && (() => {
        const convCtx = computeNodeConversionContext(project, convertModalNode);
        return (
          <ConvertToBlockModal
            projectId={project.id}
            node={convertModalNode}
            hasPreviousDoc={convCtx.hasPreviousDoc}
            parentTitle={convCtx.parentTitle}
            isContinuation={convCtx.isContinuation}
            onConverted={async (res) => {
              if (res.insertedIntoDocId) {
                dirtyDocs.current.delete(res.insertedIntoDocId);
                setDocVersions((prev) => ({
                  ...prev,
                  [res.insertedIntoDocId!]: (prev[res.insertedIntoDocId!] ?? 0) + 1,
                }));
              }
              await refreshAll();
              await loadDocs();
              setPreviewNonce((n) => n + 1);
              if (res.insertedIntoDocId) {
                setTimeout(() => scrollToAndActivate(res.insertedIntoDocId!, false), 60);
              }
            }}
            onClose={() => setConvertModalNode(null)}
          />
        );
      })()}
    </div>
  );
}
