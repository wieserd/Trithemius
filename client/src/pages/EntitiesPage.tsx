import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Folder,
  FolderOpen,
  Grid,
  Link2,
  Network,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { api, openDedicatedWindow } from '../api';
import {
  BinderNode,
  Entity,
  EntityAttribute,
  EntityKind,
  EntityMilestone,
  EntityRelationship,
  EntityVariant,
} from '../types';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { ProjectTopBar } from '../components/ProjectTopBar';
import { EntityPresenceMatrix } from '../components/EntityPresenceMatrix';
import { EntityRelationshipGraph } from '../components/EntityRelationshipGraph';
import { UnlinkedMentionsPanel } from '../components/UnlinkedMentionsPanel';
import { entityPortraitUrl } from '../utils/entityHelpers';

const KIND_COLORS: Record<EntityKind, string> = {
  character: '#2F5D8A',
  place: '#2E6F40',
  concept: '#6D4FA8',
  term: '#9A5B13',
};

const ATTRIBUTE_PRESETS: Record<EntityKind, string[]> = {
  character: ['Role', 'Age', 'Appearance', 'Motivation', 'Voice / Speech'],
  place: ['Region', 'Atmosphere', 'Significance'],
  concept: ['Origin', 'Rules / Limits'],
  term: ['Pronunciation', 'Definition'],
};

function flattenDocOptions(nodes: BinderNode[], trail: string[] = []): Array<{ id: string; label: string }> {
  const out: Array<{ id: string; label: string }> = [];
  for (const n of nodes) {
    const nextTrail = [...trail, n.title];
    if (n.type === 'doc') {
      out.push({ id: n.id, label: nextTrail.join(' › ') });
    }
    if (n.children?.length) {
      out.push(...flattenDocOptions(n.children, nextTrail));
    }
  }
  return out;
}

export function EntitiesPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { project, entities, entityUsage, loading, error, refreshAll } = useProjectSync(projectId);

  const [activeTab, setActiveTab] = useState<'directory' | 'matrix' | 'graph' | 'mentions'>('directory');
  const [filterKind, setFilterKind] = useState<'all' | EntityKind>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());

  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<EntityKind>('character');
  const [newFolder, setNewFolder] = useState('');

  const [selected, setSelected] = useState<Entity | null>(null);
  const [editName, setEditName] = useState('');
  const [editKind, setEditKind] = useState<EntityKind>('character');
  const [editFolder, setEditFolder] = useState('');
  const [editColor, setEditColor] = useState('#2F5D8A');
  const [editShortDesc, setEditShortDesc] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editAliasesText, setEditAliasesText] = useState('');
  const [editVariants, setEditVariants] = useState<EntityVariant[]>([]);
  const [editAttributes, setEditAttributes] = useState<EntityAttribute[]>([]);
  const [editRelationships, setEditRelationships] = useState<EntityRelationship[]>([]);
  const [editMilestones, setEditMilestones] = useState<EntityMilestone[]>([]);
  const [editIncludeCastList, setEditIncludeCastList] = useState(false);
  const [editIncludeIndex, setEditIncludeIndex] = useState(false);

  const [mentionsInitialEntityId, setMentionsInitialEntityId] = useState('');
  const [banner, setBanner] = useState<string | null>(null);

  const docOptions = useMemo(() => (project ? flattenDocOptions(project.binder) : []), [project]);
  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);

  const populateDrafts = useCallback((e: Entity) => {
    setSelected(e);
    setEditName(e.name);
    setEditKind(e.kind);
    setEditFolder(e.folder ?? '');
    setEditColor(e.color || KIND_COLORS[e.kind]);
    setEditShortDesc(e.shortDescription ?? '');
    setEditNotes(e.notes);
    setEditAliasesText((e.aliases ?? []).join(', '));
    setEditVariants((e.variants ?? []).map((v) => ({ ...v })));
    setEditAttributes((e.attributes ?? []).map((a) => ({ ...a })));
    setEditRelationships((e.relationships ?? []).map((r) => ({ ...r })));
    setEditMilestones((e.milestones ?? []).map((m) => ({ ...m })));
    setEditIncludeCastList(Boolean(e.includeInCastList));
    setEditIncludeIndex(Boolean(e.includeInIndex));
    setBanner(null);
  }, []);

  // Select entity from ?entityId= URL param or keep selected synced with live entity updates
  useEffect(() => {
    const paramId = searchParams.get('entityId');
    if (paramId && entities.length > 0) {
      const target = entities.find((e) => e.id === paramId);
      if (target && selected?.id !== target.id) {
        populateDrafts(target);
        setActiveTab('directory');
        return;
      }
    }
    if (selected) {
      const latest = entities.find((e) => e.id === selected.id);
      if (latest && latest.portraitFile !== selected.portraitFile) {
        setSelected(latest);
      }
    } else if (entities.length > 0 && !paramId) {
      populateDrafts(entities[0]);
    }
  }, [entities, searchParams, selected, populateDrafts]);

  const groupedFolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = entities.filter((e) => {
      if (filterKind !== 'all' && e.kind !== filterKind) return false;
      if (!q) return true;
      const hay = `${e.name} ${e.shortDescription ?? ''} ${e.folder ?? ''} ${e.notes} ${(e.variants ?? [])
        .map((v) => v.value)
        .join(' ')} ${(e.aliases ?? []).join(' ')}`.toLowerCase();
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
  }, [entities, filterKind, searchQuery]);

  const incomingRelationships = useMemo(() => {
    if (!selected) return [];
    const list: Array<{ source: Entity; label: string }> = [];
    for (const other of entities) {
      if (other.id === selected.id) continue;
      for (const rel of other.relationships ?? []) {
        if (rel.targetEntityId === selected.id) {
          list.push({ source: other, label: rel.label });
        }
      }
    }
    return list;
  }, [entities, selected]);

  const handleSave = useCallback(async () => {
    if (!project || !selected) return;
    const aliases = editAliasesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const updated = await api.updateEntity(project.id, selected.id, {
      name: editName.trim() || selected.name,
      kind: editKind,
      folder: editFolder.trim(),
      color: editColor,
      shortDescription: editShortDesc.trim(),
      notes: editNotes,
      aliases,
      variants: editVariants.filter((v) => v.value.trim()),
      attributes: editAttributes.filter((a) => a.key.trim() || a.value.trim()),
      relationships: editRelationships.filter((r) => r.targetEntityId && r.label.trim()),
      milestones: editMilestones.filter((m) => m.docId && m.summary.trim()),
      includeInCastList: editIncludeCastList,
      includeInIndex: editIncludeIndex,
    });
    const usage = entityUsage[selected.id];
    setBanner(
      `Saved "${updated.entity.name}" — synced across ${usage?.count ?? 0} reference(s) in ${usage?.docIds.length ?? 0} document(s).`
    );
    setSelected(updated.entity);
    broadcastLocalSync(project.id, 'entities');
    await refreshAll();
  }, [
    project,
    selected,
    editName,
    editKind,
    editFolder,
    editColor,
    editShortDesc,
    editNotes,
    editAliasesText,
    editVariants,
    editAttributes,
    editRelationships,
    editMilestones,
    editIncludeCastList,
    editIncludeIndex,
    entityUsage,
    refreshAll,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && activeTab === 'directory' && selected) {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSave, activeTab, selected]);

  if (loading) return <div style={{ padding: 40, color: 'var(--ink-muted)' }}>Loading Story Bible…</div>;
  if (error || !project) return <div style={{ padding: 40, color: 'var(--danger)' }}>{error || 'Project not found'}</div>;

  const selectEntity = (e: Entity) => {
    populateDrafts(e);
    setSearchParams({ entityId: e.id }, { replace: true });
    setActiveTab('directory');
  };

  const handleCreate = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!newName.trim()) return;
    const { entity } = await api.createEntity(project.id, {
      name: newName.trim(),
      kind: newKind,
      folder: newFolder.trim() || undefined,
      color: KIND_COLORS[newKind],
    });
    setNewName('');
    setNewFolder('');
    broadcastLocalSync(project.id, 'entities');
    await refreshAll();
    selectEntity(entity);
  };

  const toggleFolder = (name: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const handleJumpToDoc = (dId: string) => {
    openDedicatedWindow(`/project/${project.id}/write/${dId}`, `trithemius-write-${project.id}`);
  };

  const portraitSrc = selected ? entityPortraitUrl(project.id, selected.portraitFile) : null;

  return (
    <div className="app-shell">
      <ProjectTopBar
        projectId={project.id}
        active="entities"
        breadcrumb={
          <>
            <span>{project.title}</span>
            <ChevronRight size={13} />
            <strong>Characters, Entities & Story Bible</strong>
          </>
        }
        rightExtra={
          <div className="segmented-control">
            <button
              type="button"
              className={`seg-btn ${activeTab === 'directory' ? 'active' : ''}`}
              onClick={() => setActiveTab('directory')}
            >
              <Users size={12} /> Sheets ({entities.length})
            </button>
            <button
              type="button"
              className={`seg-btn ${activeTab === 'matrix' ? 'active' : ''}`}
              onClick={() => setActiveTab('matrix')}
            >
              <Grid size={12} /> Presence Matrix
            </button>
            <button
              type="button"
              className={`seg-btn ${activeTab === 'graph' ? 'active' : ''}`}
              onClick={() => setActiveTab('graph')}
            >
              <Network size={12} /> Relationships
            </button>
            <button
              type="button"
              className={`seg-btn ${activeTab === 'mentions' ? 'active' : ''}`}
              onClick={() => setActiveTab('mentions')}
            >
              <Link2 size={12} /> Unlinked Mentions
            </button>
          </div>
        }
      />

      <main style={{ padding: 20, maxWidth: 1220, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {activeTab === 'matrix' && (
          <EntityPresenceMatrix
            binder={project.binder}
            entities={entities}
            entityUsage={entityUsage}
            onJumpToDoc={handleJumpToDoc}
            onSelectEntity={(id) => {
              const found = entityMap.get(id);
              if (found) selectEntity(found);
            }}
          />
        )}

        {activeTab === 'graph' && (
          <EntityRelationshipGraph
            entities={entities}
            onSelectEntity={(id) => {
              const found = entityMap.get(id);
              if (found) selectEntity(found);
            }}
            onAddRelationship={async (srcId, tgtId, label) => {
              const src = entityMap.get(srcId);
              if (!src) return;
              const nextRels = [
                ...(src.relationships ?? []),
                { id: crypto.randomUUID(), targetEntityId: tgtId, label },
              ];
              await api.updateEntity(project.id, src.id, { relationships: nextRels });
              broadcastLocalSync(project.id, 'entities');
              await refreshAll();
            }}
          />
        )}

        {activeTab === 'mentions' && (
          <UnlinkedMentionsPanel
            projectId={project.id}
            entities={entities}
            initialEntityId={mentionsInitialEntityId}
            onLinked={refreshAll}
            onJumpToDoc={handleJumpToDoc}
          />
        )}

        {activeTab === 'directory' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                {(['all', 'character', 'place', 'concept', 'term'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`btn btn-sm ${filterKind === k ? 'btn-primary' : ''}`}
                    onClick={() => setFilterKind(k)}
                  >
                    {k === 'all' ? 'All' : k.charAt(0).toUpperCase() + k.slice(1) + 's'}
                  </button>
                ))}
                <div style={{ position: 'relative', marginLeft: 4 }}>
                  <Search
                    size={13}
                    style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', opacity: 0.5 }}
                  />
                  <input
                    className="input"
                    style={{ width: 200, paddingLeft: 28, fontSize: 13 }}
                    placeholder="Filter sheets…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </div>

              <form onSubmit={handleCreate} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  className="input"
                  style={{ width: 190 }}
                  placeholder="New character, place, term…"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
                <input
                  className="input"
                  style={{ width: 130 }}
                  placeholder="Group (optional)"
                  value={newFolder}
                  onChange={(e) => setNewFolder(e.target.value)}
                />
                <select
                  className="select"
                  style={{ width: 120 }}
                  value={newKind}
                  onChange={(e) => setNewKind(e.target.value as EntityKind)}
                >
                  <option value="character">Character</option>
                  <option value="place">Place</option>
                  <option value="concept">Concept</option>
                  <option value="term">Term</option>
                </select>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Plus size={13} /> Add
                </button>
              </form>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 16, alignItems: 'start' }}>
              <div className="card" style={{ padding: 0, overflow: 'hidden', maxHeight: '78vh', overflowY: 'auto' }}>
                {groupedFolders.map(([folderName, list]) => {
                  const isCollapsed = collapsedFolders.has(folderName);
                  return (
                    <div key={folderName}>
                      <button
                        type="button"
                        className="blocks-folder-header"
                        style={{ width: '100%', padding: '8px 12px' }}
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
                        list.map((e) => {
                          const u = entityUsage[e.id]?.count ?? 0;
                          const pSrc = entityPortraitUrl(project.id, e.portraitFile);
                          return (
                            <div
                              key={e.id}
                              className={`miller-item ${selected?.id === e.id ? 'selected' : ''}`}
                              style={{ paddingLeft: 20 }}
                              onClick={() => selectEntity(e)}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                                {pSrc ? (
                                  <img src={pSrc} alt={e.name} className="entity-avatar is-xs" />
                                ) : (
                                  <span
                                    className="entity-avatar-monogram is-xs"
                                    style={{ backgroundColor: e.color || '#2F5D8A' }}
                                  >
                                    {e.name.slice(0, 1).toUpperCase()}
                                  </span>
                                )}
                                <strong style={{ color: e.color, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {e.name}
                                </strong>
                                <span className="badge">{e.kind}</span>
                              </span>
                              <span style={{ fontSize: 12, color: 'var(--ink-muted)', flexShrink: 0 }}>{u}×</span>
                            </div>
                          );
                        })}
                    </div>
                  );
                })}
                {groupedFolders.length === 0 && (
                  <div style={{ padding: 20, color: 'var(--ink-muted)', fontSize: 13 }}>
                    No entities match. Create characters, places, concepts, or glossary terms above.
                  </div>
                )}
              </div>

              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {selected ? (
                  <>
                    {/* Header + Portrait */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        <div style={{ position: 'relative' }}>
                          {portraitSrc ? (
                            <img src={portraitSrc} alt={selected.name} className="entity-avatar is-lg" />
                          ) : (
                            <div
                              className="entity-avatar-monogram is-lg"
                              style={{ backgroundColor: editColor || '#2F5D8A' }}
                            >
                              {(editName || selected.name).slice(0, 2).toUpperCase()}
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div style={{ fontSize: 18, fontWeight: 700, color: editColor }}>{editName || selected.name}</div>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                              <Camera size={12} /> {portraitSrc ? 'Change Portrait' : 'Upload Portrait'}
                              <input
                                type="file"
                                accept=".png,.jpg,.jpeg,.webp,.gif,image/*"
                                style={{ display: 'none' }}
                                onChange={async (e) => {
                                  const f = e.target.files?.[0];
                                  if (!f) return;
                                  const res = await api.uploadEntityPortrait(project.id, selected.id, f);
                                  setSelected(res.entity);
                                  broadcastLocalSync(project.id, 'entities');
                                  await refreshAll();
                                }}
                              />
                            </label>
                            {portraitSrc && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={async () => {
                                  const res = await api.deleteEntityPortrait(project.id, selected.id);
                                  setSelected(res.entity);
                                  broadcastLocalSync(project.id, 'entities');
                                  await refreshAll();
                                }}
                              >
                                Remove Image
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-accent"
                          onClick={() => void handleSave()}
                          title="Save Entity Sheet (⌘S / Ctrl+S)"
                        >
                          <Check size={14} /> Save Sheet (⌘S)
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={async () => {
                            const count = entityUsage[selected.id]?.count ?? 0;
                            const note = count > 0 ? ` It is referenced ${count}× in the manuscript.` : '';
                            if (!confirm(`Are you sure you want to delete entity "${selected.name}"?${note}`)) return;
                            await api.deleteEntity(project.id, selected.id);
                            setSelected(null);
                            setSearchParams({}, { replace: true });
                            broadcastLocalSync(project.id, 'entities');
                            await refreshAll();
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {banner && <div style={{ color: 'var(--ok)', fontSize: 13 }}>{banner}</div>}

                    {/* 1. Core Identity */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px 130px 64px', gap: 10 }}>
                      <div>
                        <label className="entity-popover-label">Display Name (live everywhere)</label>
                        <input className="input" value={editName} onChange={(e) => setEditName(e.target.value)} />
                      </div>
                      <div>
                        <label className="entity-popover-label">Group / Folder</label>
                        <input
                          className="input"
                          value={editFolder}
                          onChange={(e) => setEditFolder(e.target.value)}
                          placeholder="e.g. Main Cast"
                        />
                      </div>
                      <div>
                        <label className="entity-popover-label">Kind</label>
                        <select className="select" value={editKind} onChange={(e) => setEditKind(e.target.value as EntityKind)}>
                          <option value="character">Character</option>
                          <option value="place">Place</option>
                          <option value="concept">Concept</option>
                          <option value="term">Term</option>
                        </select>
                      </div>
                      <div>
                        <label className="entity-popover-label">Color</label>
                        <input
                          type="color"
                          className="input"
                          style={{ height: 36, padding: 3 }}
                          value={editColor}
                          onChange={(e) => setEditColor(e.target.value)}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="entity-popover-label">Short Description / Role Summary (shown in hover card, Cast List & Glossary)</label>
                      <input
                        className="input"
                        value={editShortDesc}
                        onChange={(e) => setEditShortDesc(e.target.value)}
                        placeholder="e.g. Chief Archivist of the Eastern Library; pragmatic and fiercely observant."
                      />
                    </div>

                    <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={editIncludeCastList}
                          onChange={(e) => setEditIncludeCastList(e.target.checked)}
                        />
                        Include in exported {editKind === 'character' ? 'Cast of Characters' : 'Glossary'}
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={editIncludeIndex}
                          onChange={(e) => setEditIncludeIndex(e.target.checked)}
                        />
                        Generate back-of-book LaTeX index entries (<code>\index</code>)
                      </label>
                    </div>

                    {/* 2. Name Variants & Aliases */}
                    <section className="entity-sheet-section">
                      <div className="entity-sheet-section-head">
                        <div>
                          <strong>Name Variants & Aliases</strong>
                          <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                            Switch between forms like first name, full name, or title per call site without losing single-source sync.
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setEditVariants((prev) => [
                              ...prev,
                              { id: crypto.randomUUID(), label: '', value: '' },
                            ])
                          }
                        >
                          <Plus size={12} /> Add Variant
                        </button>
                      </div>

                      {editVariants.map((v, idx) => (
                        <div key={v.id} style={{ display: 'grid', gridTemplateColumns: '150px 1fr auto', gap: 8, alignItems: 'center' }}>
                          <input
                            className="input"
                            placeholder="Label (e.g. Full Name)"
                            value={v.label}
                            onChange={(e) =>
                              setEditVariants((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                              )
                            }
                          />
                          <input
                            className="input"
                            placeholder="Rendered text (e.g. Dr. Elena Vance)"
                            value={v.value}
                            onChange={(e) =>
                              setEditVariants((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, value: e.target.value } : item))
                              )
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setEditVariants((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}

                      <div>
                        <label className="entity-popover-label">Aliases (comma-separated, used for Unlinked Mentions scan)</label>
                        <input
                          className="input"
                          value={editAliasesText}
                          onChange={(e) => setEditAliasesText(e.target.value)}
                          placeholder="e.g. The Archivist, Ellie"
                        />
                      </div>
                    </section>

                    {/* 3. Structured Attributes */}
                    <section className="entity-sheet-section">
                      <div className="entity-sheet-section-head">
                        <strong>Structured Attributes</strong>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                              const existingKeys = new Set(editAttributes.map((a) => a.key.toLowerCase()));
                              const additions = ATTRIBUTE_PRESETS[editKind]
                                .filter((k) => !existingKeys.has(k.toLowerCase()))
                                .map((k) => ({ key: k, value: '' }));
                              if (additions.length > 0) setEditAttributes((prev) => [...prev, ...additions]);
                            }}
                          >
                            <Sparkles size={12} /> + {editKind.charAt(0).toUpperCase() + editKind.slice(1)} Fields
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditAttributes((prev) => [...prev, { key: '', value: '' }])}
                          >
                            <Plus size={12} /> Add Field
                          </button>
                        </div>
                      </div>

                      {editAttributes.length === 0 && (
                        <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                          No custom fields yet. Click "+ {editKind.charAt(0).toUpperCase() + editKind.slice(1)} Fields" for a starter template.
                        </div>
                      )}

                      {editAttributes.map((attr, idx) => (
                        <div key={idx} style={{ display: 'grid', gridTemplateColumns: '170px 1fr auto', gap: 8, alignItems: 'center' }}>
                          <input
                            className="input"
                            placeholder="Field name"
                            value={attr.key}
                            onChange={(e) =>
                              setEditAttributes((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, key: e.target.value } : item))
                              )
                            }
                          />
                          <input
                            className="input"
                            placeholder="Value"
                            value={attr.value}
                            onChange={(e) =>
                              setEditAttributes((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, value: e.target.value } : item))
                              )
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setEditAttributes((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </section>

                    {/* 4. Relationships */}
                    <section className="entity-sheet-section">
                      <div className="entity-sheet-section-head">
                        <strong>Relationships</strong>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={entities.length < 2}
                          onClick={() => {
                            const fallbackTarget = entities.find((e) => e.id !== selected.id)?.id ?? '';
                            setEditRelationships((prev) => [
                              ...prev,
                              { id: crypto.randomUUID(), targetEntityId: fallbackTarget, label: '' },
                            ]);
                          }}
                        >
                          <Plus size={12} /> Add Relationship
                        </button>
                      </div>

                      {editRelationships.map((rel, idx) => (
                        <div key={rel.id} style={{ display: 'grid', gridTemplateColumns: '170px 1fr auto', gap: 8, alignItems: 'center' }}>
                          <input
                            className="input"
                            placeholder="e.g. mentor of, located in"
                            value={rel.label}
                            onChange={(e) =>
                              setEditRelationships((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                              )
                            }
                          />
                          <select
                            className="select"
                            value={rel.targetEntityId}
                            onChange={(e) =>
                              setEditRelationships((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, targetEntityId: e.target.value } : item))
                              )
                            }
                          >
                            {entities
                              .filter((e) => e.id !== selected.id)
                              .map((e) => (
                                <option key={e.id} value={e.id}>
                                  {e.name} ({e.kind})
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setEditRelationships((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}

                      {incomingRelationships.length > 0 && (
                        <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                          <span>Referenced by:</span>
                          {incomingRelationships.map((inc, idx) => (
                            <button
                              key={idx}
                              type="button"
                              className="variant-pill"
                              onClick={() => selectEntity(inc.source)}
                            >
                              {inc.source.name} ({inc.label})
                            </button>
                          ))}
                        </div>
                      )}
                    </section>

                    {/* 5. Chapter Milestones */}
                    <section className="entity-sheet-section">
                      <div className="entity-sheet-section-head">
                        <div>
                          <strong>State / Knowledge Milestones</strong>
                          <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                            Pinned to sections so hovering in a later chapter reminds you what happened up to that point.
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={docOptions.length === 0}
                          onClick={() =>
                            setEditMilestones((prev) => [
                              ...prev,
                              { id: crypto.randomUUID(), docId: docOptions[0]?.id ?? '', summary: '' },
                            ])
                          }
                        >
                          <Plus size={12} /> Add Milestone
                        </button>
                      </div>

                      {editMilestones.map((m, idx) => (
                        <div key={m.id} style={{ display: 'grid', gridTemplateColumns: '210px 1fr auto', gap: 8, alignItems: 'center' }}>
                          <select
                            className="select"
                            value={m.docId}
                            onChange={(e) =>
                              setEditMilestones((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, docId: e.target.value } : item))
                              )
                            }
                          >
                            {docOptions.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.label}
                              </option>
                            ))}
                          </select>
                          <input
                            className="input"
                            placeholder="What changed or what they learned here…"
                            value={m.summary}
                            onChange={(e) =>
                              setEditMilestones((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, summary: e.target.value } : item))
                              )
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setEditMilestones((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </section>

                    {/* 6. Notes */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <label className="entity-popover-label" style={{ marginBottom: 0 }}>
                          Notes & Background
                        </label>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setMentionsInitialEntityId(selected.id);
                            setActiveTab('mentions');
                          }}
                        >
                          <Link2 size={12} /> Scan Unlinked Mentions for "{selected.name}"
                        </button>
                      </div>
                      <textarea
                        className="textarea"
                        rows={4}
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Character arc, backstory, timeline details, or definitions…"
                      />
                    </div>

                    {/* 7. Rich Where Used (Paths & Context Snippets) */}
                    {(entityUsage[selected.id]?.locations?.length ?? 0) > 0 && (
                      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink-muted)' }}>
                          Referenced {entityUsage[selected.id].count}× across{' '}
                          {entityUsage[selected.id].locations.length} section(s)
                        </div>
                        {entityUsage[selected.id].locations.map((loc) => (
                          <div key={loc.docId} className="mention-card">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                                <strong style={{ fontSize: 13 }}>{loc.path}</strong>
                                <span className="block-used-pill is-reused">{loc.count}×</span>
                              </span>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => handleJumpToDoc(loc.docId)}
                              >
                                <ExternalLink size={12} /> Open Section
                              </button>
                            </div>
                            {(loc.snippets?.length ?? 0) > 0 && (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                                {loc.snippets!.map((snip, sIdx) => (
                                  <div key={sIdx} style={{ fontSize: 12.5, color: 'var(--ink-muted)', fontStyle: 'italic' }}>
                                    “{snip}”
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ color: 'var(--ink-muted)', fontSize: 14 }}>
                    Select an entity on the left (or create one) to manage variants, traits, relationships, milestones, and live manuscript references.
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
