import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Folder,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { api, openDedicatedWindow } from '../api';
import { ContentBlock, TipTapNode } from '../types';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { ProjectTopBar } from '../components/ProjectTopBar';
import { Editor } from '../components/Editor';
import { RichDocBody } from '../components/RichBlockContent';

export function BlocksPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams] = useSearchParams();
  const initialBlockId = searchParams.get('blockId');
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
    const { block } = await api.updateBlock(project.id, selected.id, {
      title: titleDraft,
      folder: folderDraft.trim(),
      doc: docDraft,
    });
    setSelected(block);
    setStatusMsg(`Saved "${block.title}" — updated across ${blockUsage[block.id]?.count ?? 0} live call site(s).`);
    broadcastLocalSync(project.id, 'blocks');
    await refreshAll();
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
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  if (loading) return <div style={{ padding: 40, color: 'var(--ink-muted)' }}>Loading blocks…</div>;
  if (error || !project) return <div style={{ padding: 40, color: 'var(--danger)' }}>{error || 'Project not found'}</div>;

  const selectBlock = (blk: ContentBlock) => {
    setSelected(blk);
    setTitleDraft(blk.title);
    setFolderDraft(blk.folder ?? '');
    setDocDraft(blk.doc);
    setStatusMsg(null);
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
          <form onSubmit={handleCreate} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ width: 200 }}
              placeholder="New block title…"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <input
              className="input"
              style={{ width: 150 }}
              placeholder="Folder (optional)"
              value={newFolder}
              onChange={(e) => setNewFolder(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm">
              <Plus size={13} /> New Block
            </button>
          </form>
        </div>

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
                    className="btn btn-danger btn-sm"
                    onClick={async () => {
                      const count = blockUsage[selected.id]?.count ?? 0;
                      const note = count > 0 ? ` It is currently referenced ${count}×.` : '';
                      if (!confirm(`Are you sure you want to delete block "${selected.title}"?${note}`)) {
                        return;
                      }
                      await api.deleteBlock(project.id, selected.id);
                      setSelected(null);
                      broadcastLocalSync(project.id, 'blocks');
                      await refreshAll();
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                {statusMsg && <div style={{ color: 'var(--ok)', fontSize: 13 }}>{statusMsg}</div>}

                <Editor
                  projectId={project.id}
                  docId={`block-${selected.id}`}
                  initialContent={docDraft}
                  entities={entities}
                  blocks={blocks}
                  blockUsage={blockUsage}
                  allowBlockInsertion={true}
                  onBlockUpdated={refreshAll}
                  placeholder="Write reusable content here (type / for commands, @ for entities)…"
                  onChange={(json) => setDocDraft(json)}
                />

                {(selectedUsage?.locations?.length ?? 0) > 0 && (
                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 8 }}>
                      Called {selectedUsage!.count}× across {selectedUsage!.locations.length} document(s)
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {selectedUsage!.locations.map((loc) => (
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
