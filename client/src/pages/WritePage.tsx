import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Search,
  ChevronRight,
  PanelLeft,
  PanelRight,
  ScrollText,
  FileText,
  BookOpen,
  Plus,
  FolderPlus,
  Blocks,
  GripVertical,
  Users,
  X,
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
import { Editor } from '../components/Editor';
import { StaticDocView } from '../components/StaticDocView';
import { StructureSidebar } from '../components/StructureSidebar';
import { BlocksSidebarPanel } from '../components/BlocksSidebarPanel';
import { EntitiesSidebarPanel } from '../components/EntitiesSidebarPanel';
import { ProjectTopBar } from '../components/ProjectTopBar';
import { QuickJumpModal } from '../components/QuickJumpModal';
import { ImportToast } from '../components/ImportToast';
import { PrintPreviewPane } from '../components/PrintPreviewPane';
import {
  AutoEntitySectionCard,
  BlankPageCard,
  PageStartPillSelect,
  TitlePageCard,
  TocPreviewCard,
} from '../components/SpecialPageCards';
import { InsertNodePayload } from '../components/SectionActionMenu';
import { ROLE_OPTIONS, resolveClientRole, roleLabelText } from '../utils/sectionRoles';
import {
  getSpecialKindMeta,
  resolveBookTitle,
} from '../utils/bookStructure';
import {
  DropImportPayload,
  NativeDragDetail,
  hasExternalFiles,
  isBlockDrag,
  isEntityDrag,
  isPanelDrag,
} from '../utils/binderTree';

type DockSide = 'left' | 'right' | 'hidden';
type PanelKey = 'structure' | 'blocks' | 'entities';

interface DockState {
  structure: DockSide;
  blocks: DockSide;
  entities: DockSide;
  lastSide: { structure: 'left' | 'right'; blocks: 'left' | 'right'; entities: 'left' | 'right' };
}

function loadInitialDockState(): DockState {
  try {
    const raw = localStorage.getItem('trithemius-panel-dock');
    if (raw) {
      const p = JSON.parse(raw) as Partial<DockState>;
      return {
        structure: p.structure === 'right' || p.structure === 'hidden' ? p.structure : 'left',
        blocks: p.blocks === 'right' || p.blocks === 'hidden' ? p.blocks : 'left',
        entities: p.entities === 'right' || p.entities === 'hidden' ? p.entities : 'left',
        lastSide: {
          structure: p.lastSide?.structure === 'right' ? 'right' : 'left',
          blocks: p.lastSide?.blocks === 'right' ? 'right' : 'left',
          entities: p.lastSide?.entities === 'right' ? 'right' : 'left',
        },
      };
    }
  } catch {
    // ignore
  }
  return {
    structure: 'left',
    blocks: 'left',
    entities: 'left',
    lastSide: { structure: 'left', blocks: 'left', entities: 'left' },
  };
}

interface FlatItem {
  node: BinderNode;
  zone: BookZone;
  depth: number;
  trail: BinderNode[];
}

function flattenBinder(nodes: BinderNode[], zone: BookZone, depth = 0, trail: BinderNode[] = []): FlatItem[] {
  const out: FlatItem[] = [];
  for (const n of nodes) {
    const nextTrail = [...trail, n];
    out.push({ node: n, zone, depth, trail: nextTrail });
    if (n.children && n.children.length > 0) {
      out.push(...flattenBinder(n.children, zone, depth + 1, nextTrail));
    }
  }
  return out;
}

function countWordsSimple(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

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
        {(() => {
          const panelTitle = (p: PanelKey) =>
            p === 'structure'
              ? 'Structure'
              : p === 'blocks'
              ? `Blocks (${blocks.length})`
              : `Entities (${entities.length})`;

          const renderDock = (side: 'left' | 'right') => {
            const visiblePanels: PanelKey[] = (['structure', 'blocks', 'entities'] as PanelKey[]).filter(
              (p) => dockState[p] === side
            );
            if (visiblePanels.length === 0) return null;

            const activeTab = side === 'left' ? leftTab : rightTab;
            const shownPanel: PanelKey = visiblePanels.includes(activeTab) ? activeTab : visiblePanels[0];
            const oppositeSide: 'left' | 'right' = side === 'left' ? 'right' : 'left';

            return (
              <aside className={`structure-sidebar ${side === 'right' ? 'is-right-dock' : ''}`}>
                <div className="dock-header-bar">
                  {visiblePanels.length > 1 ? (
                    <div
                      className="sidebar-tabs"
                      style={{
                        flex: 1,
                        borderBottom: 'none',
                        gridTemplateColumns: `repeat(${visiblePanels.length}, 1fr)`,
                      }}
                    >
                      {visiblePanels.map((p) => (
                        <button
                          key={p}
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('application/x-trithemius-panel', p);
                            e.dataTransfer.effectAllowed = 'move';
                            setDraggingPanel(p);
                          }}
                          onDragEnd={() => {
                            setDraggingPanel(null);
                            setHoverSnapSide(null);
                          }}
                          className={`sidebar-tab-btn ${shownPanel === p ? 'active' : ''}`}
                          onClick={() => (side === 'left' ? setLeftTab(p) : setRightTab(p))}
                          title={`Click to view ${panelTitle(p)} or drag tab to snap to left/right edge`}
                        >
                          <GripVertical size={11} style={{ opacity: 0.5 }} /> {panelTitle(p)}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div
                      className="dock-single-title"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-trithemius-panel', shownPanel);
                        e.dataTransfer.effectAllowed = 'move';
                        setDraggingPanel(shownPanel);
                      }}
                      onDragEnd={() => {
                        setDraggingPanel(null);
                        setHoverSnapSide(null);
                      }}
                      title="Drag to snap this panel to the left or right side"
                    >
                      <GripVertical size={13} style={{ opacity: 0.55 }} />
                      {panelTitle(shownPanel)}
                    </div>
                  )}

                  <div className="dock-controls">
                    <button
                      type="button"
                      className="sidebar-action-btn"
                      title={`Snap ${panelTitle(shownPanel)} to ${oppositeSide} side`}
                      onClick={() => movePanel(shownPanel, oppositeSide)}
                    >
                      {side === 'left' ? <PanelRight size={13} /> : <PanelLeft size={13} />}
                    </button>
                    <button
                      type="button"
                      className="sidebar-action-btn"
                      title={`Hide ${panelTitle(shownPanel)} panel`}
                      onClick={() => movePanel(shownPanel, 'hidden')}
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>

                {shownPanel === 'structure' ? (
                  <StructureSidebar
                    embedded
                    projectId={project.id}
                    project={project}
                    frontMatter={project.frontMatter}
                    binder={project.binder}
                    backMatter={project.backMatter}
                    activeNodeId={effectiveActiveId}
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
                  />
                ) : shownPanel === 'blocks' ? (
                  <BlocksSidebarPanel
                    projectId={project.id}
                    blocks={blocks}
                    entities={entities}
                    blockUsage={blockUsage}
                    activeDocId={activeItem?.node.type === 'doc' ? activeItem.node.id : firstEditableId}
                    dockSide={side}
                    onInsertBlock={handleInsertBlockIntoActive}
                    onNavigateToDoc={(dId) => scrollToAndActivate(dId, true)}
                    onRefresh={refreshAll}
                  />
                ) : (
                  <EntitiesSidebarPanel
                    projectId={project.id}
                    entities={entities}
                    blocks={blocks}
                    entityUsage={entityUsage}
                    activeDocId={activeItem?.node.type === 'doc' ? activeItem.node.id : firstEditableId}
                    orderedDocIds={orderedDocIds}
                    dockSide={side}
                    onInsertEntity={handleInsertEntityIntoActive}
                    onNavigateToDoc={(dId) => scrollToAndActivate(dId, true)}
                    onRefresh={refreshAll}
                  />
                )}
              </aside>
            );
          };

          return renderDock('left');
        })()}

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
              const renderDivider = (afterId: string) => (
                <div
                  data-drop-after-id={afterId}
                  className={`insert-between ${canvasDropAfterId === afterId ? 'is-drop-target' : ''}`}
                  onDragOver={(e) => {
                    if (!hasExternalFiles(e.dataTransfer)) return;
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = 'copy';
                    setCanvasDropAfterId(afterId);
                    setCanvasDropDocId(null);
                  }}
                  onDragLeave={() => {
                    if (canvasDropAfterId === afterId) setCanvasDropAfterId(null);
                  }}
                  onDrop={(e) => {
                    if (!hasExternalFiles(e.dataTransfer)) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setCanvasDropAfterId(null);
                    setCanvasDropDocId(null);
                    const files = Array.from(e.dataTransfer.files);
                    if (files.length > 0) handleDropImport({ files, afterNodeId: afterId });
                  }}
                >
                  <button
                    type="button"
                    className="insert-between-btn"
                    onClick={() => handleInsertAfter(afterId)}
                  >
                    <Plus size={12} /> Insert section here
                  </button>
                </div>
              );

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
                const kindMeta = zone !== 'body' ? getSpecialKindMeta(node.specialKind) : undefined;
                const isSpecialAutoCard =
                  node.specialKind === 'title-page' ||
                  node.specialKind === 'toc' ||
                  node.specialKind === 'blank-page' ||
                  node.specialKind === 'cast-list' ||
                  node.specialKind === 'glossary' ||
                  node.specialKind === 'index';

                const docData = docsMap[node.id] ?? {
                  id: node.id,
                  doc: { type: 'doc', content: [{ type: 'paragraph' }] },
                  synopsis: '',
                  notes: '',
                  updatedAt: node.updatedAt,
                };

                if (isSpecialAutoCard && node.type === 'doc') {
                  return (
                    <div key={node.id}>
                      <section
                        ref={(el) => {
                          sectionRefs.current[node.id] = el;
                        }}
                        className={`continuous-section special-zone-section ${isActive ? 'is-active' : 'is-inactive'}`}
                        onClick={() => setActiveId(node.id)}
                      >
                        {node.specialKind === 'title-page' && (
                          <TitlePageCard
                            project={project}
                            node={node}
                            onRefresh={refreshAll}
                            onChangePageStart={handleChangePageStart}
                          />
                        )}
                        {node.specialKind === 'toc' && (
                          <TocPreviewCard
                            project={project}
                            node={node}
                            activeTemplate={activeTemplate}
                            onChangePageStart={handleChangePageStart}
                            onSelectTarget={(dId) => scrollToAndActivate(dId, true)}
                          />
                        )}
                        {node.specialKind === 'blank-page' && (
                          <BlankPageCard node={node} onChangePageStart={handleChangePageStart} />
                        )}
                        {(node.specialKind === 'cast-list' ||
                          node.specialKind === 'glossary' ||
                          node.specialKind === 'index') && (
                          <AutoEntitySectionCard
                            project={project}
                            node={node}
                            entities={entities}
                            onChangePageStart={handleChangePageStart}
                          />
                        )}
                      </section>
                      {showDividerAfter && renderDivider(node.id)}
                    </div>
                  );
                }

                if (viewMode === 'print') {
                  const sep =
                    node.separatorBefore && node.separatorBefore !== 'auto'
                      ? node.separatorBefore
                      : activeTemplate?.chapters.continuationSeparator ?? 'none';

                  if (node.type === 'folder') {
                    return (
                      <section
                        key={node.id}
                        ref={(el) => {
                          sectionRefs.current[node.id] = el;
                        }}
                        className={`paperback-section paperback-folder role-${effectiveRole} ${isActive ? 'is-active' : ''}`}
                        onClick={() => setActiveId(node.id)}
                      >
                        {!isContinuation && (
                          <div className="paperback-chapter-header">
                            {effectiveRole === 'chapter' && activeTemplate?.chapters.showNumbers !== false && (
                              <div className="paperback-chapter-eyebrow">Chapter {thisChapterNumber}</div>
                            )}
                            {effectiveRole === 'part' && (
                              <div className="paperback-chapter-eyebrow">Part</div>
                            )}
                            <input
                              className={`paperback-heading-input role-${effectiveRole}`}
                              value={currentTitle}
                              onChange={(e) =>
                                setTitleDrafts((prev) => ({ ...prev, [node.id]: e.target.value }))
                              }
                              onBlur={() => handleTitleBlur(node)}
                            />
                          </div>
                        )}
                      </section>
                    );
                  }

                  return (
                    <section
                      key={node.id}
                      ref={(el) => {
                        sectionRefs.current[node.id] = el;
                      }}
                      className={`paperback-section role-${effectiveRole} ${isContinuation ? 'is-continuation' : ''} ${
                        isActive ? 'is-active' : 'is-inactive'
                      }`}
                      onClick={() => {
                        if (!isActive) {
                          setAutoFocusEditor(true);
                          setActiveId(node.id);
                        }
                      }}
                    >
                      {isContinuation && hadContentBefore && !node.pageBreakBefore && sep === 'blank-line' && (
                        <div className="paperback-scene-gap" />
                      )}
                      {isContinuation && hadContentBefore && !node.pageBreakBefore && sep === 'ornament' && (
                        <div className="paperback-scene-break">
                          {activeTemplate?.chapters.continuationOrnament || '* * *'}
                        </div>
                      )}

                      {!isContinuation ? (
                        <div className="paperback-chapter-header">
                          {effectiveRole === 'chapter' && activeTemplate?.chapters.showNumbers !== false && (
                            <div className="paperback-chapter-eyebrow">Chapter {thisChapterNumber}</div>
                          )}
                          {effectiveRole === 'part' && (
                            <div className="paperback-chapter-eyebrow">Part</div>
                          )}
                          <input
                            className={`paperback-heading-input role-${effectiveRole}`}
                            value={currentTitle}
                            onChange={(e) =>
                              setTitleDrafts((prev) => ({ ...prev, [node.id]: e.target.value }))
                            }
                            onBlur={() => handleTitleBlur(node)}
                          />
                        </div>
                      ) : (
                        <div className="paperback-hover-role" onClick={(e) => e.stopPropagation()}>
                          <span>{currentTitle} (Part)</span>
                          <select
                            className="inline-role-select"
                            value={node.compileRole ?? 'auto'}
                            onChange={(e) => handleChangeRole(node, e.target.value as SectionRole)}
                          >
                            {ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {isActive ? (
                        <Editor
                          key={`${node.id}-${docVersions[node.id] ?? 0}`}
                          projectId={project.id}
                          docId={node.id}
                          initialContent={docData.doc}
                          entities={entities}
                          blocks={blocks}
                          blockDisplayMode="seamless"
                          onChangeBlockDisplayMode={handleChangeBlockDisplayMode}
                          blockUsage={blockUsage}
                          entityUsage={entityUsage}
                          orderedDocIds={orderedDocIds}
                          onNavigateToDoc={(dId) => scrollToAndActivate(dId, true)}
                          onBlockUpdated={async () => {
                            await refreshAll();
                            setPreviewNonce((n) => n + 1);
                          }}
                          onEntityUpdated={async () => {
                            await refreshAll();
                            setPreviewNonce((n) => n + 1);
                          }}
                          pendingInsertBlock={pendingInsertBlock}
                          pendingInsertEntity={pendingInsertEntity}
                          fontFamily={appSettings.defaultEditorFont || project.settings.fontFamily}
                          autoFocus={autoFocusEditor}
                          onChange={(json) => scheduleDocSave(node.id, json)}
                        />
                      ) : (
                        <StaticDocView
                          doc={docData.doc}
                          entities={entityMap}
                          blocks={new Map(blocks.map((b) => [b.id, b]))}
                          blockDisplayMode="seamless"
                          blockUsage={blockUsage}
                          onOpenBlockWindow={(blkId) =>
                            openDedicatedWindow(
                              `/project/${project.id}/blocks?blockId=${encodeURIComponent(blkId)}`,
                              `trithemius-blocks-${project.id}`,
                              1040,
                              740
                            )
                          }
                          onNavigateToDoc={(dId) => scrollToAndActivate(dId, true)}
                          fontFamily={appSettings.defaultEditorFont || project.settings.fontFamily}
                        />
                      )}
                    </section>
                  );
                }

                if (node.type === 'folder') {
                  return (
                    <div key={node.id}>
                      <section
                        ref={(el) => {
                          sectionRefs.current[node.id] = el;
                        }}
                        className={`folder-divider ${viewMode === 'continuous' ? 'continuous-folder' : ''} depth-${Math.min(depth, 3)} ${isActive ? 'active' : ''}`}
                        onClick={() => setActiveId(node.id)}
                      >
                        <div className="folder-divider-meta" onClick={(e) => e.stopPropagation()}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span className="badge">{roleLabelText(effectiveRole)}</span>
                            <select
                              className="inline-role-select"
                              aria-label={`Compile role for ${node.title}`}
                              value={node.compileRole ?? 'auto'}
                              onChange={(e) => handleChangeRole(node, e.target.value as SectionRole)}
                            >
                              {ROLE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </span>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleInsertInside(node.id, 'doc')}
                          >
                            <Plus size={12} /> Add Section Inside
                          </button>
                        </div>
                        <input
                          className="folder-title-input"
                          value={currentTitle}
                          onChange={(e) =>
                            setTitleDrafts((prev) => ({ ...prev, [node.id]: e.target.value }))
                          }
                          onBlur={() => handleTitleBlur(node)}
                          placeholder="Folder title…"
                        />
                      </section>

                      {showDividerAfter && renderDivider(node.id)}
                    </div>
                  );
                }

                return (
                  <div key={node.id}>
                    <section
                      ref={(el) => {
                        sectionRefs.current[node.id] = el;
                      }}
                      data-drop-doc-id={node.id}
                      data-drop-doc-title={node.title}
                      onDragOver={(e) => {
                        if (!hasExternalFiles(e.dataTransfer) && !isBlockDrag(e.dataTransfer) && !isEntityDrag(e.dataTransfer)) {
                          return;
                        }
                        e.preventDefault();
                        e.stopPropagation();
                        e.dataTransfer.dropEffect = 'copy';
                        setCanvasDropDocId(node.id);
                        setCanvasDropAfterId(null);
                      }}
                      onDragLeave={() => {
                        if (canvasDropDocId === node.id) setCanvasDropDocId(null);
                      }}
                      onDrop={(e) => {
                        if (e.defaultPrevented) {
                          setCanvasDropDocId(null);
                          return;
                        }
                        if (isEntityDrag(e.dataTransfer)) {
                          const raw = e.dataTransfer.getData('application/x-trithemius-entity');
                          if (!raw) return;
                          e.preventDefault();
                          e.stopPropagation();
                          setCanvasDropDocId(null);
                          setCanvasDropAfterId(null);
                          let entityId = raw;
                          let variantId: string | undefined;
                          try {
                            const parsed = JSON.parse(raw) as { entityId?: string; variantId?: string };
                            if (parsed.entityId) entityId = parsed.entityId;
                            if (parsed.variantId) variantId = parsed.variantId;
                          } catch {
                            // ignore
                          }
                          void handleAppendEntityToDoc(node.id, entityId, variantId);
                          return;
                        }
                        if (isBlockDrag(e.dataTransfer)) {
                          const blkId = e.dataTransfer.getData('application/x-trithemius-block');
                          if (!blkId) return;
                          e.preventDefault();
                          e.stopPropagation();
                          setCanvasDropDocId(null);
                          setCanvasDropAfterId(null);
                          void handleAppendBlockToDoc(node.id, blkId);
                          return;
                        }
                        if (!hasExternalFiles(e.dataTransfer)) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setCanvasDropDocId(null);
                        setCanvasDropAfterId(null);
                        const files = Array.from(e.dataTransfer.files);
                        if (files.length > 0) {
                          setPendingDocDrop({ docId: node.id, docTitle: node.title, files });
                        }
                      }}
                      className={`${viewMode === 'continuous' ? 'continuous-section' : 'writing-paper section-sheet'} ${isContinuation ? 'is-continuation' : ''} ${isActive ? 'is-active' : 'is-inactive'} ${canvasDropDocId === node.id ? 'is-doc-drop-target' : ''}`}
                      onClick={() => {
                        if (!isActive) {
                          setAutoFocusEditor(true);
                          setActiveId(node.id);
                        }
                      }}
                    >
                      {isContinuation && viewMode === 'continuous' ? (
                        <div className="continuation-working-header" onClick={(e) => e.stopPropagation()}>
                          <span className="continuation-tag" title="Text only: excluded as a heading during PDF & EPUB export">
                            Part · No Heading
                          </span>
                          <input
                            className="continuation-title-input"
                            value={currentTitle}
                            onChange={(e) =>
                              setTitleDrafts((prev) => ({ ...prev, [node.id]: e.target.value }))
                            }
                            onBlur={() => handleTitleBlur(node)}
                            placeholder="Working section note (hidden on export)…"
                          />
                          <div className="inline-role-controls">
                            <select
                              className="inline-role-select"
                              aria-label={`Compile role for ${node.title}`}
                              value={node.compileRole ?? 'auto'}
                              onChange={(e) => handleChangeRole(node, e.target.value as SectionRole)}
                            >
                              {ROLE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <label className="inline-pagebreak-toggle" title="Start this part on a fresh page in PDF/EPUB">
                              <input
                                type="checkbox"
                                checked={Boolean(node.pageBreakBefore)}
                                onChange={(e) => handleTogglePageBreak(node, e.target.checked)}
                              />
                              Page break
                            </label>
                            <button
                              type="button"
                              className="inline-role-select"
                              style={{ cursor: 'pointer' }}
                              title="Move out of binder tree into Reusable Content Blocks and insert as a block link"
                              onClick={() => handleConvertNodeToBlock(node)}
                            >
                              → Block
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="doc-role-bar" onClick={(e) => e.stopPropagation()}>
                            {zone !== 'body' && kindMeta ? (
                              <>
                                <span className="badge badge-primary">{kindMeta.label}</span>
                                {kindMeta.hint && (
                                  <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{kindMeta.hint}</span>
                                )}
                              </>
                            ) : (
                              <>
                                <span className="badge">{roleLabelText(effectiveRole)}</span>
                                <select
                                  className="inline-role-select"
                                  aria-label={`Compile role for ${node.title}`}
                                  value={node.compileRole ?? 'auto'}
                                  onChange={(e) => handleChangeRole(node, e.target.value as SectionRole)}
                                >
                                  {ROLE_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </>
                            )}
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{t('write.pageStart')}:</span>
                              <PageStartPillSelect
                                value={node.pageStart}
                                pageBreakBefore={node.pageBreakBefore}
                                titlePrefix={node.title}
                                onChange={(ps) => handleChangePageStart(node, ps)}
                              />
                            </span>
                          </div>
                          <input
                            className="doc-title-input"
                            value={currentTitle}
                            onChange={(e) =>
                              setTitleDrafts((prev) => ({ ...prev, [node.id]: e.target.value }))
                            }
                            onBlur={() => handleTitleBlur(node)}
                            placeholder="Section title…"
                          />
                        </>
                      )}

                      {isActive ? (
                        <Editor
                          key={`${node.id}-${docVersions[node.id] ?? 0}`}
                          projectId={project.id}
                          docId={node.id}
                          initialContent={docData.doc}
                          entities={entities}
                          blocks={blocks}
                          blockDisplayMode={blockDisplayMode}
                          onChangeBlockDisplayMode={handleChangeBlockDisplayMode}
                          blockUsage={blockUsage}
                          entityUsage={entityUsage}
                          orderedDocIds={orderedDocIds}
                          onNavigateToDoc={(dId) => scrollToAndActivate(dId, true)}
                          onBlockUpdated={async () => {
                            await refreshAll();
                            setPreviewNonce((n) => n + 1);
                          }}
                          onEntityUpdated={async () => {
                            await refreshAll();
                            setPreviewNonce((n) => n + 1);
                          }}
                          pendingInsertBlock={pendingInsertBlock}
                          pendingInsertEntity={pendingInsertEntity}
                          fontFamily={appSettings.defaultEditorFont || project.settings.fontFamily}
                          autoFocus={autoFocusEditor}
                          onChange={(json) => scheduleDocSave(node.id, json)}
                        />
                      ) : (
                        <StaticDocView
                          doc={docData.doc}
                          entities={entityMap}
                          blocks={new Map(blocks.map((b) => [b.id, b]))}
                          blockDisplayMode={blockDisplayMode}
                          blockUsage={blockUsage}
                          onOpenBlockWindow={(blkId) =>
                            openDedicatedWindow(
                              `/project/${project.id}/blocks?blockId=${encodeURIComponent(blkId)}`,
                              `trithemius-blocks-${project.id}`,
                              1040,
                              740
                            )
                          }
                          onNavigateToDoc={(dId) => scrollToAndActivate(dId, true)}
                          fontFamily={appSettings.defaultEditorFont || project.settings.fontFamily}
                        />
                      )}
                    </section>

                    {showDividerAfter && renderDivider(node.id)}
                  </div>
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

        {(() => {
          const panelTitle = (p: PanelKey) =>
            p === 'structure'
              ? 'Structure'
              : p === 'blocks'
              ? `Blocks (${blocks.length})`
              : `Entities (${entities.length})`;
          const visiblePanels: PanelKey[] = (['structure', 'blocks', 'entities'] as PanelKey[]).filter(
            (p) => dockState[p] === 'right'
          );
          if (visiblePanels.length === 0) return null;
          const shownPanel: PanelKey = visiblePanels.includes(rightTab) ? rightTab : visiblePanels[0];
          return (
            <aside className="structure-sidebar is-right-dock">
              <div className="dock-header-bar">
                {visiblePanels.length > 1 ? (
                  <div
                    className="sidebar-tabs"
                    style={{
                      flex: 1,
                      borderBottom: 'none',
                      gridTemplateColumns: `repeat(${visiblePanels.length}, 1fr)`,
                    }}
                  >
                    {visiblePanels.map((p) => (
                      <button
                        key={p}
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-trithemius-panel', p);
                          e.dataTransfer.effectAllowed = 'move';
                          setDraggingPanel(p);
                        }}
                        onDragEnd={() => {
                          setDraggingPanel(null);
                          setHoverSnapSide(null);
                        }}
                        className={`sidebar-tab-btn ${shownPanel === p ? 'active' : ''}`}
                        onClick={() => setRightTab(p)}
                      >
                        <GripVertical size={11} style={{ opacity: 0.5 }} /> {panelTitle(p)}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div
                    className="dock-single-title"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-trithemius-panel', shownPanel);
                      e.dataTransfer.effectAllowed = 'move';
                      setDraggingPanel(shownPanel);
                    }}
                    onDragEnd={() => {
                      setDraggingPanel(null);
                      setHoverSnapSide(null);
                    }}
                    title="Drag to snap this panel to left or right"
                  >
                    <GripVertical size={13} style={{ opacity: 0.55 }} />
                    {panelTitle(shownPanel)}
                  </div>
                )}

                <div className="dock-controls">
                  <button
                    type="button"
                    className="sidebar-action-btn"
                    title={`Snap ${panelTitle(shownPanel)} to left side`}
                    onClick={() => movePanel(shownPanel, 'left')}
                  >
                    <PanelLeft size={13} />
                  </button>
                  <button
                    type="button"
                    className="sidebar-action-btn"
                    title={`Hide ${panelTitle(shownPanel)} panel`}
                    onClick={() => movePanel(shownPanel, 'hidden')}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>

              {shownPanel === 'structure' ? (
                <StructureSidebar
                  embedded
                  projectId={project.id}
                  project={project}
                  frontMatter={project.frontMatter}
                  binder={project.binder}
                  backMatter={project.backMatter}
                  activeNodeId={effectiveActiveId}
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
                />
              ) : shownPanel === 'blocks' ? (
                <BlocksSidebarPanel
                  projectId={project.id}
                  blocks={blocks}
                  entities={entities}
                  blockUsage={blockUsage}
                  activeDocId={activeItem?.node.type === 'doc' ? activeItem.node.id : firstEditableId}
                  dockSide="right"
                  onInsertBlock={handleInsertBlockIntoActive}
                  onNavigateToDoc={(dId) => scrollToAndActivate(dId, true)}
                  onRefresh={refreshAll}
                />
              ) : (
                <EntitiesSidebarPanel
                  projectId={project.id}
                  entities={entities}
                  blocks={blocks}
                  entityUsage={entityUsage}
                  activeDocId={activeItem?.node.type === 'doc' ? activeItem.node.id : firstEditableId}
                  orderedDocIds={orderedDocIds}
                  dockSide="right"
                  onInsertEntity={handleInsertEntityIntoActive}
                  onNavigateToDoc={(dId) => scrollToAndActivate(dId, true)}
                  onRefresh={refreshAll}
                />
              )}
            </aside>
          );
        })()}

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

        {draggingPanel && (
          <>
            {(['left', 'right'] as const).map((edge) => (
              <div
                key={edge}
                className={`dock-snap-zone is-${edge} ${hoverSnapSide === edge ? 'is-over' : ''}`}
                onDragOver={(e) => {
                  if (!isPanelDrag(e.dataTransfer)) return;
                  e.preventDefault();
                  setHoverSnapSide(edge);
                }}
                onDragLeave={() => {
                  if (hoverSnapSide === edge) setHoverSnapSide(null);
                }}
                onDrop={(e) => {
                  const panelKey = (e.dataTransfer.getData('application/x-trithemius-panel') || draggingPanel) as PanelKey | null;
                  setDraggingPanel(null);
                  setHoverSnapSide(null);
                  if (panelKey === 'structure' || panelKey === 'blocks' || panelKey === 'entities') {
                    e.preventDefault();
                    movePanel(panelKey, edge);
                  }
                }}
              >
                <span>
                  Snap{' '}
                  {draggingPanel === 'structure'
                    ? 'Structure'
                    : draggingPanel === 'blocks'
                    ? 'Blocks'
                    : 'Entities'}{' '}
                  {edge}
                </span>
              </div>
            ))}
          </>
        )}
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

      {pendingDocDrop && (
        <div className="drop-choice-bar">
          <div>
            <strong>
              Drop into “{pendingDocDrop.docTitle}”
            </strong>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)', marginLeft: 8 }}>
              {(pendingDocDrop.paths?.length ?? pendingDocDrop.files?.length ?? 0)} item(s)
            </span>
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            <input
              type="checkbox"
              checked={splitOnDrop}
              onChange={(e) => setSplitOnDrop(e.target.checked)}
            />
            Split large docs on headings
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={importingDrop}
              onClick={() => {
                const p = pendingDocDrop;
                setPendingDocDrop(null);
                handleDropImport({
                  files: p.files,
                  paths: p.paths,
                  afterNodeId: p.docId,
                  splitByHeading: splitOnDrop,
                });
              }}
            >
              Insert as new section(s) below
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={importingDrop}
              onClick={() => {
                const p = pendingDocDrop;
                setPendingDocDrop(null);
                handleDropImport({
                  files: p.files,
                  paths: p.paths,
                  appendToDocId: p.docId,
                });
              }}
            >
              Append text into “{pendingDocDrop.docTitle}”
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPendingDocDrop(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {dropError && (
        <div className="import-toast" style={{ borderColor: '#ebc9c9', background: 'var(--danger-soft)', color: 'var(--danger)' }}>
          <div className="import-toast-header">
            <span>Drop import failed: {dropError}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDropError(null)}>
              ×
            </button>
          </div>
        </div>
      )}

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
