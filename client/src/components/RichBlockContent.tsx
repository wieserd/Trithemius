/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import React from 'react';
import { ContentBlock, Entity, TipTapNode } from '../types';
import { entityPortraitUrl, resolveEntityLabel } from '../utils/entityHelpers';

interface RichDocBodyProps {
  projectId?: string;
  doc: TipTapNode;
  entities: Map<string, Entity>;
  blocks: Map<string, ContentBlock>;
  footnoteNumbers?: Map<string, number>;
  visited?: Set<string>;
  renderBlockRef?: (blockId: string, attrs: Record<string, unknown>, key: string) => React.ReactNode;
}

function renderInline(
  nodes: TipTapNode[] | undefined,
  entities: Map<string, Entity>,
  footnoteNumbers: Map<string, number> | undefined,
  keyPrefix: string
): React.ReactNode {
  if (!nodes || nodes.length === 0) return null;
  return nodes.map((n, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (n.type === 'hardBreak') return <br key={key} />;
    if (n.type === 'footnoteRef') {
      const fnId = String(n.attrs?.footnoteId ?? '');
      const num = footnoteNumbers?.get(fnId);
      return (
        <sup key={key} className="footnote-sup">
          {num ?? '•'}
        </sup>
      );
    }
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
          case 'footnoteAnchor':
            el = <span className="footnote-anchor">{el}</span>;
            break;
          case 'commentAnchor': {
            const color = String(m.attrs?.color ?? 'amber');
            const resolved = Boolean(m.attrs?.resolved);
            el = (
              <span className={`comment-anchor comment-color-${color}${resolved ? ' is-resolved' : ''}`}>
                {el}
              </span>
            );
            break;
          }
          case 'link': {
            const href = String(m.attrs?.href ?? '#');
            el = (
              <a href={href} onClick={(e) => e.preventDefault()}>
                {el}
              </a>
            );
            break;
          }
          case 'revInsert':
            el = <ins className="rev-insert">{el}</ins>;
            break;
          case 'revDelete':
            el = <del className="rev-delete">{el}</del>;
            break;
        }
      }
      return <React.Fragment key={key}>{el}</React.Fragment>;
    }
    return <React.Fragment key={key}>{renderInline(n.content, entities, footnoteNumbers, key)}</React.Fragment>;
  });
}

function renderBlockNodes(
  nodes: TipTapNode[] | undefined,
  entities: Map<string, Entity>,
  blocks: Map<string, ContentBlock>,
  footnoteNumbers: Map<string, number> | undefined,
  visited: Set<string>,
  keyPrefix: string,
  customBlockRef?: (blockId: string, attrs: Record<string, unknown>, key: string) => React.ReactNode,
  projectId?: string
): React.ReactNode {
  if (!nodes || nodes.length === 0) return null;
  return nodes.map((n, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (n.type) {
      case 'paragraph': {
        const inline = renderInline(n.content, entities, footnoteNumbers, key);
        return <p key={key}>{inline ?? <br />}</p>;
      }
      case 'heading': {
        const lvl = Math.min(3, Math.max(1, Number(n.attrs?.level ?? 1)));
        const inline = renderInline(n.content, entities, footnoteNumbers, key);
        if (lvl === 1) return <h1 key={key}>{inline}</h1>;
        if (lvl === 2) return <h2 key={key}>{inline}</h2>;
        return <h3 key={key}>{inline}</h3>;
      }
      case 'blockquote':
        return (
          <blockquote key={key}>
            {renderBlockNodes(n.content, entities, blocks, footnoteNumbers, visited, key, customBlockRef, projectId)}
          </blockquote>
        );
      case 'bulletList':
        return (
          <ul key={key}>
            {renderBlockNodes(n.content, entities, blocks, footnoteNumbers, visited, key, customBlockRef, projectId)}
          </ul>
        );
      case 'orderedList':
        return (
          <ol key={key}>
            {renderBlockNodes(n.content, entities, blocks, footnoteNumbers, visited, key, customBlockRef, projectId)}
          </ol>
        );
      case 'listItem':
        return (
          <li key={key}>
            {renderBlockNodes(n.content, entities, blocks, footnoteNumbers, visited, key, customBlockRef, projectId)}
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
      case 'entityImage': {
        const entityId = String(n.attrs?.entityId ?? '');
        const ent = entities.get(entityId);
        const src = projectId ? entityPortraitUrl(projectId, ent?.portraitFile) : null;
        if (!src) {
          return (
            <p key={key} className="static-doc-placeholder">
              [{ent?.name ?? 'Entity'} Portrait]
            </p>
          );
        }
        const rawSize = String(n.attrs?.size ?? 'medium');
        const size = rawSize === 'small' || rawSize === 'full' ? rawSize : 'medium';
        const showCaption = n.attrs?.showCaption !== false;
        const captionText =
          typeof n.attrs?.caption === 'string' && n.attrs.caption.trim()
            ? n.attrs.caption.trim()
            : ent?.name ?? '';
        return (
          <figure key={key} className={`entity-figure size-${size}`}>
            <img src={src} alt={captionText || 'Portrait'} />
            {showCaption && captionText && <figcaption>{captionText}</figcaption>}
          </figure>
        );
      }
      case 'docImage': {
        const filename = typeof n.attrs?.filename === 'string' ? n.attrs.filename.trim() : '';
        const src =
          projectId && filename
            ? `/api/projects/${encodeURIComponent(projectId)}/assets/book/${encodeURIComponent(filename)}`
            : null;
        if (!src) {
          return (
            <p key={key} className="static-doc-placeholder">
              [Image placeholder]
            </p>
          );
        }
        const rawSize = String(n.attrs?.size ?? 'medium');
        const size = rawSize === 'small' || rawSize === 'full' ? rawSize : 'medium';
        const showCaption = n.attrs?.showCaption !== false;
        const captionText = typeof n.attrs?.caption === 'string' ? n.attrs.caption.trim() : '';
        return (
          <figure key={key} className={`entity-figure doc-image-figure size-${size}`}>
            <img src={src} alt={captionText || 'Illustration'} />
            {showCaption && captionText && <figcaption>{captionText}</figcaption>}
          </figure>
        );
      }
      case 'simpleTable': {
        const rawRows = Array.isArray(n.attrs?.rows) ? (n.attrs!.rows as unknown[]) : [];
        const rows = rawRows
          .filter((r): r is unknown[] => Array.isArray(r))
          .map((r) => r.map((c) => (typeof c === 'string' ? c : String(c ?? ''))));
        if (rows.length === 0) return null;
        const colCount = Math.max(1, ...rows.map((r) => r.length));
        const hasHeader = n.attrs?.hasHeader !== false;
        const captionText = typeof n.attrs?.caption === 'string' ? n.attrs.caption.trim() : '';
        return (
          <figure key={key} className="doc-table-figure">
            <table className="doc-table">
              {hasHeader && (
                <thead>
                  <tr>
                    {Array.from({ length: colCount }, (_, ci) => (
                      <th key={ci}>{rows[0][ci] ?? ''}</th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {(hasHeader ? rows.slice(1) : rows).map((r, ri) => (
                  <tr key={ri}>
                    {Array.from({ length: colCount }, (_, ci) => (
                      <td key={ci}>{r[ci] ?? ''}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {captionText && <figcaption>{captionText}</figcaption>}
          </figure>
        );
      }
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
            {renderBlockNodes(blk.doc.content, entities, blocks, footnoteNumbers, nextVisited, `${key}-blk`, undefined, projectId)}
          </React.Fragment>
        );
      }
      default:
        return (
          <React.Fragment key={key}>
            {renderBlockNodes(n.content, entities, blocks, footnoteNumbers, visited, key, customBlockRef, projectId)}
          </React.Fragment>
        );
    }
  });
}

export function RichDocBody({
  projectId,
  doc,
  entities,
  blocks,
  footnoteNumbers,
  visited,
  renderBlockRef,
}: RichDocBodyProps) {
  return (
    <>
      {renderBlockNodes(
        doc.content,
        entities,
        blocks,
        footnoteNumbers,
        visited ?? new Set(),
        'rich',
        renderBlockRef,
        projectId
      )}
    </>
  );
}
