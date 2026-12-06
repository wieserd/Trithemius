import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ChevronRight, Plus, Trash2, Check, ExternalLink } from 'lucide-react';
import { api, openDedicatedWindow } from '../api';
import { Entity, EntityKind } from '../types';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { ProjectTopBar } from '../components/ProjectTopBar';

const KIND_COLORS: Record<EntityKind, string> = {
  character: '#2F5D8A',
  place: '#2E6F40',
  concept: '#6D4FA8',
  term: '#9A5B13',
};

export function EntitiesPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { project, entities, entityUsage, loading, error, refreshAll } = useProjectSync(projectId);

  const [filterKind, setFilterKind] = useState<'all' | EntityKind>('all');
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<EntityKind>('character');
  const [selected, setSelected] = useState<Entity | null>(null);
  const [editName, setEditName] = useState('');
  const [editKind, setEditKind] = useState<EntityKind>('character');
  const [editNotes, setEditNotes] = useState('');
  const [editColor, setEditColor] = useState('#2F5D8A');
  const [banner, setBanner] = useState<string | null>(null);

  if (loading) return <div style={{ padding: 40, color: 'var(--ink-muted)' }}>Loading entities…</div>;
  if (error || !project) return <div style={{ padding: 40, color: 'var(--danger)' }}>{error || 'Project not found'}</div>;

  const filtered = entities.filter((e) => filterKind === 'all' || e.kind === filterKind);

  const selectEntity = (e: Entity) => {
    setSelected(e);
    setEditName(e.name);
    setEditKind(e.kind);
    setEditNotes(e.notes);
    setEditColor(e.color || KIND_COLORS[e.kind]);
    setBanner(null);
  };

  const handleCreate = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!newName.trim()) return;
    const { entity } = await api.createEntity(project.id, {
      name: newName,
      kind: newKind,
      color: KIND_COLORS[newKind],
    });
    setNewName('');
    broadcastLocalSync(project.id, 'entities');
    await refreshAll();
    selectEntity(entity);
  };

  const handleSave = async () => {
    if (!selected) return;
    const updated = await api.updateEntity(project.id, selected.id, {
      name: editName,
      kind: editKind,
      notes: editNotes,
      color: editColor,
    });
    const usage = entityUsage[selected.id];
    setBanner(
      `Saved "${updated.entity.name}" — live across ${usage?.count ?? 0} reference(s) in ${usage?.docIds.length ?? 0} document(s).`
    );
    setSelected(updated.entity);
    broadcastLocalSync(project.id, 'entities');
    await refreshAll();
  };

  return (
    <div className="app-shell">
      <ProjectTopBar
        projectId={project.id}
        active="entities"
        breadcrumb={
          <>
            <span>{project.title}</span>
            <ChevronRight size={13} />
            <strong>Entities & Variables</strong>
          </>
        }
      />

      <main style={{ padding: 20, maxWidth: 1120, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', gap: 6 }}>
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
          </div>

          <form onSubmit={handleCreate} style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              style={{ width: 220 }}
              placeholder="New character, place, term…"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <select
              className="select"
              style={{ width: 130 }}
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
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            {filtered.map((e) => {
              const u = entityUsage[e.id]?.count ?? 0;
              return (
                <div
                  key={e.id}
                  className={`miller-item ${selected?.id === e.id ? 'selected' : ''}`}
                  onClick={() => selectEntity(e)}
                >
                  <span>
                    <strong style={{ color: e.color }}>{e.name}</strong>{' '}
                    <span className="badge">{e.kind}</span>
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{u}×</span>
                </div>
              );
            })}
            {filtered.length === 0 && (
              <div style={{ padding: 20, color: 'var(--ink-muted)', fontSize: 13 }}>
                No entities yet. Create a placeholder (like "Protagonist") and rename it later — all references update automatically.
              </div>
            )}
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {selected ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ margin: 0, fontSize: 17 }}>Edit Entity</h3>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={async () => {
                      if (!confirm(`Are you sure you want to delete entity "${selected.name}"?`)) return;
                      await api.deleteEntity(project.id, selected.id);
                      setSelected(null);
                      broadcastLocalSync(project.id, 'entities');
                      await refreshAll();
                    }}
                  >
                    <Trash2 size={13} /> Delete
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 150px 70px', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Display Name (live everywhere)</label>
                    <input className="input" value={editName} onChange={(e) => setEditName(e.target.value)} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Kind</label>
                    <select className="select" value={editKind} onChange={(e) => setEditKind(e.target.value as EntityKind)}>
                      <option value="character">Character</option>
                      <option value="place">Place</option>
                      <option value="concept">Concept</option>
                      <option value="term">Term</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Color</label>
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
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Notes & Background</label>
                  <textarea
                    className="textarea"
                    rows={5}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Character traits, timeline notes, or definitions…"
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <button type="button" className="btn btn-accent" onClick={handleSave}>
                    <Check size={14} /> Save & Update All References
                  </button>
                  <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    Used {entityUsage[selected.id]?.count ?? 0} time(s)
                  </span>
                </div>

                {banner && <div style={{ color: 'var(--ok)', fontSize: 13 }}>{banner}</div>}

                {(entityUsage[selected.id]?.docIds.length ?? 0) > 0 && (
                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 8 }}>
                      Referenced In Documents
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {entityUsage[selected.id].docIds.map((dId) => (
                        <button
                          key={dId}
                          type="button"
                          className="btn btn-sm"
                          onClick={() => openDedicatedWindow(`/project/${project.id}/write/${dId}`, `trithemius-write-${project.id}`)}
                        >
                          <ExternalLink size={12} /> Open Section
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div style={{ color: 'var(--ink-muted)', fontSize: 14 }}>
                Select an entity on the left to inspect or rename it across the entire manuscript.
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
