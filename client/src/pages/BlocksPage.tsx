import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ChevronRight, Plus, Trash2, Check, ExternalLink } from 'lucide-react';
import { api, openDedicatedWindow } from '../api';
import { ContentBlock, TipTapNode } from '../types';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { ProjectTopBar } from '../components/ProjectTopBar';
import { Editor } from '../components/Editor';

export function BlocksPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams] = useSearchParams();
  const initialBlockId = searchParams.get('blockId');
  const { project, entities, blocks, blockUsage, loading, error, refreshAll } = useProjectSync(projectId);

  const [newTitle, setNewTitle] = useState('');
  const [selected, setSelected] = useState<ContentBlock | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [docDraft, setDocDraft] = useState<TipTapNode | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (blocks.length === 0) return;
    if (initialBlockId && !selected) {
      const match = blocks.find((b) => b.id === initialBlockId);
      if (match) {
        setSelected(match);
        setTitleDraft(match.title);
        setDocDraft(match.doc);
      }
    }
  }, [blocks, initialBlockId, selected]);

  if (loading) return <div style={{ padding: 40, color: 'var(--ink-muted)' }}>Loading blocks…</div>;
  if (error || !project) return <div style={{ padding: 40, color: 'var(--danger)' }}>{error || 'Project not found'}</div>;

  const selectBlock = (blk: ContentBlock) => {
    setSelected(blk);
    setTitleDraft(blk.title);
    setDocDraft(blk.doc);
    setStatusMsg(null);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const { block } = await api.createBlock(project.id, { title: newTitle });
    setNewTitle('');
    broadcastLocalSync(project.id, 'blocks');
    await refreshAll();
    selectBlock(block);
  };

  const handleSave = async () => {
    if (!selected || !docDraft) return;
    const { block } = await api.updateBlock(project.id, selected.id, {
      title: titleDraft,
      doc: docDraft,
    });
    setSelected(block);
    setStatusMsg(`Saved "${block.title}" — updated across ${blockUsage[block.id]?.count ?? 0} live reference(s).`);
    broadcastLocalSync(project.id, 'blocks');
    await refreshAll();
  };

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

      <main style={{ padding: 20, maxWidth: 1180, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
            Define a paragraph or snippet once, then insert it as a live reference in any chapter.
          </div>
          <form onSubmit={handleCreate} style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              style={{ width: 240 }}
              placeholder="New block title…"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm">
              <Plus size={13} /> New Block
            </button>
          </form>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: 16, alignItems: 'start' }}>
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            {blocks.map((b) => (
              <div
                key={b.id}
                className={`miller-item ${selected?.id === b.id ? 'selected' : ''}`}
                onClick={() => selectBlock(b)}
              >
                <span style={{ color: 'var(--block-accent)', fontWeight: 600 }}>{b.title}</span>
                <span className="badge">{blockUsage[b.id]?.count ?? 0}×</span>
              </div>
            ))}
            {blocks.length === 0 && (
              <div style={{ padding: 20, color: 'var(--ink-muted)', fontSize: 13 }}>
                No reusable blocks defined yet.
              </div>
            )}
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {selected && docDraft ? (
              <>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
                  <input
                    className="input"
                    style={{ fontWeight: 600, fontSize: 16 }}
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                  />
                  <button type="button" className="btn btn-accent" onClick={handleSave}>
                    <Check size={14} /> Save Block
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={async () => {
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
                  allowBlockInsertion={false}
                  placeholder="Write reusable content here (you can also insert @ Entities)…"
                  onChange={(json) => setDocDraft(json)}
                />

                {(blockUsage[selected.id]?.docIds.length ?? 0) > 0 && (
                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 8 }}>
                      Included In Documents
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {blockUsage[selected.id].docIds.map((dId) => (
                        <button
                          key={dId}
                          type="button"
                          className="btn btn-sm"
                          onClick={() => openDedicatedWindow(`/project/${project.id}/write/${dId}`, `trithemius-write-${project.id}`)}
                        >
                          <ExternalLink size={12} /> Open Section
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div style={{ color: 'var(--ink-muted)', fontSize: 14 }}>
                Select a reusable block on the left to edit its content.
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
