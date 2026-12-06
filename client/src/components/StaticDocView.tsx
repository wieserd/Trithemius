import { useState } from 'react';
import { Blocks, Link2, X } from 'lucide-react';
import { BlockDisplayMode, ContentBlock, Entity, TipTapNode, UsageStat } from '../types';
import { RichDocBody } from './RichBlockContent';

interface StaticDocViewProps {
  doc: TipTapNode;
  entities: Map<string, Entity>;
  blocks: Map<string, ContentBlock>;
  fontFamily?: 'serif' | 'sans' | 'mono';
  blockDisplayMode?: BlockDisplayMode;
  blockUsage?: Record<string, UsageStat>;
  onOpenBlockWindow?: (blockId: string) => void;
  onNavigateToDoc?: (docId: string) => void;
  onRemoveBlockRef?: (blockId: string, occurrenceIndex: number) => void;
}

export function StaticDocView({
  doc,
  entities,
  blocks,
  fontFamily = 'serif',
  blockDisplayMode = 'card',
  blockUsage,
  onOpenBlockWindow,
  onNavigateToDoc,
  onRemoveBlockRef,
}: StaticDocViewProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const isEmpty =
    !doc.content ||
    doc.content.length === 0 ||
    (doc.content.length === 1 && doc.content[0].type === 'paragraph' && !(doc.content[0].content?.length));

  const occurrenceCounts = new Map<string, number>();

  const renderBlockRef = (blockId: string, attrs: Record<string, unknown>, key: string) => {
    const blk = blocks.get(blockId);
    const occIdx = occurrenceCounts.get(blockId) ?? 0;
    occurrenceCounts.set(blockId, occIdx + 1);

    const override = String(attrs.displayMode ?? 'inherit');
    const mode: BlockDisplayMode =
      blockDisplayMode === 'seamless'
        ? 'seamless'
        : override === 'link'
        ? 'link'
        : override === 'full'
        ? 'card'
        : blockDisplayMode;

    const usage = blockUsage?.[blockId];
    const count = usage?.count ?? 0;

    if (mode === 'link') {
      return (
        <div
          key={key}
          className="block-ref-link-bar"
          onMouseEnter={() => setHoveredKey(key)}
          onMouseLeave={() => setHoveredKey((prev) => (prev === key ? null : prev))}
          onClick={(e) => {
            e.stopPropagation();
            onOpenBlockWindow?.(blockId);
          }}
        >
          <span className="block-ref-link-title">
            <Link2 size={13} />
            <strong>{blk?.title ?? blockId}</strong>
            {blk?.folder && <span className="badge">{blk.folder}</span>}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {count > 0 && (
              <span className={`block-used-pill ${count > 1 ? 'is-reused' : ''}`}>
                Used {count}×
              </span>
            )}
            {onRemoveBlockRef && (
              <button
                type="button"
                className="btn btn-ghost btn-sm block-ref-remove-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveBlockRef(blockId, occIdx);
                }}
                title="Remove block from this section (keeps block in library)"
                aria-label="Remove block from section"
              >
                <X size={12} />
              </button>
            )}
          </span>
          {hoveredKey === key && blk && (
            <div className="block-hover-preview">
              <div className="block-hover-preview-title">
                <span>{blk.title}</span>
                {blk.folder && <span className="badge">{blk.folder}</span>}
              </div>
              <div className="block-hover-preview-body">
                <RichDocBody doc={blk.doc} entities={entities} blocks={blocks} visited={new Set([blockId])} />
              </div>
            </div>
          )}
        </div>
      );
    }

    if (mode === 'seamless') {
      return (
        <div key={key} className="block-ref-seamless">
          {onRemoveBlockRef && (
            <div className="block-ref-seamless-bar" onClick={(e) => e.stopPropagation()}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Blocks size={11} /> {blk?.title ?? blockId}
              </span>
              <button
                type="button"
                className="sidebar-action-btn block-ref-remove-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveBlockRef(blockId, occIdx);
                }}
                title="Remove block from this section (keeps block in library)"
                aria-label="Remove block from section"
              >
                <X size={11} />
              </button>
            </div>
          )}
          {blk ? (
            <RichDocBody
              doc={blk.doc}
              entities={entities}
              blocks={blocks}
              visited={new Set([blockId])}
            />
          ) : (
            <p className="static-doc-placeholder">Missing block</p>
          )}
        </div>
      );
    }

    return (
      <div
        key={key}
        className="block-ref-card"
        onClick={(e) => {
          e.stopPropagation();
          if (usage?.locations?.[0] && count > 1) {
            onNavigateToDoc?.(usage.locations[0].docId);
          } else {
            onOpenBlockWindow?.(blockId);
          }
        }}
      >
        <div className="block-ref-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Blocks size={13} />
            <span>{blk?.title ?? blockId}</span>
            {blk?.folder && <span className="badge">{blk.folder}</span>}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {count > 0 && (
              <span className={`block-used-pill ${count > 1 ? 'is-reused' : ''}`}>
                Used {count}×
              </span>
            )}
            {onRemoveBlockRef && (
              <button
                type="button"
                className="btn btn-ghost btn-sm block-ref-remove-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveBlockRef(blockId, occIdx);
                }}
                title="Remove block from this section (keeps block in library)"
                aria-label="Remove block from section"
              >
                <X size={12} />
              </button>
            )}
          </span>
        </div>
        <div className="block-ref-rich-body">
          {blk ? (
            <RichDocBody
              doc={blk.doc}
              entities={entities}
              blocks={blocks}
              visited={new Set([blockId])}
            />
          ) : (
            <p className="static-doc-placeholder">Missing block</p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className={`ProseMirror static-doc-view ${fontFamily === 'sans' ? 'font-sans' : ''}`}>
      {isEmpty ? (
        <p className="static-doc-placeholder">Click to start writing in this section…</p>
      ) : (
        <RichDocBody
          doc={doc}
          entities={entities}
          blocks={blocks}
          renderBlockRef={renderBlockRef}
        />
      )}
    </div>
  );
}
