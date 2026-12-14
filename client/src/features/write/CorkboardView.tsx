/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useState } from 'react';
import { ArrowUpRight, Folder, GripVertical, Plus, Search } from 'lucide-react';
import { BinderNode, BookZone, DocumentData, ProjectMeta, SectionStatus } from '../../types';
import { moveNodeInTree } from '../../utils/binderTree';
import { FlatItem } from './writeHelpers';

interface CorkboardViewProps {
  project: ProjectMeta;
  items: FlatItem[];
  docsMap: Record<string, DocumentData>;
  docWordCounts: Map<string, number>;
  activeId: string | null;
  onOpenDoc: (docId: string) => void;
  onUpdateTitle: (node: BinderNode, nextTitle: string) => Promise<void>;
  onUpdateDocMeta: (
    docId: string,
    patch: { synopsis?: string; status?: SectionStatus }
  ) => Promise<void>;
  onInsertCard: (zone: BookZone) => Promise<void>;
  onReorderZones: (nextZones: {
    frontMatter: BinderNode[];
    binder: BinderNode[];
    backMatter: BinderNode[];
  }) => Promise<void>;
}

const STATUS_ORDER: SectionStatus[] = ['outline', 'draft', 'revised', 'final'];
const STATUS_LABELS: Record<SectionStatus, string> = {
  outline: 'Outline',
  draft: 'Draft',
  revised: 'Revised',
  final: 'Final',
};

function nextStatus(cur: SectionStatus): SectionStatus {
  const idx = STATUS_ORDER.indexOf(cur);
  return STATUS_ORDER[(idx + 1) % STATUS_ORDER.length];
}

export function CorkboardView({
  project,
  items,
  docsMap,
  docWordCounts,
  activeId,
  onOpenDoc,
  onUpdateTitle,
  onUpdateDocMeta,
  onInsertCard,
  onReorderZones,
}: CorkboardViewProps) {
  const [zoneFilter, setZoneFilter] = useState<'all' | BookZone>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SectionStatus>('all');
  const [query, setQuery] = useState('');
  const [compact, setCompact] = useState(false);

  const [titleDrafts, setTitleDrafts] = useState<Record<string, string>>({});
  const [synopsisDrafts, setSynopsisDrafts] = useState<Record<string, string>>({});
  const [dragInfo, setDragInfo] = useState<{ id: string; zone: BookZone } | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const canDragReorder = !q && statusFilter === 'all';

  const visibleItems = items.filter((item) => {
    if (zoneFilter !== 'all' && item.zone !== zoneFilter) return false;
    if (item.node.type === 'folder') {
      if (statusFilter !== 'all' || q) return false;
      return true;
    }
    const doc = docsMap[item.node.id];
    const st: SectionStatus = doc?.status ?? 'draft';
    if (statusFilter !== 'all' && st !== statusFilter) return false;
    if (q) {
      const hay = `${item.node.title}\n${doc?.synopsis ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleDropOnCard = async (targetItem: FlatItem) => {
    setDropTargetId(null);
    if (!dragInfo || !canDragReorder) return;
    if (dragInfo.id === targetItem.node.id || dragInfo.zone !== targetItem.zone) {
      setDragInfo(null);
      return;
    }
    const front = project.frontMatter ?? [];
    const body = project.binder;
    const back = project.backMatter ?? [];
    const srcTree = dragInfo.zone === 'front' ? front : dragInfo.zone === 'back' ? back : body;
    const reordered = moveNodeInTree(srcTree, dragInfo.id, targetItem.node.id, 'before');
    setDragInfo(null);
    await onReorderZones({
      frontMatter: dragInfo.zone === 'front' ? reordered : front,
      binder: dragInfo.zone === 'body' ? reordered : body,
      backMatter: dragInfo.zone === 'back' ? reordered : back,
    });
  };

  return (
    <div className="corkboard-wrap">
      <div className="corkboard-toolbar">
        <div className="segmented-control">
          {(['all', 'front', 'body', 'back'] as const).map((z) => (
            <button
              key={z}
              type="button"
              className={`seg-btn ${zoneFilter === z ? 'active' : ''}`}
              onClick={() => setZoneFilter(z)}
            >
              {z === 'all' ? 'All Zones' : z === 'front' ? 'Front' : z === 'body' ? 'Body' : 'Back'}
            </button>
          ))}
        </div>

        <select
          className="select corkboard-status-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | SectionStatus)}
        >
          <option value="all">All Statuses</option>
          {STATUS_ORDER.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>

        <div className="corkboard-search-wrap">
          <Search size={13} />
          <input
            className="input corkboard-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter cards by title or synopsis…"
          />
        </div>

        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setCompact((v) => !v)}
          title="Toggle card density"
        >
          {compact ? 'Standard Cards' : 'Compact Cards'}
        </button>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => void onInsertCard(zoneFilter === 'all' ? 'body' : zoneFilter)}
        >
          <Plus size={13} /> New Card
        </button>
      </div>

      {visibleItems.length === 0 ? (
        <div className="corkboard-empty">
          No matching cards yet. Clear filters or click <strong>+ New Card</strong> to add a scene or chapter.
        </div>
      ) : (
        <div className={`corkboard-grid ${compact ? 'is-compact' : ''}`}>
          {visibleItems.map((item) => {
            const { node, zone } = item;
            if (node.type === 'folder') {
              const childCount = node.children?.length ?? 0;
              return (
                <div key={node.id} className="corkboard-folder-banner">
                  <Folder size={14} />
                  <strong>{node.title}</strong>
                  <span className="badge">{zone}</span>
                  <span className="corkboard-folder-meta">{childCount} item(s)</span>
                </div>
              );
            }

            const doc = docsMap[node.id];
            const status: SectionStatus = doc?.status ?? 'draft';
            const words = docWordCounts.get(node.id) ?? 0;
            const target = doc?.wordTarget ?? 0;
            const pct = target > 0 ? Math.min(100, Math.round((words / target) * 100)) : 0;
            const titleVal = titleDrafts[node.id] ?? node.title;
            const synVal = synopsisDrafts[node.id] ?? doc?.synopsis ?? '';
            const parentTitle = item.trail.length > 1 ? item.trail[item.trail.length - 2].title : null;

            return (
              <article
                key={node.id}
                className={`corkboard-card status-${status}${activeId === node.id ? ' is-active' : ''}${
                  dropTargetId === node.id ? ' is-drop-target' : ''
                }`}
                draggable={canDragReorder}
                onDragStart={() => {
                  if (!canDragReorder) return;
                  setDragInfo({ id: node.id, zone });
                }}
                onDragEnd={() => {
                  setDragInfo(null);
                  setDropTargetId(null);
                }}
                onDragOver={(e) => {
                  if (!canDragReorder || !dragInfo || dragInfo.zone !== zone || dragInfo.id === node.id) return;
                  e.preventDefault();
                  setDropTargetId(node.id);
                }}
                onDragLeave={() => {
                  if (dropTargetId === node.id) setDropTargetId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleDropOnCard(item);
                }}
              >
                <div className="corkboard-card-stripe" />
                <div className="corkboard-card-head">
                  {canDragReorder && (
                    <span className="corkboard-drag-handle" title="Drag to reorder within zone">
                      <GripVertical size={13} />
                    </span>
                  )}
                  <input
                    className="corkboard-title-input"
                    value={titleVal}
                    onChange={(e) => setTitleDrafts((prev) => ({ ...prev, [node.id]: e.target.value }))}
                    onBlur={() => {
                      const trimmed = titleVal.trim();
                      if (trimmed && trimmed !== node.title) {
                        void onUpdateTitle(node, trimmed);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    placeholder="Untitled card…"
                  />
                  <button
                    type="button"
                    className={`corkboard-status-pill is-${status}`}
                    onClick={() => void onUpdateDocMeta(node.id, { status: nextStatus(status) })}
                    title="Click to cycle status (Outline → Draft → Revised → Final)"
                  >
                    {STATUS_LABELS[status]}
                  </button>
                </div>

                {parentTitle && <div className="corkboard-parent-crumb">{parentTitle}</div>}

                <textarea
                  className="corkboard-synopsis"
                  value={synVal}
                  rows={compact ? 3 : 5}
                  placeholder="Scene summary / beat / conflict…"
                  onChange={(e) =>
                    setSynopsisDrafts((prev) => ({ ...prev, [node.id]: e.target.value }))
                  }
                  onBlur={() => {
                    if (synVal !== (doc?.synopsis ?? '')) {
                      void onUpdateDocMeta(node.id, { synopsis: synVal });
                    }
                  }}
                />

                <div className="corkboard-card-foot">
                  <div className="corkboard-word-meta">
                    <span>
                      <strong>{words.toLocaleString()}</strong>
                      {target > 0 ? ` / ${target.toLocaleString()} w` : ' w'}
                    </span>
                    {target > 0 && (
                      <span className="stats-mini-bar">
                        <span
                          className={`stats-mini-fill ${pct >= 100 ? 'is-done' : ''}`}
                          style={{ width: `${pct}%` }}
                        />
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onOpenDoc(node.id)}
                  >
                    Write <ArrowUpRight size={12} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
