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

  const [draggingId, setDraggingId] = useState<string | null>(null);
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

  const performTreeDrop = (dragId: string, targetZone: BookZone, targetNodeId: string | null, pos: DropPosition) => {
    if (project && onReorderZones) {
      const nextZones = moveNodeAcrossZones(project, dragId, targetZone, targetNodeId, pos);
      if (nextZones) onReorderZones(nextZones);
      return;
    }
    if (targetZone === 'body' && onReorderBinder) {
      const next = moveNodeInTree(binder, dragId, targetNodeId, pos);
      if (next !== binder) onReorderBinder(next);
    }
  };

  const confirmAndDelete = (node: BinderNode) => {
    if (!onTrashNode) return;
    if (!confirm(`Move "${node.title}" to Trash?`)) return;
    onTrashNode(node);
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
              e.dataTransfer.setData('application/x-trithemius-node', node.id);
              e.dataTransfer.effectAllowed = 'move';
              setDraggingId(node.id);
            }}
            onDragEnd={() => {
              setDraggingId(null);
              setDropTarget(null);
            }}
            onDragOver={(e) => {
              const external = hasExternalFiles(e.dataTransfer);
              if (!draggingId && !external) return;
              const allNodes = zone === 'front' ? frontMatter : zone === 'back' ? backMatter : binder;
              if (draggingId && (draggingId === node.id || isDescendant(allNodes, draggingId, node.id))) {
                return;
              }
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = draggingId ? 'move' : 'copy';
              const pos = computeDropPos(e.currentTarget.getBoundingClientRect(), e.clientY, isFolder);
              setDropTarget({ nodeId: node.id, zone, position: pos });
            }}
            onDragLeave={() => {
              if (dropTarget?.nodeId === node.id) setDropTarget(null);
            }}
            onDrop={(e) => {
              const dragId = e.dataTransfer.getData('application/x-trithemius-node') || draggingId;
              const external = hasExternalFiles(e.dataTransfer);
              if (!dragId && !external) return;
              e.preventDefault();
              e.stopPropagation();
              const pos = computeDropPos(e.currentTarget.getBoundingClientRect(), e.clientY, isFolder);
              setDraggingId(null);
              setDropTarget(null);

              if (dragId) {
                if (pos === 'inside') expandNode(node.id);
                performTreeDrop(dragId, zone, node.id, pos);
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
            className={`sidebar-node ${isActive ? 'active' : ''} ${isFolder ? 'is-folder' : ''} ${
              isContinuation ? 'is-continuation' : ''
            } ${!node.includeInCompile ? 'is-excluded' : ''} ${draggingId === node.id ? 'is-dragging' : ''} ${
              dropPos ? `drop-${dropPos}` : ''
            }`}
            style={{ paddingLeft: 8 + depth * 14 }}
            onClick={() => onSelectNode(node)}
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
          if (!draggingId || !onReorderZones) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          setDropTarget({ nodeId: null, zone, position: 'after' });
        }}
        onDragLeave={() => {
          if (dropTarget?.nodeId === null && dropTarget?.zone === zone) setDropTarget(null);
        }}
        onDrop={(e) => {
          const dragId = e.dataTransfer.getData('application/x-trithemius-node') || draggingId;
          if (!dragId || !onReorderZones) return;
          e.preventDefault();
          e.stopPropagation();
          setDraggingId(null);
          setDropTarget(null);
          setCollapsedZones((prev) => ({ ...prev, [zone]: false }));
          performTreeDrop(dragId, zone, null, 'after');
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
            if (!draggingId && !external) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = draggingId ? 'move' : 'copy';
            setDropTarget({ nodeId: null, zone: 'body', position: 'inside' });
          }}
          onDragLeave={() => {
            if (dropTarget?.nodeId === null) setDropTarget(null);
          }}
          onDrop={(e) => {
            const dragId = e.dataTransfer.getData('application/x-trithemius-node') || draggingId;
            const external = hasExternalFiles(e.dataTransfer);
            if (!dragId && !external) return;
            e.preventDefault();
            setDraggingId(null);
            setDropTarget(null);
            if (dragId) {
              performTreeDrop(dragId, 'body', null, 'after');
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
