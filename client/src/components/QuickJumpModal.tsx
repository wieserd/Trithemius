/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useState } from 'react';
import { api } from '../api';
import { SearchHit } from '../types';

interface QuickJumpModalProps {
  projectId: string;
  open: boolean;
  onClose: () => void;
  onSelect: (hit: SearchHit) => void;
}

export function QuickJumpModal({ projectId, open, onClose, onSelect }: QuickJumpModalProps) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    api.search(projectId, query).then((res) => {
      if (!cancelled) setHits(res.results.slice(0, 20));
    });
    return () => {
      cancelled = true;
    };
  }, [open, projectId, query]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: 14, borderBottom: '1px solid var(--border)' }}>
          <input
            autoFocus
            className="input"
            placeholder="Jump to document, entity, or reusable block…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && hits.length > 0) {
                onSelect(hits[0]);
                onClose();
              }
            }}
          />
        </div>
        <div style={{ maxHeight: 380, overflowY: 'auto' }}>
          {hits.map((h) => (
            <div
              key={`${h.kind}-${h.id}`}
              className="miller-item"
              onClick={() => {
                onSelect(h);
                onClose();
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{h.title}</div>
                {h.snippet && (
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--ink-muted)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: 420,
                    }}
                  >
                    {h.snippet}
                  </div>
                )}
              </div>
              <span className="badge">{h.kind}</span>
            </div>
          ))}
          {hits.length === 0 && (
            <div style={{ padding: 20, color: 'var(--ink-muted)', fontSize: 13 }}>No matches found.</div>
          )}
        </div>
      </div>
    </div>
  );
}
