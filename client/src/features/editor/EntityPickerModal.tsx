/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Image as ImageIcon } from 'lucide-react';
import { Entity, EntityInsertSpec, EntityKind, PronounSlot } from '../../types';
import {
  capitalizeWord,
  entityPortraitUrl,
  getInsertableEntityFields,
} from '../../utils/entityHelpers';

interface EntityPickerModalProps {
  projectId: string;
  query: string;
  onChangeQuery: (value: string) => void;
  entityKindFilter: 'all' | EntityKind;
  onChangeKindFilter: (filter: 'all' | EntityKind) => void;
  newEntityKind: EntityKind;
  onChangeNewEntityKind: (kind: EntityKind) => void;
  entities: Entity[];
  recentEntityIds?: string[];
  onInsert: (spec: EntityInsertSpec) => void;
  onCreateAndInsert: () => void;
  onClose: () => void;
}

const PRONOUN_SLOTS: PronounSlot[] = [
  'subject',
  'object',
  'possessive',
  'possessivePronoun',
  'reflexive',
];

export function EntityPickerModal({
  projectId,
  query,
  onChangeQuery,
  entityKindFilter,
  onChangeKindFilter,
  newEntityKind,
  onChangeNewEntityKind,
  entities,
  recentEntityIds = [],
  onInsert,
  onCreateAndInsert,
  onClose,
}: EntityPickerModalProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const recentRank = useMemo(() => {
    const map = new Map<string, number>();
    recentEntityIds.forEach((id, i) => map.set(id, i));
    return map;
  }, [recentEntityIds]);

  const rawTrimmed = query.trim();
  const dotIdx = rawTrimmed.indexOf('.');
  const isDotMode = dotIdx > 0;
  const entitySearchTerm = (isDotMode ? rawTrimmed.slice(0, dotIdx) : rawTrimmed).trim().toLowerCase();
  const fieldSearchTerm = (isDotMode ? rawTrimmed.slice(dotIdx + 1) : '').trim().toLowerCase();

  // Direct pronoun shorthand when typing e.g. @she, @her, @he, @sie, @er
  const pronounMatches = useMemo(() => {
    if (isDotMode || !rawTrimmed || rawTrimmed.length > 14) return [];
    const lower = rawTrimmed.toLowerCase();
    const isCap = rawTrimmed.charAt(0) === rawTrimmed.charAt(0).toUpperCase() && rawTrimmed.charAt(0) !== rawTrimmed.charAt(0).toLowerCase();
    const hits: Array<{ entity: Entity; slot: PronounSlot; rendered: string; spec: EntityInsertSpec }> = [];

    const sortedEntities = [...entities].sort((a, b) => {
      const ra = recentRank.get(a.id) ?? 9999;
      const rb = recentRank.get(b.id) ?? 9999;
      return ra - rb;
    });

    for (const ent of sortedEntities) {
      if (entityKindFilter !== 'all' && ent.kind !== entityKindFilter) continue;
      if (!ent.pronouns) continue;
      for (const slot of PRONOUN_SLOTS) {
        const val = ent.pronouns[slot]?.trim();
        if (val && val.toLowerCase() === lower) {
          hits.push({
            entity: ent,
            slot,
            rendered: isCap ? capitalizeWord(val) : val,
            spec: { entityId: ent.id, field: 'pronoun', pronounSlot: slot, capitalize: isCap },
          });
          break;
        }
      }
    }
    return hits;
  }, [isDotMode, rawTrimmed, entities, entityKindFilter, recentRank]);

  const filteredEntities = useMemo(() => {
    const list = entities.filter((e) => {
      if (entityKindFilter !== 'all' && e.kind !== entityKindFilter) return false;
      if (!entitySearchTerm) return true;
      const hay = [
        e.name,
        e.folder ?? '',
        ...(e.aliases ?? []),
        ...(e.variants ?? []).map((v) => v.value),
        ...(e.attributes ?? []).map((a) => `${a.key} ${a.value}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(entitySearchTerm);
    });

    return list.sort((a, b) => {
      const ra = recentRank.get(a.id) ?? 9999;
      const rb = recentRank.get(b.id) ?? 9999;
      if (ra !== rb) return ra - rb;
      return a.name.localeCompare(b.name);
    });
  }, [entities, entityKindFilter, entitySearchTerm, recentRank]);

  const dotTopFieldSpec = useMemo(() => {
    if (!isDotMode || filteredEntities.length === 0) return null;
    const targetEnt = filteredEntities[0];
    const fields = getInsertableEntityFields(targetEnt).filter((f) => {
      if (!fieldSearchTerm) return true;
      return (
        f.label.toLowerCase().includes(fieldSearchTerm) ||
        f.value.toLowerCase().includes(fieldSearchTerm) ||
        f.category.toLowerCase().includes(fieldSearchTerm)
      );
    });
    return fields[0]?.spec ?? { entityId: targetEnt.id, field: 'name' };
  }, [isDotMode, filteredEntities, fieldSearchTerm]);

  const hasExactMatch = entities.some((e) => e.name.toLowerCase() === rawTrimmed.toLowerCase());

  const toggleExpand = (entityId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(entityId)) next.delete(entityId);
      else next.add(entityId);
      return next;
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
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
                ? 'Search character, "she"/"her", or Name.field (e.g. Anna.she)…'
                : 'Search entity, alias, "she"/"he", or Name.field (e.g. Anna.eye)…'
            }
            value={query}
            onChange={(e) => onChangeQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter') {
                e.preventDefault();
                if (pronounMatches.length > 0) {
                  onInsert(pronounMatches[0].spec);
                } else if (dotTopFieldSpec) {
                  onInsert(dotTopFieldSpec);
                } else if (filteredEntities.length > 0) {
                  onInsert({ entityId: filteredEntities[0].id, field: 'name' });
                } else if (rawTrimmed && !isDotMode) {
                  onCreateAndInsert();
                }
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

        <div style={{ maxHeight: 340, overflowY: 'auto' }}>
          {pronounMatches.length > 0 && (
            <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)', background: 'var(--bg)' }}>
              <div className="entity-popover-label" style={{ marginBottom: 6 }}>
                Quick Pronoun Insert (Enter for first match)
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {pronounMatches.slice(0, 6).map((hit, i) => (
                  <button
                    key={`${hit.entity.id}-${hit.slot}`}
                    type="button"
                    className={`variant-pill ${i === 0 ? 'active' : ''}`}
                    onClick={() => onInsert(hit.spec)}
                  >
                    <strong>{hit.rendered}</strong> → {hit.entity.name}
                    {recentRank.has(hit.entity.id) ? ' (in scene)' : ''}
                  </button>
                ))}
              </div>
            </div>
          )}

          {filteredEntities.map((ent, idx) => {
            const portraitSrc = entityPortraitUrl(projectId, ent.portraitFile);
            const allFields = getInsertableEntityFields(ent);
            const matchingFields = isDotMode
              ? allFields.filter(
                  (f) =>
                    !fieldSearchTerm ||
                    f.label.toLowerCase().includes(fieldSearchTerm) ||
                    f.value.toLowerCase().includes(fieldSearchTerm) ||
                    f.category.toLowerCase().includes(fieldSearchTerm)
                )
              : allFields;
            const showFields = isDotMode || expandedIds.has(ent.id) || idx === 0;
            const nonPrimaryFields = matchingFields.filter((f) => f.field !== 'name');

            return (
              <div
                key={ent.id}
                className="miller-item"
                style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}
                onClick={() => onInsert(dotTopFieldSpec && idx === 0 ? dotTopFieldSpec : { entityId: ent.id, field: 'name' })}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                    {portraitSrc ? (
                      <img src={portraitSrc} alt={ent.name} className="entity-avatar is-xs" />
                    ) : (
                      <span
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: '50%',
                          background: ent.color || '#2F5D8A',
                          flexShrink: 0,
                        }}
                      />
                    )}
                    <strong style={{ color: ent.color }}>{ent.name}</strong>
                    <span className="badge">{ent.kind}</span>
                    {recentRank.has(ent.id) && <span className="badge">in scene</span>}
                    {ent.folder && <span className="badge">{ent.folder}</span>}
                  </span>
                  <span
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {nonPrimaryFields.length > 0 && !isDotMode && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '2px 6px', fontSize: 11 }}
                        onClick={() => toggleExpand(ent.id)}
                        title="Choose alias, pronoun, attribute, or portrait"
                      >
                        {showFields ? <ChevronDown size={12} /> : <ChevronRight size={12} />} Fields
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '2px 8px', fontSize: 11.5 }}
                      onClick={() => onInsert({ entityId: ent.id, field: 'name' })}
                    >
                      Insert
                    </button>
                  </span>
                </div>

                {showFields && nonPrimaryFields.length > 0 && (
                  <div
                    style={{ display: 'flex', flexWrap: 'wrap', gap: 5, paddingLeft: 18 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {nonPrimaryFields.map((f, fIdx) => (
                      <button
                        key={f.key}
                        type="button"
                        className={`variant-pill ${isDotMode && idx === 0 && fIdx === 0 ? 'active' : ''}`}
                        onClick={() => onInsert(f.spec)}
                        title={`${f.category}: ${f.label}`}
                      >
                        {f.field === 'image' ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <ImageIcon size={10} /> Portrait
                          </span>
                        ) : f.category === 'Attribute' ? (
                          `${f.label}: ${f.value}`
                        ) : f.category === 'Alias' ? (
                          `Alias: ${f.value}`
                        ) : f.category === 'Variant' ? (
                          `${f.label !== 'Variant' ? `${f.label}: ` : ''}${f.value}`
                        ) : (
                          f.value
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {rawTrimmed && !isDotMode && !hasExactMatch && pronounMatches.length === 0 && (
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
                <span style={{ fontSize: 13 }}>Create "{rawTrimmed}" as</span>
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

          {filteredEntities.length === 0 && !rawTrimmed && (
            <div style={{ padding: 20, color: 'var(--ink-muted)', fontSize: 13 }}>
              No entities yet. Type a name above to create one on the fly!
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
