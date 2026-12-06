import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Search,
  ChevronRight,
  PanelLeft,
  ScrollText,
  FileText,
  BookOpen,
  Plus,
  FolderPlus,
  Blocks,
  Users,
} from 'lucide-react';
import { api, openDedicatedWindow, tipTapToPreviewText } from '../api';
import {
  BinderNode,
  BlockDisplayMode,
  BookZone,
  DocumentData,
  ImportReport,
  PageStartRule,
  SectionRole,
  SpecialPageKind,
  TemplateDetail,
  TipTapNode,
} from '../types';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { useI18n } from '../i18n';
import { ProjectTopBar } from '../components/ProjectTopBar';
import { QuickJumpModal } from '../components/QuickJumpModal';
import { ImportToast } from '../components/ImportToast';
import { PrintPreviewPane } from '../components/PrintPreviewPane';
import { InsertNodePayload } from '../components/SectionActionMenu';
import { resolveClientRole } from '../utils/sectionRoles';
import { resolveBookTitle } from '../utils/bookStructure';
import { DropImportPayload, NativeDragDetail, hasExternalFiles } from '../utils/binderTree';
import {
  DockSide,
  DockState,
  PanelKey,
  countWordsSimple,
  flattenBinder,
  loadInitialDockState,
  removeSingleBlockRefFromTipTap,
} from '../features/write/writeHelpers';
import { DockSidebarRail, DockSnapOverlay } from '../features/write/DockSidebarRail';
import { DropImportOverlay } from '../features/write/DropImportOverlay';
import { WriteSectionItem } from '../features/write/WriteSectionItem';

export function WritePage() {
  const { projectId, docId } = useParams<{ projectId: string; docId?: string }>();
  const navigate = useNavigate();
  const { t, settings: appSettings } = useI18n();
  const { project, entities, blocks, entityUsage, blockUsage, loading, error, refreshAll } = useProjectSync(projectId);

  const [docsMap, setDocsMap] = useState<Record<string, DocumentData>>({});
  const [docsLoaded, setDocsLoaded] = useState(false);
  const [activeTemplate, setActiveTemplate] = useState<TemplateDetail | null>(null);
  const [viewMode, setViewMode] = useState<'continuous' | 'single' | 'print'>('continuous');
  const [dockState, setDockState] = useState<DockState>(loadInitialDockState);
  const [leftTab, setLeftTab] = useState<PanelKey>('structure');
  const [rightTab, setRightTab] = useState<PanelKey>('blocks');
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
  const [pendingInsertEntity, setPendingInsertEntity] = useState<{
    entityId: string;
    variantId?: string;
    nonce: number;
  } | null>(null);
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

  const saveTimers = useRef<Record<string, number>>({});
  const dirtyDocs = useRef<Set<string>>(new Set());
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const programmaticScrollUntil = useRef<number>(0);
  const docsMapRef = useRef(docsMap);
  docsMapRef.current = docsMap;
  const knownBlockIdsRef = useRef<Set<string>>(new Set());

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

  // Total manuscript word count
  const totalWords = useMemo(() => {
    let sum = 0;
    for (const item of flatItems) {
      if (item.node.type === 'doc') {
        const d = docsMap[item.node.id];
        if (d) sum += countWordsSimple(tipTapToPreviewText(d.doc, entityMap));
      }
    }
    return sum;
  }, [flatItems, docsMap, entityMap]);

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

  // Keyboard shortcuts: Cmd+K (Jump), Cmd+\ (Toggle Structure), Cmd+S (Flush Save)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setJumpOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        togglePanel('structure');
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!projectId) return;
        const pending = Array.from(dirtyDocs.current);
        if (pending.length === 0) return;
        void (async () => {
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
        })();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [projectId]);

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
    programmaticScrollUntil.current = Date.now() + 700;
    const el = sectionRefs.current[nodeId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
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

  const handleInsertEntityIntoActive = (entityId: string, variantId?: string) => {
    const targetDocId = activeItem?.node.type === 'doc' ? activeItem.node.id : firstEditableId;
    if (!targetDocId) return;
    if (effectiveActiveId !== targetDocId) {
      scrollToAndActivate(targetDocId, true);
    } else {
      setAutoFocusEditor(true);
    }
    setPendingInsertEntity({ entityId, variantId, nonce: Date.now() });
  };

  const handleAppendEntityToDoc = async (targetDocId: string, entityId: string, variantId?: string) => {
    if (!projectId) return;
    const ent = entityMap.get(entityId);
    const existing = docsMapRef.current[targetDocId] ?? (await api.getDoc(projectId, targetDocId)).doc;
    const refNode: TipTapNode = {
      type: 'entityRef',
      attrs: { entityId, label: ent?.name ?? '@entity', ...(variantId ? { variantId } : {}) },
    };
    const content = [...(existing.doc.content ?? [])];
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

  const handleConvertNodeToBlock = async (node: BinderNode) => {
    if (!projectId) return;
    if (
      !confirm(
        `Move "${node.title}" out of the Manuscript Tree into Reusable Content Blocks and link it cleanly?`
      )
    ) {
      return;
    }
    const res = await api.convertNodeToBlock(projectId, node.id, { replaceInPreviousDoc: true });
    if (res.insertedIntoDocId) {
      dirtyDocs.current.delete(res.insertedIntoDocId);
      setDocVersions((prev) => ({
        ...prev,
        [res.insertedIntoDocId!]: (prev[res.insertedIntoDocId!] ?? 0) + 1,
      }));
    }
    broadcastLocalSync(projectId, 'blocks');
    broadcastLocalSync(projectId, 'project');
    await refreshAll();
    await loadDocs();
    setPreviewNonce((n) => n + 1);
    if (res.insertedIntoDocId) {
      setTimeout(() => scrollToAndActivate(res.insertedIntoDocId!, false), 60);
    }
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
    <div className="app-shell write-app-shell">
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
            </div>
            <button
              type="button"
              className={`btn btn-sm ${previewOpen ? 'btn-accent' : ''}`}
              onClick={() => setPreviewOpen((v) => !v)}
              title="Toggle live real XeLaTeX PDF print preview split pane"
            >
              <BookOpen size={13} /> {t('write.pdfPreview')}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setJumpOpen(true)} title="Cmd+K">
              <Search size={13} /> {t('write.jump')}
            </button>
          </>
        }
      />

      <div className="write-layout">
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
          blocks={blocks}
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
          onTrashNode={handleTrashNode}
          onApplyFrontPreset={handleApplyFrontPreset}
          onChangeRole={handleChangeRole}
          onChangePageStart={handleChangePageStart}
          onReorderBinder={handleReorderBinder}
          onReorderZones={handleReorderZones}
          onDropFiles={handleDropImport}
          onInsertBlock={handleInsertBlockIntoActive}
          onInsertEntity={handleInsertEntityIntoActive}
          onNavigateToDoc={(dId) => scrollToAndActivate(dId, true)}
          onRefresh={refreshAll}
        />

        <main
          className="write-main"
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
          {flatItems.length === 0 ? (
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
                    blockDisplayMode={blockDisplayMode}
                    blockUsage={blockUsage}
                    entityUsage={entityUsage}
                    orderedDocIds={orderedDocIds}
                    pendingInsertBlock={pendingInsertBlock}
                    pendingInsertEntity={pendingInsertEntity}
                    editorFontFamily={appSettings.defaultEditorFont || project.settings.fontFamily}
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
          blocks={blocks}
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
          onTrashNode={handleTrashNode}
          onApplyFrontPreset={handleApplyFrontPreset}
          onChangeRole={handleChangeRole}
          onChangePageStart={handleChangePageStart}
          onReorderBinder={handleReorderBinder}
          onReorderZones={handleReorderZones}
          onDropFiles={handleDropImport}
          onInsertBlock={handleInsertBlockIntoActive}
          onInsertEntity={handleInsertEntityIntoActive}
          onNavigateToDoc={(dId) => scrollToAndActivate(dId, true)}
          onRefresh={refreshAll}
        />

        {previewOpen && (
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
      </div>

      <QuickJumpModal
        projectId={project.id}
        open={jumpOpen}
        onClose={() => setJumpOpen(false)}
        onSelect={(hit) => {
          if (hit.kind === 'doc') {
            if (viewMode === 'continuous') {
              scrollToAndActivate(hit.id, true);
            } else {
              navigate(`/project/${project.id}/write/${hit.id}`);
            }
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
    </div>
  );
}
