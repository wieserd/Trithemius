import { createContext, useContext } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, NodeViewProps } from '@tiptap/react';
import { BlockDisplayMode, ContentBlock, Entity, UsageStat } from '../types';

export interface EditorRegistryValue {
  projectId: string;
  entities: Map<string, Entity>;
  blocks: Map<string, ContentBlock>;
  seamlessEntities: boolean;
  blockDisplayMode: BlockDisplayMode;
  blockUsage?: Record<string, UsageStat>;
  currentDocId?: string;
  onOpenEntityWindow?: (entityId: string) => void;
  onOpenBlockWindow?: (blockId: string) => void;
  onNavigateToDoc?: (docId: string) => void;
  onBlockUpdated?: () => void | Promise<void>;
}

export const EditorRegistryContext = createContext<EditorRegistryValue>({
  projectId: '',
  entities: new Map(),
  blocks: new Map(),
  seamlessEntities: false,
  blockDisplayMode: 'card',
});

function EntityRefView(props: NodeViewProps) {
  const { entities, seamlessEntities, onOpenEntityWindow } = useContext(EditorRegistryContext);
  const entityId = String(props.node.attrs.entityId ?? '');
  const fallbackLabel = String(props.node.attrs.label ?? 'Unknown');
  const entity = entities.get(entityId);
  const displayName = entity?.name ?? fallbackLabel;

  return (
    <NodeViewWrapper
      as="span"
      className={`entity-chip${seamlessEntities ? ' seamless' : ''}`}
      style={
        !seamlessEntities && entity?.color
          ? { borderColor: `${entity.color}44`, color: entity.color, backgroundColor: `${entity.color}12` }
          : undefined
      }
      title={entity ? `${entity.kind}: ${entity.name}${entity.notes ? ` — ${entity.notes}` : ''}` : 'Missing entity'}
      onClick={() => onOpenEntityWindow?.(entityId)}
    >
      {displayName}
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
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-entity-id]',
        getAttrs: (el) => {
          if (typeof el === 'string') return false;
          return {
            entityId: el.getAttribute('data-entity-id') || '',
            label: el.getAttribute('data-label') || el.textContent || '',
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
      }),
      HTMLAttributes.label || '@entity',
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EntityRefView);
  },
});
