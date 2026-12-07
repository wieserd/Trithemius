/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CaseSensitive, Check, ExternalLink, MapPin, Trash2, Unlink, X } from 'lucide-react';
import { api } from '../api';
import { Entity, EntityPronouns, PronounPresetId, UsageStat } from '../types';
import {
  PRONOUN_PRESETS,
  entityPortraitUrl,
  getInsertableEntityFields,
  getMilestonesUpToDoc,
  resolveEntityLabel,
} from '../utils/entityHelpers';
import { broadcastLocalSync } from '../hooks/useProjectSync';

interface InlineEntityPopoverProps {
  projectId: string;
  entity: Entity;
  attrs: Record<string, unknown>;
  usage?: UsageStat;
  currentDocId?: string;
  orderedDocIds?: string[];
  anchorRect: { left: number; top: number; bottom: number };
  onUpdateAttrs: (patch: Record<string, unknown>) => void;
  onUnlinkToPlainText?: () => void;
  onDeleteChip?: () => void;
  onSaved: () => void | Promise<void>;
  onClose: () => void;
  onNavigateToDoc?: (docId: string) => void;
  onOpenSheet?: () => void;
}

export function InlineEntityPopover({
  projectId,
  entity,
  attrs,
  usage,
  currentDocId,
  orderedDocIds = [],
  anchorRect,
  onUpdateAttrs,
  onUnlinkToPlainText,
  onDeleteChip,
  onSaved,
  onClose,
  onNavigateToDoc,
  onOpenSheet,
}: InlineEntityPopoverProps) {
  const [nameDraft, setNameDraft] = useState(entity.name);
  const [shortDescDraft, setShortDescDraft] = useState(entity.shortDescription ?? '');
  const [notesDraft, setNotesDraft] = useState(entity.notes);
  const [pronounsDraft, setPronounsDraft] = useState<EntityPronouns | undefined>(entity.pronouns);
  const [saving, setSaving] = useState(false);
  const [uploadingPortrait, setUploadingPortrait] = useState(false);
  const [dragOverPortrait, setDragOverPortrait] = useState(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const portraitInputRef = useRef<HTMLInputElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => {
      nameInputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const handleSave = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      await api.updateEntity(projectId, entity.id, {
        name: nameDraft.trim() || entity.name,
        kind: entity.kind,
        shortDescription: shortDescDraft,
        notes: notesDraft,
        ...(entity.kind === 'character' ? { pronouns: pronounsDraft ?? null } : {}),
      } as Partial<Entity>);
      broadcastLocalSync(projectId, 'entities');
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }, [
    saving,
    projectId,
    entity.id,
    entity.name,
    entity.kind,
    nameDraft,
    shortDescDraft,
    notesDraft,
    pronounsDraft,
    onSaved,
    onClose,
  ]);

  const handlePortraitUpload = async (file: File) => {
    setUploadingPortrait(true);
    try {
      await api.uploadEntityPortrait(projectId, entity.id, file);
      broadcastLocalSync(projectId, 'entities');
      await onSaved();
    } finally {
      setUploadingPortrait(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        e.stopPropagation();
        void handleSave();
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (popoverRef.current && target && !popoverRef.current.contains(target)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mousedown', onMouseDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onMouseDown, true);
    };
  }, [handleSave, onClose]);

  const placeAbove = anchorRect.bottom + 420 > window.innerHeight && anchorRect.top > 340;
  const left = Math.min(window.innerWidth - 385, Math.max(12, anchorRect.left));
  const top = placeAbove ? Math.max(12, anchorRect.top - 8) : Math.min(window.innerHeight - 16, anchorRect.bottom + 6);
  const portraitSrc = entityPortraitUrl(projectId, entity.portraitFile);
  const milestones = getMilestonesUpToDoc(entity, orderedDocIds, currentDocId);
  const locations = usage?.locations ?? [];

  const activeField = String(attrs.field ?? (attrs.variantId ? 'variant' : 'name'));
  const activeVariantId = String(attrs.variantId ?? '');
  const activeAliasIdx = attrs.aliasIndex !== null && attrs.aliasIndex !== undefined ? Number(attrs.aliasIndex) : -1;
  const activePronounSlot = String(attrs.pronounSlot ?? '');
  const activeAttrKey = String(attrs.attributeKey ?? '');
  const activeCapitalize = attrs.capitalize === true || attrs.capitalize === 'true';

  const textFields = getInsertableEntityFields(entity).filter((f) => f.field !== 'image');

  const isFieldOptionActive = (key: string) => {
    if (key === 'name') return activeField === 'name';
    if (key.startsWith('variant:')) return activeField === 'variant' && activeVariantId === key.slice('variant:'.length);
    if (key.startsWith('alias:')) return activeField === 'alias' && activeAliasIdx === Number(key.slice('alias:'.length));
    if (key.startsWith('pronoun:')) {
      const [, slot, capFlag] = key.split(':');
      return activeField === 'pronoun' && activePronounSlot === slot && activeCapitalize === (capFlag === 'cap');
    }
    if (key.startsWith('attr:')) {
      return activeField === 'attribute' && activeAttrKey.toLowerCase() === key.slice('attr:'.length);
    }
    return false;
  };

  return (
    <div
      ref={popoverRef}
      className="entity-inline-popover"
      style={{
        left,
        top,
        transform: placeAbove ? 'translateY(-100%)' : undefined,
        maxHeight: '80vh',
        overflowY: 'auto',
      }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div
        className={`entity-inline-popover-head ${dragOverPortrait ? 'is-drag-over' : ''}`}
        onDragOver={(e) => {
          if (Array.from(e.dataTransfer.types).includes('Files')) {
            e.preventDefault();
            setDragOverPortrait(true);
          }
        }}
        onDragLeave={() => setDragOverPortrait(false)}
        onDrop={(e) => {
          setDragOverPortrait(false);
          const f = e.dataTransfer.files?.[0];
          if (f && f.type.startsWith('image/')) {
            e.preventDefault();
            void handlePortraitUpload(f);
          }
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <button
            type="button"
            className="entity-avatar-dropzone"
            onClick={() => portraitInputRef.current?.click()}
            title="Click or drop image to set/replace portrait"
            disabled={uploadingPortrait}
          >
            {portraitSrc ? (
              <img src={portraitSrc} alt={entity.name} className="entity-avatar is-sm" />
            ) : (
              <span className="entity-avatar-monogram is-sm" style={{ backgroundColor: entity.color || '#2F5D8A' }}>
                {entity.name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="entity-avatar-upload-badge">
              <Camera size={9} />
            </span>
          </button>
          <input
            ref={portraitInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.gif,image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handlePortraitUpload(f);
            }}
          />
          <span className="badge">{entity.kind}</span>
          {entity.folder && <span className="badge">{entity.folder}</span>}
          {usage && (
            <span className="badge" title="Total references across manuscript">
              {usage.count}×
            </span>
          )}
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {onOpenSheet && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                onClose();
                onOpenSheet();
              }}
              title="Open full Character / Entity Sheet"
            >
              <ExternalLink size={12} /> Sheet
            </button>
          )}
          <button type="button" className="sidebar-action-btn" onClick={onClose} title="Close (Esc)">
            <X size={13} />
          </button>
        </div>
      </div>

      {textFields.length > 0 && (
        <div className="entity-popover-variants">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <span className="entity-popover-label">Display field here:</span>
            <button
              type="button"
              className={`variant-pill ${activeCapitalize ? 'active' : ''}`}
              onClick={() => {
                const nextCap = !activeCapitalize;
                const nextLabel = resolveEntityLabel(entity, { ...attrs, capitalize: nextCap });
                onUpdateAttrs({ capitalize: nextCap, label: nextLabel });
              }}
              title="Toggle Sentence Capitalization (Aa)"
            >
              <CaseSensitive size={11} style={{ verticalAlign: 'middle', marginRight: 2 }} /> Aa
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {textFields.map((opt) => {
              const active = isFieldOptionActive(opt.key);
              return (
                <button
                  key={opt.key}
                  type="button"
                  className={`variant-pill ${active ? 'active' : ''}`}
                  onClick={() => {
                    const patch: Record<string, unknown> = {
                      field: opt.spec.field || 'name',
                      variantId: opt.spec.variantId ?? '',
                      aliasIndex: typeof opt.spec.aliasIndex === 'number' ? opt.spec.aliasIndex : null,
                      pronounSlot: opt.spec.pronounSlot ?? '',
                      attributeKey: opt.spec.attributeKey ?? '',
                      capitalize: Boolean(opt.spec.capitalize),
                    };
                    patch.label = resolveEntityLabel(entity, { ...attrs, ...patch });
                    onUpdateAttrs(patch);
                  }}
                  title={`${opt.category}: ${opt.label}`}
                >
                  {opt.category === 'Attribute' ? `${opt.label}: ` : ''}
                  {opt.value}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div>
          <label className="entity-popover-label">Display Name (updates live everywhere)</label>
          <input
            ref={nameInputRef}
            className="input"
            style={{ fontSize: 13, fontWeight: 600, padding: '5px 8px' }}
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSave();
              }
            }}
          />
        </div>

        {entity.kind === 'character' && (
          <div>
            <label className="entity-popover-label">Pronouns (updates linked pronouns)</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              <button
                type="button"
                className={`variant-pill ${!pronounsDraft ? 'active' : ''}`}
                onClick={() => setPronounsDraft(undefined)}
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
                      className={`variant-pill ${pronounsDraft?.preset === pid ? 'active' : ''}`}
                      onClick={() => setPronounsDraft({ ...preset })}
                    >
                      {preset.subject}/{preset.object}
                    </button>
                  );
                }
              )}
            </div>
          </div>
        )}

        <div>
          <label className="entity-popover-label">One-line Role / Short Bio</label>
          <input
            className="input"
            style={{ fontSize: 12.5, padding: '5px 8px' }}
            value={shortDescDraft}
            onChange={(e) => setShortDescDraft(e.target.value)}
            placeholder="e.g. Royal Archivist, sister of Marcus"
          />
        </div>
        <div>
          <label className="entity-popover-label">Quick Notes</label>
          <textarea
            className="textarea"
            rows={2}
            style={{ fontSize: 12.5, padding: '5px 8px' }}
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            placeholder="Continuity notes…"
          />
        </div>
      </div>

      {milestones.length > 0 && (
        <div className="entity-popover-milestones">
          <div className="entity-popover-label">State up to this scene</div>
          {milestones.slice(-3).map((m) => (
            <div key={m.id} className="entity-milestone-line">
              • {m.summary}
            </div>
          ))}
        </div>
      )}

      {locations.length > 0 && (
        <div className="entity-popover-locs">
          <div className="entity-popover-label">Used in {locations.length} section(s)</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {locations.slice(0, 4).map((loc) => (
              <button
                key={loc.docId}
                type="button"
                className={`block-used-pill ${loc.docId === currentDocId ? 'is-reused' : ''}`}
                onClick={() => {
                  onClose();
                  onNavigateToDoc?.(loc.docId);
                }}
              >
                <MapPin size={10} /> {loc.title} ({loc.count}×)
              </button>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 4 }}>
        <div style={{ display: 'inline-flex', gap: 4 }}>
          {onUnlinkToPlainText && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ fontSize: 11.5 }}
              onClick={onUnlinkToPlainText}
              title="Convert this chip back to plain text (keeps entity in library)"
            >
              <Unlink size={11} /> Unlink
            </button>
          )}
          {onDeleteChip && (
            <button
              type="button"
              className="btn btn-ghost btn-sm block-ref-remove-btn"
              style={{ fontSize: 11.5 }}
              onClick={onDeleteChip}
              title="Remove this reference from the manuscript"
            >
              <Trash2 size={11} /> Remove
            </button>
          )}
        </div>

        <div style={{ display: 'inline-flex', gap: 6 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-accent btn-sm"
            onClick={() => void handleSave()}
            disabled={saving}
          >
            <Check size={12} /> {saving ? 'Saving…' : 'Save (⌘S)'}
          </button>
        </div>
      </div>
    </div>
  );
}
