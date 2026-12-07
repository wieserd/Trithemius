/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { DropImportPayload } from '../../utils/binderTree';

interface PendingDocDrop {
  docId: string;
  docTitle: string;
  files?: File[];
  paths?: string[];
}

interface DropImportOverlayProps {
  pendingDocDrop: PendingDocDrop | null;
  splitOnDrop: boolean;
  setSplitOnDrop: (val: boolean) => void;
  importingDrop: boolean;
  dropError: string | null;
  onClearPendingDrop: () => void;
  onClearDropError: () => void;
  onDropImport: (payload: DropImportPayload) => Promise<void>;
}

export function DropImportOverlay({
  pendingDocDrop,
  splitOnDrop,
  setSplitOnDrop,
  importingDrop,
  dropError,
  onClearPendingDrop,
  onClearDropError,
  onDropImport,
}: DropImportOverlayProps) {
  return (
    <>
      {pendingDocDrop && (
        <div className="drop-choice-bar">
          <div>
            <strong>Drop into “{pendingDocDrop.docTitle}”</strong>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)', marginLeft: 8 }}>
              {pendingDocDrop.paths?.length ?? pendingDocDrop.files?.length ?? 0} item(s)
            </span>
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            <input
              type="checkbox"
              checked={splitOnDrop}
              onChange={(e) => setSplitOnDrop(e.target.checked)}
            />
            Split large docs on headings
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={importingDrop}
              onClick={() => {
                const p = pendingDocDrop;
                onClearPendingDrop();
                void onDropImport({
                  files: p.files,
                  paths: p.paths,
                  afterNodeId: p.docId,
                  splitByHeading: splitOnDrop,
                });
              }}
            >
              Insert as new section(s) below
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={importingDrop}
              onClick={() => {
                const p = pendingDocDrop;
                onClearPendingDrop();
                void onDropImport({
                  files: p.files,
                  paths: p.paths,
                  appendToDocId: p.docId,
                });
              }}
            >
              Append text into “{pendingDocDrop.docTitle}”
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClearPendingDrop}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {dropError && (
        <div
          className="import-toast"
          style={{ borderColor: '#ebc9c9', background: 'var(--danger-soft)', color: 'var(--danger)' }}
        >
          <div className="import-toast-header">
            <span>Drop import failed: {dropError}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClearDropError}>
              ×
            </button>
          </div>
        </div>
      )}
    </>
  );
}
