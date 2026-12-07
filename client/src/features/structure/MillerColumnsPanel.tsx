/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { ChevronRight, FileText, Folder } from 'lucide-react';
import { api } from '../../api';
import { broadcastLocalSync } from '../../hooks/useProjectSync';
import { useI18n } from '../../i18n';
import { BinderNode, BookZone, ProjectMeta } from '../../types';
import { DropImportPayload, hasExternalFiles } from '../../utils/binderTree';
import { moveNodeAcrossZones } from '../../utils/bookStructure';
import { StructureDropTarget } from './structureHelpers';

interface MillerColumnsPanelProps {
  project: ProjectMeta;
  activeZone: BookZone;
  columns: Array<{ title: string; parentId: string | null; items: BinderNode[] }>;
  columnPath: string[];
  selectedId: string | null;
  draggingId: string | null;
  dropTarget: StructureDropTarget | null;
  onChangeZone: (zone: BookZone) => void;
  onSelectColumnItem: (depth: number, id: string) => void;
  onDragStartItem: (e: React.DragEvent, nodeId: string) => void;
  onDragEndItem: () => void;
  onDragOverItem: (e: React.DragEvent<HTMLElement>, item: BinderNode, zone: BookZone) => void;
  onDropItem: (e: React.DragEvent<HTMLElement>, item: BinderNode, zone: BookZone) => void;
  onSetDraggingId: (id: string | null) => void;
  onSetDropTarget: (target: StructureDropTarget | null) => void;
  onDropImport: (payload: DropImportPayload) => Promise<void>;
  inspector: React.ReactNode;
}

export function MillerColumnsPanel({
  project,
  activeZone,
  columns,
  columnPath,
  selectedId,
  draggingId,
  dropTarget,
  onChangeZone,
  onSelectColumnItem,
  onDragStartItem,
  onDragEndItem,
  onDragOverItem,
  onDropItem,
  onSetDraggingId,
  onSetDropTarget,
  onDropImport,
  inspector,
}: MillerColumnsPanelProps) {
  const { t } = useI18n();

  return (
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
            onClick={() => onChangeZone(z.zone)}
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
                onSetDropTarget({ nodeId: null, targetZone: activeZone, colParentId: colKey, position: 'inside' });
              }}
              onDragLeave={() => {
                if (dropTarget?.colParentId === colKey) onSetDropTarget(null);
              }}
              onDrop={async (e) => {
                const dragId = e.dataTransfer.getData('application/x-trithemius-node') || draggingId;
                const external = hasExternalFiles(e.dataTransfer);
                if (!dragId && !external) return;
                e.preventDefault();
                onSetDraggingId(null);
                onSetDropTarget(null);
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
                    await onDropImport({ files, parentFolderId: col.parentId ?? undefined });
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
                      onDragStart={(e) => onDragStartItem(e, item.id)}
                      onDragEnd={onDragEndItem}
                      onDragOver={(e) => onDragOverItem(e, item, activeZone)}
                      onDragLeave={() => {
                        if (dropTarget?.nodeId === item.id) onSetDropTarget(null);
                      }}
                      onDrop={(e) => onDropItem(e, item, activeZone)}
                      className={`miller-item ${isSelected ? 'selected' : ''} ${dropCls}`}
                      onClick={() => onSelectColumnItem(depth, item.id)}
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

        {inspector}
      </div>
    </>
  );
}
