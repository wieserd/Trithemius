/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useState } from 'react';
import { CheckCircle2, FileCode2, FolderOpen, Trash2, X } from 'lucide-react';
import { api } from '../api';
import { ImportReport } from '../types';
import { broadcastLocalSync } from '../hooks/useProjectSync';

interface ImportToastProps {
  report: ImportReport;
  projectId?: string;
  onUpdated?: () => void | Promise<void>;
  onOpenProject?: (projectId: string) => void;
  onDismiss: () => void;
}

export function ImportToast({
  report,
  projectId,
  onUpdated,
  onOpenProject,
  onDismiss,
}: ImportToastProps) {
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [trashedDone, setTrashedDone] = useState(false);
  const [partMarked, setPartMarked] = useState(false);

  const effectiveProjectId = projectId || report.projectId;
  const createdIds = report.createdNodeIds ?? [];
  const tplList = report.importedTemplates ?? [];

  const handleMarkAsPart = async () => {
    if (!effectiveProjectId || createdIds.length === 0) return;
    setBusy(true);
    try {
      await api.batchUpdateRole(effectiveProjectId, createdIds, 'continuation');
      broadcastLocalSync(effectiveProjectId, 'project');
      await onUpdated?.();
      setPartMarked(true);
      setStatusNote(`Marked ${createdIds.length} item(s) as Text-only (Part).`);
    } finally {
      setBusy(false);
    }
  };

  const handleMoveToTrash = async () => {
    if (!report.importToken || report.sourcePaths.length === 0) return;
    if (!confirm(`Are you sure you want to move ${report.sourcePaths.length} original file(s) on disk to Trash?`)) {
      return;
    }
    setBusy(true);
    try {
      const res = await api.trashImportedOriginals(report.importToken, report.sourcePaths);
      setTrashedDone(true);
      setStatusNote(`Moved ${res.trashed.length} original item(s) safely to Trash.`);
    } finally {
      setBusy(false);
    }
  };

  const partsSummary: string[] = [];
  if (report.importedDocs > 0 || report.importedFolders > 0) {
    partsSummary.push(
      `Imported ${report.importedDocs} doc(s)${report.importedFolders > 0 ? `, ${report.importedFolders} folder(s)` : ''} (${report.wordCount.toLocaleString()} words)`
    );
  }
  if (tplList.length > 0) {
    partsSummary.push(
      `Imported ${tplList.length} template(s): ${tplList.map((t) => t.name).join(', ')}`
    );
  }
  if (partsSummary.length === 0) {
    partsSummary.push('Import completed.');
  }

  return (
    <div className="import-toast" role="status">
      <div className="import-toast-header">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600, color: 'var(--ok)' }}>
          <CheckCircle2 size={15} />
          <span>{partsSummary.join(' · ')}</span>
        </span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDismiss} aria-label="Dismiss notification">
          <X size={13} />
        </button>
      </div>

      {report.warnings.length > 0 && (
        <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
          {report.warnings.slice(0, 3).join(' · ')}
        </div>
      )}

      {statusNote && (
        <div style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>{statusNote}</div>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
        {createdIds.length > 0 && effectiveProjectId && !partMarked && (
          <button type="button" className="btn btn-sm" onClick={handleMarkAsPart} disabled={busy}>
            <FileCode2 size={12} /> Set as Text-only (Part)
          </button>
        )}

        {report.importToken && report.sourcePaths.length > 0 && !trashedDone && (
          <button type="button" className="btn btn-danger btn-sm" onClick={handleMoveToTrash} disabled={busy}>
            <Trash2 size={12} /> Move Originals to Trash ({report.sourcePaths.length})
          </button>
        )}

        {onOpenProject && effectiveProjectId && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenProject(effectiveProjectId)}>
            <FolderOpen size={12} /> Open Project
          </button>
        )}
      </div>
    </div>
  );
}
