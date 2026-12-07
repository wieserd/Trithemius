/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useContext, useRef, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, NodeViewProps } from '@tiptap/react';
import { Camera, ExternalLink, Image as ImageIcon, Type, X } from 'lucide-react';
import { api } from '../api';
import { EntityImageSize } from '../types';
import { EditorRegistryContext } from './EntityRefExtension';
import { entityPortraitUrl } from '../utils/entityHelpers';
import { broadcastLocalSync } from '../hooks/useProjectSync';

function EntityImageView(props: NodeViewProps) {
  const { projectId, entities, onOpenEntityWindow, onEntityUpdated } = useContext(EditorRegistryContext);
  const entityId = String(props.node.attrs.entityId ?? '');
  const rawSize = String(props.node.attrs.size ?? 'medium');
  const size: EntityImageSize = rawSize === 'small' || rawSize === 'full' ? rawSize : 'medium';
  const showCaption = props.node.attrs.showCaption !== false;
  const customCaption = typeof props.node.attrs.caption === 'string' ? props.node.attrs.caption : '';

  const entity = entities.get(entityId);
  const portraitSrc = entityPortraitUrl(projectId, entity?.portraitFile);
  const [editingCaption, setEditingCaption] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(customCaption);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadFile = async (file: File) => {
    if (!projectId || !entityId) return;
    setUploading(true);
    try {
      await api.uploadEntityPortrait(projectId, entityId, file);
      broadcastLocalSync(projectId, 'entities');
      await onEntityUpdated?.();
    } finally {
      setUploading(false);
    }
  };

  const displayCaption = customCaption.trim() || entity?.name || '';

  return (
    <NodeViewWrapper
      className={`entity-figure-editor size-${size} ${dragOver ? 'is-drag-over' : ''}`}
      contentEditable={false}
      onDragOver={(e: React.DragEvent) => {
        if (Array.from(e.dataTransfer.types).includes('Files')) {
          e.preventDefault();
          e.stopPropagation();
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e: React.DragEvent) => {
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/')) {
          e.preventDefault();
          e.stopPropagation();
          void handleUploadFile(file);
        }
      }}
    >
      <div className="entity-figure-toolbar" onClick={(e) => e.stopPropagation()}>
        <span style={{ fontWeight: 600, fontSize: 11.5, color: entity?.color || 'var(--ink)' }}>
          {entity?.name ?? 'Unknown Entity'}
        </span>
        <div className="entity-figure-size-group">
          {(['small', 'medium', 'full'] as EntityImageSize[]).map((sz) => (
            <button
              key={sz}
              type="button"
              className={`seg-btn ${size === sz ? 'active' : ''}`}
              style={{ padding: '1px 6px', fontSize: 10.5 }}
              onClick={() => props.updateAttributes({ size: sz })}
              title={`Figure width: ${sz}`}
            >
              {sz === 'small' ? 'S' : sz === 'medium' ? 'M' : 'Full'}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`btn btn-ghost btn-sm ${showCaption ? 'active-pill' : ''}`}
          style={{ padding: '2px 6px', fontSize: 11 }}
          onClick={() => props.updateAttributes({ showCaption: !showCaption })}
          title={showCaption ? 'Hide caption' : 'Show caption'}
        >
          <Type size={11} /> Caption
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ padding: '2px 6px', fontSize: 11 }}
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          title="Upload or replace image"
        >
          <Camera size={11} /> {uploading ? 'Uploading…' : portraitSrc ? 'Replace' : 'Upload'}
        </button>
        {onOpenEntityWindow && entity && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ padding: '2px 5px' }}
            onClick={() => onOpenEntityWindow(entity.id)}
            title="Open Entity Sheet"
          >
            <ExternalLink size={11} />
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm block-ref-remove-btn"
          style={{ padding: '2px 5px' }}
          onClick={() => props.deleteNode()}
          title="Remove figure from manuscript (keeps portrait on entity)"
          aria-label="Remove entity figure"
        >
          <X size={12} />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,.gif,image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void handleUploadFile(f);
          }}
        />
      </div>

      {portraitSrc ? (
        <figure className="entity-figure-frame">
          <img src={portraitSrc} alt={displayCaption || entity?.name || 'Entity portrait'} />
          {showCaption && (
            <figcaption>
              {editingCaption ? (
                <input
                  autoFocus
                  className="input"
                  style={{ maxWidth: 320, fontSize: 12, textAlign: 'center', margin: '0 auto', padding: '3px 8px' }}
                  value={captionDraft}
                  placeholder={entity?.name || 'Caption…'}
                  onChange={(e) => setCaptionDraft(e.target.value)}
                  onBlur={() => {
                    props.updateAttributes({ caption: captionDraft.trim() || null });
                    setEditingCaption(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      props.updateAttributes({ caption: captionDraft.trim() || null });
                      setEditingCaption(false);
                    }
                    if (e.key === 'Escape') {
                      setCaptionDraft(customCaption);
                      setEditingCaption(false);
                    }
                  }}
                />
              ) : (
                <span
                  className="entity-figure-caption-text"
                  onClick={() => {
                    setCaptionDraft(customCaption);
                    setEditingCaption(true);
                  }}
                  title="Click to edit caption"
                >
                  {displayCaption || 'Click to add caption…'}
                </span>
              )}
            </figcaption>
          )}
        </figure>
      ) : (
        <div
          className="entity-figure-empty"
          onClick={() => fileInputRef.current?.click()}
          title="Click or drop an image file here to set this entity's portrait"
        >
          <ImageIcon size={22} style={{ opacity: 0.55 }} />
          <span>
            No portrait yet for <strong>{entity?.name ?? 'Entity'}</strong> — click or drop an image
          </span>
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const EntityImageExtension = Node.create({
  name: 'entityImage',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      entityId: { default: '' },
      size: { default: 'medium' },
      caption: { default: null },
      showCaption: { default: true },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure[data-entity-image-id]',
        getAttrs: (el) => {
          if (typeof el === 'string') return false;
          const rawSize = el.getAttribute('data-size') || 'medium';
          const size = rawSize === 'small' || rawSize === 'full' ? rawSize : 'medium';
          return {
            entityId: el.getAttribute('data-entity-image-id') || '',
            size,
            caption: el.getAttribute('data-caption') || null,
            showCaption: el.getAttribute('data-show-caption') !== 'false',
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'figure',
      mergeAttributes(HTMLAttributes, {
        'data-entity-image-id': HTMLAttributes.entityId,
        'data-size': HTMLAttributes.size || 'medium',
        ...(HTMLAttributes.caption ? { 'data-caption': HTMLAttributes.caption } : {}),
        'data-show-caption': HTMLAttributes.showCaption === false ? 'false' : 'true',
      }),
      `Portrait: ${HTMLAttributes.entityId}`,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EntityImageView);
  },
});
