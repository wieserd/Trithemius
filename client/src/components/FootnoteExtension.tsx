/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useContext, useEffect, useRef, useState } from 'react';
import { Mark, Node, mergeAttributes } from '@tiptap/core';
import type { Mark as PMMark } from '@tiptap/pm/model';
import { NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import { EditorRegistryContext } from './EntityRefExtension';
import { InlineFootnotePopover } from './InlineFootnotePopover';
import { RichDocBody } from './RichBlockContent';

export const FootnoteAnchorMark = Mark.create({
  name: 'footnoteAnchor',
  inclusive: false,
  excludes: '',

  addAttributes() {
    return {
      footnoteId: {
        default: '',
        parseHTML: (el) => (typeof el === 'string' ? '' : el.getAttribute('data-footnote-anchor-id') || ''),
        renderHTML: (attrs) =>
          attrs.footnoteId ? { 'data-footnote-anchor-id': String(attrs.footnoteId) } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-footnote-anchor-id]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'footnote-anchor' }), 0];
  },
});

function FootnoteRefView(props: NodeViewProps) {
  const {
    projectId,
    entities,
    blocks,
    footnotes,
    footnoteNumbers,
    autoEditFootnoteId,
    onConsumeAutoEditFootnote,
    onOpenFootnoteWindow,
    onFootnoteUpdated,
    onDeleteFootnote,
  } = useContext(EditorRegistryContext);

  const footnoteId = String(props.node.attrs.footnoteId ?? '');
  const footnote = footnotes?.get(footnoteId);
  const number = footnoteNumbers?.get(footnoteId);
  const supRef = useRef<HTMLElement | null>(null);
  const [hoverRect, setHoverRect] = useState<{ left: number; top: number; bottom: number } | null>(null);
  const [popoverRect, setPopoverRect] = useState<{ left: number; top: number; bottom: number } | null>(null);

  const openPopover = () => {
    const el = supRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setHoverRect(null);
    setPopoverRect({ left: rect.left, top: rect.top, bottom: rect.bottom });
  };

  useEffect(() => {
    if (autoEditFootnoteId === footnoteId && footnote) {
      openPopover();
      onConsumeAutoEditFootnote?.(footnoteId);
    }
  }, [autoEditFootnoteId, footnoteId, footnote, onConsumeAutoEditFootnote]);

  const handleDeleteHere = async () => {
    setPopoverRect(null);
    setHoverRect(null);

    // Strip both this footnoteRef node and its footnoteAnchor mark locally, preserving all text
    const { editor } = props;
    if (editor && !editor.isDestroyed) {
      const { state } = editor;
      const tr = state.tr;
      const anchorMarkType = state.schema.marks.footnoteAnchor;
      const nodeRanges: Array<{ from: number; to: number }> = [];
      const markRanges: Array<{ from: number; to: number; mark: PMMark }> = [];

      state.doc.descendants((node, pos) => {
        if (node.type.name === 'footnoteRef' && String(node.attrs.footnoteId ?? '') === footnoteId) {
          nodeRanges.push({ from: pos, to: pos + node.nodeSize });
        }
        if (node.isText && anchorMarkType) {
          for (const m of node.marks) {
            if (m.type === anchorMarkType && String(m.attrs.footnoteId ?? '') === footnoteId) {
              markRanges.push({ from: pos, to: pos + node.nodeSize, mark: m });
            }
          }
        }
      });

      for (const mr of markRanges) {
        tr.removeMark(mr.from, mr.to, mr.mark);
      }
      for (let i = nodeRanges.length - 1; i >= 0; i--) {
        tr.delete(nodeRanges[i].from, nodeRanges[i].to);
      }
      editor.view.dispatch(tr);
    } else {
      props.deleteNode();
    }

    await onDeleteFootnote?.(footnoteId);
  };

  return (
    <NodeViewWrapper
      as="span"
      ref={(el: HTMLElement | null) => {
        supRef.current = el;
      }}
      className="footnote-sup-wrap"
      contentEditable={false}
      onMouseEnter={(e: React.MouseEvent<HTMLElement>) => {
        if (popoverRect || !footnote) return;
        const rect = e.currentTarget.getBoundingClientRect();
        setHoverRect({ left: rect.left, top: rect.top, bottom: rect.bottom });
      }}
      onMouseLeave={() => setHoverRect(null)}
      onClick={(e: React.MouseEvent<HTMLElement>) => {
        e.stopPropagation();
        if (!footnote) {
          onOpenFootnoteWindow?.(footnoteId);
          return;
        }
        openPopover();
      }}
    >
      <sup className="footnote-sup" title={footnote?.anchorText || 'Click to edit footnote'}>
        {number ?? '•'}
      </sup>

      {hoverRect && !popoverRect && footnote && (
        <span
          className="footnote-hover-preview"
          style={{
            left: Math.min(window.innerWidth - 320, Math.max(12, hoverRect.left - 12)),
            top:
              hoverRect.bottom + 180 > window.innerHeight && hoverRect.top > 180
                ? hoverRect.top - 8
                : hoverRect.bottom + 6,
            transform:
              hoverRect.bottom + 180 > window.innerHeight && hoverRect.top > 180
                ? 'translateY(-100%)'
                : undefined,
          }}
        >
          <span className="footnote-hover-head">Footnote {number ?? ''}</span>
          {footnote.anchorText && <span className="footnote-hover-anchor">{footnote.anchorText}</span>}
          <span className="footnote-hover-body">
            <RichDocBody projectId={projectId} doc={footnote.doc} entities={entities} blocks={blocks} />
          </span>
        </span>
      )}

      {popoverRect && footnote && (
        <InlineFootnotePopover
          projectId={projectId}
          footnote={footnote}
          footnoteNumber={number}
          anchorRect={popoverRect}
          onSaved={async () => {
            await onFootnoteUpdated?.();
          }}
          onClose={() => setPopoverRect(null)}
          onDelete={handleDeleteHere}
          onOpenWindow={onOpenFootnoteWindow ? () => onOpenFootnoteWindow(footnoteId) : undefined}
        />
      )}
    </NodeViewWrapper>
  );
}

export const FootnoteRefExtension = Node.create({
  name: 'footnoteRef',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      footnoteId: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'sup[data-footnote-id]',
        getAttrs: (el) => {
          if (typeof el === 'string') return false;
          return { footnoteId: el.getAttribute('data-footnote-id') || '' };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'sup',
      mergeAttributes(HTMLAttributes, {
        'data-footnote-id': HTMLAttributes.footnoteId,
        class: 'footnote-sup',
      }),
      '*',
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(FootnoteRefView);
  },
});
