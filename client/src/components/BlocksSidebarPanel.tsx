/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Blocks,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Folder,
  GripVertical,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { api, openDedicatedWindow, triggerBlobDownload } from '../api';
import { ContentBlock, Entity, UsageStat } from '../types';
import { broadcastLocalSync } from '../hooks/useProjectSync';
import { useI18n } from '../i18n';
import { RichDocBody } from './RichBlockContent';

interface BlocksSidebarPanelProps {
  projectId: string;
  blocks: ContentBlock[];
  entities: Entity[];
  blockUsage: Record<string, UsageStat>;
  activeDocId: string | null;
  dockSide?: 'left' | 'right';
  onInsertBlock: (blockId: string) => void;
  onNavigateToDoc: (docId: string) => void;
  onRefresh: () => Promise<void> | void;
}

export function BlocksSidebarPanel({
  projectId,
  blocks,
  entities,
  blockUsage,
  activeDocId,
  dockSide = 'left',
  onInsertBlock,
  onNavigateToDoc,
  onRefresh,
}: BlocksSidebarPanelProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'used' | 'unused'>('all');
  const [showNew, setShowNew] = useState(false);
  const [showImportModes, setShowImportModes] = useState(false);
  const [ioBusy, setIoBusy] = useState(false);
  const [ioStatus, setIoStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newFolder, setNewFolder] = useState('');
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
  const [expandedUsageId, setExpandedUsageId] = useState<string | null>(null);
  const [hoveredPreview, setHoveredPreview] = useState<{
    block: ContentBlock;
    top: number;
    left: number;
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const pendingImportModeRef = useRef<'append' | 'replace'>('append');

  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const blockMap = useMemo(() => new Map(blocks.map((b) => [b.id, b])), [blocks]);

  const groupedFolders = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<string, ContentBlock[]>();

    for (const b of blocks) {
      const count = blockUsage[b.id]?.count ?? 0;
      if (filterMode === 'used' && count === 0) continue;
      if (filterMode === 'unused' && count > 0) continue;
      if (q && !b.title.toLowerCase().includes(q) && !(b.folder ?? '').toLowerCase().includes(q)) {
        continue;
      }
      const folderName = b.folder?.trim() || 'General';
      if (!map.has(folderName)) map.set(folderName, []);
      map.get(folderName)!.push(b);
    }

    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === 'General' && b !== 'General') return 1;
      if (b === 'General' && a !== 'General') return -1;
      return a.localeCompare(b);
    });
  }, [blocks, blockUsage, query, filterMode]);

  const toggleFolder = (folder: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folder)) next.delete(folder);
      else next.add(folder);
      return next;
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const { block } = await api.createBlock(projectId, {
      title: newTitle.trim(),
      folder: newFolder.trim() || undefined,
    });
    setNewTitle('');
    setNewFolder('');
    setShowNew(false);
    broadcastLocalSync(projectId, 'blocks');
    await onRefresh();
    openDedicatedWindow(
      `/project/${projectId}/blocks?blockId=${encodeURIComponent(block.id)}`,
      `trithemius-blocks-${projectId}`,
      1040,
      740
    );
  };

  const handleExportAll = async () => {
    setIoBusy(true);
    setIoStatus(null);
    try {
      const { blob, fileName } = await api.exportBlocksJsonBlob(projectId);
      triggerBlobDownload(blob, fileName);
      setIoStatus({ kind: 'ok', text: `Exported ${blocks.length} block(s).` });
    } catch (err) {
      setIoStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Export failed' });
    } finally {
      setIoBusy(false);
    }
  };

  const triggerImport = (mode: 'append' | 'replace') => {
    pendingImportModeRef.current = mode;
    setShowImportModes(false);
    importInputRef.current?.click();
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const mode = pendingImportModeRef.current;
    if (mode === 'replace' && blocks.length > 0) {
      const confirmed = confirm(
        `Replace all ${blocks.length} existing block(s) with "${file.name}"? Existing blocks not in the file will be removed.`
      );
      if (!confirmed) return;
    }
    setIoBusy(true);
    setIoStatus(null);
    try {
      const res = await api.importBlocksJson(projectId, file, mode);
      broadcastLocalSync(projectId, 'blocks');
      await onRefresh();
      setIoStatus({
        kind: 'ok',
        text:
          mode === 'replace'
            ? `Replaced with ${res.importedCount} block(s).`
            : `Appended ${res.importedCount} block(s).`,
      });
    } catch (err) {
      setIoStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Import failed' });
    } finally {
      setIoBusy(false);
    }
  };

  return (
    <div className="blocks-sidebar-panel">
      <div className="blocks-sidebar-controls">
        <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={12}
              style={{
                position: 'absolute',
                left: 8,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--ink-muted)',
              }}
            />
            <input
              className="input"
              style={{ paddingLeft: 26, paddingTop: 5, paddingBottom: 5, fontSize: 12 }}
              placeholder="Filter blocks or folders…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn-sm"
            disabled={blocks.length === 0 || ioBusy}
            onClick={() => void handleExportAll()}
            title={t('blocks.exportJson')}
          >
            <Download size={12} />
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={ioBusy}
            onClick={() => setShowImportModes((v) => !v)}
            title={t('blocks.importJson')}
          >
            <Upload size={12} />
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setShowNew((v) => !v)}
            title="Define new Content Block"
          >
            <Plus size={12} />
          </button>
        </div>

        <input
          ref={importInputRef}
          type="file"
          accept=".json,application/json"
          style={{ display: 'none' }}
          onChange={handleImportFile}
        />

        {showImportModes && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flex: 1, justifyContent: 'center', fontSize: 11.5 }}
              disabled={ioBusy}
              onClick={() => triggerImport('append')}
              title={t('blocks.importAppendDesc')}
            >
              {t('blocks.importAppend')}
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              style={{ flex: 1, justifyContent: 'center', fontSize: 11.5 }}
              disabled={ioBusy}
              onClick={() => triggerImport('replace')}
              title={t('blocks.importReplaceDesc')}
            >
              {t('blocks.importReplace')}
            </button>
          </div>
        )}

        {ioStatus && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 6,
              fontSize: 11.5,
              color: ioStatus.kind === 'error' ? 'var(--danger)' : 'var(--ok)',
            }}
          >
            <span>{ioStatus.text}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '0 4px', fontSize: 11 }}
              onClick={() => setIoStatus(null)}
            >
              ×
            </button>
          </div>
        )}

        <div className="segmented-control" style={{ width: '100%' }}>
          <button
            type="button"
            style={{ flex: 1, justifyContent: 'center' }}
            className={`seg-btn ${filterMode === 'all' ? 'active' : ''}`}
            onClick={() => setFilterMode('all')}
          >
            All ({blocks.length})
          </button>
          <button
            type="button"
            style={{ flex: 1, justifyContent: 'center' }}
            className={`seg-btn ${filterMode === 'used' ? 'active' : ''}`}
            onClick={() => setFilterMode('used')}
          >
            Used
          </button>
          <button
            type="button"
            style={{ flex: 1, justifyContent: 'center' }}
            className={`seg-btn ${filterMode === 'unused' ? 'active' : ''}`}
            onClick={() => setFilterMode('unused')}
          >
            Unused
          </button>
        </div>

        {showNew && (
          <form onSubmit={handleCreate} className="blocks-new-form">
            <input
              autoFocus
              className="input"
              style={{ fontSize: 12, padding: '5px 8px' }}
              placeholder="Block title…"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                className="input"
                style={{ fontSize: 12, padding: '5px 8px', flex: 1 }}
                placeholder="Folder (optional)"
                value={newFolder}
                onChange={(e) => setNewFolder(e.target.value)}
              />
              <button type="submit" className="btn btn-accent btn-sm">
                Create
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="sidebar-tree">
        {groupedFolders.length === 0 ? (
          <div style={{ padding: 14, fontSize: 12.5, color: 'var(--ink-muted)' }}>
            No Content Blocks yet. Define reusable paragraphs once here and drag them into any chapter.
          </div>
        ) : (
          groupedFolders.map(([folderName, list]) => {
            const isCollapsed = collapsedFolders.has(folderName);
            return (
              <div key={folderName} className="blocks-folder-group">
                <button
                  type="button"
                  className="blocks-folder-header"
                  onClick={() => toggleFolder(folderName)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                    <Folder size={12} />
                    <span>{folderName}</span>
                  </span>
                  <span className="tree-child-count">{list.length}</span>
                </button>

                {!isCollapsed &&
                  list.map((blk) => {
                    const usage = blockUsage[blk.id];
                    const count = usage?.count ?? 0;
                    const inThisDoc = Boolean(activeDocId && usage?.docIds.includes(activeDocId));
                    const locs = usage?.locations ?? [];
                    const parentBlocks = usage?.parentBlocks ?? [];
                    const indirectLocs = usage?.indirectLocations ?? [];
                    const usageExpanded = expandedUsageId === blk.id;

                    return (
                      <div
                        key={blk.id}
                        className="blocks-sidebar-item"
                        draggable
                        onDragStart={(e) => {
                          setHoveredPreview(null);
                          e.dataTransfer.setData('application/x-trithemius-block', blk.id);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onMouseEnter={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const left =
                            dockSide === 'right'
                              ? Math.max(12, rect.left - 350)
                              : Math.min(window.innerWidth - 350, rect.right + 10);
                          setHoveredPreview({
                            block: blk,
                            top: Math.min(window.innerHeight - 250, Math.max(60, rect.top)),
                            left,
                          });
                        }}
                        onMouseLeave={() => setHoveredPreview(null)}
                      >
                        <div className="blocks-sidebar-row">
                          <span className="blocks-sidebar-title" title={`${blk.title} — drag into editor to insert`}>
                            <GripVertical size={11} style={{ opacity: 0.45, flexShrink: 0 }} />
                            <Blocks size={12} style={{ color: 'var(--block-accent)', flexShrink: 0 }} />
                            <span>{blk.title}</span>
                          </span>

                          <div className="blocks-sidebar-badges">
                            {inThisDoc && (
                              <span className="block-used-pill is-reused" title="Already inserted in active section">
                                Here
                              </span>
                            )}
                            {count > 0 ? (
                              <button
                                type="button"
                                className={`block-used-pill ${count > 1 ? 'is-reused' : ''}`}
                                onClick={() => setExpandedUsageId(usageExpanded ? null : blk.id)}
                                title="Show where this block is used"
                              >
                                {count}×
                              </button>
                            ) : (
                              <span className="badge" style={{ fontSize: 10 }}>
                                0×
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="blocks-sidebar-actions">
                          {activeDocId && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ padding: '2px 7px', fontSize: 11 }}
                              onClick={() => onInsertBlock(blk.id)}
                              title="Insert this reusable block into the active document"
                            >
                              + Insert
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '2px 7px', fontSize: 11 }}
                            onClick={() =>
                              openDedicatedWindow(
                                `/project/${projectId}/blocks?blockId=${encodeURIComponent(blk.id)}`,
                                `trithemius-blocks-${projectId}`,
                                1040,
                                740
                              )
                            }
                            title="Edit source block"
                          >
                            <ExternalLink size={11} /> Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm block-ref-remove-btn"
                            style={{ padding: '2px 6px', fontSize: 11 }}
                            onClick={async () => {
                              const note =
                                count > 0
                                  ? ` This will permanently delete the block and remove all ${count} instance(s) from the manuscript.`
                                  : '';
                              if (!confirm(`Delete block "${blk.title}"?${note}`)) {
                                return;
                              }
                              const res = await api.deleteBlock(projectId, blk.id);
                              broadcastLocalSync(projectId, 'blocks');
                              if ((res.updatedDocIds?.length ?? 0) > 0) {
                                broadcastLocalSync(projectId, 'doc');
                                broadcastLocalSync(projectId, 'project');
                              }
                              await onRefresh();
                            }}
                            title="Delete block permanently from library and manuscript"
                            aria-label={`Delete block ${blk.title}`}
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>

                        {usageExpanded &&
                          (locs.length > 0 || parentBlocks.length > 0 || indirectLocs.length > 0) && (
                            <div className="blocks-sidebar-locs">
                              {locs.map((loc) => (
                                <button
                                  key={loc.docId}
                                  type="button"
                                  className="block-usage-loc-btn"
                                  onClick={() => onNavigateToDoc(loc.docId)}
                                >
                                  <span className="block-usage-loc-path">{loc.path}</span>
                                  <span className="badge">{loc.count}×</span>
                                </button>
                              ))}
                              {parentBlocks.map((pb) => (
                                <button
                                  key={`parent-${pb.blockId}`}
                                  type="button"
                                  className="block-usage-loc-btn"
                                  onClick={() =>
                                    openDedicatedWindow(
                                      `/project/${projectId}/blocks?blockId=${encodeURIComponent(pb.blockId)}`,
                                      `trithemius-blocks-${projectId}`,
                                      1040,
                                      740
                                    )
                                  }
                                >
                                  <span className="block-usage-loc-path">Nested in: {pb.title}</span>
                                  <span className="badge">{pb.count}×</span>
                                </button>
                              ))}
                              {indirectLocs.map((iloc) => (
                                <button
                                  key={`indirect-${iloc.docId}-${iloc.viaBlockId}-${iloc.viaBlockTitle}`}
                                  type="button"
                                  className="block-usage-loc-btn"
                                  onClick={() => onNavigateToDoc(iloc.docId)}
                                >
                                  <span className="block-usage-loc-path">
                                    {iloc.path} · via {iloc.viaBlockTitle}
                                  </span>
                                  <span className="badge">{iloc.count}×</span>
                                </button>
                              ))}
                            </div>
                          )}
                      </div>
                    );
                  })}
              </div>
            );
          })
        )}
      </div>

      {hoveredPreview && (
        <div
          className="block-sidebar-hover-preview"
          style={{ top: hoveredPreview.top, left: hoveredPreview.left }}
        >
          <div className="block-hover-preview-title">
            <span>{hoveredPreview.block.title}</span>
            {hoveredPreview.block.folder && <span className="badge">{hoveredPreview.block.folder}</span>}
          </div>
          <div className="block-hover-preview-body">
            <RichDocBody
              doc={hoveredPreview.block.doc}
              entities={entityMap}
              blocks={blockMap}
              visited={new Set([hoveredPreview.block.id])}
            />
          </div>
        </div>
      )}
    </div>
  );
}
