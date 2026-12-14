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
import { Image as ImageIcon, Type, Upload, X } from 'lucide-react';
import { api } from '../api';
import { EntityImageSize } from '../types';
import { EditorRegistryContext } from './EntityRefExtension';

function DocImageView(props: NodeViewProps) {
  const { projectId } = useContext(EditorRegistryContext);
  const filename = typeof props.node.attrs.filename === 'string' ? props.node.attrs.filename : '';
  const rawSize = String(props.node.attrs.size ?? 'medium');
  const size: EntityImageSize = rawSize === 'small' || rawSize === 'full' ? rawSize : 'medium';
  const showCaption = props.node.attrs.showCaption !== false;
  const caption = typeof props.node.attrs.caption === 'string' ? props.node.attrs.caption : '';

  const [editingCaption, setEditingCaption] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(caption);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const imgSrc =
    projectId && filename
      ? `/api/projects/${encodeURIComponent(projectId)}/assets/book/${encodeURIComponent(filename)}`
      : null;

  const handleUploadFile = async (file: File) => {
    if (!projectId) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const res = await api.uploadDocImage(projectId, file);
      props.updateAttributes({ filename: res.filename });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <NodeViewWrapper
      className={`entity-figure-editor doc-image-editor size-${size} ${dragOver ? 'is-drag-over' : ''}`}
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
        <span style={{ fontWeight: 600, fontSize: 11.5, color: 'var(--ink-muted)' }}>
          Image
        </span>
        <div className="entity-figure-size-group">
          {(['small', 'medium', 'full'] as EntityImageSize[]).map((sz) => (
            <button
              key={sz}
              type="button"
              className={`seg-btn ${size === sz ? 'active' : ''}`}
              style={{ padding: '1px 6px', fontSize: 10.5 }}
              onClick={() => props.updateAttributes({ size: sz })}
              title={`Image width: ${sz}`}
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
          <Upload size={11} /> {uploading ? 'Uploading…' : imgSrc ? 'Replace' : 'Upload'}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm block-ref-remove-btn"
          style={{ padding: '2px 5px' }}
          onClick={() => props.deleteNode()}
          title="Remove image from manuscript"
          aria-label="Remove image"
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

      {errorMsg && (
        <div style={{ fontSize: 11.5, color: 'var(--danger)', padding: '4px 8px' }}>{errorMsg}</div>
      )}

      {imgSrc ? (
        <figure className="entity-figure-frame">
          <img src={imgSrc} alt={caption || 'Document illustration'} />
          {showCaption && (
            <figcaption>
              {editingCaption ? (
                <input
                  autoFocus
                  className="input"
                  style={{ maxWidth: 340, fontSize: 12, textAlign: 'center', margin: '0 auto', padding: '3px 8px' }}
                  value={captionDraft}
                  placeholder="Optional caption…"
                  onChange={(e) => setCaptionDraft(e.target.value)}
                  onBlur={() => {
                    props.updateAttributes({ caption: captionDraft.trim() });
                    setEditingCaption(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      props.updateAttributes({ caption: captionDraft.trim() });
                      setEditingCaption(false);
                    }
                    if (e.key === 'Escape') {
                      setCaptionDraft(caption);
                      setEditingCaption(false);
                    }
                  }}
                />
              ) : (
                <span
                  className="entity-figure-caption-text"
                  onClick={() => {
                    setCaptionDraft(caption);
                    setEditingCaption(true);
                  }}
                  title="Click to edit caption"
                >
                  {caption.trim() || 'Click to add caption…'}
                </span>
              )}
            </figcaption>
          )}
        </figure>
      ) : (
        <div
          className="entity-figure-empty"
          onClick={() => fileInputRef.current?.click()}
          title="Click or drop an image file (PNG, JPG, WebP, GIF)"
        >
          <ImageIcon size={22} style={{ opacity: 0.55 }} />
          <span>
            {uploading ? 'Uploading image…' : 'Click or drop an image file here (PNG, JPG, WebP, GIF)'}
          </span>
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const DocImageExtension = Node.create({
  name: 'docImage',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      filename: { default: '' },
      size: { default: 'medium' },
      caption: { default: '' },
      showCaption: { default: true },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure[data-doc-image]',
        getAttrs: (el) => {
          if (typeof el === 'string') return false;
          const rawSize = el.getAttribute('data-size') || 'medium';
          const size = rawSize === 'small' || rawSize === 'full' ? rawSize : 'medium';
          return {
            filename: el.getAttribute('data-doc-image') || '',
            size,
            caption: el.getAttribute('data-caption') || '',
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
        'data-doc-image': HTMLAttributes.filename || '',
        'data-size': HTMLAttributes.size || 'medium',
        ...(HTMLAttributes.caption ? { 'data-caption': HTMLAttributes.caption } : {}),
        'data-show-caption': HTMLAttributes.showCaption === false ? 'false' : 'true',
      }),
      HTMLAttributes.caption || HTMLAttributes.filename || 'Image',
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(DocImageView);
  },
});
