/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FileText,
  Folder,
  FolderPlus,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BinderNode,
  BookZone,
  PageStartRule,
  ProjectMeta,
  SectionRole,
  SectionStatus,
  SpecialPageKind,
  TemplateDetail,
} from '../types';
import { ROLE_OPTIONS, resolveClientRole, roleBadgeText, roleLabelText } from '../utils/sectionRoles';
import {
  DropImportPayload,
  NativeDragDetail,
  collectParentIds,
  findAncestorIds,
  hasExternalFiles,
  isDescendant,
  moveNodeInTree,
} from '../utils/binderTree';
import {
  getSpecialKindMeta,
  getZoneBadgeSummary,
  moveNodeAcrossZones,
  moveNodesAcrossZones,
} from '../utils/bookStructure';
import { PageStartPillSelect } from './SpecialPageCards';
import { isAutoSpecialBinderNode } from './ConvertToBlockModal';
import {
  AddSectionPopover,
  InsertNodePayload,
  NodeContextMenu,
  collectPresentSpecialKinds,
} from './SectionActionMenu';
import { useI18n } from '../i18n';

interface StructureSidebarProps {
  projectId?: string;
  project?: ProjectMeta;
  embedded?: boolean;
  frontMatter?: BinderNode[];
  binder: BinderNode[];
  backMatter?: BinderNode[];
  activeNodeId: string | null;
  docStatusMap?: Record<string, SectionStatus>;
  totalWords: number;
  activeTemplate?: TemplateDetail | null;
  onSelectNode: (node: BinderNode) => void;
  onInsertAfter: (afterNodeId: string) => void;
  onInsertInside: (folderId: string | null, type: 'doc' | 'folder') => void;
  onCreateZoneNode?: (zone: BookZone, specialKind: SpecialPageKind, title: string, pageStart: PageStartRule) => void;
  onInsertItem?: (payload: InsertNodePayload) => void;
  onConvertToBlock?: (node: BinderNode) => void;
  onSplitNode?: (node: BinderNode) => void;
  canSplitNode?: (node: BinderNode) => boolean;
  onMergeWithNext?: (node: BinderNode) => void;
  canMergeWithNext?: (node: BinderNode) => boolean;
  onTrashNode?: (node: BinderNode) => void;
  onBatchTrashNodes?: (nodeIds: string[]) => void;
  onApplyFrontPreset?: (presetId: 'classic-literary' | 'compact-novel' | 'nonfiction') => void;
  onChangeRole?: (node: BinderNode, role: SectionRole) => void;
  onChangePageStart?: (node: BinderNode, pageStart: PageStartRule) => void;
  onReorderBinder?: (nextBinder: BinderNode[]) => void;
  onReorderZones?: (nextZones: {
    frontMatter: BinderNode[];
    binder: BinderNode[];
    backMatter: BinderNode[];
  }) => void;
  onDropFiles?: (payload: DropImportPayload) => void;
}

type DropPosition = 'before' | 'after' | 'inside';

function computeDropPos(rect: DOMRect, clientY: number, isFolder: boolean): DropPosition {
  const ratio = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
  if (isFolder) {
    if (ratio < 0.28) return 'before';
    if (ratio > 0.72) return 'after';
    return 'inside';
  }
  return ratio < 0.5 ? 'before' : 'after';
}

export function StructureSidebar({
  projectId,
  project,
  embedded = false,
  frontMatter: frontMatterProp,
  binder,
  backMatter: backMatterProp,
  activeNodeId,
  docStatusMap,
  totalWords,
  activeTemplate,
  onSelectNode,
  onInsertAfter,
  onInsertInside,
  onCreateZoneNode,
  onInsertItem,
  onConvertToBlock,
  onSplitNode,
  canSplitNode,
  onMergeWithNext,
  canMergeWithNext,
  onTrashNode,
  onBatchTrashNodes,
  onApplyFrontPreset,
  onChangeRole,
  onChangePageStart,
  onReorderBinder,
  onReorderZones,
  onDropFiles,
}: StructureSidebarProps) {
  const { t } = useI18n();
  const frontMatter = frontMatterProp ?? project?.frontMatter ?? [];
  const backMatter = backMatterProp ?? project?.backMatter ?? [];
  const storageKey = `trithemius-sidebar-collapsed-${projectId || 'default'}`;
  const zonesStorageKey = `trithemius-sidebar-zones-${projectId || 'default'}`;

  const [draggingIds, setDraggingIds] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    nodeId: string | null;
    zone?: BookZone;
    position: DropPosition;
  } | null>(null);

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

  const existingFrontKinds = useMemo(() => collectPresentSpecialKinds(frontMatter), [frontMatter]);
  const existingBackKinds = useMemo(() => collectPresentSpecialKinds(backMatter), [backMatter]);

  const [collapsedZones, setCollapsedZones] = useState<Record<BookZone, boolean>>(() => {
    try {
      const raw = localStorage.getItem(zonesStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<BookZone, boolean>>;
        return {
          front: Boolean(parsed.front),
          body: Boolean(parsed.body),
          back: Boolean(parsed.back),
        };
      }
    } catch {
      // ignore
    }
    return { front: false, body: false, back: false };
  });

  useEffect(() => {
    try {
      localStorage.setItem(zonesStorageKey, JSON.stringify(collapsedZones));
    } catch {
      // ignore
    }
  }, [zonesStorageKey, collapsedZones]);

  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return new Set(parsed.map(String));
      }
    } catch {
      // ignore invalid storage
    }
    return new Set();
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(Array.from(collapsedIds)));
    } catch {
      // ignore storage quota errors
    }
  }, [storageKey, collapsedIds]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        setCollapsedIds(Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set());
      } else {
        setCollapsedIds(new Set());
      }
    } catch {
      setCollapsedIds(new Set());
    }
  }, [storageKey]);

  // Auto-expand collapsed ancestors only when activeNodeId changes
  useEffect(() => {
    if (!activeNodeId) return;
    const allRoots = [...frontMatter, ...binder, ...backMatter];
    const ancestors = findAncestorIds(allRoots, activeNodeId);
    if (ancestors && ancestors.length > 0) {
      setCollapsedIds((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (const id of ancestors) {
          if (next.delete(id)) changed = true;
        }
        return changed ? next : prev;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeNodeId]);

  const parentIds = useMemo(
    () => [...collectParentIds(frontMatter), ...collectParentIds(binder), ...collectParentIds(backMatter)],
    [frontMatter, binder, backMatter]
  );

  const visibleFlatList = useMemo(() => {
    const out: Array<{ id: string; zone: BookZone; node: BinderNode }> = [];
    const walkVisible = (nodes: BinderNode[], zone: BookZone) => {
      for (const n of nodes) {
        out.push({ id: n.id, zone, node: n });
        if (n.children && n.children.length > 0 && !collapsedIds.has(n.id)) {
          walkVisible(n.children, zone);
        }
      }
    };
    if (!collapsedZones.front) walkVisible(frontMatter, 'front');
    if (!collapsedZones.body) walkVisible(binder, 'body');
    if (!collapsedZones.back) walkVisible(backMatter, 'back');
    return out;
  }, [frontMatter, binder, backMatter, collapsedIds, collapsedZones]);

  useEffect(() => {
    const existingIds = new Set<string>();
    const collect = (nodes: BinderNode[]) => {
      for (const n of nodes) {
        existingIds.add(n.id);
        if (n.children?.length) collect(n.children);
      }
    };
    collect(frontMatter);
    collect(binder);
    collect(backMatter);
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (existingIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [frontMatter, binder, backMatter]);

  useEffect(() => {
    if (selectedIds.size === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedIds(new Set());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedIds.size]);

  const toggleCollapse = useCallback((nodeId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  }, []);

  const expandNode = useCallback((nodeId: string) => {
    setCollapsedIds((prev) => {
      if (!prev.has(nodeId)) return prev;
      const next = new Set(prev);
      next.delete(nodeId);
      return next;
    });
  }, []);

  // Native macOS WKWebView Finder drag-and-drop targeting
  useEffect(() => {
    if (!onDropFiles) return;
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
      const nodeEl = hitEls.find((el) => el instanceof HTMLElement && el.dataset.sidebarNodeId) as
        | HTMLElement
        | undefined;
      const rootEl = hitEls.find((el) => el instanceof HTMLElement && el.dataset.sidebarRootDrop) as
        | HTMLElement
        | undefined;

      if (nodeEl?.dataset.sidebarNodeId) {
        const nodeId = nodeEl.dataset.sidebarNodeId;
        const zone = (nodeEl.dataset.sidebarZone as BookZone | undefined) ?? 'body';
        const isFolder = nodeEl.dataset.sidebarNodeType === 'folder';
        const pos = computeDropPos(nodeEl.getBoundingClientRect(), y, isFolder);

        if (detail.phase === 'over') {
          setDropTarget({ nodeId, zone, position: pos });
        } else if (detail.phase === 'drop') {
          setDropTarget(null);
          if (detail.paths && detail.paths.length > 0) {
            if (pos === 'inside') {
              expandNode(nodeId);
              onDropFiles({ paths: detail.paths, parentFolderId: nodeId });
            } else if (pos === 'before') {
              onDropFiles({ paths: detail.paths, beforeNodeId: nodeId });
            } else {
              onDropFiles({ paths: detail.paths, afterNodeId: nodeId });
            }
          }
        }
        return;
      }

      if (rootEl) {
        if (detail.phase === 'over') {
          setDropTarget({ nodeId: null, zone: 'body', position: 'inside' });
        } else if (detail.phase === 'drop') {
          setDropTarget(null);
          if (detail.paths && detail.paths.length > 0) {
            onDropFiles({ paths: detail.paths });
          }
        }
        return;
      }

      if (detail.phase === 'over') {
        setDropTarget((prev) => (prev ? null : prev));
      } else if (detail.phase === 'drop') {
        setDropTarget(null);
      }
    };

    window.addEventListener('trithemius-native-drag', handler);
    return () => window.removeEventListener('trithemius-native-drag', handler);
  }, [onDropFiles, expandNode]);

  const dispatchInsert = (payload: InsertNodePayload) => {
    setCollapsedZones((prev) => ({ ...prev, [payload.zone]: false }));
    if (onInsertItem) {
      onInsertItem(payload);
      return;
    }
    if (payload.afterNodeId && payload.type === 'doc' && !payload.specialKind) {
      onInsertAfter(payload.afterNodeId);
    } else if (payload.zone !== 'body' && onCreateZoneNode) {
      onCreateZoneNode(
        payload.zone,
        payload.specialKind ?? 'custom',
        payload.title,
        payload.pageStart ?? 'next'
      );
    } else {
      onInsertInside(payload.parentId ?? null, payload.type);
    }
  };

  const openAddMenuNextTo = (
    el: HTMLElement,
    zone: BookZone,
    opts?: { afterNodeId?: string | null; parentId?: string | null }
  ) => {
    const r = el.getBoundingClientRect();
    setCtxMenu(null);
    setAddMenu({
      anchorRect: { x: r.right + 4, y: r.top },
      zone,
      afterNodeId: opts?.afterNodeId ?? null,
      parentId: opts?.parentId ?? null,
    });
  };

  const performTreeDrop = (dragIds: string[], targetZone: BookZone, targetNodeId: string | null, pos: DropPosition) => {
    const cleanIds = dragIds.filter(Boolean);
    if (cleanIds.length === 0) return;
    if (project && onReorderZones) {
      const nextZones =
        cleanIds.length > 1
          ? moveNodesAcrossZones(project, cleanIds, targetZone, targetNodeId, pos)
          : moveNodeAcrossZones(project, cleanIds[0], targetZone, targetNodeId, pos);
      if (nextZones) {
        onReorderZones(nextZones);
        if (cleanIds.length > 1) setSelectedIds(new Set());
      }
      return;
    }
    if (cleanIds.length === 1 && targetZone === 'body' && onReorderBinder) {
      const next = moveNodeInTree(binder, cleanIds[0], targetNodeId, pos);
      if (next !== binder) onReorderBinder(next);
    }
  };

  const confirmAndDeleteSelected = () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    if (onBatchTrashNodes) {
      if (!confirm(`Move ${ids.length} selected items to Trash?`)) return;
      onBatchTrashNodes(ids);
      setSelectedIds(new Set());
      return;
    }
    if (onTrashNode && ids.length === 1) {
      const hit = visibleFlatList.find((item) => item.id === ids[0]);
      if (hit) {
        confirmAndDelete(hit.node);
        setSelectedIds(new Set());
      }
    }
  };

  const confirmAndDelete = (node: BinderNode) => {
    if (selectedIds.size > 1 && selectedIds.has(node.id) && onBatchTrashNodes) {
      confirmAndDeleteSelected();
      return;
    }
    if (!onTrashNode) return;
    if (!confirm(`Move "${node.title}" to Trash?`)) return;
    onTrashNode(node);
  };

  const handleRowClick = (e: React.MouseEvent, node: BinderNode) => {
    if (e.shiftKey) {
      e.preventDefault();
      const anchor = selectionAnchorId ?? activeNodeId ?? node.id;
      const aIdx = visibleFlatList.findIndex((item) => item.id === anchor);
      const bIdx = visibleFlatList.findIndex((item) => item.id === node.id);
      if (aIdx >= 0 && bIdx >= 0) {
        const start = Math.min(aIdx, bIdx);
        const end = Math.max(aIdx, bIdx);
        const range = new Set<string>();
        for (let i = start; i <= end; i += 1) {
          range.add(visibleFlatList[i].id);
        }
        setSelectedIds(range);
      } else {
        setSelectedIds(new Set([node.id]));
        setSelectionAnchorId(node.id);
      }
      return;
    }

    if (e.metaKey || e.ctrlKey) {
      e.preventDefault();
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.size === 0 && activeNodeId && activeNodeId !== node.id) {
          next.add(activeNodeId);
        }
        if (next.has(node.id)) next.delete(node.id);
        else next.add(node.id);
        return next;
      });
      setSelectionAnchorId(node.id);
      return;
    }

    if (selectedIds.size > 0) {
      setSelectedIds(new Set());
    }
    setSelectionAnchorId(node.id);
    onSelectNode(node);
  };

  const readDroppedIds = (dt: DataTransfer): string[] => {
    const multiRaw = dt.getData('application/x-trithemius-nodes');
    if (multiRaw) {
      try {
        const arr = JSON.parse(multiRaw);
        if (Array.isArray(arr) && arr.length > 0) return arr.map(String);
      } catch {
        // ignore invalid payload
      }
    }
    const single = dt.getData('application/x-trithemius-node');
    if (single) return [single];
    return draggingIds;
  };

  const renderNodes = (nodes: BinderNode[], zone: BookZone, depth = 0): React.ReactNode =>
    nodes.map((node) => {
      const isActive = node.id === activeNodeId;
      const isFolder = node.type === 'folder';
      const hasChildren = Boolean(node.children && node.children.length > 0);
      const isCollapsed = hasChildren && collapsedIds.has(node.id);
      const effectiveRole = resolveClientRole(node, depth, activeTemplate);
      const isContinuation = zone === 'body' && effectiveRole === 'continuation';
      const isExplicitRole = Boolean(node.compileRole && node.compileRole !== 'auto');
      const kindMeta = zone !== 'body' ? getSpecialKindMeta(node.specialKind) : undefined;
      const dropPos = dropTarget?.nodeId === node.id ? dropTarget.position : null;
      const canReorder = Boolean(onReorderZones || (zone === 'body' && onReorderBinder));

      return (
        <div key={node.id}>
          <div
            data-sidebar-node-id={node.id}
            data-sidebar-node-type={node.type}
            data-sidebar-zone={zone}
            draggable={canReorder}
            onDragStart={(e) => {
              if (!canReorder) return;
              const dragList =
                selectedIds.has(node.id) && selectedIds.size > 1
                  ? visibleFlatList.map((i) => i.id).filter((id) => selectedIds.has(id))
                  : [node.id];
              e.dataTransfer.setData('application/x-trithemius-node', node.id);
              e.dataTransfer.setData('application/x-trithemius-nodes', JSON.stringify(dragList));
              e.dataTransfer.effectAllowed = 'move';
              setDraggingIds(dragList);
            }}
            onDragEnd={() => {
              setDraggingIds([]);
              setDropTarget(null);
            }}
            onDragOver={(e) => {
              const external = hasExternalFiles(e.dataTransfer);
              if (draggingIds.length === 0 && !external) return;
              const allNodes = zone === 'front' ? frontMatter : zone === 'back' ? backMatter : binder;
              if (
                draggingIds.length > 0 &&
                draggingIds.some((dId) => dId === node.id || isDescendant(allNodes, dId, node.id))
              ) {
                return;
              }
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = draggingIds.length > 0 ? 'move' : 'copy';
              const pos = computeDropPos(e.currentTarget.getBoundingClientRect(), e.clientY, isFolder);
              setDropTarget({ nodeId: node.id, zone, position: pos });
            }}
            onDragLeave={() => {
              if (dropTarget?.nodeId === node.id) setDropTarget(null);
            }}
            onDrop={(e) => {
              const droppedIds = readDroppedIds(e.dataTransfer);
              const external = hasExternalFiles(e.dataTransfer);
              if (droppedIds.length === 0 && !external) return;
              e.preventDefault();
              e.stopPropagation();
              const pos = computeDropPos(e.currentTarget.getBoundingClientRect(), e.clientY, isFolder);
              setDraggingIds([]);
              setDropTarget(null);

              if (droppedIds.length > 0) {
                if (pos === 'inside') expandNode(node.id);
                performTreeDrop(droppedIds, zone, node.id, pos);
                return;
              }

              if (external && onDropFiles) {
                const files = Array.from(e.dataTransfer.files);
                if (files.length === 0) return;
                if (pos === 'inside') {
                  expandNode(node.id);
                  onDropFiles({ files, parentFolderId: node.id });
                } else if (pos === 'before') {
                  onDropFiles({ files, beforeNodeId: node.id });
                } else {
                  onDropFiles({ files, afterNodeId: node.id });
                }
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setAddMenu(null);
              setCtxMenu({
                anchorRect: { x: e.clientX, y: e.clientY },
                node,
                zone,
              });
            }}
            className={`sidebar-node ${isActive ? 'active' : ''} ${
              selectedIds.has(node.id) ? 'is-multi-selected' : ''
            } ${isFolder ? 'is-folder' : ''} ${
              isContinuation ? 'is-continuation' : ''
            } ${!node.includeInCompile ? 'is-excluded' : ''} ${
              draggingIds.includes(node.id) ? 'is-dragging' : ''
            } ${dropPos ? `drop-${dropPos}` : ''}`}
            style={{ paddingLeft: 8 + depth * 14 }}
            onClick={(e) => handleRowClick(e, node)}
          >
            <span className="sidebar-node-main">
              {hasChildren ? (
                <button
                  type="button"
                  className="tree-toggle-btn"
                  aria-label={isCollapsed ? `Expand ${node.title}` : `Collapse ${node.title}`}
                  title={isCollapsed ? 'Expand sub-items' : 'Collapse sub-items'}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCollapse(node.id);
                  }}
                >
                  {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                </button>
              ) : (
                <span className="tree-toggle-spacer" />
              )}
              {isFolder ? <Folder size={13} className="sidebar-icon" /> : <FileText size={13} className="sidebar-icon" />}
              {!isFolder && docStatusMap?.[node.id] && (
                <span
                  className={`section-status-dot status-${docStatusMap[node.id]}`}
                  title={`Status: ${docStatusMap[node.id]}`}
                />
              )}
              <span className="sidebar-node-title" title={node.title}>
                {node.title}
              </span>
              {isCollapsed && (
                <span className="tree-child-count" title={`${node.children!.length} sub-item(s)`}>
                  ({node.children!.length})
                </span>
              )}
            </span>

            <span className="sidebar-node-right" onClick={(e) => e.stopPropagation()}>
              {zone !== 'body' && kindMeta && (
                <span className="sidebar-kind-pill" title={kindMeta.label}>
                  {kindMeta.shortBadge}
                </span>
              )}

              {onChangePageStart && (zone !== 'body' || effectiveRole === 'chapter' || effectiveRole === 'part') && (
                <PageStartPillSelect
                  value={node.pageStart}
                  pageBreakBefore={node.pageBreakBefore}
                  titlePrefix={node.title}
                  onChange={(ps) => onChangePageStart(node, ps)}
                />
              )}

              {zone === 'body' && onChangeRole && (
                <span
                  className={`sidebar-role-badge role-${effectiveRole} ${isExplicitRole ? 'is-explicit' : 'is-auto'}`}
                  title={`Compile role: ${roleLabelText(effectiveRole)}${isExplicitRole ? '' : ' (Auto)'} — click to change`}
                >
                  <span>{roleBadgeText(effectiveRole)}</span>
                  <select
                    aria-label={`Compile role for ${node.title}`}
                    className="sidebar-role-overlay"
                    value={node.compileRole ?? 'auto'}
                    onChange={(e) => onChangeRole(node, e.target.value as SectionRole)}
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </span>
              )}

              <span className="sidebar-node-actions">
                {isFolder && (
                  <button
                    type="button"
                    className="sidebar-action-btn"
                    title="Add item inside folder"
                    onClick={(e) => {
                      expandNode(node.id);
                      openAddMenuNextTo(e.currentTarget, zone, { parentId: node.id });
                    }}
                  >
                    <FolderPlus size={12} />
                  </button>
                )}
                <button
                  type="button"
                  className="sidebar-action-btn"
                  title="Add section or page after this item"
                  onClick={(e) => openAddMenuNextTo(e.currentTarget, zone, { afterNodeId: node.id })}
                >
                  <Plus size={12} />
                </button>
                {onTrashNode && (
                  <button
                    type="button"
                    className="sidebar-action-btn danger"
                    title={`Delete "${node.title}" (Move to Trash)`}
                    onClick={() => confirmAndDelete(node)}
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </span>
            </span>
          </div>
          {hasChildren && !isCollapsed && renderNodes(node.children!, zone, depth + 1)}
        </div>
      );
    });

  const renderZoneHeader = (zone: BookZone, title: string, count: number) => {
    const isCollapsed = collapsedZones[zone];
    const badgeSummary = getZoneBadgeSummary(zone, project, activeTemplate, t);
    const isZoneDropOver = dropTarget?.nodeId === null && dropTarget?.zone === zone;

    return (
      <div
        className={`book-zone-header zone-${zone} ${isZoneDropOver ? 'drop-inside' : ''}`}
        onClick={() => setCollapsedZones((prev) => ({ ...prev, [zone]: !prev[zone] }))}
        onDragOver={(e) => {
          if (draggingIds.length === 0 || !onReorderZones) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          setDropTarget({ nodeId: null, zone, position: 'after' });
        }}
        onDragLeave={() => {
          if (dropTarget?.nodeId === null && dropTarget?.zone === zone) setDropTarget(null);
        }}
        onDrop={(e) => {
          const droppedIds = readDroppedIds(e.dataTransfer);
          if (droppedIds.length === 0 || !onReorderZones) return;
          e.preventDefault();
          e.stopPropagation();
          setDraggingIds([]);
          setDropTarget(null);
          setCollapsedZones((prev) => ({ ...prev, [zone]: false }));
          performTreeDrop(droppedIds, zone, null, 'after');
        }}
      >
        <div className="book-zone-title-row">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
            <span className="book-zone-name">{title}</span>
            <span className="book-zone-count">{count}</span>
          </span>

          <div
            style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="sidebar-action-btn"
              title={`Add to ${title}`}
              onClick={(e) => openAddMenuNextTo(e.currentTarget, zone)}
            >
              <Plus size={12} />
            </button>
          </div>
        </div>
        <div className="book-zone-sub" title={badgeSummary}>
          {badgeSummary}
        </div>
      </div>
    );
  };

  const content = (
    <>
      <div className="sidebar-header">
        <div>
          <div className="sidebar-heading">{t('book.structureTitle')}</div>
          <div className="sidebar-sub">{totalWords.toLocaleString()} {t('book.wordsTotal')}</div>
        </div>
        <div style={{ display: 'flex', gap: 2 }}>
          {parentIds.length > 0 && (
            <>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                title="Collapse all chapters / nested items"
                onClick={() => setCollapsedIds(new Set(parentIds))}
              >
                <ChevronsDownUp size={13} />
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                title="Expand all chapters / nested items"
                onClick={() => setCollapsedIds(new Set())}
              >
                <ChevronsUpDown size={13} />
              </button>
            </>
          )}
        </div>
      </div>

      {selectedIds.size > 1 && (
        <div className="sidebar-multiselect-bar">
          <span>
            <strong>{selectedIds.size}</strong> selected · drag to move
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {(onBatchTrashNodes || onTrashNode) && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                title={`Move ${selectedIds.size} selected items to Trash`}
                onClick={confirmAndDeleteSelected}
              >
                <Trash2 size={12} /> Trash
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              title="Clear selection (Esc)"
              onClick={() => setSelectedIds(new Set())}
            >
              <X size={12} />
            </button>
          </div>
        </div>
      )}

      <div className="sidebar-tree" data-sidebar-root-drop="true">
        {renderZoneHeader('front', t('book.frontMatter'), frontMatter.length)}
        {!collapsedZones.front && (
          <div className="book-zone-body">
            {frontMatter.length === 0 ? (
              <div className="book-zone-empty">
                <div>{t('book.frontEmpty')}</div>
                {onApplyFrontPreset && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ marginTop: 6, width: '100%', justifyContent: 'center' }}
                    onClick={() => onApplyFrontPreset('classic-literary')}
                  >
                    <BookOpen size={12} /> {t('book.addClassicFront')}
                  </button>
                )}
              </div>
            ) : (
              renderNodes(frontMatter, 'front')
            )}
          </div>
        )}

        {renderZoneHeader('body', t('book.manuscript'), binder.length)}
        {!collapsedZones.body && (
          <div className="book-zone-body">
            {binder.length === 0 ? (
              <div className="book-zone-empty">{t('book.bodyEmpty')}</div>
            ) : (
              renderNodes(binder, 'body')
            )}
          </div>
        )}

        {renderZoneHeader('back', t('book.backMatter'), backMatter.length)}
        {!collapsedZones.back && (
          <div className="book-zone-body">
            {backMatter.length === 0 ? (
              <div className="book-zone-empty">{t('book.backEmpty')}</div>
            ) : (
              renderNodes(backMatter, 'back')
            )}
          </div>
        )}

        <div
          data-sidebar-root-drop="true"
          className={`sidebar-root-drop ${dropTarget?.nodeId === null && dropTarget?.zone === 'body' ? 'is-over' : ''}`}
          onDragOver={(e) => {
            const external = hasExternalFiles(e.dataTransfer);
            if (draggingIds.length === 0 && !external) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = draggingIds.length > 0 ? 'move' : 'copy';
            setDropTarget({ nodeId: null, zone: 'body', position: 'inside' });
          }}
          onDragLeave={() => {
            if (dropTarget?.nodeId === null) setDropTarget(null);
          }}
          onDrop={(e) => {
            const droppedIds = readDroppedIds(e.dataTransfer);
            const external = hasExternalFiles(e.dataTransfer);
            if (droppedIds.length === 0 && !external) return;
            e.preventDefault();
            setDraggingIds([]);
            setDropTarget(null);
            if (droppedIds.length > 0) {
              performTreeDrop(droppedIds, 'body', null, 'after');
              return;
            }
            if (external && onDropFiles) {
              const files = Array.from(e.dataTransfer.files);
              if (files.length > 0) onDropFiles({ files });
            }
          }}
        >
          <Upload size={12} /> {t('book.dropFilesBody')}
        </div>
      </div>

      {addMenu && (
        <AddSectionPopover
          anchorRect={addMenu.anchorRect}
          zone={addMenu.zone}
          existingFrontKinds={existingFrontKinds}
          existingBackKinds={existingBackKinds}
          afterNodeId={addMenu.afterNodeId}
          parentId={addMenu.parentId}
          onInsert={dispatchInsert}
          onApplyClassicFront={
            onApplyFrontPreset ? () => onApplyFrontPreset('classic-literary') : undefined
          }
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
          onConvertToBlock={
            onConvertToBlock && !isAutoSpecialBinderNode(ctxMenu.node)
              ? () => onConvertToBlock(ctxMenu.node)
              : undefined
          }
          onSplitAtCursor={
            onSplitNode &&
            ctxMenu.node.type === 'doc' &&
            !isAutoSpecialBinderNode(ctxMenu.node) &&
            (!canSplitNode || canSplitNode(ctxMenu.node))
              ? () => onSplitNode(ctxMenu.node)
              : undefined
          }
          onMergeWithNext={
            onMergeWithNext &&
            ctxMenu.node.type === 'doc' &&
            !isAutoSpecialBinderNode(ctxMenu.node) &&
            (!canMergeWithNext || canMergeWithNext(ctxMenu.node))
              ? () => onMergeWithNext(ctxMenu.node)
              : undefined
          }
          onMoveToZone={
            project && onReorderZones
              ? (targetZone) => {
                  const nextZones = moveNodeAcrossZones(project, ctxMenu.node.id, targetZone, null, 'after');
                  if (nextZones) onReorderZones(nextZones);
                }
              : undefined
          }
          onDelete={onTrashNode ? () => confirmAndDelete(ctxMenu.node) : undefined}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </>
  );

  return embedded ? (
    <div className="sidebar-panel-inner">{content}</div>
  ) : (
    <aside className="structure-sidebar">{content}</aside>
  );
}
