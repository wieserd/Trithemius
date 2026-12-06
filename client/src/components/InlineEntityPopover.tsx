import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, MapPin, X } from 'lucide-react';
import { api } from '../api';
import { Entity, UsageStat } from '../types';
import { entityPortraitUrl, getMilestonesUpToDoc } from '../utils/entityHelpers';
import { broadcastLocalSync } from '../hooks/useProjectSync';

interface InlineEntityPopoverProps {
  projectId: string;
  entity: Entity;
  variantId?: string;
  usage?: UsageStat;
  currentDocId?: string;
  orderedDocIds?: string[];
  anchorRect: { left: number; top: number; bottom: number };
  onSelectVariant: (nextVariantId: string) => void;
  onSaved: () => void | Promise<void>;
  onClose: () => void;
  onNavigateToDoc?: (docId: string) => void;
  onOpenSheet?: () => void;
}

export function InlineEntityPopover({
  projectId,
  entity,
  variantId = '',
  usage,
  currentDocId,
  orderedDocIds = [],
  anchorRect,
  onSelectVariant,
  onSaved,
  onClose,
  onNavigateToDoc,
  onOpenSheet,
}: InlineEntityPopoverProps) {
  const [nameDraft, setNameDraft] = useState(entity.name);
  const [shortDescDraft, setShortDescDraft] = useState(entity.shortDescription ?? '');
  const [notesDraft, setNotesDraft] = useState(entity.notes);
  const [saving, setSaving] = useState(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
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
      });
      broadcastLocalSync(projectId, 'entities');
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }, [saving, projectId, entity.id, entity.name, entity.kind, nameDraft, shortDescDraft, notesDraft, onSaved, onClose]);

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

  const placeAbove = anchorRect.bottom + 360 > window.innerHeight && anchorRect.top > 340;
  const left = Math.min(window.innerWidth - 365, Math.max(12, anchorRect.left));
  const top = placeAbove ? Math.max(12, anchorRect.top - 8) : Math.min(window.innerHeight - 16, anchorRect.bottom + 6);
  const portraitSrc = entityPortraitUrl(projectId, entity.portraitFile);
  const milestones = getMilestonesUpToDoc(entity, orderedDocIds, currentDocId);
  const variants = entity.variants ?? [];
  const locations = usage?.locations ?? [];

  return (
    <div
      ref={popoverRef}
      className="entity-inline-popover"
      style={{
        left,
        top,
        transform: placeAbove ? 'translateY(-100%)' : undefined,
      }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="entity-inline-popover-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          {portraitSrc ? (
            <img src={portraitSrc} alt={entity.name} className="entity-avatar is-sm" />
          ) : (
            <span className="entity-avatar-monogram is-sm" style={{ backgroundColor: entity.color || '#2F5D8A' }}>
              {entity.name.slice(0, 1).toUpperCase()}
            </span>
          )}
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

      {variants.length > 0 && (
        <div className="entity-popover-variants">
          <div className="entity-popover-label">Display form here:</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            <button
              type="button"
              className={`variant-pill ${!variantId ? 'active' : ''}`}
              onClick={() => onSelectVariant('')}
            >
              Primary: {entity.name}
            </button>
            {variants.map((v) => (
              <button
                key={v.id}
                type="button"
                className={`variant-pill ${variantId === v.id ? 'active' : ''}`}
                onClick={() => onSelectVariant(v.id)}
              >
                {v.label ? `${v.label}: ` : ''}
                {v.value}
              </button>
            ))}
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

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 2 }}>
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
  );
}
