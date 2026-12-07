/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useRef, useState } from 'react';
import { Camera, Check, ExternalLink, Link2, Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  Entity,
  EntityAttribute,
  EntityKind,
  EntityMilestone,
  EntityPronouns,
  EntityRelationship,
  EntityVariant,
  PronounPresetId,
  PronounSlot,
  UsageStat,
} from '../../types';
import { PRONOUN_PRESETS, PRONOUN_SLOT_LABELS } from '../../utils/entityHelpers';
import { ATTRIBUTE_PRESETS } from './entityConstants';

interface EntityDetailFormProps {
  selected: Entity;
  entities: Entity[];
  entityUsage: Record<string, UsageStat>;
  portraitSrc: string | null;
  banner: string | null;
  docOptions: Array<{ id: string; label: string }>;
  incomingRelationships: Array<{ source: Entity; label: string }>;
  editName: string;
  setEditName: (v: string) => void;
  editKind: EntityKind;
  setEditKind: (v: EntityKind) => void;
  editFolder: string;
  setEditFolder: (v: string) => void;
  editColor: string;
  setEditColor: (v: string) => void;
  editShortDesc: string;
  setEditShortDesc: (v: string) => void;
  editNotes: string;
  setEditNotes: (v: string) => void;
  editAliasesText: string;
  setEditAliasesText: (v: string) => void;
  editVariants: EntityVariant[];
  setEditVariants: React.Dispatch<React.SetStateAction<EntityVariant[]>>;
  editPronouns: EntityPronouns | undefined;
  setEditPronouns: React.Dispatch<React.SetStateAction<EntityPronouns | undefined>>;
  editAttributes: EntityAttribute[];
  setEditAttributes: React.Dispatch<React.SetStateAction<EntityAttribute[]>>;
  editRelationships: EntityRelationship[];
  setEditRelationships: React.Dispatch<React.SetStateAction<EntityRelationship[]>>;
  editMilestones: EntityMilestone[];
  setEditMilestones: React.Dispatch<React.SetStateAction<EntityMilestone[]>>;
  editIncludeCastList: boolean;
  setEditIncludeCastList: (v: boolean) => void;
  editIncludeIndex: boolean;
  setEditIncludeIndex: (v: boolean) => void;
  onSave: () => Promise<void>;
  onDelete: () => Promise<void>;
  onUploadPortrait: (file: File) => Promise<void>;
  onDeletePortrait: () => Promise<void>;
  onSelectEntity: (entity: Entity) => void;
  onScanMentions: (entityId: string) => void;
  onJumpToDoc: (docId: string) => void;
}

export function EntityDetailForm({
  selected,
  entities,
  entityUsage,
  portraitSrc,
  banner,
  docOptions,
  incomingRelationships,
  editName,
  setEditName,
  editKind,
  setEditKind,
  editFolder,
  setEditFolder,
  editColor,
  setEditColor,
  editShortDesc,
  setEditShortDesc,
  editNotes,
  setEditNotes,
  editAliasesText,
  setEditAliasesText,
  editVariants,
  setEditVariants,
  editPronouns,
  setEditPronouns,
  editAttributes,
  setEditAttributes,
  editRelationships,
  setEditRelationships,
  editMilestones,
  setEditMilestones,
  editIncludeCastList,
  setEditIncludeCastList,
  editIncludeIndex,
  setEditIncludeIndex,
  onSave,
  onDelete,
  onUploadPortrait,
  onDeletePortrait,
  onSelectEntity,
  onScanMentions,
  onJumpToDoc,
}: EntityDetailFormProps) {
  const [portraitDragOver, setPortraitDragOver] = useState(false);
  const portraitInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div
          style={{ display: 'flex', alignItems: 'center', gap: 14 }}
          onDragOver={(e) => {
            if (Array.from(e.dataTransfer.types).includes('Files')) {
              e.preventDefault();
              setPortraitDragOver(true);
            }
          }}
          onDragLeave={() => setPortraitDragOver(false)}
          onDrop={(e) => {
            setPortraitDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f && f.type.startsWith('image/')) {
              e.preventDefault();
              void onUploadPortrait(f);
            }
          }}
        >
          <div
            style={{ position: 'relative', cursor: 'pointer' }}
            className={portraitDragOver ? 'is-drag-over' : undefined}
            onClick={() => portraitInputRef.current?.click()}
            title="Click or drop an image to upload portrait"
          >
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
                  ref={portraitInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.gif,image/*"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    await onUploadPortrait(f);
                  }}
                />
              </label>
              {portraitSrc && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void onDeletePortrait()}>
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
            onClick={() => void onSave()}
            title="Save Entity Sheet (⌘S / Ctrl+S)"
          >
            <Check size={14} /> Save Sheet (⌘S)
          </button>
          <button type="button" className="btn btn-danger btn-sm" onClick={() => void onDelete()}>
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {banner && <div style={{ color: 'var(--ok)', fontSize: 13 }}>{banner}</div>}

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
          <label className="entity-popover-label">Aliases (comma-separated, insertable & used for Unlinked Mentions)</label>
          <input
            className="input"
            value={editAliasesText}
            onChange={(e) => setEditAliasesText(e.target.value)}
            placeholder="e.g. The Archivist, Ellie"
          />
        </div>
      </section>

      {editKind === 'character' && (
        <section className="entity-sheet-section">
          <div className="entity-sheet-section-head">
            <div>
              <strong>Gender & Pronouns</strong>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                Linked pronouns preserve sentence case and update everywhere automatically when changed.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`variant-pill ${!editPronouns ? 'active' : ''}`}
                onClick={() => setEditPronouns(undefined)}
              >
                None
              </button>
              {(['she-her', 'he-him', 'they-them', 'de-sie', 'de-er'] as Exclude<PronounPresetId, 'custom'>[]).map(
                (pid) => {
                  const preset = PRONOUN_PRESETS[pid];
                  return (
                    <button
                      key={pid}
                      type="button"
                      className={`variant-pill ${editPronouns?.preset === pid ? 'active' : ''}`}
                      onClick={() => setEditPronouns({ ...preset })}
                    >
                      {preset.subject} / {preset.object}
                    </button>
                  );
                }
              )}
              <button
                type="button"
                className={`variant-pill ${editPronouns?.preset === 'custom' ? 'active' : ''}`}
                onClick={() =>
                  setEditPronouns(
                    editPronouns
                      ? { ...editPronouns, preset: 'custom' }
                      : {
                          preset: 'custom',
                          genderLabel: '',
                          subject: '',
                          object: '',
                          possessive: '',
                          possessivePronoun: '',
                          reflexive: '',
                        }
                  )
                }
              >
                Custom
              </button>
            </div>
          </div>

          {editPronouns && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
              <div>
                <label className="entity-popover-label">Gender Label</label>
                <input
                  className="input"
                  value={editPronouns.genderLabel ?? ''}
                  onChange={(e) =>
                    setEditPronouns((prev) =>
                      prev ? { ...prev, genderLabel: e.target.value } : prev
                    )
                  }
                  placeholder="e.g. Female"
                />
              </div>
              {(
                ['subject', 'object', 'possessive', 'possessivePronoun', 'reflexive'] as PronounSlot[]
              ).map((slot) => (
                <div key={slot}>
                  <label className="entity-popover-label">{PRONOUN_SLOT_LABELS[slot].label}</label>
                  <input
                    className="input"
                    value={editPronouns[slot] ?? ''}
                    onChange={(e) =>
                      setEditPronouns((prev) =>
                        prev ? { ...prev, preset: 'custom', [slot]: e.target.value } : prev
                      )
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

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
                onClick={() => onSelectEntity(inc.source)}
              >
                {inc.source.name} ({inc.label})
              </button>
            ))}
          </div>
        )}
      </section>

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

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <label className="entity-popover-label" style={{ marginBottom: 0 }}>
            Notes & Background
          </label>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onScanMentions(selected.id)}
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
                  onClick={() => onJumpToDoc(loc.docId)}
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
  );
}
