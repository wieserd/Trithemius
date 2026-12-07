/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, NodeViewProps } from '@tiptap/react';
import { BlockDisplayMode, ContentBlock, Entity, Footnote, UsageStat } from '../types';
import { entityPortraitUrl, getMilestonesUpToDoc, resolveEntityLabel } from '../utils/entityHelpers';
import { InlineEntityPopover } from './InlineEntityPopover';

export interface EditorRegistryValue {
  projectId: string;
  entities: Map<string, Entity>;
  blocks: Map<string, ContentBlock>;
  seamlessEntities: boolean;
  blockDisplayMode: BlockDisplayMode;
  blockUsage?: Record<string, UsageStat>;
  entityUsage?: Record<string, UsageStat>;
  currentDocId?: string;
  orderedDocIds?: string[];
  autoEditBlockId?: string | null;
  autoEditEntityId?: string | null;
  footnotes?: Map<string, Footnote>;
  footnoteNumbers?: Map<string, number>;
  autoEditFootnoteId?: string | null;
  onConsumeAutoEditBlock?: (blockId: string) => void;
  onConsumeAutoEditEntity?: (entityId: string) => void;
  onConsumeAutoEditFootnote?: (footnoteId: string) => void;
  onOpenEntityWindow?: (entityId: string) => void;
  onOpenBlockWindow?: (blockId: string) => void;
  onOpenFootnoteWindow?: (footnoteId: string) => void;
  onNavigateToDoc?: (docId: string) => void;
  onBlockUpdated?: () => void | Promise<void>;
  onEntityUpdated?: () => void | Promise<void>;
  onFootnoteUpdated?: () => void | Promise<void>;
  onDeleteFootnote?: (footnoteId: string) => void | Promise<void>;
}

export const EditorRegistryContext = createContext<EditorRegistryValue>({
  projectId: '',
  entities: new Map(),
  blocks: new Map(),
  seamlessEntities: false,
  blockDisplayMode: 'card',
});

function EntityRefView(props: NodeViewProps) {
  const {
    projectId,
    entities,
    seamlessEntities,
    entityUsage,
    currentDocId,
    orderedDocIds,
    autoEditEntityId,
    onConsumeAutoEditEntity,
    onOpenEntityWindow,
    onNavigateToDoc,
    onEntityUpdated,
  } = useContext(EditorRegistryContext);

  const entityId = String(props.node.attrs.entityId ?? '');
  const field = String(props.node.attrs.field ?? (props.node.attrs.variantId ? 'variant' : 'name'));
  const pronounSlot = String(props.node.attrs.pronounSlot ?? '');
  const attributeKey = String(props.node.attrs.attributeKey ?? '');
  const entity = entities.get(entityId);
  const displayName = resolveEntityLabel(entity, props.node.attrs);
  const usage = entityUsage?.[entityId];

  const handleUnlinkToPlainText = () => {
    const pos = typeof props.getPos === 'function' ? props.getPos() : undefined;
    if (typeof pos === 'number' && props.editor) {
      props.editor
        .chain()
        .focus()
        .insertContentAt({ from: pos, to: pos + props.node.nodeSize }, displayName)
        .run();
      return;
    }
    props.deleteNode();
  };

  const chipRef = useRef<HTMLElement | null>(null);
  const [hoverRect, setHoverRect] = useState<{ left: number; top: number; bottom: number } | null>(null);
  const [popoverRect, setPopoverRect] = useState<{ left: number; top: number; bottom: number } | null>(null);

  const openPopoverFromEl = () => {
    const el = chipRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setHoverRect(null);
    setPopoverRect({ left: rect.left, top: rect.top, bottom: rect.bottom });
  };

  useEffect(() => {
    if (autoEditEntityId === entityId && entity) {
      openPopoverFromEl();
      onConsumeAutoEditEntity?.(entityId);
    }
  }, [autoEditEntityId, entityId, entity, onConsumeAutoEditEntity]);

  const portraitSrc = entityPortraitUrl(projectId, entity?.portraitFile);
  const milestones = entity ? getMilestonesUpToDoc(entity, orderedDocIds ?? [], currentDocId) : [];

  return (
    <NodeViewWrapper
      as="span"
      ref={(el: HTMLElement | null) => {
        chipRef.current = el;
      }}
      className={`entity-chip${seamlessEntities ? ' seamless' : ''}`}
      style={
        !seamlessEntities && entity?.color
          ? { borderColor: `${entity.color}44`, color: entity.color, backgroundColor: `${entity.color}12` }
          : undefined
      }
      onMouseEnter={(e: React.MouseEvent<HTMLElement>) => {
        if (popoverRect || !entity) return;
        const rect = e.currentTarget.getBoundingClientRect();
        setHoverRect({ left: rect.left, top: rect.top, bottom: rect.bottom });
      }}
      onMouseLeave={() => setHoverRect(null)}
      onClick={(e: React.MouseEvent<HTMLElement>) => {
        e.stopPropagation();
        if (!entity) {
          onOpenEntityWindow?.(entityId);
          return;
        }
        openPopoverFromEl();
      }}
    >
      {displayName}

      {hoverRect && !popoverRect && entity && (
        <span
          className="entity-hover-card"
          style={{
            left: Math.min(window.innerWidth - 310, Math.max(12, hoverRect.left)),
            top:
              hoverRect.bottom + 240 > window.innerHeight && hoverRect.top > 220
                ? hoverRect.top - 8
                : hoverRect.bottom + 6,
            transform:
              hoverRect.bottom + 240 > window.innerHeight && hoverRect.top > 220 ? 'translateY(-100%)' : undefined,
          }}
        >
          <span className="entity-hover-card-head">
            {portraitSrc ? (
              <img src={portraitSrc} alt={entity.name} className="entity-avatar is-sm" />
            ) : (
              <span className="entity-avatar-monogram is-sm" style={{ backgroundColor: entity.color || '#2F5D8A' }}>
                {entity.name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
              <strong style={{ color: entity.color, fontSize: 13 }}>{entity.name}</strong>
              <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
                <span className="badge">{entity.kind}</span>
                {field !== 'name' && (
                  <span className="badge">
                    {field === 'pronoun'
                      ? `pronoun${pronounSlot ? ` · ${pronounSlot}` : ''}`
                      : field === 'attribute'
                      ? attributeKey || 'attribute'
                      : field}
                  </span>
                )}
                {entity.folder && <span className="badge">{entity.folder}</span>}
                {usage && <span className="badge">{usage.count}×</span>}
              </span>
            </span>
          </span>
          {(entity.shortDescription || entity.notes) && (
            <span className="entity-hover-card-desc">
              {entity.shortDescription || entity.notes.slice(0, 140)}
            </span>
          )}
          {(entity.attributes?.length ?? 0) > 0 && (
            <span className="entity-hover-card-attrs">
              {entity.attributes!.slice(0, 3).map((a, idx) => (
                <span key={idx} className="entity-attr-chip">
                  <strong>{a.key}:</strong> {a.value}
                </span>
              ))}
            </span>
          )}
          {milestones.length > 0 && (
            <span className="entity-hover-card-milestones">
              Latest state: {milestones[milestones.length - 1].summary}
            </span>
          )}
        </span>
      )}

      {popoverRect && entity && (
        <InlineEntityPopover
          projectId={projectId}
          entity={entity}
          attrs={props.node.attrs}
          usage={usage}
          currentDocId={currentDocId}
          orderedDocIds={orderedDocIds}
          anchorRect={popoverRect}
          onUpdateAttrs={(patch) => {
            props.updateAttributes(patch);
          }}
          onUnlinkToPlainText={() => {
            setPopoverRect(null);
            handleUnlinkToPlainText();
          }}
          onDeleteChip={() => {
            setPopoverRect(null);
            props.deleteNode();
          }}
          onSaved={async () => {
            await onEntityUpdated?.();
          }}
          onClose={() => setPopoverRect(null)}
          onNavigateToDoc={onNavigateToDoc}
          onOpenSheet={() => onOpenEntityWindow?.(entityId)}
        />
      )}
    </NodeViewWrapper>
  );
}

export const EntityRefExtension = Node.create({
  name: 'entityRef',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      entityId: { default: '' },
      label: { default: '' },
      field: { default: 'name' },
      variantId: { default: '' },
      aliasIndex: { default: null },
      pronounSlot: { default: '' },
      attributeKey: { default: '' },
      capitalize: { default: false },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-entity-id]',
        getAttrs: (el) => {
          if (typeof el === 'string') return false;
          const aliasIdx = el.getAttribute('data-alias-index');
          return {
            entityId: el.getAttribute('data-entity-id') || '',
            label: el.getAttribute('data-label') || el.textContent || '',
            field: el.getAttribute('data-field') || (el.getAttribute('data-variant-id') ? 'variant' : 'name'),
            variantId: el.getAttribute('data-variant-id') || '',
            aliasIndex: aliasIdx !== null && aliasIdx !== '' ? Number(aliasIdx) : null,
            pronounSlot: el.getAttribute('data-pronoun-slot') || '',
            attributeKey: el.getAttribute('data-attribute-key') || '',
            capitalize: el.getAttribute('data-capitalize') === 'true',
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-entity-id': HTMLAttributes.entityId,
        'data-label': HTMLAttributes.label,
        ...(HTMLAttributes.field ? { 'data-field': HTMLAttributes.field } : {}),
        ...(HTMLAttributes.variantId ? { 'data-variant-id': HTMLAttributes.variantId } : {}),
        ...(HTMLAttributes.aliasIndex !== null && HTMLAttributes.aliasIndex !== undefined
          ? { 'data-alias-index': String(HTMLAttributes.aliasIndex) }
          : {}),
        ...(HTMLAttributes.pronounSlot ? { 'data-pronoun-slot': HTMLAttributes.pronounSlot } : {}),
        ...(HTMLAttributes.attributeKey ? { 'data-attribute-key': HTMLAttributes.attributeKey } : {}),
        ...(HTMLAttributes.capitalize ? { 'data-capitalize': 'true' } : {}),
      }),
      HTMLAttributes.label || '@entity',
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EntityRefView);
  },
});
