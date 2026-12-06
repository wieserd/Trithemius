import { Entity, EntityKind } from '../../types';

interface EntityPickerModalProps {
  query: string;
  onChangeQuery: (value: string) => void;
  entityKindFilter: 'all' | EntityKind;
  onChangeKindFilter: (filter: 'all' | EntityKind) => void;
  newEntityKind: EntityKind;
  onChangeNewEntityKind: (kind: EntityKind) => void;
  entities: Entity[];
  onInsert: (entity: Entity, variantId?: string) => void;
  onCreateAndInsert: () => void;
  onClose: () => void;
}

export function EntityPickerModal({
  query,
  onChangeQuery,
  entityKindFilter,
  onChangeKindFilter,
  newEntityKind,
  onChangeNewEntityKind,
  entities,
  onInsert,
  onCreateAndInsert,
  onClose,
}: EntityPickerModalProps) {
  const trimmed = query.trim();
  const hasExactMatch = entities.some((e) => e.name.toLowerCase() === trimmed.toLowerCase());

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            padding: 14,
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <input
            autoFocus
            className="input"
            placeholder={
              entityKindFilter === 'character'
                ? 'Search character or type a new character name…'
                : 'Search entity or type a new name (e.g. Protagonist, Elena)…'
            }
            value={query}
            onChange={(e) => onChangeQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter') {
                if (entities.length > 0) onInsert(entities[0]);
                else onCreateAndInsert();
              }
            }}
          />
          <div className="segmented-control" style={{ alignSelf: 'flex-start' }}>
            <button
              type="button"
              className={`seg-btn ${entityKindFilter === 'character' ? 'active' : ''}`}
              onClick={() => {
                onChangeKindFilter('character');
                onChangeNewEntityKind('character');
              }}
            >
              Characters
            </button>
            <button
              type="button"
              className={`seg-btn ${entityKindFilter === 'all' ? 'active' : ''}`}
              onClick={() => onChangeKindFilter('all')}
            >
              All Entities
            </button>
          </div>
        </div>

        <div style={{ maxHeight: 300, overflowY: 'auto' }}>
          {entities.map((ent) => (
            <div
              key={ent.id}
              className="miller-item"
              style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}
              onClick={() => onInsert(ent)}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span>
                  <strong style={{ color: ent.color }}>{ent.name}</strong>{' '}
                  <span className="badge">{ent.kind}</span>
                  {ent.folder && <span className="badge" style={{ marginLeft: 4 }}>{ent.folder}</span>}
                </span>
                <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Insert</span>
              </div>
              {(ent.variants?.length ?? 0) > 0 && (
                <div
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {ent.variants!.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      className="variant-pill"
                      onClick={() => onInsert(ent, v.id)}
                    >
                      {v.label ? `${v.label}: ` : ''}
                      {v.value}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {trimmed && !hasExactMatch && (
            <div
              style={{
                padding: 12,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                background: 'var(--bg)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 13 }}>Create "{trimmed}" as</span>
                <select
                  className="select"
                  style={{ width: 'auto', padding: '4px 8px' }}
                  value={newEntityKind}
                  onChange={(e) => onChangeNewEntityKind(e.target.value as EntityKind)}
                >
                  <option value="character">Character</option>
                  <option value="place">Place</option>
                  <option value="concept">Concept</option>
                  <option value="term">Term</option>
                </select>
              </div>
              <button type="button" className="btn btn-accent btn-sm" onClick={onCreateAndInsert}>
                Create & Insert
              </button>
            </div>
          )}
          {entities.length === 0 && !trimmed && (
            <div style={{ padding: 20, color: 'var(--ink-muted)', fontSize: 13 }}>
              No entities yet. Type a name above to create one on the fly!
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
