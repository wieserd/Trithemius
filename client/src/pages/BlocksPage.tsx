/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Folder,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, openDedicatedWindow, triggerBlobDownload } from '../api';
import { ContentBlock, TipTapNode } from '../types';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { useI18n } from '../i18n';
import { ProjectTopBar } from '../components/ProjectTopBar';
import { Editor } from '../components/Editor';
import { RichDocBody } from '../components/RichBlockContent';

export function BlocksPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams] = useSearchParams();
  const initialBlockId = searchParams.get('blockId');
  const { t } = useI18n();
  const { project, entities, blocks, blockUsage, loading, error, refreshAll } = useProjectSync(projectId);

  const [newTitle, setNewTitle] = useState('');
  const [newFolder, setNewFolder] = useState('');
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'used' | 'unused'>('all');
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
  const [hoveredPreview, setHoveredPreview] = useState<{
    block: ContentBlock;
    top: number;
    left: number;
  } | null>(null);

  const [selected, setSelected] = useState<ContentBlock | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [folderDraft, setFolderDraft] = useState('');
  const [docDraft, setDocDraft] = useState<TipTapNode | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const [ioBusy, setIoBusy] = useState(false);
  const [pageNotice, setPageNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const importMenuRef = useRef<HTMLDivElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const pendingImportModeRef = useRef<'append' | 'replace'>('append');

  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const blockMap = useMemo(() => new Map(blocks.map((b) => [b.id, b])), [blocks]);

  useEffect(() => {
    if (blocks.length === 0) return;
    if (initialBlockId && !selected) {
      const match = blocks.find((b) => b.id === initialBlockId);
      if (match) {
        setSelected(match);
        setTitleDraft(match.title);
        setFolderDraft(match.folder ?? '');
        setDocDraft(match.doc);
      }
    }
  }, [blocks, initialBlockId, selected]);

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
      const f = b.folder?.trim() || 'General';
      if (!map.has(f)) map.set(f, []);
      map.get(f)!.push(b);
    }

    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === 'General' && b !== 'General') return 1;
      if (b === 'General' && a !== 'General') return -1;
      return a.localeCompare(b);
    });
  }, [blocks, blockUsage, query, filterMode]);

  const handleSave = useCallback(async () => {
    if (!project || !selected || !docDraft) return;
    setPageNotice(null);
    try {
      const { block } = await api.updateBlock(project.id, selected.id, {
        title: titleDraft,
        folder: folderDraft.trim(),
        doc: docDraft,
      });
      setSelected(block);
      setStatusMsg(`Saved "${block.title}" — updated across ${blockUsage[block.id]?.count ?? 0} live call site(s).`);
      broadcastLocalSync(project.id, 'blocks');
      await refreshAll();
    } catch (err) {
      setPageNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save block',
      });
    }
  }, [project, selected, docDraft, titleDraft, folderDraft, blockUsage, refreshAll]);

  const saveRef = useRef(handleSave);
  saveRef.current = handleSave;

  // Cmd+S / Ctrl+S saves active Content Block
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveRef.current();
      }
      if (e.key === 'Escape') {
        setImportMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  useEffect(() => {
    if (!importMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (importMenuRef.current && !importMenuRef.current.contains(e.target as Node)) {
        setImportMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [importMenuOpen]);

  if (loading) return <div style={{ padding: 40, color: 'var(--ink-muted)' }}>Loading blocks…</div>;
  if (error || !project) return <div style={{ padding: 40, color: 'var(--danger)' }}>{error || 'Project not found'}</div>;

  const selectBlock = (blk: ContentBlock) => {
    setSelected(blk);
    setTitleDraft(blk.title);
    setFolderDraft(blk.folder ?? '');
    setDocDraft(blk.doc);
    setStatusMsg(null);
  };

  const handleExportJson = async (blockId?: string) => {
    setIoBusy(true);
    setPageNotice(null);
    try {
      const { blob, fileName, bundledDependencyCount } = await api.exportBlocksJsonBlob(
        project.id,
        blockId ? { blockId } : undefined
      );
      triggerBlobDownload(blob, fileName);
      setPageNotice({
        kind: 'ok',
        text:
          blockId && bundledDependencyCount > 0
            ? `Exported block (+ ${bundledDependencyCount} nested child block(s)) to ${fileName}.`
            : `Exported ${blockId ? 'block' : `${blocks.length} block(s)`} to ${fileName}.`,
      });
    } catch (err) {
      setPageNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to export blocks JSON',
      });
    } finally {
      setIoBusy(false);
    }
  };

  const triggerImportPicker = (mode: 'append' | 'replace') => {
    setImportMenuOpen(false);
    pendingImportModeRef.current = mode;
    importInputRef.current?.click();
  };

  const handleImportFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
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
    setPageNotice(null);
    try {
      const res = await api.importBlocksJson(project.id, file, mode);
      if (selected) {
        const refreshedSelected = res.blocks.find((b) => b.id === selected.id) ?? null;
        if (refreshedSelected) {
          selectBlock(refreshedSelected);
        } else if (mode === 'replace') {
          setSelected(res.blocks[0] ?? null);
          if (res.blocks[0]) {
            setTitleDraft(res.blocks[0].title);
            setFolderDraft(res.blocks[0].folder ?? '');
            setDocDraft(res.blocks[0].doc);
          } else {
            setTitleDraft('');
            setFolderDraft('');
            setDocDraft(null);
          }
        }
      } else if (res.blocks.length > 0) {
        selectBlock(res.blocks[0]);
      }

      broadcastLocalSync(project.id, 'blocks');
      await refreshAll();

      const remappedCount = Object.keys(res.remappedIds).length;
      if (mode === 'replace') {
        setPageNotice({
          kind: 'ok',
          text: `Replaced ${res.replacedCount} block(s) with ${res.importedCount} imported block(s).`,
        });
      } else {
        const remapNote =
          remappedCount > 0 ? ` (${remappedCount} duplicate ID(s) assigned fresh IDs)` : '';
        setPageNotice({
          kind: 'ok',
          text: `Imported ${res.importedCount} block(s) (appended)${remapNote}.`,
        });
      }
    } catch (err) {
      setPageNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to import blocks JSON',
      });
    } finally {
      setIoBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const { block } = await api.createBlock(project.id, {
      title: newTitle.trim(),
      folder: newFolder.trim() || undefined,
    });
    setNewTitle('');
    setNewFolder('');
    broadcastLocalSync(project.id, 'blocks');
    await refreshAll();
    selectBlock(block);
  };

  const toggleFolder = (name: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const selectedUsage = selected ? blockUsage[selected.id] : undefined;

  return (
    <div className="app-shell">
      <ProjectTopBar
        projectId={project.id}
        active="blocks"
        breadcrumb={
          <>
            <span>{project.title}</span>
            <ChevronRight size={13} />
            <strong>Reusable Content Blocks</strong>
          </>
        }
      />

      <main style={{ padding: 20, maxWidth: 1220, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
            Define reusable text modules outside the binder tree, organize them in folders, and insert them anywhere.
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={blocks.length === 0 || ioBusy}
              onClick={() => void handleExportJson()}
              title={t('blocks.exportJson')}
            >
              <Download size={13} /> {t('blocks.exportJson')}
            </button>

            <div ref={importMenuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={ioBusy}
                onClick={() => setImportMenuOpen((v) => !v)}
                aria-expanded={importMenuOpen}
              >
                <Upload size={13} /> {t('blocks.importJson')} <ChevronDown size={12} />
              </button>

              {importMenuOpen && (
                <div
                  className="card"
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 'calc(100% + 6px)',
                    width: 260,
                    padding: 6,
                    zIndex: 60,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    boxShadow: '0 10px 28px rgba(0, 0, 0, 0.16)',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{
                      width: '100%',
                      justifyContent: 'flex-start',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: 2,
                      padding: '8px 10px',
                      height: 'auto',
                      textAlign: 'left',
                    }}
                    onClick={() => triggerImportPicker('append')}
                  >
                    <strong style={{ fontSize: 12.5 }}>{t('blocks.importAppend')}</strong>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 400, whiteSpace: 'normal' }}>
                      {t('blocks.importAppendDesc')}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{
                      width: '100%',
                      justifyContent: 'flex-start',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: 2,
                      padding: '8px 10px',
                      height: 'auto',
                      textAlign: 'left',
                      color: 'var(--danger)',
                    }}
                    onClick={() => triggerImportPicker('replace')}
                  >
                    <strong style={{ fontSize: 12.5 }}>{t('blocks.importReplace')}</strong>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 400, whiteSpace: 'normal' }}>
                      {t('blocks.importReplaceDesc')}
                    </span>
                  </button>
                </div>
              )}

              <input
                ref={importInputRef}
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={handleImportFileSelected}
              />
            </div>

            <form onSubmit={handleCreate} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                className="input"
                style={{ width: 190 }}
                placeholder="New block title…"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
              <input
                className="input"
                style={{ width: 140 }}
                placeholder="Folder (optional)"
                value={newFolder}
                onChange={(e) => setNewFolder(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={13} /> New Block
              </button>
            </form>
          </div>
        </div>

        {pageNotice && (
          <div
            className="card"
            style={{
              padding: '9px 12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              fontSize: 13,
              color: pageNotice.kind === 'error' ? 'var(--danger)' : 'var(--ok)',
              borderColor: pageNotice.kind === 'error' ? 'var(--danger)' : 'var(--ok)',
            }}
          >
            <span>{pageNotice.text}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: 2 }}
              onClick={() => setPageNotice(null)}
              title="Dismiss"
            >
              <X size={13} />
            </button>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 16, alignItems: 'start' }}>
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: 10, borderBottom: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ position: 'relative' }}>
                <Search
                  size={13}
                  style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-muted)' }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 28, fontSize: 12.5 }}
                  placeholder="Filter blocks or folders…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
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
            </div>

            {groupedFolders.map(([folderName, list]) => {
              const isCollapsed = collapsedFolders.has(folderName);
              return (
                <div key={folderName}>
                  <button
                    type="button"
                    className="blocks-folder-header"
                    style={{ width: '100%', padding: '8px 12px' }}
                    onClick={() => toggleFolder(folderName)}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                      <Folder size={13} />
                      <span>{folderName}</span>
                    </span>
                    <span className="tree-child-count">{list.length}</span>
                  </button>

                  {!isCollapsed &&
                    list.map((b) => {
                      const count = blockUsage[b.id]?.count ?? 0;
                      return (
                        <div
                          key={b.id}
                          className={`miller-item ${selected?.id === b.id ? 'selected' : ''}`}
                          style={{ paddingLeft: 24 }}
                          onMouseEnter={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoveredPreview({
                              block: b,
                              top: Math.min(window.innerHeight - 250, Math.max(60, rect.top)),
                              left: Math.min(window.innerWidth - 360, rect.right + 10),
                            });
                          }}
                          onMouseLeave={() => setHoveredPreview(null)}
                          onClick={() => selectBlock(b)}
                        >
                          <span style={{ color: 'var(--block-accent)', fontWeight: 600 }}>{b.title}</span>
                          <span className={`block-used-pill ${count > 1 ? 'is-reused' : ''}`}>{count}×</span>
                        </div>
                      );
                    })}
                </div>
              );
            })}

            {groupedFolders.length === 0 && (
              <div style={{ padding: 20, color: 'var(--ink-muted)', fontSize: 13 }}>
                No matching reusable blocks.
              </div>
            )}
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {selected && docDraft ? (
              <>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                  <input
                    className="input"
                    style={{ fontWeight: 600, fontSize: 16, flex: 1, minWidth: 200 }}
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    placeholder="Block title"
                  />
                  <input
                    className="input"
                    style={{ width: 170 }}
                    value={folderDraft}
                    onChange={(e) => setFolderDraft(e.target.value)}
                    placeholder="Folder (optional)"
                  />
                  <button
                    type="button"
                    className="btn btn-accent"
                    onClick={() => void handleSave()}
                    title="Save Content Block (⌘S / Ctrl+S)"
                  >
                    <Check size={14} /> Save Block (⌘S)
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={ioBusy}
                    onClick={() => void handleExportJson(selected.id)}
                    title={t('blocks.exportSingleJson')}
                  >
                    <Download size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={async () => {
                      const count = blockUsage[selected.id]?.count ?? 0;
                      const note =
                        count > 0
                          ? ` This will permanently delete the block and remove all ${count} instance(s) from the manuscript.`
                          : '';
                      if (!confirm(`Are you sure you want to delete block "${selected.title}"?${note}`)) {
                        return;
                      }
                      const res = await api.deleteBlock(project.id, selected.id);
                      setSelected(null);
                      broadcastLocalSync(project.id, 'blocks');
                      if ((res.updatedDocIds?.length ?? 0) > 0) {
                        broadcastLocalSync(project.id, 'doc');
                        broadcastLocalSync(project.id, 'project');
                      }
                      await refreshAll();
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                {statusMsg && <div style={{ color: 'var(--ok)', fontSize: 13 }}>{statusMsg}</div>}

                <Editor
                  projectId={project.id}
                  docId={`block-${selected.id}-${selected.updatedAt}`}
                  initialContent={docDraft}
                  entities={entities}
                  blocks={blocks}
                  blockUsage={blockUsage}
                  allowBlockInsertion={true}
                  onBlockUpdated={refreshAll}
                  placeholder="Write reusable content here (type / for commands, @ for entities)…"
                  onChange={(json) => setDocDraft(json)}
                />

                {selectedUsage &&
                  ((selectedUsage.locations?.length ?? 0) > 0 ||
                    (selectedUsage.parentBlocks?.length ?? 0) > 0 ||
                    (selectedUsage.indirectLocations?.length ?? 0) > 0) && (
                    <div
                      style={{
                        borderTop: '1px solid var(--border)',
                        paddingTop: 12,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      {selectedUsage.locations.length > 0 && (
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 8 }}>
                            Called {selectedUsage.count}× total · directly in {selectedUsage.locations.length} document(s)
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {selectedUsage.locations.map((loc) => (
                              <button
                                key={loc.docId}
                                type="button"
                                className="btn btn-sm"
                                onClick={() =>
                                  openDedicatedWindow(
                                    `/project/${project.id}/write/${loc.docId}`,
                                    `trithemius-write-${project.id}`
                                  )
                                }
                              >
                                <ExternalLink size={12} /> {loc.path}
                                {loc.count > 1 ? ` (${loc.count}×)` : ''}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {(selectedUsage.parentBlocks?.length ?? 0) > 0 && (
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 8 }}>
                            Nested inside blocks:
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {selectedUsage.parentBlocks!.map((pb) => {
                              const parentBlk = blocks.find((b) => b.id === pb.blockId);
                              return (
                                <button
                                  key={pb.blockId}
                                  type="button"
                                  className="btn btn-sm"
                                  disabled={!parentBlk}
                                  onClick={() => {
                                    if (parentBlk) selectBlock(parentBlk);
                                  }}
                                >
                                  {pb.title}
                                  {pb.count > 1 ? ` (${pb.count}×)` : ''}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {(selectedUsage.indirectLocations?.length ?? 0) > 0 && (
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 8 }}>
                            Also appears indirectly in manuscript:
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {selectedUsage.indirectLocations!.map((iloc) => (
                              <button
                                key={`${iloc.docId}-${iloc.viaBlockId}-${iloc.viaBlockTitle}`}
                                type="button"
                                className="btn btn-sm"
                                onClick={() =>
                                  openDedicatedWindow(
                                    `/project/${project.id}/write/${iloc.docId}`,
                                    `trithemius-write-${project.id}`
                                  )
                                }
                              >
                                <ExternalLink size={12} /> {iloc.path} · via {iloc.viaBlockTitle}
                                {iloc.count > 1 ? ` (${iloc.count}×)` : ''}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
              </>
            ) : (
              <div style={{ color: 'var(--ink-muted)', fontSize: 14 }}>
                Select a reusable Content Block on the left to edit its content and see where it is called.
              </div>
            )}
          </div>
        </div>
      </main>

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
