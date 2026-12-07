/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ChevronRight, Grid, Link2, Network, Plus, Search, Users } from 'lucide-react';
import { api, openDedicatedWindow } from '../api';
import {
  Entity,
  EntityAttribute,
  EntityKind,
  EntityMilestone,
  EntityPronouns,
  EntityRelationship,
  EntityVariant,
  UsageLocation,
} from '../types';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { ProjectTopBar } from '../components/ProjectTopBar';
import { EntityPresenceMatrix } from '../components/EntityPresenceMatrix';
import { EntityRelationshipGraph } from '../components/EntityRelationshipGraph';
import { UnlinkedMentionsPanel } from '../components/UnlinkedMentionsPanel';
import { entityPortraitUrl } from '../utils/entityHelpers';
import { flattenDocOptions, KIND_COLORS } from '../features/entities/entityConstants';
import { EntityDirectorySidebar } from '../features/entities/EntityDirectorySidebar';
import { EntityDetailForm } from '../features/entities/EntityDetailForm';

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
  const [editPronouns, setEditPronouns] = useState<EntityPronouns | undefined>(undefined);
  const [editAttributes, setEditAttributes] = useState<EntityAttribute[]>([]);
  const [editRelationships, setEditRelationships] = useState<EntityRelationship[]>([]);
  const [editMilestones, setEditMilestones] = useState<EntityMilestone[]>([]);
  const [editIncludeCastList, setEditIncludeCastList] = useState(false);
  const [editIncludeIndex, setEditIncludeIndex] = useState(false);

  const [mentionsInitialEntityId, setMentionsInitialEntityId] = useState('');
  const [banner, setBanner] = useState<string | null>(null);
  const [pronounReview, setPronounReview] = useState<{
    entityName: string;
    locations: UsageLocation[];
  } | null>(null);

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
    setEditPronouns(e.pronouns ? { ...e.pronouns } : undefined);
    setEditAttributes((e.attributes ?? []).map((a) => ({ ...a })));
    setEditRelationships((e.relationships ?? []).map((r) => ({ ...r })));
    setEditMilestones((e.milestones ?? []).map((m) => ({ ...m })));
    setEditIncludeCastList(Boolean(e.includeInCastList));
    setEditIncludeIndex(Boolean(e.includeInIndex));
    setBanner(null);
    setPronounReview(null);
  }, []);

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
    const prevPronounsKey = JSON.stringify(selected.pronouns ?? null);
    const nextPronounsKey = JSON.stringify(editKind === 'character' ? editPronouns ?? null : null);
    const pronounsChanged = prevPronounsKey !== nextPronounsKey;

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
      pronouns: editKind === 'character' ? editPronouns ?? null : null,
      attributes: editAttributes.filter((a) => a.key.trim() || a.value.trim()),
      relationships: editRelationships.filter((r) => r.targetEntityId && r.label.trim()),
      milestones: editMilestones.filter((m) => m.docId && m.summary.trim()),
      includeInCastList: editIncludeCastList,
      includeInIndex: editIncludeIndex,
    } as Partial<Entity>);
    const usage = entityUsage[selected.id];
    setBanner(
      `Saved "${updated.entity.name}" — synced across ${usage?.count ?? 0} reference(s) in ${usage?.docIds.length ?? 0} document(s).`
    );
    if (pronounsChanged && (usage?.locations?.length ?? 0) > 0) {
      setPronounReview({
        entityName: updated.entity.name,
        locations: usage!.locations,
      });
    } else {
      setPronounReview(null);
    }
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
    editPronouns,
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
              <EntityDirectorySidebar
                projectId={project.id}
                groupedFolders={groupedFolders}
                collapsedFolders={collapsedFolders}
                selectedId={selected?.id}
                entityUsage={entityUsage}
                onToggleFolder={toggleFolder}
                onSelectEntity={selectEntity}
              />

              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {selected ? (
                  <>
                    {pronounReview && (
                      <div
                        className="card"
                        style={{
                          padding: '10px 14px',
                          background: 'var(--accent-soft)',
                          borderColor: 'var(--accent)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <strong style={{ fontSize: 13 }}>
                            Pronouns updated for {pronounReview.entityName} — review {pronounReview.locations.length} section(s) for verb/grammar agreement
                          </strong>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setPronounReview(null)}
                          >
                            Dismiss
                          </button>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {pronounReview.locations.slice(0, 6).map((loc) => (
                            <div
                              key={loc.docId}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: 10,
                                fontSize: 12.5,
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <strong>{loc.path}</strong> ({loc.count}×)
                                {loc.snippets && loc.snippets.length > 0 && (
                                  <div style={{ color: 'var(--ink-muted)', fontSize: 12 }}>
                                    “{loc.snippets[0]}”
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => handleJumpToDoc(loc.docId)}
                              >
                                Review
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    <EntityDetailForm
                      selected={selected}
                      entities={entities}
                      entityUsage={entityUsage}
                      portraitSrc={portraitSrc}
                      banner={banner}
                      docOptions={docOptions}
                      incomingRelationships={incomingRelationships}
                      editName={editName}
                      setEditName={setEditName}
                      editKind={editKind}
                      setEditKind={setEditKind}
                      editFolder={editFolder}
                      setEditFolder={setEditFolder}
                      editColor={editColor}
                      setEditColor={setEditColor}
                      editShortDesc={editShortDesc}
                      setEditShortDesc={setEditShortDesc}
                      editNotes={editNotes}
                      setEditNotes={setEditNotes}
                      editAliasesText={editAliasesText}
                      setEditAliasesText={setEditAliasesText}
                      editVariants={editVariants}
                      setEditVariants={setEditVariants}
                      editPronouns={editPronouns}
                      setEditPronouns={setEditPronouns}
                      editAttributes={editAttributes}
                      setEditAttributes={setEditAttributes}
                      editRelationships={editRelationships}
                      setEditRelationships={setEditRelationships}
                      editMilestones={editMilestones}
                      setEditMilestones={setEditMilestones}
                      editIncludeCastList={editIncludeCastList}
                      setEditIncludeCastList={setEditIncludeCastList}
                      editIncludeIndex={editIncludeIndex}
                      setEditIncludeIndex={setEditIncludeIndex}
                      onSave={handleSave}
                      onDelete={async () => {
                        const count = entityUsage[selected.id]?.count ?? 0;
                        const note =
                          count > 0
                            ? ` Its ${count} inline reference(s) will be converted to plain text and any portrait figure blocks removed.`
                            : '';
                        if (!confirm(`Are you sure you want to delete entity "${selected.name}"?${note}`)) return;
                        const res = await api.deleteEntity(project.id, selected.id);
                        setSelected(null);
                        setPronounReview(null);
                        setSearchParams({}, { replace: true });
                        broadcastLocalSync(project.id, 'entities');
                        if ((res.updatedDocIds?.length ?? 0) > 0) {
                          broadcastLocalSync(project.id, 'doc');
                          broadcastLocalSync(project.id, 'project');
                        }
                        await refreshAll();
                      }}
                      onUploadPortrait={async (file) => {
                        const res = await api.uploadEntityPortrait(project.id, selected.id, file);
                        setSelected(res.entity);
                        broadcastLocalSync(project.id, 'entities');
                        await refreshAll();
                      }}
                      onDeletePortrait={async () => {
                        const res = await api.deleteEntityPortrait(project.id, selected.id);
                        setSelected(res.entity);
                        broadcastLocalSync(project.id, 'entities');
                        await refreshAll();
                      }}
                      onSelectEntity={selectEntity}
                      onScanMentions={(id) => {
                        setMentionsInitialEntityId(id);
                        setActiveTab('mentions');
                      }}
                      onJumpToDoc={handleJumpToDoc}
                    />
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
