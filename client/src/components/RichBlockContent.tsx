import React from 'react';
import { ContentBlock, Entity, TipTapNode } from '../types';
import { resolveEntityLabel } from '../utils/entityHelpers';

interface RichDocBodyProps {
  doc: TipTapNode;
  entities: Map<string, Entity>;
  blocks: Map<string, ContentBlock>;
  visited?: Set<string>;
  renderBlockRef?: (blockId: string, attrs: Record<string, unknown>, key: string) => React.ReactNode;
}

function renderInline(
  nodes: TipTapNode[] | undefined,
  entities: Map<string, Entity>,
  keyPrefix: string
): React.ReactNode {
  if (!nodes || nodes.length === 0) return null;
  return nodes.map((n, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (n.type === 'hardBreak') return <br key={key} />;
    if (n.type === 'entityRef') {
      const entityId = String(n.attrs?.entityId ?? '');
      const ent = entities.get(entityId);
      const label = resolveEntityLabel(ent, n.attrs);
      return (
        <span
          key={key}
          className="entity-chip"
          style={
            ent?.color
              ? { borderColor: `${ent.color}44`, color: ent.color, backgroundColor: `${ent.color}12` }
              : undefined
          }
        >
          {label}
        </span>
      );
    }
    if (n.type === 'text') {
      let el: React.ReactNode = n.text ?? '';
      for (const m of n.marks ?? []) {
        switch (m.type) {
          case 'bold':
            el = <strong>{el}</strong>;
            break;
          case 'italic':
            el = <em>{el}</em>;
            break;
          case 'underline':
            el = <u>{el}</u>;
            break;
          case 'strike':
            el = <s>{el}</s>;
            break;
          case 'code':
            el = <code>{el}</code>;
            break;
          case 'link': {
            const href = String(m.attrs?.href ?? '#');
            el = (
              <a href={href} onClick={(e) => e.preventDefault()}>
                {el}
              </a>
            );
            break;
          }
        }
      }
      return <React.Fragment key={key}>{el}</React.Fragment>;
    }
    return <React.Fragment key={key}>{renderInline(n.content, entities, key)}</React.Fragment>;
  });
}

function renderBlockNodes(
  nodes: TipTapNode[] | undefined,
  entities: Map<string, Entity>,
  blocks: Map<string, ContentBlock>,
  visited: Set<string>,
  keyPrefix: string,
  customBlockRef?: (blockId: string, attrs: Record<string, unknown>, key: string) => React.ReactNode
): React.ReactNode {
  if (!nodes || nodes.length === 0) return null;
  return nodes.map((n, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (n.type) {
      case 'paragraph': {
        const inline = renderInline(n.content, entities, key);
        return <p key={key}>{inline ?? <br />}</p>;
      }
      case 'heading': {
        const lvl = Math.min(3, Math.max(1, Number(n.attrs?.level ?? 1)));
        const inline = renderInline(n.content, entities, key);
        if (lvl === 1) return <h1 key={key}>{inline}</h1>;
        if (lvl === 2) return <h2 key={key}>{inline}</h2>;
        return <h3 key={key}>{inline}</h3>;
      }
      case 'blockquote':
        return (
          <blockquote key={key}>
            {renderBlockNodes(n.content, entities, blocks, visited, key, customBlockRef)}
          </blockquote>
        );
      case 'bulletList':
        return (
          <ul key={key}>
            {renderBlockNodes(n.content, entities, blocks, visited, key, customBlockRef)}
          </ul>
        );
      case 'orderedList':
        return (
          <ol key={key}>
            {renderBlockNodes(n.content, entities, blocks, visited, key, customBlockRef)}
          </ol>
        );
      case 'listItem':
        return (
          <li key={key}>
            {renderBlockNodes(n.content, entities, blocks, visited, key, customBlockRef)}
          </li>
        );
      case 'codeBlock':
        return (
          <pre key={key}>
            <code>{(n.content ?? []).map((c) => c.text ?? '').join('')}</code>
          </pre>
        );
      case 'horizontalRule':
        return <hr key={key} />;
      case 'blockRef': {
        const blockId = String(n.attrs?.blockId ?? '');
        if (customBlockRef) {
          return customBlockRef(blockId, n.attrs ?? {}, key);
        }
        const blk = blocks.get(blockId);
        if (!blk) {
          return (
            <p key={key} className="static-doc-placeholder">
              [Missing block: {blockId}]
            </p>
          );
        }
        if (visited.has(blockId)) {
          return (
            <p key={key} className="static-doc-placeholder">
              [Circular block reference]
            </p>
          );
        }
        const nextVisited = new Set(visited);
        nextVisited.add(blockId);
        return (
          <React.Fragment key={key}>
            {renderBlockNodes(blk.doc.content, entities, blocks, nextVisited, `${key}-blk`)}
          </React.Fragment>
        );
      }
      default:
        return (
          <React.Fragment key={key}>
            {renderBlockNodes(n.content, entities, blocks, visited, key, customBlockRef)}
          </React.Fragment>
        );
    }
  });
}

export function RichDocBody({ doc, entities, blocks, visited, renderBlockRef }: RichDocBodyProps) {
  return (
    <>
      {renderBlockNodes(doc.content, entities, blocks, visited ?? new Set(), 'rich', renderBlockRef)}
    </>
  );
}
