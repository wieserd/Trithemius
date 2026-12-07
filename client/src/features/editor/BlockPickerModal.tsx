/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { ContentBlock, UsageStat } from '../../types';

interface BlockPickerModalProps {
  query: string;
  onChangeQuery: (value: string) => void;
  newBlockFolder: string;
  onChangeNewBlockFolder: (value: string) => void;
  blocks: ContentBlock[];
  disabledBlockIds?: Set<string>;
  blockUsage?: Record<string, UsageStat>;
  docId: string;
  onInsert: (blk: ContentBlock) => void;
  onCreateAndInsert: () => void;
  onClose: () => void;
}

export function BlockPickerModal({
  query,
  onChangeQuery,
  newBlockFolder,
  onChangeNewBlockFolder,
  blocks,
  disabledBlockIds,
  blockUsage,
  docId,
  onInsert,
  onCreateAndInsert,
  onClose,
}: BlockPickerModalProps) {
  const trimmed = query.trim();
  const hasExactMatch = blocks.some((b) => b.title.toLowerCase() === trimmed.toLowerCase());
  const firstInsertable = blocks.find((b) => !disabledBlockIds?.has(b.id));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            padding: 14,
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <input
            autoFocus
            className="input"
            placeholder="Search reusable content blocks…"
            value={query}
            onChange={(e) => onChangeQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && firstInsertable) {
                onInsert(firstInsertable);
              }
            }}
          />
        </div>

        <div style={{ maxHeight: 300, overflowY: 'auto' }}>
          {blocks.map((blk) => {
            const isCycleBlocked = Boolean(disabledBlockIds?.has(blk.id));
            const usage = blockUsage?.[blk.id];
            const count = usage?.count ?? 0;
            const usedHere = Boolean(usage?.docIds.includes(docId));
            const locs = usage?.locations ?? [];
            const indirectLocs = usage?.indirectLocations ?? [];
            return (
              <div
                key={blk.id}
                className="miller-item"
                style={isCycleBlocked ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
                onClick={() => {
                  if (!isCycleBlocked) onInsert(blk);
                }}
              >
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong style={{ color: 'var(--block-accent)' }}>{blk.title}</strong>
                    {blk.folder && <span className="badge">{blk.folder}</span>}
                    {usedHere && (
                      <span className="block-used-pill is-reused">In this doc</span>
                    )}
                    {count > 0 ? (
                      <span className="block-used-pill">Used {count}×</span>
                    ) : (
                      <span className="badge">Unused</span>
                    )}
                  </span>
                  {locs.length > 0 ? (
                    <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                      {locs.map((l) => `${l.path}${l.count > 1 ? ` (${l.count}×)` : ''}`).join(' · ')}
                    </span>
                  ) : (
                    indirectLocs.length > 0 && (
                      <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                        {indirectLocs
                          .map((l) => `${l.path} (via ${l.viaBlockTitle}${l.count > 1 ? ` · ${l.count}×` : ''})`)
                          .join(' · ')}
                      </span>
                    )
                  )}
                </span>
                <span
                  style={{
                    fontSize: 12,
                    color: isCycleBlocked ? 'var(--danger)' : 'var(--ink-muted)',
                    flexShrink: 0,
                  }}
                >
                  {isCycleBlocked ? 'Would create cycle' : 'Insert'}
                </span>
              </div>
            );
          })}
          {trimmed && !hasExactMatch && (
            <div
              style={{
                padding: 12,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                background: 'var(--bg)',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 13 }}>Create block "{trimmed}" in folder</span>
                <input
                  className="input"
                  style={{ width: 130, padding: '4px 8px', fontSize: 12.5 }}
                  placeholder="Folder (optional)"
                  value={newBlockFolder}
                  onChange={(e) => onChangeNewBlockFolder(e.target.value)}
                />
              </div>
              <button type="button" className="btn btn-accent btn-sm" onClick={onCreateAndInsert}>
                Create & Insert
              </button>
            </div>
          )}
          {blocks.length === 0 && !trimmed && (
            <div style={{ padding: 20, color: 'var(--ink-muted)', fontSize: 13 }}>
              No reusable blocks yet. Type a block name above to create and insert one!
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
