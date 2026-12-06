import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  Plus,
  Upload,
} from 'lucide-react';
import { BinderNode, SectionRole, TemplateDetail } from '../types';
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

interface StructureSidebarProps {
  projectId?: string;
  embedded?: boolean;
  binder: BinderNode[];
  activeNodeId: string | null;
  totalWords: number;
  activeTemplate?: TemplateDetail | null;
  onSelectNode: (node: BinderNode) => void;
  onInsertAfter: (afterNodeId: string) => void;
  onInsertInside: (folderId: string | null, type: 'doc' | 'folder') => void;
  onChangeRole?: (node: BinderNode, role: SectionRole) => void;
  onReorderBinder?: (nextBinder: BinderNode[]) => void;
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
  embedded = false,
  binder,
  activeNodeId,
  totalWords,
  activeTemplate,
  onSelectNode,
  onInsertAfter,
  onInsertInside,
  onChangeRole,
  onReorderBinder,
  onDropFiles,
}: StructureSidebarProps) {
  const storageKey = `trithemius-sidebar-collapsed-${projectId || 'default'}`;

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ nodeId: string | null; position: DropPosition } | null>(null);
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

  // Reload stored state when switching projects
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

  // Auto-expand collapsed ancestors only when activeNodeId changes (so manual collapse stays intact)
  useEffect(() => {
    if (!activeNodeId) return;
    const ancestors = findAncestorIds(binder, activeNodeId);
    if (!ancestors || ancestors.length === 0) return;
    setCollapsedIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const id of ancestors) {
        if (next.delete(id)) changed = true;
      }
      return changed ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeNodeId]);

  const parentIds = useMemo(() => collectParentIds(binder), [binder]);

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
        const isFolder = nodeEl.dataset.sidebarNodeType === 'folder';
        const pos = computeDropPos(nodeEl.getBoundingClientRect(), y, isFolder);

        if (detail.phase === 'over') {
          setDropTarget({ nodeId, position: pos });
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
          setDropTarget({ nodeId: null, position: 'inside' });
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

  const renderNodes = (nodes: BinderNode[], depth = 0): React.ReactNode =>
    nodes.map((node) => {
      const isActive = node.id === activeNodeId;
      const isFolder = node.type === 'folder';
      const hasChildren = Boolean(node.children && node.children.length > 0);
      const isCollapsed = hasChildren && collapsedIds.has(node.id);
      const effectiveRole = resolveClientRole(node, depth, activeTemplate);
      const isContinuation = effectiveRole === 'continuation';
      const isExplicit = Boolean(node.compileRole && node.compileRole !== 'auto');
      const dropPos = dropTarget?.nodeId === node.id ? dropTarget.position : null;

      return (
        <div key={node.id}>
          <div
            data-sidebar-node-id={node.id}
            data-sidebar-node-type={node.type}
            draggable={Boolean(onReorderBinder)}
            onDragStart={(e) => {
              if (!onReorderBinder) return;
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
              if (draggingId && (draggingId === node.id || isDescendant(binder, draggingId, node.id))) {
                return;
              }
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = draggingId ? 'move' : 'copy';
              const pos = computeDropPos(e.currentTarget.getBoundingClientRect(), e.clientY, isFolder);
              setDropTarget({ nodeId: node.id, position: pos });
            }}
            onDragLeave={() => {
              if (dropTarget?.nodeId === node.id) {
                setDropTarget(null);
              }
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

              if (dragId && onReorderBinder) {
                if (pos === 'inside') expandNode(node.id);
                const next = moveNodeInTree(binder, dragId, node.id, pos);
                if (next !== binder) onReorderBinder(next);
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
            className={`sidebar-node ${isActive ? 'active' : ''} ${isFolder ? 'is-folder' : ''} ${
              isContinuation ? 'is-continuation' : ''
            } ${draggingId === node.id ? 'is-dragging' : ''} ${dropPos ? `drop-${dropPos}` : ''}`}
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
              {onChangeRole && (
                <span
                  className={`sidebar-role-badge role-${effectiveRole} ${isExplicit ? 'is-explicit' : 'is-auto'}`}
                  title={`Compile role: ${roleLabelText(effectiveRole)}${isExplicit ? '' : ' (Auto)'} — click to change`}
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
                    title="Add section inside this folder"
                    onClick={() => {
                      expandNode(node.id);
                      onInsertInside(node.id, 'doc');
                    }}
                  >
                    <FilePlus2 size={12} />
                  </button>
                )}
                <button
                  type="button"
                  className="sidebar-action-btn"
                  title="Insert new section right after this item"
                  onClick={() => onInsertAfter(node.id)}
                >
                  <Plus size={12} />
                </button>
              </span>
            </span>
          </div>
          {hasChildren && !isCollapsed && renderNodes(node.children!, depth + 1)}
        </div>
      );
    });

  const content = (
    <>
      <div className="sidebar-header">
        <div>
          <div className="sidebar-heading">Structure</div>
          <div className="sidebar-sub">{totalWords.toLocaleString()} words total</div>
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
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            title="Add new folder at end"
            onClick={() => onInsertInside(null, 'folder')}
          >
            <FolderPlus size={14} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            title="Add new section at end"
            onClick={() => onInsertInside(null, 'doc')}
          >
            <FilePlus2 size={14} />
          </button>
        </div>
      </div>

      <div className="sidebar-tree" data-sidebar-root-drop="true">
        {binder.length === 0 ? (
          <div style={{ padding: 16, fontSize: 12.5, color: 'var(--ink-muted)' }}>
            No sections yet. Click + above or drop files from Finder here.
          </div>
        ) : (
          renderNodes(binder)
        )}

        <div
          data-sidebar-root-drop="true"
          className={`sidebar-root-drop ${dropTarget?.nodeId === null ? 'is-over' : ''}`}
          onDragOver={(e) => {
            const external = hasExternalFiles(e.dataTransfer);
            if (!draggingId && !external) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = draggingId ? 'move' : 'copy';
            setDropTarget({ nodeId: null, position: 'inside' });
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
            if (dragId && onReorderBinder) {
              const next = moveNodeInTree(binder, dragId, null, 'after');
              if (next !== binder) onReorderBinder(next);
              return;
            }
            if (external && onDropFiles) {
              const files = Array.from(e.dataTransfer.files);
              if (files.length > 0) onDropFiles({ files });
            }
          }}
        >
          <Upload size={12} /> Drop files or drag items here (root end)
        </div>
      </div>
    </>
  );

  return embedded ? (
    <div className="sidebar-panel-inner">{content}</div>
  ) : (
    <aside className="structure-sidebar">{content}</aside>
  );
}
