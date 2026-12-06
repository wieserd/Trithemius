import { useContext } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, NodeViewProps } from '@tiptap/react';
import { tipTapToPreviewText } from '../api';
import { EditorRegistryContext } from './EntityRefExtension';

function BlockRefView(props: NodeViewProps) {
  const { blocks, entities, onOpenBlockWindow } = useContext(EditorRegistryContext);
  const blockId = String(props.node.attrs.blockId ?? '');
  const block = blocks.get(blockId);
  const preview = block ? tipTapToPreviewText(block.doc, entities) : 'Referenced reusable block not found.';

  return (
    <NodeViewWrapper className="block-ref-card" contentEditable={false}>
      <div className="block-ref-header">
        <span>Reusable Block: {block?.title ?? blockId}</span>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onOpenBlockWindow?.(blockId)}
        >
          Edit Source Block
        </button>
      </div>
      <div className="block-ref-preview">{preview || '(empty block)'}</div>
    </NodeViewWrapper>
  );
}

export const BlockRefExtension = Node.create({
  name: 'blockRef',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      blockId: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-block-id]',
        getAttrs: (el) => {
          if (typeof el === 'string') return false;
          return { blockId: el.getAttribute('data-block-id') || '' };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-block-id': HTMLAttributes.blockId,
      }),
      `Block: ${HTMLAttributes.blockId}`,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(BlockRefView);
  },
});
