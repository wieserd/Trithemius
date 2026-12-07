/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { ChevronDown, ChevronRight, Folder, FolderOpen } from 'lucide-react';
import { Entity, UsageStat } from '../../types';
import { entityPortraitUrl } from '../../utils/entityHelpers';

interface EntityDirectorySidebarProps {
  projectId: string;
  groupedFolders: Array<[string, Entity[]]>;
  collapsedFolders: Set<string>;
  selectedId?: string;
  entityUsage: Record<string, UsageStat>;
  onToggleFolder: (name: string) => void;
  onSelectEntity: (entity: Entity) => void;
}

export function EntityDirectorySidebar({
  projectId,
  groupedFolders,
  collapsedFolders,
  selectedId,
  entityUsage,
  onToggleFolder,
  onSelectEntity,
}: EntityDirectorySidebarProps) {
  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden', maxHeight: '78vh', overflowY: 'auto' }}>
      {groupedFolders.map(([folderName, list]) => {
        const isCollapsed = collapsedFolders.has(folderName);
        return (
          <div key={folderName}>
            <button
              type="button"
              className="blocks-folder-header"
              style={{ width: '100%', padding: '8px 12px' }}
              onClick={() => onToggleFolder(folderName)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                {isCollapsed ? <Folder size={13} /> : <FolderOpen size={13} />}
                <span>{folderName}</span>
              </span>
              <span className="tree-child-count">{list.length}</span>
            </button>

            {!isCollapsed &&
              list.map((e) => {
                const u = entityUsage[e.id]?.count ?? 0;
                const pSrc = entityPortraitUrl(projectId, e.portraitFile);
                return (
                  <div
                    key={e.id}
                    className={`miller-item ${selectedId === e.id ? 'selected' : ''}`}
                    style={{ paddingLeft: 20 }}
                    onClick={() => onSelectEntity(e)}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      {pSrc ? (
                        <img src={pSrc} alt={e.name} className="entity-avatar is-xs" />
                      ) : (
                        <span
                          className="entity-avatar-monogram is-xs"
                          style={{ backgroundColor: e.color || '#2F5D8A' }}
                        >
                          {e.name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <strong
                        style={{
                          color: e.color,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {e.name}
                      </strong>
                      <span className="badge">{e.kind}</span>
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--ink-muted)', flexShrink: 0 }}>{u}×</span>
                  </div>
                );
              })}
          </div>
        );
      })}
      {groupedFolders.length === 0 && (
        <div style={{ padding: 20, color: 'var(--ink-muted)', fontSize: 13 }}>
          No entities match. Create characters, places, concepts, or glossary terms above.
        </div>
      )}
    </div>
  );
}
