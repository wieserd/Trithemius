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
} from 'lucide-react';
import { api, openDedicatedWindow, tipTapToPreviewText } from '../api';
import { BinderNode, DocumentData, ImportReport, SectionRole, TemplateDetail, TipTapNode } from '../types';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { Editor } from '../components/Editor';
import { StaticDocView } from '../components/StaticDocView';
import { StructureSidebar } from '../components/StructureSidebar';
import { ProjectTopBar } from '../components/ProjectTopBar';
import { QuickJumpModal } from '../components/QuickJumpModal';
import { ImportToast } from '../components/ImportToast';
import { PrintPreviewPane } from '../components/PrintPreviewPane';
import { ROLE_OPTIONS, resolveClientRole, roleLabelText } from '../utils/sectionRoles';
import { DropImportPayload, NativeDragDetail, hasExternalFiles } from '../utils/binderTree';

interface FlatItem {
  node: BinderNode;
  depth: number;
  trail: BinderNode[];
}

function flattenBinder(nodes: BinderNode[], depth = 0, trail: BinderNode[] = []): FlatItem[] {
  const out: FlatItem[] = [];
  for (const n of nodes) {
    const nextTrail = [...trail, n];
    out.push({ node: n, depth, trail: nextTrail });
    if (n.children && n.children.length > 0) {
      out.push(...flattenBinder(n.children, depth + 1, nextTrail));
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
  const { project, entities, blocks, loading, error, refreshAll } = useProjectSync(projectId);

  const [docsMap, setDocsMap] = useState<Record<string, DocumentData>>({});
  const [docsLoaded, setDocsLoaded] = useState(false);
  const [activeTemplate, setActiveTemplate] = useState<TemplateDetail | null>(null);
  const [viewMode, setViewMode] = useState<'continuous' | 'single' | 'print'>('continuous');
  const [sidebarOpen, setSidebarOpen] = useState(true);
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

  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);

  const flatItems = useMemo(() => {
    if (!project) return [];
    return flattenBinder(project.binder);
  }, [project]);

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

  // Keyboard shortcuts: Cmd+K (Jump), Cmd+\ (Toggle Structure Sidebar)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setJumpOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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

  const resolveHeaderToken = (raw: string | undefined) =>
    (raw ?? '')
      .replaceAll('{{author}}', project.author || 'Author')
      .replaceAll('{{title}}', project.title)
      .replaceAll('{{chapter}}', trail[0]?.title || project.title)
      .trim();

  return (
    <div className="app-shell write-app-shell">
      <ProjectTopBar
        projectId={project.id}
        active="write"
        subBarLeft={
          <button
            type="button"
            className={`btn btn-ghost btn-sm ${sidebarOpen ? 'active-pill' : ''}`}
            onClick={() => setSidebarOpen((v) => !v)}
            title="Toggle Structure Sidebar (⌘\)"
          >
            <PanelLeft size={14} />
          </button>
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
              {totalWords.toLocaleString()} words ·{' '}
              {saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving…' : 'Editing'}
            </span>
            <div className="segmented-control" title="Switch between All, Focus, and Paperback Print drafting modes">
              <button
                type="button"
                className={`seg-btn ${viewMode === 'continuous' ? 'active' : ''}`}
                onClick={() => setViewMode('continuous')}
              >
                <ScrollText size={12} /> All
              </button>
              <button
                type="button"
                className={`seg-btn ${viewMode === 'single' ? 'active' : ''}`}
                onClick={() => setViewMode('single')}
              >
                <FileText size={12} /> Focus
              </button>
              <button
                type="button"
                className={`seg-btn ${viewMode === 'print' ? 'active' : ''}`}
                onClick={() => setViewMode('print')}
              >
                <BookOpen size={12} /> Print
              </button>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${previewOpen ? 'btn-accent' : ''}`}
              onClick={() => setPreviewOpen((v) => !v)}
              title="Toggle live real XeLaTeX PDF print preview split pane"
            >
              <BookOpen size={13} /> PDF Preview
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setJumpOpen(true)} title="Cmd+K">
              <Search size={13} /> Jump (⌘K)
            </button>
          </>
        }
      />

      <div className="write-layout">
        {sidebarOpen && (
          <StructureSidebar
            binder={project.binder}
            activeNodeId={effectiveActiveId}
            totalWords={totalWords}
            activeTemplate={activeTemplate}
            onSelectNode={(node) => scrollToAndActivate(node.id, node.type === 'doc')}
            onInsertAfter={handleInsertAfter}
            onInsertInside={handleInsertInside}
            onChangeRole={handleChangeRole}
            onReorderBinder={handleReorderBinder}
            onDropFiles={handleDropImport}
          />
        )}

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

              const renderedItems = itemsToRender.map(({ node, depth }, idx) => {
                const isActive = node.id === effectiveActiveId;
                const currentTitle = titleDrafts[node.id] ?? node.title;
                const showDividerAfter = viewMode === 'continuous' && idx < itemsToRender.length - 1;
                const effectiveRole = resolveClientRole(node, depth, activeTemplate);
                const isContinuation = effectiveRole === 'continuation';
                if (effectiveRole === 'chapter') {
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
                          fontFamily={project.settings.fontFamily}
                          autoFocus={autoFocusEditor}
                          onChange={(json) => scheduleDocSave(node.id, json)}
                        />
                      ) : (
                        <StaticDocView
                          doc={docData.doc}
                          entities={entityMap}
                          blocks={new Map(blocks.map((b) => [b.id, b]))}
                          fontFamily={project.settings.fontFamily}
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
                        if (!hasExternalFiles(e.dataTransfer)) return;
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
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="doc-role-bar" onClick={(e) => e.stopPropagation()}>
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
                            <label className="inline-pagebreak-toggle" title="Start on a new page in PDF/EPUB">
                              <input
                                type="checkbox"
                                checked={Boolean(node.pageBreakBefore)}
                                onChange={(e) => handleTogglePageBreak(node, e.target.checked)}
                              />
                              Page break
                            </label>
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
                          fontFamily={project.settings.fontFamily}
                          autoFocus={autoFocusEditor}
                          onChange={(json) => scheduleDocSave(node.id, json)}
                        />
                      ) : (
                        <StaticDocView
                          doc={docData.doc}
                          entities={entityMap}
                          blocks={new Map(blocks.map((b) => [b.id, b]))}
                          fontFamily={project.settings.fontFamily}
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

        {previewOpen && (
          <PrintPreviewPane
            projectId={project.id}
            templateId={project.settings.defaultTemplateId || 'kdp-paperback-6x9'}
            activeNodeId={effectiveActiveId ?? undefined}
            includeToc={project.settings.includeToc ?? true}
            exportDate={project.settings.exportDate}
            refreshTrigger={previewNonce}
            defaultScope="chapter"
            title="Live Print Proof"
            onClose={() => setPreviewOpen(false)}
          />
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
