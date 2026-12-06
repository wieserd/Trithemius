import React from 'react';
import { tipTapToPreviewText } from '../api';
import { ContentBlock, Entity, TipTapNode } from '../types';

interface StaticDocViewProps {
  doc: TipTapNode;
  entities: Map<string, Entity>;
  blocks: Map<string, ContentBlock>;
  fontFamily?: 'serif' | 'sans' | 'mono';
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
      const label = ent?.name ?? String(n.attrs?.label ?? 'Unknown');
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

function renderBlocks(
  nodes: TipTapNode[] | undefined,
  entities: Map<string, Entity>,
  blocks: Map<string, ContentBlock>,
  keyPrefix: string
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
        return <blockquote key={key}>{renderBlocks(n.content, entities, blocks, key)}</blockquote>;
      case 'bulletList':
        return <ul key={key}>{renderBlocks(n.content, entities, blocks, key)}</ul>;
      case 'orderedList':
        return <ol key={key}>{renderBlocks(n.content, entities, blocks, key)}</ol>;
      case 'listItem':
        return <li key={key}>{renderBlocks(n.content, entities, blocks, key)}</li>;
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
        const blk = blocks.get(blockId);
        const preview = blk ? tipTapToPreviewText(blk.doc, entities) : 'Missing block';
        return (
          <div key={key} className="block-ref-card">
            <div className="block-ref-header">
              <span>Reusable Block: {blk?.title ?? blockId}</span>
            </div>
            <div className="block-ref-preview">{preview || '(empty block)'}</div>
          </div>
        );
      }
      default:
        return <React.Fragment key={key}>{renderBlocks(n.content, entities, blocks, key)}</React.Fragment>;
    }
  });
}

export function StaticDocView({ doc, entities, blocks, fontFamily = 'serif' }: StaticDocViewProps) {
  const isEmpty =
    !doc.content ||
    doc.content.length === 0 ||
    (doc.content.length === 1 && doc.content[0].type === 'paragraph' && !(doc.content[0].content?.length));

  return (
    <div className={`ProseMirror static-doc-view ${fontFamily === 'sans' ? 'font-sans' : ''}`}>
      {isEmpty ? (
        <p className="static-doc-placeholder">Click to start writing in this section…</p>
      ) : (
        renderBlocks(doc.content, entities, blocks, 'static')
      )}
    </div>
  );
}
