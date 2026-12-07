/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useContext, useEffect, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, NodeViewProps } from '@tiptap/react';
import { Blocks, ChevronDown, ChevronRight, ExternalLink, GripVertical, Link2, X } from 'lucide-react';
import { EditorRegistryContext } from './EntityRefExtension';
import { RichDocBody } from './RichBlockContent';
import { InlineBlockEditor } from './InlineBlockEditor';
import { BlockDisplayMode } from '../types';
import { BLOCK_MOVE_MIME, BlockMovePayload } from '../utils/binderTree';

function BlockRefView(props: NodeViewProps) {
  const {
    projectId,
    blocks,
    entities,
    blockDisplayMode,
    blockUsage,
    currentDocId,
    autoEditBlockId,
    onConsumeAutoEditBlock,
    onOpenBlockWindow,
    onNavigateToDoc,
    onBlockUpdated,
  } = useContext(EditorRegistryContext);
  const [usageOpen, setUsageOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<'title' | 'body' | null>(null);
  const [hoverPreview, setHoverPreview] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const blockId = String(props.node.attrs.blockId ?? '');
  const overrideMode = String(props.node.attrs.displayMode ?? 'inherit');
  const block = blocks.get(blockId);
  const usage = blockUsage?.[blockId];
  const locations = usage?.locations ?? [];
  const indirectLocs = usage?.indirectLocations ?? [];
  const parentBlocks = usage?.parentBlocks ?? [];
  const totalCount = usage?.count ?? 0;
  const hasUsageDetails = locations.length > 0 || indirectLocs.length > 0 || parentBlocks.length > 0;

  const effectiveMode: BlockDisplayMode =
    overrideMode === 'link' ? 'link' : overrideMode === 'full' ? 'card' : blockDisplayMode;

  const toggleOverride = () => {
    const nextOverride = effectiveMode === 'link' ? 'full' : 'link';
    props.updateAttributes({ displayMode: nextOverride });
  };

  const startInlineEdit = (target: 'title' | 'body') => {
    if (!block) return;
    setHoverPreview(false);
    setUsageOpen(false);
    setEditTarget(target);
  };

  const handleRemoveFromDoc = (e: React.MouseEvent) => {
    e.stopPropagation();
    setHoverPreview(false);
    setUsageOpen(false);
    props.deleteNode();
  };

  const handleDragStart = (e: React.DragEvent) => {
    e.stopPropagation();
    setHoverPreview(false);
    setUsageOpen(false);
    setIsDragging(true);

    const sourcePos = typeof props.getPos === 'function' ? props.getPos() : undefined;
    let occurrenceIndex = 0;
    if (typeof sourcePos === 'number' && props.editor) {
      props.editor.state.doc.descendants((node, pos) => {
        if (
          pos < sourcePos &&
          node.type.name === 'blockRef' &&
          String(node.attrs.blockId ?? '') === blockId
        ) {
          occurrenceIndex++;
        }
      });
    }

    const payload: BlockMovePayload = {
      blockId,
      displayMode: overrideMode,
      sourceDocId: currentDocId ?? '',
      sourcePos,
      occurrenceIndex,
    };
    e.dataTransfer.setData(BLOCK_MOVE_MIME, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEnd = () => {
    setIsDragging(false);
  };

  useEffect(() => {
    if (autoEditBlockId === blockId && block) {
      setHoverPreview(false);
      setUsageOpen(false);
      setEditTarget('title');
      onConsumeAutoEditBlock?.(blockId);
    }
  }, [autoEditBlockId, blockId, block, onConsumeAutoEditBlock]);

  if (editTarget && block) {
    return (
      <NodeViewWrapper contentEditable={false}>
        <InlineBlockEditor
          projectId={projectId}
          block={block}
          focusTarget={editTarget}
          onSaved={async () => {
            await onBlockUpdated?.();
            setEditTarget(null);
          }}
          onCancel={() => setEditTarget(null)}
          onOpenWindow={onOpenBlockWindow ? () => onOpenBlockWindow(blockId) : undefined}
        />
      </NodeViewWrapper>
    );
  }

  const renderUsagePopover = () => {
    if (totalCount === 0 && !hasUsageDetails) return null;
    return (
      <div className="block-usage-anchor" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className={`block-used-pill ${totalCount > 1 ? 'is-reused' : ''}`}
          title="Click to see where this block is used across the project"
          onClick={() => setUsageOpen((v) => !v)}
        >
          <span>Used {totalCount}×</span>
          {hasUsageDetails && <ChevronDown size={11} />}
        </button>

        {usageOpen && hasUsageDetails && (
          <div className="block-usage-popover">
            {locations.length > 0 && (
              <>
                <div className="block-usage-popover-title">Called in {locations.length} document(s):</div>
                {locations.map((loc) => (
                  <button
                    key={loc.docId}
                    type="button"
                    className={`block-usage-loc-btn ${loc.docId === currentDocId ? 'is-current' : ''}`}
                    onClick={() => {
                      setUsageOpen(false);
                      onNavigateToDoc?.(loc.docId);
                    }}
                  >
                    <span className="block-usage-loc-path">
                      {loc.path}
                      {loc.docId === currentDocId ? ' (this doc)' : ''}
                    </span>
                    <span className="badge">{loc.count}×</span>
                  </button>
                ))}
              </>
            )}
            {parentBlocks.length > 0 && (
              <>
                <div className="block-usage-popover-title" style={locations.length > 0 ? { marginTop: 6 } : undefined}>
                  Nested inside blocks:
                </div>
                {parentBlocks.map((pb) => (
                  <button
                    key={`parent-${pb.blockId}`}
                    type="button"
                    className="block-usage-loc-btn"
                    onClick={() => {
                      setUsageOpen(false);
                      onOpenBlockWindow?.(pb.blockId);
                    }}
                  >
                    <span className="block-usage-loc-path">{pb.title}</span>
                    <span className="badge">{pb.count}×</span>
                  </button>
                ))}
              </>
            )}
            {indirectLocs.length > 0 && (
              <>
                <div
                  className="block-usage-popover-title"
                  style={locations.length > 0 || parentBlocks.length > 0 ? { marginTop: 6 } : undefined}
                >
                  Via parent block(s):
                </div>
                {indirectLocs.map((iloc) => (
                  <button
                    key={`indirect-${iloc.docId}-${iloc.viaBlockId}-${iloc.viaBlockTitle}`}
                    type="button"
                    className={`block-usage-loc-btn ${iloc.docId === currentDocId ? 'is-current' : ''}`}
                    onClick={() => {
                      setUsageOpen(false);
                      onNavigateToDoc?.(iloc.docId);
                    }}
                  >
                    <span className="block-usage-loc-path">
                      {iloc.path} · via {iloc.viaBlockTitle}
                      {iloc.docId === currentDocId ? ' (this doc)' : ''}
                    </span>
                    <span className="badge">{iloc.count}×</span>
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  if (effectiveMode === 'link') {
    return (
      <NodeViewWrapper
        className={`block-ref-link-bar ${isDragging ? 'is-dragging' : ''}`}
        contentEditable={false}
        draggable
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onMouseEnter={() => setHoverPreview(true)}
        onMouseLeave={() => setHoverPreview(false)}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span
            className="block-ref-drag-handle"
            draggable
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onClick={(e) => e.stopPropagation()}
            title="Drag to move block in manuscript"
          >
            <GripVertical size={13} />
          </span>
          <button
            type="button"
            className="block-ref-chevron-btn"
            onClick={(e) => {
              e.stopPropagation();
              setHoverPreview(false);
              toggleOverride();
            }}
            title="Expand full block content"
            aria-label="Expand block"
          >
            <ChevronRight size={14} />
          </button>
          <span
            className={`block-ref-link-title ${block ? 'is-clickable' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              startInlineEdit('title');
            }}
            title={block ? 'Click to edit this Content Block inline' : undefined}
          >
            <Link2 size={13} />
            <strong>{block?.title ?? `Block ${blockId}`}</strong>
            {block?.folder && <span className="badge">{block.folder}</span>}
          </span>
        </span>

        <div className="block-ref-link-actions">
          {renderUsagePopover()}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={(e) => {
              e.stopPropagation();
              onOpenBlockWindow?.(blockId);
            }}
            title="Open dedicated Content Block window"
          >
            <ExternalLink size={12} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm block-ref-remove-btn"
            onClick={handleRemoveFromDoc}
            title="Remove block from this section (keeps block in library)"
            aria-label="Remove block from section"
          >
            <X size={12} />
          </button>
        </div>

        {hoverPreview && !usageOpen && block && (
          <div className="block-hover-preview">
            <div className="block-hover-preview-title">
              <span>{block.title}</span>
              {block.folder && <span className="badge">{block.folder}</span>}
            </div>
            <div className="block-hover-preview-body">
              <RichDocBody projectId={projectId} doc={block.doc} entities={entities} blocks={blocks} visited={new Set([blockId])} />
            </div>
          </div>
        )}
      </NodeViewWrapper>
    );
  }

  if (effectiveMode === 'seamless') {
    return (
      <NodeViewWrapper className={`block-ref-seamless ${isDragging ? 'is-dragging' : ''}`} contentEditable={false}>
        <div
          className="block-ref-seamless-bar"
          draggable
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <span
            className="block-ref-drag-handle"
            draggable
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onClick={(e) => e.stopPropagation()}
            title="Drag to move block in manuscript"
          >
            <GripVertical size={11} />
          </span>
          <button
            type="button"
            className="sidebar-action-btn"
            onClick={(e) => {
              e.stopPropagation();
              toggleOverride();
            }}
            title="Collapse block to link"
            aria-label="Collapse block"
          >
            <ChevronDown size={12} />
          </button>
          <span
            className={block ? 'block-ref-clickable-title' : undefined}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            onClick={(e) => {
              e.stopPropagation();
              startInlineEdit('title');
            }}
            title={block ? 'Click to edit this Content Block inline' : undefined}
          >
            <Blocks size={11} /> {block?.title ?? blockId}
          </span>
          {renderUsagePopover()}
          <button
            type="button"
            className="sidebar-action-btn"
            onClick={(e) => {
              e.stopPropagation();
              onOpenBlockWindow?.(blockId);
            }}
            title="Open source block window"
          >
            <ExternalLink size={11} />
          </button>
          <button
            type="button"
            className="sidebar-action-btn block-ref-remove-btn"
            onClick={handleRemoveFromDoc}
            title="Remove block from this section (keeps block in library)"
            aria-label="Remove block from section"
          >
            <X size={11} />
          </button>
        </div>
        <div
          className={`block-ref-rich-body ${block ? 'is-clickable' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            startInlineEdit('body');
          }}
          title={block ? 'Click to edit this Content Block inline' : undefined}
        >
          {block ? (
            <RichDocBody projectId={projectId} doc={block.doc} entities={entities} blocks={blocks} visited={new Set([blockId])} />
          ) : (
            <p className="static-doc-placeholder">Referenced reusable block not found.</p>
          )}
        </div>
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper className={`block-ref-card ${isDragging ? 'is-dragging' : ''}`} contentEditable={false}>
      <div
        className="block-ref-header"
        draggable
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span
            className="block-ref-drag-handle"
            draggable
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onClick={(e) => e.stopPropagation()}
            title="Drag to move block in manuscript"
          >
            <GripVertical size={13} />
          </span>
          <button
            type="button"
            className="block-ref-chevron-btn"
            onClick={(e) => {
              e.stopPropagation();
              toggleOverride();
            }}
            title="Collapse block to link"
            aria-label="Collapse block"
          >
            <ChevronDown size={14} />
          </button>
          <span
            className={block ? 'block-ref-clickable-title' : undefined}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            onClick={(e) => {
              e.stopPropagation();
              startInlineEdit('title');
            }}
            title={block ? 'Click to edit this Content Block inline' : undefined}
          >
            <Blocks size={13} />
            <span>{block?.title ?? blockId}</span>
            {block?.folder && <span className="badge">{block.folder}</span>}
          </span>
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {renderUsagePopover()}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={(e) => {
              e.stopPropagation();
              onOpenBlockWindow?.(blockId);
            }}
            title="Open dedicated Blocks window"
          >
            <ExternalLink size={12} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm block-ref-remove-btn"
            onClick={handleRemoveFromDoc}
            title="Remove block from this section (keeps block in library)"
            aria-label="Remove block from section"
          >
            <X size={12} />
          </button>
        </span>
      </div>
      <div
        className={`block-ref-rich-body ${block ? 'is-clickable' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          startInlineEdit('body');
        }}
        title={block ? 'Click to edit this Content Block inline' : undefined}
      >
        {block ? (
          <RichDocBody projectId={projectId} doc={block.doc} entities={entities} blocks={blocks} visited={new Set([blockId])} />
        ) : (
          <p className="static-doc-placeholder">Referenced reusable block not found.</p>
        )}
      </div>
    </NodeViewWrapper>
  );
}

export const BlockRefExtension = Node.create({
  name: 'blockRef',
  group: 'block',
  atom: true,
  draggable: false,

  addAttributes() {
    return {
      blockId: { default: '' },
      displayMode: { default: 'inherit' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-block-id]',
        getAttrs: (el) => {
          if (typeof el === 'string') return false;
          return {
            blockId: el.getAttribute('data-block-id') || '',
            displayMode: el.getAttribute('data-display-mode') || 'inherit',
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-block-id': HTMLAttributes.blockId,
        'data-display-mode': HTMLAttributes.displayMode || 'inherit',
      }),
      `Block: ${HTMLAttributes.blockId}`,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(BlockRefView);
  },
});
