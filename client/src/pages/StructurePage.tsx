import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Folder,
  FileText,
  ChevronRight,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  RotateCcw,
  ExternalLink,
  Columns3,
  ListTree,
  Blocks,
  Sparkles,
} from 'lucide-react';
import { api, openDedicatedWindow } from '../api';
import {
  BinderNode,
  BookZone,
  ContinuationSeparator,
  DocumentData,
  ImportReport,
  PageStartRule,
  SectionRole,
  SpecialPageKind,
  TemplateDetail,
} from '../types';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { useI18n } from '../i18n';
import { ProjectTopBar } from '../components/ProjectTopBar';
import { ImportToast } from '../components/ImportToast';
import { PageStartPillSelect } from '../components/SpecialPageCards';
import {
  AddSectionPopover,
  InsertNodePayload,
  NodeContextMenu,
  collectPresentSpecialKinds,
} from '../components/SectionActionMenu';
import {
  ROLE_OPTIONS,
  SEPARATOR_OPTIONS,
  resolveClientRole,
  roleBadgeText,
  roleLabelText,
} from '../utils/sectionRoles';
import {
  ALL_SPECIAL_PAGE_KINDS,
  BACK_PAGE_KINDS,
  FRONT_MATTER_PRESETS,
  FRONT_PAGE_KINDS,
  PAGE_START_OPTIONS,
  findNodeZone,
  getProjectZoneNodes,
  getSpecialKindMeta,
  getZoneBadgeSummary,
  moveNodeAcrossZones,
} from '../utils/bookStructure';
import {
  DropImportPayload,
  NativeDragDetail,
  collectParentIds,
  hasExternalFiles,
  isDescendant,
  moveNodeInTree,
} from '../utils/binderTree';

function findNodeById(nodes: BinderNode[], id: string): BinderNode | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    if (n.children) {
      const f = findNodeById(n.children, id);
      if (f) return f;
    }
  }
  return null;
}

function findNodeDepth(nodes: BinderNode[], id: string, depth = 0): number {
  for (const n of nodes) {
    if (n.id === id) return depth;
    if (n.children) {
      const found = findNodeDepth(n.children, id, depth + 1);
      if (found >= 0) return found;
    }
  }
  return -1;
}

function moveSibling(nodes: BinderNode[], targetId: string, delta: -1 | 1): BinderNode[] {
  const idx = nodes.findIndex((n) => n.id === targetId);
  if (idx >= 0) {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= nodes.length) return nodes;
    const copy = [...nodes];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    return copy;
  }
  return nodes.map((n) => (n.children ? { ...n, children: moveSibling(n.children, targetId, delta) } : n));
}

export function StructurePage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { project, loading, error } = useProjectSync(projectId);
  const { t } = useI18n();

  const [viewMode, setViewMode] = useState<'columns' | 'outline' | 'trash'>('outline');
  const [activeZone, setActiveZone] = useState<BookZone>('body');
  const [columnPath, setColumnPath] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [docMeta, setDocMeta] = useState<DocumentData | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newSpecialKind, setNewSpecialKind] = useState<SpecialPageKind>('custom');
  const [synopsisDraft, setSynopsisDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [activeTemplate, setActiveTemplate] = useState<TemplateDetail | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    nodeId: string | null;
    targetZone?: BookZone;
    colParentId?: string | null;
    position: 'before' | 'after' | 'inside';
  } | null>(null);
  const [collapsedOutlineIds, setCollapsedOutlineIds] = useState<Set<string>>(new Set());
  const [importReport, setImportReport] = useState<ImportReport | null>(null);
  const [addMenu, setAddMenu] = useState<{
    anchorRect: { x: number; y: number };
    zone: BookZone;
    afterNodeId?: string | null;
    parentId?: string | null;
  } | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{
    anchorRect: { x: number; y: number };
    node: BinderNode;
    zone: BookZone;
  } | null>(null);

  const selectedZone: BookZone = (project && selectedId && findNodeZone(project, selectedId)) || activeZone;
  const selectedZoneList = project ? getProjectZoneNodes(project, selectedZone) : [];
  const selectedNode = project && selectedId ? findNodeById(selectedZoneList, selectedId) : null;
  const selectedDepth = project && selectedId ? Math.max(0, findNodeDepth(selectedZoneList, selectedId)) : 0;

  useEffect(() => {
    if (!projectId || !project) return;
    const tplId = project.settings.defaultTemplateId || 'kdp-paperback-6x9';
    api.getTemplate(tplId, projectId).then((res) => setActiveTemplate(res.template)).catch(() => {});
  }, [projectId, project?.settings.defaultTemplateId, project?.updatedAt]);

  const handleDropImport = useCallback(
    async (payload: DropImportPayload) => {
      if (!projectId) return;
      let res;
      if (payload.paths && payload.paths.length > 0) {
        res = await api.importPaths({
          paths: payload.paths,
          targetProjectId: projectId,
          parentFolderId: payload.parentFolderId,
          afterNodeId: payload.afterNodeId,
          beforeNodeId: payload.beforeNodeId,
        });
      } else if (payload.files && payload.files.length > 0) {
        res = await api.importFiles(payload.files, {
          targetProjectId: projectId,
          parentFolderId: payload.parentFolderId,
          afterNodeId: payload.afterNodeId,
          beforeNodeId: payload.beforeNodeId,
        });
      } else {
        return;
      }
      setImportReport(res.report);
      broadcastLocalSync(projectId, 'project');
    },
    [projectId]
  );

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeDragDetail>).detail;
      if (!detail) return;
      if (detail.phase === 'leave') {
        setDropTarget(null);
        return;
      }
      const x = detail.x ?? 0;
      const y = detail.y ?? 0;
      const hitEls = document.elementsFromPoint(x, y);
      const nodeEl = hitEls.find((el) => el instanceof HTMLElement && el.dataset.structNodeId) as
        | HTMLElement
        | undefined;
      const colEl = hitEls.find((el) => el instanceof HTMLElement && el.dataset.millerColParent !== undefined) as
        | HTMLElement
        | undefined;

      if (nodeEl?.dataset.structNodeId) {
        const nodeId = nodeEl.dataset.structNodeId;
        const isFolder = nodeEl.dataset.structNodeType === 'folder';
        const rect = nodeEl.getBoundingClientRect();
        const ratio = rect.height > 0 ? (y - rect.top) / rect.height : 0.5;
        const pos: 'before' | 'after' | 'inside' = isFolder
          ? ratio < 0.28
            ? 'before'
            : ratio > 0.72
            ? 'after'
            : 'inside'
          : ratio < 0.5
          ? 'before'
          : 'after';

        if (detail.phase === 'over') {
          setDropTarget({ nodeId, position: pos });
        } else if (detail.phase === 'drop') {
          setDropTarget(null);
          if (detail.paths?.length) {
            handleDropImport(
              pos === 'inside'
                ? { paths: detail.paths, parentFolderId: nodeId }
                : pos === 'before'
                ? { paths: detail.paths, beforeNodeId: nodeId }
                : { paths: detail.paths, afterNodeId: nodeId }
            );
          }
        }
        return;
      }

      if (colEl) {
        const parentVal = colEl.dataset.millerColParent;
        const parentFolderId = parentVal === 'root' || !parentVal ? undefined : parentVal;
        if (detail.phase === 'over') {
          setDropTarget({ nodeId: null, colParentId: parentFolderId ?? 'root', position: 'inside' });
        } else if (detail.phase === 'drop') {
          setDropTarget(null);
          if (detail.paths?.length) {
            handleDropImport({ paths: detail.paths, parentFolderId });
          }
        }
        return;
      }

      if (detail.phase === 'over') setDropTarget(null);
      else if (detail.phase === 'drop') setDropTarget(null);
    };

    window.addEventListener('trithemius-native-drag', handler);
    return () => window.removeEventListener('trithemius-native-drag', handler);
  }, [handleDropImport]);

  useEffect(() => {
    if (!projectId || !selectedId) {
      setDocMeta(null);
      return;
    }
    api.getDoc(projectId, selectedId).then((res) => {
      setDocMeta(res.doc);
      setSynopsisDraft(res.doc.synopsis);
      setNotesDraft(res.doc.notes);
    });
  }, [projectId, selectedId]);

  if (loading) return <div style={{ padding: 40, color: 'var(--ink-muted)' }}>Loading structure…</div>;
  if (error || !project) return <div style={{ padding: 40, color: 'var(--danger)' }}>{error || 'Project not found'}</div>;

  const zoneRootNodes = getProjectZoneNodes(project, activeZone);
  const zoneRootLabel =
    activeZone === 'front'
      ? t('book.frontMatter')
      : activeZone === 'back'
      ? t('book.backMatter')
      : t('book.manuscript');

  // Build Miller columns from columnPath within the active Zone
  const columns: Array<{ title: string; parentId: string | null; items: BinderNode[] }> = [
    { title: zoneRootLabel, parentId: null, items: zoneRootNodes },
  ];
  let currentList = zoneRootNodes;
  for (let i = 0; i < columnPath.length; i++) {
    const id = columnPath[i];
    const node = currentList.find((n) => n.id === id);
    if (!node) break;
    if (node.type === 'folder' || (node.children && node.children.length > 0)) {
      currentList = node.children ?? [];
      columns.push({ title: node.title, parentId: node.id, items: currentList });
    } else {
      break;
    }
  }

  const handleAddNode = async (type: 'folder' | 'doc', parentId: string | null, overrideZone?: BookZone) => {
    const targetZone = overrideZone ?? activeZone;
    const specialMeta = targetZone !== 'body' && type === 'doc' ? getSpecialKindMeta(newSpecialKind) : undefined;
    const title = newTitle.trim() || specialMeta?.defaultTitle || (type === 'folder' ? 'New Chapter' : 'New Section');
    const res = await api.createNode(project.id, {
      title,
      type,
      zone: parentId ? undefined : targetZone,
      parentId,
      ...(targetZone !== 'body' && type === 'doc'
        ? {
            compileRole: 'frontmatter',
            specialKind: newSpecialKind,
            pageStart: specialMeta?.defaultPageStart ?? 'next',
          }
        : {}),
    });
    setNewTitle('');
    setSelectedId(res.node.id);
    broadcastLocalSync(project.id, 'project');
  };

  const handleApplyFrontPreset = async (presetId: 'classic-literary' | 'compact-novel' | 'nonfiction') => {
    const updated = await api.applyFrontMatterPreset(project.id, presetId, true);
    setActiveZone('front');
    setColumnPath([]);
    if (updated.project.frontMatter?.[0]) {
      setSelectedId(updated.project.frontMatter[0].id);
    }
    broadcastLocalSync(project.id, 'project');
  };

  const handleMove = async (nodeId: string, delta: -1 | 1) => {
    const zone = findNodeZone(project, nodeId) ?? 'body';
    const updated = moveSibling(getProjectZoneNodes(project, zone), nodeId, delta);
    await api.replaceBookZones(
      project.id,
      zone === 'front'
        ? { frontMatter: updated }
        : zone === 'back'
        ? { backMatter: updated }
        : { binder: updated }
    );
    broadcastLocalSync(project.id, 'project');
  };

  const handleMoveNodeToZone = async (nodeId: string, targetZone: BookZone) => {
    const nextZones = moveNodeAcrossZones(project, nodeId, targetZone, null, 'after');
    if (!nextZones) return;
    await api.replaceBookZones(project.id, nextZones);
    setActiveZone(targetZone);
    broadcastLocalSync(project.id, 'project');
  };

  const handleInsertItem = async (payload: InsertNodePayload) => {
    const res = await api.createNode(project.id, {
      title: payload.title,
      type: payload.type,
      zone: payload.zone,
      parentId: payload.parentId ?? null,
      afterNodeId: payload.afterNodeId ?? null,
      compileRole: payload.compileRole,
      specialKind: payload.specialKind,
      pageStart: payload.pageStart,
    });
    setActiveZone(payload.zone);
    setSelectedId(res.node.id);
    broadcastLocalSync(project.id, 'project');
  };

  const handleTrashTreeNode = async (node: BinderNode) => {
    if (!confirm(`Move "${node.title}" to Trash?`)) return;
    await api.trashNode(project.id, node.id);
    if (selectedId === node.id) setSelectedId(null);
    broadcastLocalSync(project.id, 'project');
  };

  const handleSaveDetailMeta = async () => {
    if (!selectedId || !docMeta) return;
    await api.saveDoc(project.id, selectedId, { synopsis: synopsisDraft, notes: notesDraft });
    broadcastLocalSync(project.id, 'doc');
  };

  const getItemDropPos = (el: HTMLElement, clientY: number, isFolder: boolean): 'before' | 'after' | 'inside' => {
    const rect = el.getBoundingClientRect();
    const ratio = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
    if (isFolder) {
      if (ratio < 0.28) return 'before';
      if (ratio > 0.72) return 'after';
      return 'inside';
    }
    return ratio < 0.5 ? 'before' : 'after';
  };

  const handleItemDragStart = (e: React.DragEvent, nodeId: string) => {
    e.dataTransfer.setData('application/x-trithemius-node', nodeId);
    e.dataTransfer.effectAllowed = 'move';
    setDraggingId(nodeId);
  };

  const handleItemDragOver = (e: React.DragEvent<HTMLElement>, item: BinderNode, targetZone: BookZone) => {
    const external = hasExternalFiles(e.dataTransfer);
    if (!draggingId && !external) return;
    const zoneList = getProjectZoneNodes(project, targetZone);
    if (draggingId && (draggingId === item.id || isDescendant(zoneList, draggingId, item.id))) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = draggingId ? 'move' : 'copy';
    const pos = getItemDropPos(e.currentTarget, e.clientY, item.type === 'folder');
    setDropTarget({ nodeId: item.id, targetZone, position: pos });
  };

  const handleItemDrop = async (e: React.DragEvent<HTMLElement>, item: BinderNode, targetZone: BookZone) => {
    const dragId = e.dataTransfer.getData('application/x-trithemius-node') || draggingId;
    const external = hasExternalFiles(e.dataTransfer);
    if (!dragId && !external) return;
    e.preventDefault();
    e.stopPropagation();
    const pos = getItemDropPos(e.currentTarget, e.clientY, item.type === 'folder');
    setDraggingId(null);
    setDropTarget(null);

    if (dragId) {
      const nextZones = moveNodeAcrossZones(project, dragId, targetZone, item.id, pos);
      if (nextZones) {
        await api.replaceBookZones(project.id, nextZones);
        broadcastLocalSync(project.id, 'project');
      }
      return;
    }

    if (external) {
      const files = Array.from(e.dataTransfer.files);
      if (files.length === 0) return;
      await handleDropImport(
        pos === 'inside'
          ? { files, parentFolderId: item.id }
          : pos === 'before'
          ? { files, beforeNodeId: item.id }
          : { files, afterNodeId: item.id }
      );
    }
  };

  const renderOutline = (nodes: BinderNode[], zone: BookZone, depth = 0): React.ReactNode =>
    nodes.map((n) => {
      const dropCls = dropTarget?.nodeId === n.id ? `drop-${dropTarget.position}` : '';
      const hasChildren = Boolean(n.children && n.children.length > 0);
      const isCollapsed = hasChildren && collapsedOutlineIds.has(n.id);
      const kindMeta = zone !== 'body' ? getSpecialKindMeta(n.specialKind) : undefined;
      return (
        <div key={n.id}>
          <div
            data-struct-node-id={n.id}
            data-struct-node-type={n.type}
            draggable
            onDragStart={(e) => handleItemDragStart(e, n.id)}
            onDragEnd={() => {
              setDraggingId(null);
              setDropTarget(null);
            }}
            onDragOver={(e) => handleItemDragOver(e, n, zone)}
            onDragLeave={() => {
              if (dropTarget?.nodeId === n.id) setDropTarget(null);
            }}
            onDrop={(e) => handleItemDrop(e, n, zone)}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setAddMenu(null);
              setCtxMenu({
                anchorRect: { x: e.clientX, y: e.clientY },
                node: n,
                zone,
              });
            }}
            className={`miller-item ${selectedId === n.id ? 'selected' : ''} ${dropCls}`}
            style={{ paddingLeft: 12 + depth * 22 }}
            onClick={() => {
              setActiveZone(zone);
              setSelectedId(n.id);
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {hasChildren ? (
                <button
                  type="button"
                  className="tree-toggle-btn"
                  aria-label={isCollapsed ? `Expand ${n.title}` : `Collapse ${n.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setCollapsedOutlineIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(n.id)) next.delete(n.id);
                      else next.add(n.id);
                      return next;
                    });
                  }}
                >
                  {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                </button>
              ) : (
                <span className="tree-toggle-spacer" />
              )}
              {n.type === 'folder' ? <Folder size={14} /> : <FileText size={14} />}
              <span>{n.title}</span>
              {isCollapsed && (
                <span className="tree-child-count">({n.children!.length})</span>
              )}
              {zone !== 'body' && kindMeta ? (
                <span className="badge badge-primary" title={kindMeta.hint || kindMeta.label}>
                  {kindMeta.label}
                </span>
              ) : (
                <span className="badge" title={roleLabelText(resolveClientRole(n, depth, activeTemplate))}>
                  {roleBadgeText(resolveClientRole(n, depth, activeTemplate))}
                </span>
              )}
              <PageStartPillSelect
                value={n.pageStart}
                pageBreakBefore={n.pageBreakBefore}
                titlePrefix={n.title}
                onChange={async (ps) => {
                  await api.updateNode(project.id, n.id, {
                    pageStart: ps,
                    pageBreakBefore: ps === 'next',
                  });
                  broadcastLocalSync(project.id, 'project');
                }}
              />
              {!n.includeInCompile && <span className="badge">Excluded</span>}
            </span>
            <span style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                title="Add section or page after this item"
                onClick={(e) => {
                  e.stopPropagation();
                  const r = e.currentTarget.getBoundingClientRect();
                  setCtxMenu(null);
                  setAddMenu({ anchorRect: { x: r.right + 4, y: r.top }, zone, afterNodeId: n.id });
                }}
              >
                <Plus size={12} />
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={(e) => { e.stopPropagation(); handleMove(n.id, -1); }}>
                <ArrowUp size={12} />
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={(e) => { e.stopPropagation(); handleMove(n.id, 1); }}>
                <ArrowDown size={12} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={(e) => {
                  e.stopPropagation();
                  openDedicatedWindow(`/project/${project.id}/write/${n.id}`, `trithemius-write-${project.id}`);
                }}
              >
                Write
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                title={`Delete "${n.title}" (Move to Trash)`}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleTrashTreeNode(n);
                }}
              >
                <Trash2 size={12} />
              </button>
            </span>
          </div>
          {hasChildren && !isCollapsed && renderOutline(n.children!, zone, depth + 1)}
        </div>
      );
    });

  return (
    <div className="app-shell">
      <ProjectTopBar
        projectId={project.id}
        active="structure"
        breadcrumb={
          <>
            <span>{project.title}</span>
            <ChevronRight size={13} />
            <strong>Structure & Organizer</strong>
          </>
        }
      />

      <main style={{ padding: 20, maxWidth: 1320, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'outline' ? 'btn-primary' : ''}`}
              onClick={() => setViewMode('outline')}
            >
              <ListTree size={13} /> {t('book.bookOverview')}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'columns' ? 'btn-primary' : ''}`}
              onClick={() => setViewMode('columns')}
            >
              <Columns3 size={13} /> {t('book.millerColumns')}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'trash' ? 'btn-primary' : ''}`}
              onClick={() => setViewMode('trash')}
            >
              <Trash2 size={13} /> {t('book.trash')} ({project.trash.length})
            </button>
            {viewMode === 'outline' && (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    setCollapsedOutlineIds(
                      new Set([
                        ...collectParentIds(project.frontMatter ?? []),
                        ...collectParentIds(project.binder),
                        ...collectParentIds(project.backMatter ?? []),
                      ])
                    )
                  }
                >
                  <ChevronsDownUp size={13} /> Collapse All
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setCollapsedOutlineIds(new Set())}
                >
                  <ChevronsUpDown size={13} /> Expand All
                </button>
              </>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="select"
              style={{ width: 'auto' }}
              value={activeZone}
              onChange={(e) => {
                const z = e.target.value as BookZone;
                setActiveZone(z);
                setColumnPath([]);
                if (z === 'front') setNewSpecialKind('half-title');
                else if (z === 'back') setNewSpecialKind('afterword');
                else setNewSpecialKind('custom');
              }}
              aria-label={t('book.targetZone')}
            >
              <option value="front">{t('book.frontMatter')}</option>
              <option value="body">{t('book.manuscript')}</option>
              <option value="back">{t('book.backMatter')}</option>
            </select>
            {activeZone !== 'body' && (
              <select
                className="select"
                style={{ width: 'auto', maxWidth: 210 }}
                value={newSpecialKind}
                onChange={(e) => setNewSpecialKind(e.target.value as SpecialPageKind)}
                aria-label={t('book.pageType')}
              >
                {(activeZone === 'front' ? FRONT_PAGE_KINDS : BACK_PAGE_KINDS).map((k) => (
                  <option key={k.kind} value={k.kind}>
                    {k.label}
                  </option>
                ))}
              </select>
            )}
            <input
              className="input"
              style={{ width: 195 }}
              placeholder={activeZone === 'body' ? 'New chapter or section title…' : 'Page title (optional)…'}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
            {activeZone === 'body' && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => handleAddNode('folder', columns[columns.length - 1]?.parentId ?? null, 'body')}
              >
                <Plus size={13} /> Add Folder
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() =>
                handleAddNode(
                  'doc',
                  activeZone === 'body' ? columns[columns.length - 1]?.parentId ?? null : null,
                  activeZone
                )
              }
            >
              <Plus size={13} /> {activeZone === 'body' ? t('book.addSection') : t('book.addPage')}
            </button>
          </div>
        </div>

        {(() => {
          const renderInspector = () => (
            <div className="miller-detail">
              {selectedNode ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                        {selectedZone === 'front' ? t('book.frontMatter') : selectedZone === 'back' ? t('book.backMatter') : t('book.manuscript')}
                      </div>
                      <h3 style={{ margin: 0, fontSize: 17 }}>{selectedNode.title}</h3>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        openDedicatedWindow(
                          `/project/${project.id}/write/${selectedNode.id}`,
                          `trithemius-write-${project.id}`
                        )
                      }
                    >
                      <ExternalLink size={13} /> {t('book.openInWriter')}
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-sm" onClick={() => handleMove(selectedNode.id, -1)}>
                      <ArrowUp size={13} /> Move Up
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => handleMove(selectedNode.id, 1)}>
                      <ArrowDown size={13} /> Move Down
                    </button>
                    <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={selectedNode.includeInCompile}
                        onChange={async (e) => {
                          await api.updateNode(project.id, selectedNode.id, {
                            includeInCompile: e.target.checked,
                          });
                          broadcastLocalSync(project.id, 'project');
                        }}
                      />
                      Include in Export / PDF
                    </label>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={async () => {
                        if (!confirm(`Are you sure you want to move "${selectedNode.title}" to Trash?`)) return;
                        await api.trashNode(project.id, selectedNode.id);
                        setSelectedId(null);
                        broadcastLocalSync(project.id, 'project');
                      }}
                    >
                      <Trash2 size={13} /> Move to Trash
                    </button>
                    {selectedNode.type === 'doc' && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Move into Reusable Content Blocks and insert as a block reference in the previous document"
                        onClick={async () => {
                          if (!confirm(`Convert "${selectedNode.title}" into a Reusable Content Block?`)) return;
                          await api.convertNodeToBlock(project.id, selectedNode.id, { replaceInPreviousDoc: true });
                          setSelectedId(null);
                          broadcastLocalSync(project.id, 'blocks');
                          broadcastLocalSync(project.id, 'project');
                        }}
                      >
                        <Blocks size={13} /> Convert to Content Block
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, padding: '10px 12px', borderRadius: 8, background: 'var(--bg)', border: '1px solid var(--border)' }}>
                    {selectedZone !== 'body' ? (
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 4 }}>
                          {t('book.pageType')}
                        </label>
                        <select
                          className="select"
                          value={selectedNode.specialKind ?? (selectedZone === 'front' ? 'custom' : 'afterword')}
                          onChange={async (e) => {
                            await api.updateNode(project.id, selectedNode.id, {
                              specialKind: e.target.value as SpecialPageKind,
                            });
                            broadcastLocalSync(project.id, 'project');
                          }}
                        >
                          {ALL_SPECIAL_PAGE_KINDS.map((opt) => (
                            <option key={opt.kind} value={opt.kind}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 4 }}>
                          Compile Role ({roleLabelText(resolveClientRole(selectedNode, selectedDepth, activeTemplate))})
                        </label>
                        <select
                          className="select"
                          value={selectedNode.compileRole ?? 'auto'}
                          onChange={async (e) => {
                            await api.updateNode(project.id, selectedNode.id, {
                              compileRole: e.target.value as SectionRole,
                            });
                            broadcastLocalSync(project.id, 'project');
                          }}
                        >
                          {ROLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 4 }}>
                        {t('write.pageStart')} (Recto / Verso)
                      </label>
                      <select
                        className="select"
                        value={
                          selectedNode.pageStart && selectedNode.pageStart !== 'auto'
                            ? selectedNode.pageStart
                            : selectedNode.pageBreakBefore
                            ? 'next'
                            : 'auto'
                        }
                        onChange={async (e) => {
                          const ps = e.target.value as PageStartRule;
                          await api.updateNode(project.id, selectedNode.id, {
                            pageStart: ps,
                            pageBreakBefore: ps === 'next',
                          });
                          broadcastLocalSync(project.id, 'project');
                        }}
                      >
                        {PAGE_START_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {t(opt.labelKey)}
                          </option>
                        ))}
                      </select>
                    </div>

                    {selectedZone === 'body' &&
                      resolveClientRole(selectedNode, selectedDepth, activeTemplate) === 'continuation' && (
                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 4 }}>
                            Separator Before Part
                          </label>
                          <select
                            className="select"
                            value={selectedNode.separatorBefore ?? 'auto'}
                            onChange={async (e) => {
                              await api.updateNode(project.id, selectedNode.id, {
                                separatorBefore: e.target.value as 'auto' | ContinuationSeparator,
                              });
                              broadcastLocalSync(project.id, 'project');
                            }}
                          >
                            {SEPARATOR_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{t('book.moveTo')}</span>
                    {selectedZone !== 'front' && (
                      <button type="button" className="btn btn-sm" onClick={() => void handleMoveNodeToZone(selectedNode.id, 'front')}>
                        → Front Matter
                      </button>
                    )}
                    {selectedZone !== 'body' && (
                      <button type="button" className="btn btn-sm" onClick={() => void handleMoveNodeToZone(selectedNode.id, 'body')}>
                        → Manuscript
                      </button>
                    )}
                    {selectedZone !== 'back' && (
                      <button type="button" className="btn btn-sm" onClick={() => void handleMoveNodeToZone(selectedNode.id, 'back')}>
                        → Back Matter
                      </button>
                    )}
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 4 }}>
                      Synopsis
                    </label>
                    <textarea
                      className="textarea"
                      rows={3}
                      value={synopsisDraft}
                      onChange={(e) => setSynopsisDraft(e.target.value)}
                      onBlur={handleSaveDetailMeta}
                      placeholder="Short summary of this section…"
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 4 }}>
                      Private Notes
                    </label>
                    <textarea
                      className="textarea"
                      rows={4}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      onBlur={handleSaveDetailMeta}
                      placeholder="Notes for yourself (excluded from export)…"
                    />
                  </div>
                </>
              ) : (
                <div style={{ color: 'var(--ink-muted)', fontSize: 14 }}>
                  Select any section from Front Matter, Manuscript, or Back Matter to configure its page type, odd/even page start, synopsis, or book zone.
                </div>
              )}
            </div>
          );

          return (
            <>
              {viewMode === 'columns' && (
                <>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {(
                      [
                        { zone: 'front' as BookZone, label: t('book.frontMatter'), count: (project.frontMatter ?? []).length },
                        { zone: 'body' as BookZone, label: t('book.manuscript'), count: project.binder.length },
                        { zone: 'back' as BookZone, label: t('book.backMatter'), count: (project.backMatter ?? []).length },
                      ] as const
                    ).map((z) => (
                      <button
                        key={z.zone}
                        type="button"
                        className={`btn btn-sm ${activeZone === z.zone ? 'btn-accent' : ''}`}
                        onClick={() => {
                          setActiveZone(z.zone);
                          setColumnPath([]);
                        }}
                      >
                        {z.label} ({z.count})
                      </button>
                    ))}
                  </div>

                  <div className="miller-grid">
                    {columns.map((col, depth) => {
                      const colKey = col.parentId ?? 'root';
                      const isColDropOver = dropTarget?.nodeId === null && dropTarget?.colParentId === colKey;
                      return (
                        <div
                          key={`${activeZone}-${colKey}-${depth}`}
                          data-miller-col-parent={colKey}
                          className={`miller-col ${isColDropOver ? 'drop-inside' : ''}`}
                          onDragOver={(e) => {
                            const external = hasExternalFiles(e.dataTransfer);
                            if (!draggingId && !external) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = draggingId ? 'move' : 'copy';
                            setDropTarget({ nodeId: null, targetZone: activeZone, colParentId: colKey, position: 'inside' });
                          }}
                          onDragLeave={() => {
                            if (dropTarget?.colParentId === colKey) setDropTarget(null);
                          }}
                          onDrop={async (e) => {
                            const dragId = e.dataTransfer.getData('application/x-trithemius-node') || draggingId;
                            const external = hasExternalFiles(e.dataTransfer);
                            if (!dragId && !external) return;
                            e.preventDefault();
                            setDraggingId(null);
                            setDropTarget(null);
                            if (dragId) {
                              const nextZones = moveNodeAcrossZones(
                                project,
                                dragId,
                                activeZone,
                                col.parentId ?? null,
                                col.parentId ? 'inside' : 'after'
                              );
                              if (nextZones) {
                                await api.replaceBookZones(project.id, nextZones);
                                broadcastLocalSync(project.id, 'project');
                              }
                              return;
                            }
                            if (external) {
                              const files = Array.from(e.dataTransfer.files);
                              if (files.length > 0) {
                                await handleDropImport({ files, parentFolderId: col.parentId ?? undefined });
                              }
                            }
                          }}
                        >
                          <div className="miller-col-header">
                            <span>{col.title}</span>
                            <span>{col.items.length}</span>
                          </div>
                          <div style={{ flex: 1, overflowY: 'auto' }}>
                            {col.items.map((item) => {
                              const isSelected = selectedId === item.id || columnPath[depth] === item.id;
                              const dropCls = dropTarget?.nodeId === item.id ? `drop-${dropTarget.position}` : '';
                              return (
                                <div
                                  key={item.id}
                                  data-struct-node-id={item.id}
                                  data-struct-node-type={item.type}
                                  draggable
                                  onDragStart={(e) => handleItemDragStart(e, item.id)}
                                  onDragEnd={() => {
                                    setDraggingId(null);
                                    setDropTarget(null);
                                  }}
                                  onDragOver={(e) => handleItemDragOver(e, item, activeZone)}
                                  onDragLeave={() => {
                                    if (dropTarget?.nodeId === item.id) setDropTarget(null);
                                  }}
                                  onDrop={(e) => handleItemDrop(e, item, activeZone)}
                                  className={`miller-item ${isSelected ? 'selected' : ''} ${dropCls}`}
                                  onClick={() => {
                                    setColumnPath([...columnPath.slice(0, depth), item.id]);
                                    setSelectedId(item.id);
                                  }}
                                >
                                  <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                                    {item.type === 'folder' ? <Folder size={14} /> : <FileText size={14} />}
                                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      {item.title}
                                    </span>
                                  </span>
                                  {(item.type === 'folder' || (item.children && item.children.length > 0)) && (
                                    <ChevronRight size={14} />
                                  )}
                                </div>
                              );
                            })}
                            {col.items.length === 0 && (
                              <div style={{ padding: 16, fontSize: 12.5, color: 'var(--ink-muted)' }}>
                                Empty — drag items or files here
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {renderInspector()}
                  </div>
                </>
              )}

              {viewMode === 'outline' && (
                <div className="structure-outline-layout">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {(
                      [
                        {
                          zone: 'front' as BookZone,
                          title: `1. ${t('book.frontMatter')}`,
                          nodes: project.frontMatter ?? [],
                          emptyHint: t('book.frontEmpty'),
                        },
                        {
                          zone: 'body' as BookZone,
                          title: `2. ${t('book.manuscript')}`,
                          nodes: project.binder,
                          emptyHint: t('book.bodyEmpty'),
                        },
                        {
                          zone: 'back' as BookZone,
                          title: `3. ${t('book.backMatter')}`,
                          nodes: project.backMatter ?? [],
                          emptyHint: t('book.backEmpty'),
                        },
                      ] as const
                    ).map((sec) => {
                      const isZoneDropOver = dropTarget?.nodeId === null && dropTarget?.targetZone === sec.zone;
                      return (
                        <section
                          key={sec.zone}
                          className={`zone-panel-card ${isZoneDropOver ? 'drop-inside' : ''}`}
                          onDragOver={(e) => {
                            if (!draggingId) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            setDropTarget({ nodeId: null, targetZone: sec.zone, position: 'after' });
                          }}
                          onDragLeave={() => {
                            if (dropTarget?.nodeId === null && dropTarget?.targetZone === sec.zone) setDropTarget(null);
                          }}
                          onDrop={async (e) => {
                            const dragId = e.dataTransfer.getData('application/x-trithemius-node') || draggingId;
                            if (!dragId) return;
                            e.preventDefault();
                            setDraggingId(null);
                            setDropTarget(null);
                            const nextZones = moveNodeAcrossZones(project, dragId, sec.zone, null, 'after');
                            if (nextZones) {
                              await api.replaceBookZones(project.id, nextZones);
                              broadcastLocalSync(project.id, 'project');
                            }
                          }}
                        >
                          <div className="zone-panel-header">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong>{sec.title}</strong>
                              <span className="badge">{getZoneBadgeSummary(sec.zone, project, activeTemplate, t)}</span>
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                              <button
                                type="button"
                                className="btn btn-sm"
                                title={`Add to ${sec.title}`}
                                onClick={(e) => {
                                  const r = e.currentTarget.getBoundingClientRect();
                                  setCtxMenu(null);
                                  setAddMenu({ anchorRect: { x: r.left, y: r.bottom + 4 }, zone: sec.zone });
                                }}
                              >
                                <Plus size={12} /> {t('book.addPage')}
                              </button>
                              {sec.zone === 'front' && (
                                FRONT_MATTER_PRESETS.map((p) => (
                                  <button
                                    key={p.id}
                                    type="button"
                                    className="btn btn-sm"
                                    title={p.description}
                                    onClick={() => void handleApplyFrontPreset(p.id)}
                                  >
                                    <Sparkles size={11} /> {p.shortLabel}
                                  </button>
                                ))
                              )}
                            </div>
                          </div>
                          {sec.nodes.length > 0 ? (
                            renderOutline(sec.nodes, sec.zone)
                          ) : (
                            <div style={{ padding: 14, fontSize: 12.5, color: 'var(--ink-muted)' }}>{sec.emptyHint}</div>
                          )}
                        </section>
                      );
                    })}
                  </div>

                  {renderInspector()}
                </div>
              )}

              {viewMode === 'trash' && (
                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  {project.trash.length === 0 ? (
                    <div style={{ padding: 24, color: 'var(--ink-muted)' }}>Trash is empty.</div>
                  ) : (
                    project.trash.map((tItem) => (
                      <div key={tItem.id} className="miller-item">
                        <span>{tItem.title}</span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={async () => {
                            await api.restoreNode(project.id, tItem.id);
                            broadcastLocalSync(project.id, 'project');
                          }}
                        >
                          <RotateCcw size={13} /> Restore
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          );
        })()}
      </main>

      {addMenu && (
        <AddSectionPopover
          anchorRect={addMenu.anchorRect}
          zone={addMenu.zone}
          existingFrontKinds={collectPresentSpecialKinds(project.frontMatter)}
          existingBackKinds={collectPresentSpecialKinds(project.backMatter)}
          afterNodeId={addMenu.afterNodeId}
          parentId={addMenu.parentId}
          onInsert={(payload) => void handleInsertItem(payload)}
          onApplyClassicFront={() => void handleApplyFrontPreset('classic-literary')}
          onClose={() => setAddMenu(null)}
        />
      )}

      {ctxMenu && (
        <NodeContextMenu
          anchorRect={ctxMenu.anchorRect}
          node={ctxMenu.node}
          zone={ctxMenu.zone}
          onAddAfter={() => {
            setAddMenu({
              anchorRect: ctxMenu.anchorRect,
              zone: ctxMenu.zone,
              afterNodeId: ctxMenu.node.id,
            });
          }}
          onMoveToZone={(targetZone) => void handleMoveNodeToZone(ctxMenu.node.id, targetZone)}
          onDelete={() => void handleTrashTreeNode(ctxMenu.node)}
          onClose={() => setCtxMenu(null)}
        />
      )}

      {importReport && (
        <ImportToast
          report={importReport}
          projectId={project.id}
          onDismiss={() => setImportReport(null)}
        />
      )}
    </div>
  );
}
