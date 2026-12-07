/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useMemo, useState } from 'react';
import { Eye, GitCompare, History, RotateCcw, Trash2, X } from 'lucide-react';
import { tipTapToPreviewText } from '../api';
import { DocSnapshot, Entity, TipTapNode } from '../types';
import { computeDocDiff } from '../utils/textDiff';

interface SnapshotsModalProps {
  snapshot: DocSnapshot;
  currentDoc: TipTapNode;
  entities: Map<string, Entity>;
  currentWordCount: number;
  busy?: boolean;
  onRestore: () => Promise<void>;
  onDelete: () => Promise<void>;
  onClose: () => void;
}

export function SnapshotsModal({
  snapshot,
  currentDoc,
  entities,
  currentWordCount,
  busy = false,
  onRestore,
  onDelete,
  onClose,
}: SnapshotsModalProps) {
  const [mode, setMode] = useState<'diff' | 'preview'>('diff');

  const snapshotText = useMemo(
    () => tipTapToPreviewText(snapshot.doc, entities),
    [snapshot.doc, entities]
  );
  const currentText = useMemo(
    () => tipTapToPreviewText(currentDoc, entities),
    [currentDoc, entities]
  );

  const diff = useMemo(
    () => computeDocDiff(snapshotText, currentText),
    [snapshotText, currentText]
  );

  const deltaWords = currentWordCount - snapshot.wordCount;
  const formattedTime = new Date(snapshot.createdAt).toLocaleString();

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="card snapshot-modal-card"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
        }}
      >
        <div className="snapshot-modal-head">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <History size={16} style={{ color: 'var(--accent)' }} />
              <strong style={{ fontSize: 15 }}>{snapshot.label}</strong>
              {snapshot.auto && <span className="badge">Auto</span>}
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 3 }}>
              {snapshot.title} · {formattedTime} · {snapshot.wordCount.toLocaleString()} words (current:{' '}
              {deltaWords >= 0 ? `+${deltaWords}` : deltaWords} w)
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div className="segmented-control">
              <button
                type="button"
                className={`seg-btn ${mode === 'diff' ? 'active' : ''}`}
                onClick={() => setMode('diff')}
              >
                <GitCompare size={12} /> Diff vs Current
              </button>
              <button
                type="button"
                className={`seg-btn ${mode === 'preview' ? 'active' : ''}`}
                onClick={() => setMode('preview')}
              >
                <Eye size={12} /> Snapshot Text
              </button>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              <X size={14} />
            </button>
          </div>
        </div>

        {mode === 'diff' && (
          <div className="snapshot-diff-stats">
            <span className="diff-stat-add">+{diff.addedWords} words in current</span>
            <span className="diff-stat-del">−{diff.removedWords} words from snapshot</span>
          </div>
        )}

        <div className="snapshot-diff-body">
          {mode === 'diff' ? (
            diff.spans.length === 0 ? (
              <div style={{ color: 'var(--ink-muted)', fontStyle: 'italic' }}>
                Snapshot matches the current section text identically.
              </div>
            ) : (
              diff.spans.map((span, idx) =>
                span.type === 'add' ? (
                  <ins key={idx} className="diff-span-add">
                    {span.text}
                  </ins>
                ) : span.type === 'remove' ? (
                  <del key={idx} className="diff-span-del">
                    {span.text}
                  </del>
                ) : (
                  <span key={idx}>{span.text}</span>
                )
              )
            )
          ) : (
            <div style={{ whiteSpace: 'pre-wrap' }}>
              {snapshotText || <span style={{ color: 'var(--ink-muted)' }}>(Empty snapshot)</span>}
            </div>
          )}
        </div>

        {(snapshot.synopsis || snapshot.notes || snapshot.status) && (
          <div className="snapshot-meta-strip">
            {snapshot.status && (
              <span>
                Status: <strong>{snapshot.status}</strong>
              </span>
            )}
            {snapshot.synopsis && (
              <span>
                Synopsis: <em>{snapshot.synopsis}</em>
              </span>
            )}
          </div>
        )}

        <div className="snapshot-modal-foot">
          <button
            type="button"
            className="btn btn-sm"
            style={{ color: 'var(--danger)' }}
            disabled={busy}
            onClick={() => void onDelete()}
          >
            <Trash2 size={13} /> Delete Snapshot
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={() => void onRestore()}
              title="Restores this version (an automatic 'Before restore' snapshot will be created first)"
            >
              <RotateCcw size={13} /> {busy ? 'Restoring…' : 'Restore This Version'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
