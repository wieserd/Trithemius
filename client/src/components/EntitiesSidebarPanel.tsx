/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Folder,
  FolderOpen,
  GripVertical,
  Image as ImageIcon,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { api, openDedicatedWindow } from '../api';
import { ContentBlock, Entity, EntityInsertSpec, EntityKind, UsageStat } from '../types';
import { broadcastLocalSync } from '../hooks/useProjectSync';
import {
  entityPortraitUrl,
  getInsertableEntityFields,
  getMilestonesUpToDoc,
} from '../utils/entityHelpers';

interface EntitiesSidebarPanelProps {
  projectId: string;
  entities: Entity[];
  blocks?: ContentBlock[];
  entityUsage: Record<string, UsageStat>;
  activeDocId?: string | null;
  orderedDocIds?: string[];
  dockSide: 'left' | 'right';
  onInsertEntity: (spec: EntityInsertSpec) => void;
  onNavigateToDoc: (docId: string) => void;
  onRefresh: () => void | Promise<void>;
}

const KIND_COLORS: Record<EntityKind, string> = {
  character: '#2F5D8A',
  place: '#2E6F40',
  concept: '#6D4FA8',
  term: '#9A5B13',
};

export function EntitiesSidebarPanel({
  projectId,
  entities,
  entityUsage,
  activeDocId,
  orderedDocIds = [],
  dockSide,
  onInsertEntity,
  onNavigateToDoc,
  onRefresh,
}: EntitiesSidebarPanelProps) {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'scene' | EntityKind>('all');
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
  const [expandedUsageId, setExpandedUsageId] = useState<string | null>(null);
  const [expandedFieldsId, setExpandedFieldsId] = useState<string | null>(null);
  const [uploadingEntityId, setUploadingEntityId] = useState<string | null>(null);
  const [dragOverEntityId, setDragOverEntityId] = useState<string | null>(null);
  const portraitTargetIdRef = useRef<string | null>(null);
  const portraitInputRef = useRef<HTMLInputElement | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<EntityKind>('character');
  const [newFolder, setNewFolder] = useState('');
  const [hoverPreview, setHoverPreview] = useState<{
    entity: Entity;
    top: number;
    left: number;
  } | null>(null);
  const [scanSummary, setScanSummary] = useState<{ totalMatches: number; docsCount: number } | null>(null);
  const [scanning, setScanning] = useState(false);

  const groupedFolders = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = entities.filter((e) => {
      if (filterMode === 'scene') {
        const u = entityUsage[e.id];
        if (!activeDocId || !u?.docIds.includes(activeDocId)) return false;
      } else if (filterMode !== 'all' && e.kind !== filterMode) {
        return false;
      }
      if (!q) return true;
      const hay = `${e.name} ${e.shortDescription ?? ''} ${e.folder ?? ''} ${(e.variants ?? [])
        .map((v) => v.value)
        .join(' ')}`.toLowerCase();
      return hay.includes(q);
    });

    const groups = new Map<string, Entity[]>();
    for (const ent of filtered) {
      const folderName = ent.folder?.trim() || 'Ungrouped';
      const arr = groups.get(folderName) ?? [];
      arr.push(ent);
      groups.set(folderName, arr);
    }

    return Array.from(groups.entries()).sort(([a], [b]) => {
      if (a === 'Ungrouped') return 1;
      if (b === 'Ungrouped') return -1;
      return a.localeCompare(b);
    });
  }, [entities, search, filterMode, entityUsage, activeDocId]);

  const toggleFolder = (name: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const handleUploadPortraitFor = async (entityId: string, file: File) => {
    setUploadingEntityId(entityId);
    try {
      await api.uploadEntityPortrait(projectId, entityId, file);
      broadcastLocalSync(projectId, 'entities');
      await onRefresh();
    } finally {
      setUploadingEntityId(null);
    }
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await api.createEntity(projectId, {
      name: newName.trim(),
      kind: newKind,
      folder: newFolder.trim() || undefined,
      color: KIND_COLORS[newKind],
    });
    setNewName('');
    setNewFolder('');
    setCreating(false);
    broadcastLocalSync(projectId, 'entities');
    await onRefresh();
  };

  const handleQuickScan = async () => {
    setScanning(true);
    try {
      const res = await api.scanEntityMentions(projectId);
      const uniqueDocs = new Set(res.matches.map((m) => m.docId));
      setScanSummary({ totalMatches: res.totalMatches, docsCount: uniqueDocs.size });
    } finally {
      setScanning(false);
    }
  };

  const handleQuickLinkAll = async () => {
    setScanning(true);
    try {
      await api.linkEntityMentions(projectId);
      setScanSummary(null);
      broadcastLocalSync(projectId, 'entities');
      await onRefresh();
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="blocks-sidebar-panel">
      <div className="blocks-sidebar-controls">
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={13}
              style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', opacity: 0.55 }}
            />
            <input
              className="input"
              style={{ paddingLeft: 26, fontSize: 12.5, paddingTop: 5, paddingBottom: 5 }}
              placeholder="Filter characters, places…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setCreating((v) => !v)}
            title="Create new Character or Entity"
          >
            <Plus size={13} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {(
            [
              ['all', 'All'],
              ['scene', 'In Scene'],
              ['character', 'Characters'],
              ['place', 'Places'],
              ['concept', 'Concepts'],
              ['term', 'Terms'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`seg-btn ${filterMode === key ? 'active' : ''}`}
              style={{ padding: '2px 7px', fontSize: 11 }}
              onClick={() => setFilterMode(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {creating && (
          <form onSubmit={handleQuickCreate} className="blocks-new-form">
            <input
              autoFocus
              className="input"
              style={{ fontSize: 12.5, padding: '5px 8px' }}
              placeholder="Name (e.g. Elena Vance)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 6 }}>
              <select
                className="select"
                style={{ fontSize: 12, padding: '4px 6px', width: 105 }}
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as EntityKind)}
              >
                <option value="character">Character</option>
                <option value="place">Place</option>
                <option value="concept">Concept</option>
                <option value="term">Term</option>
              </select>
              <input
                className="input"
                style={{ fontSize: 12, padding: '4px 8px', flex: 1 }}
                placeholder="Group (optional)"
                value={newFolder}
                onChange={(e) => setNewFolder(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCreating(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-accent btn-sm">
                Create
              </button>
            </div>
          </form>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ fontSize: 11.5 }}
            onClick={() => void handleQuickScan()}
            disabled={scanning}
            title="Find plain-text mentions that aren't linked yet"
          >
            <Sparkles size={12} /> {scanning ? 'Scanning…' : 'Scan Unlinked'}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ fontSize: 11.5 }}
            onClick={() =>
              openDedicatedWindow(`/project/${projectId}/entities`, `trithemius-entities-${projectId}`, 1080, 760)
            }
          >
            <ExternalLink size={12} /> Story Bible
          </button>
        </div>

        {scanSummary && (
          <div className="blocks-new-form" style={{ fontSize: 12 }}>
            {scanSummary.totalMatches === 0 ? (
              <span>No unlinked mentions found. Everything is synced.</span>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <span>
                  Found <strong>{scanSummary.totalMatches}</strong> unlinked mention(s) in {scanSummary.docsCount} doc(s).
                </span>
                <button
                  type="button"
                  className="btn btn-accent btn-sm"
                  onClick={() => void handleQuickLinkAll()}
                  disabled={scanning}
                >
                  Link All
                </button>
              </div>
            )}
          </div>
        )}
        <input
          ref={portraitInputRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,.gif,image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            const targetId = portraitTargetIdRef.current;
            if (f && targetId) void handleUploadPortraitFor(targetId, f);
          }}
        />
      </div>

      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: 16 }}>
        {groupedFolders.map(([folderName, list]) => {
          const isCollapsed = collapsedFolders.has(folderName);
          return (
            <div key={folderName} className="blocks-folder-group">
              <button
                type="button"
                className="blocks-folder-header"
                onClick={() => toggleFolder(folderName)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  {isCollapsed ? <Folder size={13} /> : <FolderOpen size={13} />}
                  <span>{folderName}</span>
                </span>
                <span className="tree-child-count">{list.length}</span>
              </button>

              {!isCollapsed &&
                list.map((ent) => {
                  const usage = entityUsage[ent.id];
                  const count = usage?.count ?? 0;
                  const usedHere = Boolean(activeDocId && usage?.docIds.includes(activeDocId));
                  const locations = usage?.locations ?? [];
                  const expanded = expandedUsageId === ent.id;
                  const portraitSrc = entityPortraitUrl(projectId, ent.portraitFile);
                  const fieldsExpanded = expandedFieldsId === ent.id;
                  const insertableFields = getInsertableEntityFields(ent).filter((f) => f.field !== 'name');

                  return (
                    <div
                      key={ent.id}
                      className={`blocks-sidebar-item ${dragOverEntityId === ent.id ? 'is-drag-over' : ''}`}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          'application/x-trithemius-entity',
                          JSON.stringify({ entityId: ent.id })
                        );
                        e.dataTransfer.setData('text/plain', ent.name);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onDragOver={(e) => {
                        if (Array.from(e.dataTransfer.types).includes('Files')) {
                          e.preventDefault();
                          e.stopPropagation();
                          setDragOverEntityId(ent.id);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverEntityId === ent.id) setDragOverEntityId(null);
                      }}
                      onDrop={(e) => {
                        if (dragOverEntityId === ent.id) setDragOverEntityId(null);
                        const file = e.dataTransfer.files?.[0];
                        if (file && file.type.startsWith('image/')) {
                          e.preventDefault();
                          e.stopPropagation();
                          void handleUploadPortraitFor(ent.id, file);
                        }
                      }}
                      onMouseEnter={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const popupWidth = 320;
                        const left =
                          dockSide === 'right'
                            ? Math.max(12, rect.left - popupWidth - 10)
                            : Math.min(window.innerWidth - popupWidth - 12, rect.right + 10);
                        setHoverPreview({
                          entity: ent,
                          top: Math.min(window.innerHeight - 250, Math.max(60, rect.top)),
                          left,
                        });
                      }}
                      onMouseLeave={() => setHoverPreview(null)}
                    >
                      <div className="blocks-sidebar-row">
                        <span className="blocks-sidebar-title" title={`${ent.name} (drag into text or drop an image to set portrait)`}>
                          <GripVertical size={11} style={{ opacity: 0.45, flexShrink: 0 }} />
                          <button
                            type="button"
                            className="entity-avatar-dropzone"
                            disabled={uploadingEntityId === ent.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              portraitTargetIdRef.current = ent.id;
                              portraitInputRef.current?.click();
                            }}
                            title="Click or drop image to set/change portrait"
                          >
                            {portraitSrc ? (
                              <img src={portraitSrc} alt={ent.name} className="entity-avatar is-xs" />
                            ) : (
                              <span
                                style={{
                                  width: 14,
                                  height: 14,
                                  borderRadius: '50%',
                                  background: ent.color || '#2F5D8A',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  color: '#fff',
                                }}
                              >
                                <Camera size={8} />
                              </span>
                            )}
                          </button>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{ent.name}</span>
                        </span>

                        <div className="blocks-sidebar-badges">
                          {usedHere && (
                            <span className="block-used-pill is-reused" title="Used in active section">
                              In scene
                            </span>
                          )}
                          <button
                            type="button"
                            className={`block-used-pill ${count > 1 ? 'is-reused' : ''}`}
                            title="Click to inspect all document occurrences"
                            onClick={() => setExpandedUsageId((prev) => (prev === ent.id ? null : ent.id))}
                          >
                            {count}×
                          </button>
                        </div>
                      </div>

                      <div className="blocks-sidebar-actions" style={{ flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ flex: 1, justifyContent: 'center', fontSize: 11.5 }}
                          onClick={() => onInsertEntity({ entityId: ent.id, field: 'name' })}
                          title="Insert entity name at cursor"
                        >
                          <UserPlus size={11} /> Insert
                        </button>
                        {insertableFields.length > 0 && (
                          <button
                            type="button"
                            className={`btn btn-ghost btn-sm ${fieldsExpanded ? 'active-pill' : ''}`}
                            style={{ fontSize: 11, padding: '3px 6px' }}
                            onClick={() =>
                              setExpandedFieldsId((prev) => (prev === ent.id ? null : ent.id))
                            }
                            title="Insert alias, pronoun, attribute, or portrait figure"
                          >
                            Fields {fieldsExpanded ? '▴' : '▾'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() =>
                            openDedicatedWindow(
                              `/project/${projectId}/entities?entityId=${encodeURIComponent(ent.id)}`,
                              `trithemius-entities-${projectId}`,
                              1080,
                              760
                            )
                          }
                          title="Open full sheet"
                        >
                          <ExternalLink size={11} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm block-ref-remove-btn"
                          onClick={async () => {
                            const note =
                              count > 0
                                ? ` Its ${count} inline reference(s) will be converted to plain text and any portrait figure blocks removed.`
                                : '';
                            if (!confirm(`Are you sure you want to delete "${ent.name}"?${note}`)) {
                              return;
                            }
                            const res = await api.deleteEntity(projectId, ent.id);
                            broadcastLocalSync(projectId, 'entities');
                            if ((res.updatedDocIds?.length ?? 0) > 0) {
                              broadcastLocalSync(projectId, 'doc');
                              broadcastLocalSync(projectId, 'project');
                            }
                            await onRefresh();
                          }}
                          title="Delete entity (keeps plain text in manuscript)"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>

                      {fieldsExpanded && insertableFields.length > 0 && (
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: 4,
                            paddingTop: 5,
                            marginTop: 4,
                            borderTop: '1px dashed var(--border)',
                          }}
                        >
                          {insertableFields.map((f) => (
                            <button
                              key={f.key}
                              type="button"
                              className="variant-pill"
                              draggable
                              onDragStart={(e) => {
                                e.stopPropagation();
                                e.dataTransfer.setData(
                                  'application/x-trithemius-entity',
                                  JSON.stringify(f.spec)
                                );
                                e.dataTransfer.setData('text/plain', f.value);
                                e.dataTransfer.effectAllowed = 'copy';
                              }}
                              onClick={() => onInsertEntity(f.spec)}
                              title={`Insert ${f.category}: ${f.label} (${f.value})`}
                            >
                              {f.field === 'image' ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                  <ImageIcon size={10} /> Portrait
                                </span>
                              ) : f.category === 'Attribute' ? (
                                `${f.label}: ${f.value}`
                              ) : f.category === 'Alias' ? (
                                `Alias: ${f.value}`
                              ) : (
                                f.value
                              )}
                            </button>
                          ))}
                        </div>
                      )}

                      {expanded && (
                        <div className="blocks-sidebar-locs">
                          {locations.length === 0 ? (
                            <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                              Not referenced in any chapter yet.
                            </span>
                          ) : (
                            locations.map((loc) => (
                              <button
                                key={loc.docId}
                                type="button"
                                className={`block-usage-loc-btn ${loc.docId === activeDocId ? 'is-current' : ''}`}
                                onClick={() => onNavigateToDoc(loc.docId)}
                              >
                                <span className="block-usage-loc-path">{loc.path}</span>
                                <span className="badge">{loc.count}×</span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          );
        })}

        {groupedFolders.length === 0 && (
          <div style={{ padding: 18, color: 'var(--ink-muted)', fontSize: 12.5 }}>
            No entities match this filter. Click <strong>+</strong> above or type <code>/character</code> in the editor.
          </div>
        )}
      </div>

      {hoverPreview && (
        <div
          className="block-sidebar-hover-preview"
          style={{ top: hoverPreview.top, left: hoverPreview.left, width: 320 }}
        >
          <div className="block-hover-preview-title">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              {entityPortraitUrl(projectId, hoverPreview.entity.portraitFile) ? (
                <img
                  src={entityPortraitUrl(projectId, hoverPreview.entity.portraitFile)!}
                  alt={hoverPreview.entity.name}
                  className="entity-avatar is-sm"
                />
              ) : (
                <span
                  className="entity-avatar-monogram is-sm"
                  style={{ backgroundColor: hoverPreview.entity.color || '#2F5D8A' }}
                >
                  {hoverPreview.entity.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span style={{ color: hoverPreview.entity.color }}>{hoverPreview.entity.name}</span>
            </span>
            <span className="badge">{hoverPreview.entity.kind}</span>
          </div>
          <div className="block-hover-preview-body" style={{ fontFamily: 'var(--font-sans)', fontSize: 12.5 }}>
            {hoverPreview.entity.shortDescription && (
              <p style={{ margin: '0 0 6px', fontWeight: 500 }}>{hoverPreview.entity.shortDescription}</p>
            )}
            {hoverPreview.entity.notes && (
              <p style={{ margin: '0 0 6px', color: 'var(--ink-muted)' }}>{hoverPreview.entity.notes}</p>
            )}
            {(hoverPreview.entity.attributes?.length ?? 0) > 0 && (
              <div className="entity-hover-card-attrs" style={{ marginBottom: 6 }}>
                {hoverPreview.entity.attributes!.slice(0, 4).map((a, idx) => (
                  <span key={idx} className="entity-attr-chip">
                    <strong>{a.key}:</strong> {a.value}
                  </span>
                ))}
              </div>
            )}
            {(() => {
              const ms = getMilestonesUpToDoc(hoverPreview.entity, orderedDocIds, activeDocId ?? undefined);
              if (ms.length === 0) return null;
              return (
                <div className="entity-hover-card-milestones">
                  Up to active scene: {ms[ms.length - 1].summary}
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
