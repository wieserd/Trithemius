/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useMemo, useState } from 'react';
import { BinderNode, Entity, EntityKind, UsageStat } from '../types';

interface EntityPresenceMatrixProps {
  binder: BinderNode[];
  entities: Entity[];
  entityUsage: Record<string, UsageStat>;
  onJumpToDoc: (docId: string) => void;
  onSelectEntity: (entityId: string) => void;
}

interface FlatDoc {
  id: string;
  title: string;
  path: string;
}

function flattenDocs(nodes: BinderNode[], trail: string[] = []): FlatDoc[] {
  const out: FlatDoc[] = [];
  for (const n of nodes) {
    const nextTrail = [...trail, n.title];
    if (n.type === 'doc') {
      out.push({ id: n.id, title: n.title, path: nextTrail.join(' › ') });
    }
    if (n.children?.length) {
      out.push(...flattenDocs(n.children, nextTrail));
    }
  }
  return out;
}

export function EntityPresenceMatrix({
  binder,
  entities,
  entityUsage,
  onJumpToDoc,
  onSelectEntity,
}: EntityPresenceMatrixProps) {
  const [kindFilter, setKindFilter] = useState<'all' | EntityKind>('character');

  const docs = useMemo(() => flattenDocs(binder), [binder]);

  const columns = useMemo(
    () =>
      entities
        .filter((e) => kindFilter === 'all' || e.kind === kindFilter)
        .slice()
        .sort((a, b) => (entityUsage[b.id]?.count ?? 0) - (entityUsage[a.id]?.count ?? 0)),
    [entities, kindFilter, entityUsage]
  );

  const cellMap = useMemo(() => {
    const map = new Map<string, { count: number; snippets: string[] }>();
    for (const ent of columns) {
      for (const loc of entityUsage[ent.id]?.locations ?? []) {
        map.set(`${loc.docId}::${ent.id}`, {
          count: loc.count,
          snippets: loc.snippets ?? [],
        });
      }
    }
    return map;
  }, [columns, entityUsage]);

  const statsByEntity = useMemo(() => {
    const out = new Map<string, { firstIdx: number | null; total: number; maxGap: number }>();
    for (const ent of columns) {
      let firstIdx: number | null = null;
      let lastIdx: number | null = null;
      let total = 0;
      const presentIndices: number[] = [];

      docs.forEach((d, idx) => {
        const hit = cellMap.get(`${d.id}::${ent.id}`);
        if (hit && hit.count > 0) {
          total += hit.count;
          if (firstIdx === null) firstIdx = idx;
          lastIdx = idx;
          presentIndices.push(idx);
        }
      });

      let maxGap = 0;
      for (let i = 1; i < presentIndices.length; i++) {
        const gap = presentIndices[i] - presentIndices[i - 1] - 1;
        if (gap > maxGap) maxGap = gap;
      }

      if (firstIdx !== null && lastIdx !== null) {
        out.set(ent.id, { firstIdx, total, maxGap });
      } else {
        out.set(ent.id, { firstIdx: null, total: 0, maxGap: 0 });
      }
    }
    return out;
  }, [columns, docs, cellMap]);

  const unusedEntities = columns.filter((e) => (entityUsage[e.id]?.count ?? 0) === 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16 }}>Chapter × Entity Presence Matrix</h3>
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            Spot where characters vanish for too long or appear earlier than intended. Click any cell to jump to that scene.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {(['character', 'all', 'place', 'concept', 'term'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={`btn btn-sm ${kindFilter === k ? 'btn-primary' : ''}`}
              onClick={() => setKindFilter(k)}
            >
              {k === 'all' ? 'All Kinds' : k.charAt(0).toUpperCase() + k.slice(1) + 's'}
            </button>
          ))}
        </div>
      </div>

      {docs.length === 0 || columns.length === 0 ? (
        <div className="card" style={{ color: 'var(--ink-muted)', fontSize: 13.5 }}>
          {docs.length === 0
            ? 'No manuscript sections yet.'
            : 'No entities match this kind filter yet.'}
        </div>
      ) : (
        <div className="presence-matrix-wrap card" style={{ padding: 0 }}>
          <table className="presence-table">
            <thead>
              <tr>
                <th className="presence-sticky-col">Section ({docs.length})</th>
                {columns.map((ent) => (
                  <th key={ent.id} className="presence-col-head">
                    <button
                      type="button"
                      className="presence-entity-btn"
                      style={{ color: ent.color }}
                      onClick={() => onSelectEntity(ent.id)}
                      title={`Edit ${ent.name}`}
                    >
                      {ent.name}
                    </button>
                  </th>
                ))}
              </tr>
              <tr className="presence-summary-row">
                <th className="presence-sticky-col">Summary (Total · Max Gap)</th>
                {columns.map((ent) => {
                  const st = statsByEntity.get(ent.id);
                  return (
                    <th key={ent.id} style={{ fontWeight: 500, fontSize: 11, color: 'var(--ink-muted)' }}>
                      {st && st.total > 0 ? `${st.total}× · ${st.maxGap} gap` : 'Unused'}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {docs.map((doc, rowIdx) => (
                <tr key={doc.id}>
                  <td className="presence-sticky-col">
                    <button
                      type="button"
                      className="presence-doc-btn"
                      onClick={() => onJumpToDoc(doc.id)}
                      title={doc.path}
                    >
                      <span style={{ opacity: 0.5, marginRight: 5 }}>{rowIdx + 1}.</span>
                      {doc.title}
                    </button>
                  </td>
                  {columns.map((ent) => {
                    const hit = cellMap.get(`${doc.id}::${ent.id}`);
                    const count = hit?.count ?? 0;
                    const alpha = count === 0 ? 0 : Math.min(0.85, 0.18 + count * 0.16);
                    return (
                      <td
                        key={ent.id}
                        className={`presence-cell ${count > 0 ? 'has-hits' : ''}`}
                        style={
                          count > 0
                            ? {
                                backgroundColor: `rgba(47, 93, 138, ${alpha.toFixed(2)})`,
                                color: alpha > 0.45 ? '#fff' : 'var(--ink)',
                              }
                            : undefined
                        }
                        title={
                          count > 0
                            ? `${ent.name} in ${doc.title} (${count}×)\n${hit?.snippets.join('\n') ?? ''}`
                            : `No linked mentions of ${ent.name} in ${doc.title}`
                        }
                        onClick={() => onJumpToDoc(doc.id)}
                      >
                        {count > 0 ? count : '·'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {unusedEntities.length > 0 && (
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '10px 14px' }}>
          <strong style={{ fontSize: 12.5 }}>Not yet placed in manuscript ({unusedEntities.length}):</strong>
          {unusedEntities.map((e) => (
            <button
              key={e.id}
              type="button"
              className="variant-pill"
              onClick={() => onSelectEntity(e.id)}
            >
              {e.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
