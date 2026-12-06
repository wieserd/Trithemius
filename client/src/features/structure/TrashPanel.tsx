import { RotateCcw } from 'lucide-react';
import { api } from '../../api';
import { broadcastLocalSync } from '../../hooks/useProjectSync';
import { BinderNode } from '../../types';

interface TrashPanelProps {
  projectId: string;
  trash: BinderNode[];
}

export function TrashPanel({ projectId, trash }: TrashPanelProps) {
  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      {trash.length === 0 ? (
        <div style={{ padding: 24, color: 'var(--ink-muted)' }}>Trash is empty.</div>
      ) : (
        trash.map((tItem) => (
          <div key={tItem.id} className="miller-item">
            <span>{tItem.title}</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                await api.restoreNode(projectId, tItem.id);
                broadcastLocalSync(projectId, 'project');
              }}
            >
              <RotateCcw size={13} /> Restore
            </button>
          </div>
        ))
      )}
    </div>
  );
}
