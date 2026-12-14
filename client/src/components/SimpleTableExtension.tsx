/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useRef, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, NodeViewProps } from '@tiptap/react';
import { Columns, Minus, Plus, Rows, Table2, X } from 'lucide-react';

function normalizeRows(raw: unknown): string[][] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [
      ['Column 1', 'Column 2', 'Column 3'],
      ['', '', ''],
      ['', '', ''],
    ];
  }
  const rows = raw
    .filter((r): r is unknown[] => Array.isArray(r))
    .map((r) => r.map((c) => (typeof c === 'string' ? c : String(c ?? ''))));
  if (rows.length === 0) {
    return [['Column 1', 'Column 2']];
  }
  const colCount = Math.max(1, ...rows.map((r) => r.length));
  return rows.map((r) => Array.from({ length: colCount }, (_, i) => r[i] ?? ''));
}

function SimpleTableView(props: NodeViewProps) {
  const propRows = normalizeRows(props.node.attrs.rows);
  const propKey = JSON.stringify(propRows);
  const hasHeader = props.node.attrs.hasHeader !== false;
  const caption = typeof props.node.attrs.caption === 'string' ? props.node.attrs.caption : '';

  const [rows, setRows] = useState<string[][]>(propRows);
  const [captionDraft, setCaptionDraft] = useState(caption);
  const cellRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    setRows((prev) => (JSON.stringify(prev) === propKey ? prev : propRows));
  }, [propKey]);

  useEffect(() => {
    setCaptionDraft(caption);
  }, [caption]);

  const colCount = rows[0]?.length ?? 1;

  const commitRows = (next: string[][]) => {
    setRows(next);
    props.updateAttributes({ rows: next });
  };

  const updateCell = (rIdx: number, cIdx: number, val: string) => {
    const next = rows.map((r, ri) => (ri === rIdx ? r.map((c, ci) => (ci === cIdx ? val : c)) : r));
    commitRows(next);
  };

  const addRow = () => {
    commitRows([...rows, Array(colCount).fill('')]);
  };

  const removeRow = () => {
    if (rows.length <= 1) return;
    commitRows(rows.slice(0, -1));
  };

  const addColumn = () => {
    commitRows(
      rows.map((r, ri) => [...r, ri === 0 && hasHeader ? `Column ${colCount + 1}` : ''])
    );
  };

  const removeColumn = () => {
    if (colCount <= 1) return;
    commitRows(rows.map((r) => r.slice(0, -1)));
  };

  const focusCell = (rIdx: number, cIdx: number) => {
    requestAnimationFrame(() => {
      cellRefs.current[`${rIdx}-${cIdx}`]?.focus();
    });
  };

  return (
    <NodeViewWrapper className="simple-table-editor" contentEditable={false}>
      <div className="doc-table-toolbar" onClick={(e) => e.stopPropagation()}>
        <span className="doc-table-title">
          <Table2 size={12} /> Table ({rows.length}×{colCount})
        </span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={addRow} title="Add row">
          <Plus size={11} /> <Rows size={11} />
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={removeRow}
          disabled={rows.length <= 1}
          title="Remove last row"
        >
          <Minus size={11} /> <Rows size={11} />
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={addColumn} title="Add column">
          <Plus size={11} /> <Columns size={11} />
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={removeColumn}
          disabled={colCount <= 1}
          title="Remove last column"
        >
          <Minus size={11} /> <Columns size={11} />
        </button>
        <label className="doc-table-header-toggle">
          <input
            type="checkbox"
            checked={hasHeader}
            onChange={(e) => props.updateAttributes({ hasHeader: e.target.checked })}
          />
          <span>Header row</span>
        </label>
        <input
          className="doc-table-caption-input"
          value={captionDraft}
          placeholder="Optional table caption…"
          onChange={(e) => setCaptionDraft(e.target.value)}
          onBlur={() => {
            if (captionDraft.trim() !== caption) {
              props.updateAttributes({ caption: captionDraft.trim() });
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              props.updateAttributes({ caption: captionDraft.trim() });
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <button
          type="button"
          className="btn btn-ghost btn-sm block-ref-remove-btn"
          onClick={() => props.deleteNode()}
          title="Remove table"
          aria-label="Remove table"
        >
          <X size={12} />
        </button>
      </div>

      <div className="doc-table-scroll">
        <table className="doc-table">
          <tbody>
            {rows.map((row, rIdx) => {
              const isHead = hasHeader && rIdx === 0;
              return (
                <tr key={rIdx} className={isHead ? 'is-header-row' : ''}>
                  {row.map((cell, cIdx) => {
                    const CellTag = isHead ? 'th' : 'td';
                    return (
                      <CellTag key={cIdx}>
                        <input
                          ref={(el) => {
                            cellRefs.current[`${rIdx}-${cIdx}`] = el;
                          }}
                          className="doc-table-cell-input"
                          value={cell}
                          placeholder={isHead ? `Col ${cIdx + 1}` : ''}
                          onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (rIdx + 1 < rows.length) {
                                focusCell(rIdx + 1, cIdx);
                              } else {
                                const next = [...rows, Array(colCount).fill('')];
                                commitRows(next);
                                focusCell(rows.length, cIdx);
                              }
                            }
                          }}
                        />
                      </CellTag>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </NodeViewWrapper>
  );
}

export const SimpleTableExtension = Node.create({
  name: 'simpleTable',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      rows: {
        default: [
          ['Column 1', 'Column 2', 'Column 3'],
          ['', '', ''],
          ['', '', ''],
        ],
      },
      hasHeader: { default: true },
      caption: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure[data-simple-table]',
        getAttrs: (el) => {
          if (typeof el === 'string') return false;
          let rows: string[][] = [];
          try {
            rows = normalizeRows(JSON.parse(el.getAttribute('data-rows') || '[]'));
          } catch {
            rows = normalizeRows(undefined);
          }
          return {
            rows,
            hasHeader: el.getAttribute('data-has-header') !== 'false',
            caption: el.getAttribute('data-caption') || '',
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'figure',
      mergeAttributes(HTMLAttributes, {
        'data-simple-table': '1',
        'data-rows': JSON.stringify(HTMLAttributes.rows ?? []),
        'data-has-header': HTMLAttributes.hasHeader === false ? 'false' : 'true',
        ...(HTMLAttributes.caption ? { 'data-caption': HTMLAttributes.caption } : {}),
      }),
      HTMLAttributes.caption || 'Table',
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SimpleTableView);
  },
});
