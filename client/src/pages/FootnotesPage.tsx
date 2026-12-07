/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Check, ChevronRight, ExternalLink, Search, Trash2 } from 'lucide-react';
import { api, openDedicatedWindow, tipTapToPreviewText } from '../api';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { Footnote, FootnoteNumberingMode, TipTapNode } from '../types';
import { Editor } from '../components/Editor';
import { ProjectTopBar } from '../components/ProjectTopBar';

export function FootnotesPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams] = useSearchParams();
  const {
    project,
    entities,
    blocks,
    footnotes,
    footnoteLocations,
    loading,
    error,
    refreshAll,
  } = useProjectSync(projectId);

  const [selected, setSelected] = useState<Footnote | null>(null);
  const [anchorDraft, setAnchorDraft] = useState('');
  const [docDraft, setDocDraft] = useState<TipTapNode | null>(null);
  const [query, setQuery] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const locMap = useMemo(
    () => new Map(footnoteLocations.map((loc) => [loc.footnoteId, loc])),
    [footnoteLocations]
  );

  const orderedFootnotes = useMemo(() => {
    const orderIdx = new Map(footnoteLocations.map((l, idx) => [l.footnoteId, idx]));
    const q = query.trim().toLowerCase();
    return footnotes
      .filter((fn) => {
        if (!q) return true;
        const body = tipTapToPreviewText(fn.doc, entityMap).toLowerCase();
        const loc = locMap.get(fn.id);
        return (
          fn.anchorText.toLowerCase().includes(q) ||
          body.includes(q) ||
          (loc?.docPath.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        const idxA = orderIdx.get(a.id) ?? Number.MAX_SAFE_INTEGER;
        const idxB = orderIdx.get(b.id) ?? Number.MAX_SAFE_INTEGER;
        if (idxA !== idxB) return idxA - idxB;
        return a.updatedAt.localeCompare(b.updatedAt);
      });
  }, [footnotes, footnoteLocations, query, entityMap, locMap]);

  const selectFootnote = useCallback((fn: Footnote) => {
    setSelected(fn);
    setAnchorDraft(fn.anchorText);
    setDocDraft(fn.doc);
    setStatusMsg(null);
  }, []);

  const reqFootnoteId = searchParams.get('footnoteId');
  useEffect(() => {
    if (reqFootnoteId) {
      const target = footnotes.find((f) => f.id === reqFootnoteId);
      if (target) {
        selectFootnote(target);
        return;
      }
    }
    if (!selected && orderedFootnotes.length > 0) {
      selectFootnote(orderedFootnotes[0]);
    }
  }, [reqFootnoteId, footnotes, selected, orderedFootnotes, selectFootnote]);

  const handleSave = useCallback(async () => {
    if (!project || !selected || !docDraft) return;
    const { footnote } = await api.updateFootnote(project.id, selected.id, {
      anchorText: anchorDraft,
      doc: docDraft,
    });
    setSelected(footnote);
    setStatusMsg('Saved footnote.');
    broadcastLocalSync(project.id, 'footnotes');
    await refreshAll();
  }, [project, selected, anchorDraft, docDraft, refreshAll]);

  const saveRef = useRef(handleSave);
  saveRef.current = handleSave;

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

  if (loading) return <div style={{ padding: 40, color: 'var(--ink-muted)' }}>Loading footnotes…</div>;
  if (error || !project) return <div style={{ padding: 40, color: 'var(--danger)' }}>{error || 'Project not found'}</div>;

  const numberingMode: FootnoteNumberingMode =
    project.settings.footnoteNumbering === 'per-chapter' ? 'per-chapter' : 'continuous';

  const handleModeChange = async (mode: FootnoteNumberingMode) => {
    await api.updateProject(project.id, {
      settings: {
        ...project.settings,
        footnoteNumbering: mode,
      },
    });
    broadcastLocalSync(project.id, 'project');
    await refreshAll();
  };

  const selectedLoc = selected ? locMap.get(selected.id) : undefined;

  return (
    <div className="app-shell">
      <ProjectTopBar
        projectId={project.id}
        active="footnotes"
        breadcrumb={
          <>
            <span>{project.title}</span>
            <ChevronRight size={13} />
            <strong>Footnotes</strong>
          </>
        }
      />

      <main
        style={{
          padding: 20,
          maxWidth: 1220,
          width: '100%',
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
            Spot-anchored footnotes display the full marked manuscript passage as their title. Deleting a footnote keeps the marked text intact.
          </div>
          <div className="segmented-control">
            <button
              type="button"
              className={`seg-btn ${numberingMode === 'continuous' ? 'active' : ''}`}
              onClick={() => void handleModeChange('continuous')}
            >
              Continuous (1, 2, 3…)
            </button>
            <button
              type="button"
              className={`seg-btn ${numberingMode === 'per-chapter' ? 'active' : ''}`}
              onClick={() => void handleModeChange('per-chapter')}
            >
              Restart Per Chapter
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 16, alignItems: 'start' }}>
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: 10, borderBottom: '1px solid var(--border)' }}>
              <div style={{ position: 'relative' }}>
                <Search
                  size={13}
                  style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-muted)' }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 28, fontSize: 12.5 }}
                  placeholder="Filter footnotes…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </div>

            {orderedFootnotes.map((fn) => {
              const loc = locMap.get(fn.id);
              const preview = tipTapToPreviewText(fn.doc, entityMap).trim();
              return (
                <div
                  key={fn.id}
                  className={`miller-item ${selected?.id === fn.id ? 'selected' : ''}`}
                  style={{ alignItems: 'flex-start', gap: 8 }}
                  onClick={() => selectFootnote(fn)}
                >
                  <span className="footnote-num-badge" style={{ marginTop: 2 }}>
                    {loc ? loc.number : '•'}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="footnote-sidebar-anchor">
                      {fn.anchorText || <span style={{ color: 'var(--ink-muted)', fontStyle: 'italic' }}>Cursor footnote</span>}
                    </div>
                    {preview && <div className="footnote-sidebar-preview">{preview}</div>}
                    {loc && (
                      <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>{loc.docPath}</div>
                    )}
                  </div>
                </div>
              );
            })}

            {orderedFootnotes.length === 0 && (
              <div style={{ padding: 20, color: 'var(--ink-muted)', fontSize: 13 }}>
                No footnotes yet.
              </div>
            )}
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {selected && docDraft ? (
              <>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 240 }}>
                    <label className="entity-popover-label">
                      Marked Passage (Full Text Title · Footnote {selectedLoc?.number ?? '•'})
                    </label>
                    <textarea
                      className="input"
                      rows={2}
                      style={{ width: '100%', resize: 'vertical', fontWeight: 500, fontSize: 13.5 }}
                      value={anchorDraft}
                      onChange={(e) => setAnchorDraft(e.target.value)}
                      placeholder="Marked text passage (optional)"
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 18 }}>
                    {selectedLoc && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() =>
                          openDedicatedWindow(
                            `/project/${project.id}/write/${selectedLoc.docId}`,
                            `trithemius-write-${project.id}`
                          )
                        }
                      >
                        <ExternalLink size={12} /> {selectedLoc.docTitle}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-accent btn-sm"
                      onClick={() => void handleSave()}
                      title="Save Footnote (⌘S / Ctrl+S)"
                    >
                      <Check size={13} /> Save (⌘S)
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={async () => {
                        if (
                          !confirm(
                            'Delete this footnote? Only the footnote and superscript marker will be removed; marked text stays untouched.'
                          )
                        ) {
                          return;
                        }
                        const res = await api.deleteFootnote(project.id, selected.id);
                        setSelected(null);
                        broadcastLocalSync(project.id, 'footnotes');
                        if ((res.updatedDocIds?.length ?? 0) > 0) {
                          broadcastLocalSync(project.id, 'doc');
                          broadcastLocalSync(project.id, 'project');
                        }
                        await refreshAll();
                      }}
                      title="Delete footnote only (keeps marked text)"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {statusMsg && <div style={{ color: 'var(--ok)', fontSize: 13 }}>{statusMsg}</div>}

                <Editor
                  projectId={project.id}
                  docId={`footnote-${selected.id}-${selected.updatedAt}`}
                  initialContent={docDraft}
                  entities={entities}
                  blocks={blocks}
                  allowBlockInsertion={false}
                  placeholder="Write footnote content here…"
                  onChange={(json) => setDocDraft(json)}
                />
              </>
            ) : (
              <div style={{ color: 'var(--ink-muted)', fontSize: 14 }}>
                Select a footnote on the left to inspect its full marked text and edit its note.
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
