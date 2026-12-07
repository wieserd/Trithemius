/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Plus } from 'lucide-react';
import { Entity, EntityKind } from '../types';

interface EntityRelationshipGraphProps {
  entities: Entity[];
  onSelectEntity: (entityId: string) => void;
  onAddRelationship: (sourceId: string, targetId: string, label: string) => Promise<void>;
}

interface NodePos {
  x: number;
  y: number;
}

export function EntityRelationshipGraph({
  entities,
  onSelectEntity,
  onAddRelationship,
}: EntityRelationshipGraphProps) {
  const [kindFilter, setKindFilter] = useState<'all' | EntityKind>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [positions, setPositions] = useState<Record<string, NodePos>>({});
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [relLabel, setRelLabel] = useState('');
  const svgRef = useRef<SVGSVGElement | null>(null);

  const visibleEntities = useMemo(
    () => entities.filter((e) => kindFilter === 'all' || e.kind === kindFilter),
    [entities, kindFilter]
  );

  const visibleSet = useMemo(() => new Set(visibleEntities.map((e) => e.id)), [visibleEntities]);

  const edges = useMemo(() => {
    const out: Array<{ id: string; source: Entity; target: Entity; label: string }> = [];
    for (const src of visibleEntities) {
      for (const rel of src.relationships ?? []) {
        if (!visibleSet.has(rel.targetEntityId)) continue;
        const tgt = entities.find((e) => e.id === rel.targetEntityId);
        if (tgt) {
          out.push({ id: `${src.id}-${rel.id}`, source: src, target: tgt, label: rel.label });
        }
      }
    }
    return out;
  }, [visibleEntities, visibleSet, entities]);

  useEffect(() => {
    setPositions((prev) => {
      const next: Record<string, NodePos> = { ...prev };
      const missing = visibleEntities.filter((e) => !next[e.id]);
      if (missing.length === 0) return prev;
      const cx = 420;
      const cy = 240;
      const rx = 280;
      const ry = 165;
      visibleEntities.forEach((e, idx) => {
        if (!next[e.id]) {
          const angle = (idx / Math.max(1, visibleEntities.length)) * Math.PI * 2 - Math.PI / 2;
          next[e.id] = {
            x: cx + Math.cos(angle) * rx,
            y: cy + Math.sin(angle) * ry,
          };
        }
      });
      return next;
    });
  }, [visibleEntities]);

  useEffect(() => {
    if (!sourceId && entities[0]) setSourceId(entities[0].id);
    if (!targetId && entities[1]) setTargetId(entities[1].id);
  }, [entities, sourceId, targetId]);

  const clientToSvgCoords = (clientX: number, clientY: number): NodePos | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * 840;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * 480;
    return {
      x: Math.min(790, Math.max(50, x)),
      y: Math.min(440, Math.max(40, y)),
    };
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceId || !targetId || sourceId === targetId || !relLabel.trim()) return;
    await onAddRelationship(sourceId, targetId, relLabel.trim());
    setRelLabel('');
  };

  const activeEntity = selectedId ? entities.find((e) => e.id === selectedId) ?? null : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16 }}>Relationship Web</h3>
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            Drag nodes to arrange your cast & world connections. Click a node to focus, or double-click to edit its sheet.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {(['all', 'character', 'place', 'concept', 'term'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={`btn btn-sm ${kindFilter === k ? 'btn-primary' : ''}`}
              onClick={() => setKindFilter(k)}
            >
              {k === 'all' ? 'All' : k.charAt(0).toUpperCase() + k.slice(1) + 's'}
            </button>
          ))}
        </div>
      </div>

      {entities.length >= 2 && (
        <form
          onSubmit={handleQuickAdd}
          className="card"
          style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
        >
          <strong style={{ fontSize: 12.5 }}>Link:</strong>
          <select className="select" style={{ width: 'auto', minWidth: 140 }} value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
            {entities.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          <input
            className="input"
            style={{ width: 170 }}
            placeholder="relationship (e.g. mentor of)"
            value={relLabel}
            onChange={(e) => setRelLabel(e.target.value)}
          />
          <select className="select" style={{ width: 'auto', minWidth: 140 }} value={targetId} onChange={(e) => setTargetId(e.target.value)}>
            {entities.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          <button type="submit" className="btn btn-accent btn-sm">
            <Plus size={12} /> Add Link
          </button>
          {activeEntity && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ marginLeft: 'auto' }}
              onClick={() => onSelectEntity(activeEntity.id)}
            >
              <ExternalLink size={12} /> Open "{activeEntity.name}" Sheet
            </button>
          )}
        </form>
      )}

      {visibleEntities.length === 0 ? (
        <div className="card" style={{ color: 'var(--ink-muted)', fontSize: 13.5 }}>
          Add some entities first to visualize relationships.
        </div>
      ) : (
        <div className="card" style={{ padding: 8, overflow: 'hidden' }}>
          <svg
            ref={svgRef}
            viewBox="0 0 840 480"
            className="rel-graph-svg"
            onPointerMove={(e) => {
              if (!draggingId) return;
              const coords = clientToSvgCoords(e.clientX, e.clientY);
              if (coords) {
                setPositions((prev) => ({ ...prev, [draggingId]: coords }));
              }
            }}
            onPointerUp={() => setDraggingId(null)}
            onClick={() => setSelectedId(null)}
          >
            <defs>
              <marker
                id="rel-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#7c756c" />
              </marker>
            </defs>

            {edges.map((edge, idx) => {
              const p1 = positions[edge.source.id] ?? { x: 420, y: 240 };
              const p2 = positions[edge.target.id] ?? { x: 420, y: 240 };
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const len = Math.max(1, Math.hypot(dx, dy));
              const ux = dx / len;
              const uy = dy / len;
              const startX = p1.x + ux * 28;
              const startY = p1.y + uy * 28;
              const endX = p2.x - ux * 32;
              const endY = p2.y - uy * 32;
              const curveOffset = ((idx % 2 === 0 ? 1 : -1) * 18);
              const mx = (startX + endX) / 2 - uy * curveOffset;
              const my = (startY + endY) / 2 + ux * curveOffset;
              const highlighted = !selectedId || selectedId === edge.source.id || selectedId === edge.target.id;

              return (
                <g key={edge.id} style={{ opacity: highlighted ? 1 : 0.2 }}>
                  <path
                    d={`M ${startX} ${startY} Q ${mx} ${my} ${endX} ${endY}`}
                    fill="none"
                    stroke={highlighted ? '#6e675e' : '#c6bfb4'}
                    strokeWidth={highlighted && selectedId ? 2 : 1.4}
                    markerEnd="url(#rel-arrow)"
                  />
                  <rect
                    x={mx - Math.min(70, edge.label.length * 3.6 + 8)}
                    y={my - 9}
                    width={Math.min(140, edge.label.length * 7.2 + 16)}
                    height={18}
                    rx={9}
                    fill="#fbfaf7"
                    stroke="#e5dfd5"
                  />
                  <text
                    x={mx}
                    y={my + 3}
                    textAnchor="middle"
                    fontSize="10.5"
                    fill="#5c564f"
                    fontFamily="var(--font-sans)"
                  >
                    {edge.label}
                  </text>
                </g>
              );
            })}

            {visibleEntities.map((ent) => {
              const p = positions[ent.id] ?? { x: 420, y: 240 };
              const isSelected = selectedId === ent.id;
              return (
                <g
                  key={ent.id}
                  transform={`translate(${p.x}, ${p.y})`}
                  style={{ cursor: draggingId === ent.id ? 'grabbing' : 'grab' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDraggingId(ent.id);
                    setSelectedId(ent.id);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedId(ent.id);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSelectEntity(ent.id);
                  }}
                >
                  <circle
                    r={isSelected ? 27 : 23}
                    fill="#ffffff"
                    stroke={ent.color || '#2F5D8A'}
                    strokeWidth={isSelected ? 3 : 2}
                  />
                  <circle r={19} fill={`${ent.color || '#2F5D8A'}1c`} />
                  <text
                    textAnchor="middle"
                    dy="4"
                    fontSize="12"
                    fontWeight="700"
                    fill={ent.color || '#2F5D8A'}
                    fontFamily="var(--font-sans)"
                  >
                    {ent.name.slice(0, 2).toUpperCase()}
                  </text>
                  <text
                    y={38}
                    textAnchor="middle"
                    fontSize="11.5"
                    fontWeight="600"
                    fill="#2b2926"
                    fontFamily="var(--font-sans)"
                  >
                    {ent.name.length > 22 ? `${ent.name.slice(0, 20)}…` : ent.name}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
