/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardList,
  GitCompare,
  History,
  MessageSquarePlus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import {
  CommentLocation,
  DocSnapshot,
  DocSnapshotMeta,
  DocumentData,
  EditorialComment,
  Entity,
  SectionStatus,
  TipTapNode,
} from '../types';
import { broadcastLocalSync } from '../hooks/useProjectSync';
import { SnapshotsModal } from './SnapshotsModal';

type InspectorTab = 'notes' | 'comments' | 'snapshots';

const STATUS_OPTIONS: Array<{ value: SectionStatus; label: string }> = [
  { value: 'outline', label: 'Outline' },
  { value: 'draft', label: 'Draft' },
  { value: 'revised', label: 'Revised' },
  { value: 'final', label: 'Final' },
];

interface InspectorSidebarPanelProps {
  projectId: string;
  activeDocId: string | null;
  activeDocTitle?: string;
  activeDocData: DocumentData | null;
  activeDocWords: number;
  entities: Map<string, Entity>;
  comments: EditorialComment[];
  commentLocations: CommentLocation[];
  onFlushSaves: () => Promise<void>;
  onUpdateDocMeta: (
    docId: string,
    patch: {
      synopsis?: string;
      notes?: string;
      status?: SectionStatus;
      wordTarget?: number | null;
    }
  ) => Promise<void>;
  onFocusComment: (docId: string, commentId: string) => void;
  onSnapshotRestored: (docId: string, restoredDoc: DocumentData) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export function InspectorSidebarPanel({
  projectId,
  activeDocId,
  activeDocTitle,
  activeDocData,
  activeDocWords,
  entities,
  comments,
  commentLocations,
  onFlushSaves,
  onUpdateDocMeta,
  onFocusComment,
  onSnapshotRestored,
  onRefresh,
}: InspectorSidebarPanelProps) {
  const [tab, setTab] = useState<InspectorTab>('notes');

  // --- Notes / Metadata drafts ---
  const [synopsisDraft, setSynopsisDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [targetDraft, setTargetDraft] = useState('');
  const metaTimerRef = useRef<number | null>(null);
  const loadedDocIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!activeDocData) {
      loadedDocIdRef.current = null;
      setSynopsisDraft('');
      setNotesDraft('');
      setTargetDraft('');
      return;
    }
    loadedDocIdRef.current = activeDocData.id;
    setSynopsisDraft(activeDocData.synopsis ?? '');
    setNotesDraft(activeDocData.notes ?? '');
    setTargetDraft(activeDocData.wordTarget ? String(activeDocData.wordTarget) : '');
  }, [
    activeDocData?.id,
    activeDocData?.synopsis,
    activeDocData?.notes,
    activeDocData?.wordTarget,
  ]);

  const scheduleMetaSave = (docId: string, nextSynopsis: string, nextNotes: string) => {
    if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
    metaTimerRef.current = window.setTimeout(() => {
      void onUpdateDocMeta(docId, { synopsis: nextSynopsis, notes: nextNotes });
    }, 350);
  };

  // --- Comments tab state ---
  const [commentScope, setCommentScope] = useState<'section' | 'all'>('all');
  const [commentFilter, setCommentFilter] = useState<'open' | 'all' | 'resolved'>('open');

  const locationMap = useMemo(
    () => new Map(commentLocations.map((l) => [l.commentId, l])),
    [commentLocations]
  );

  const visibleComments = useMemo(() => {
    return comments.filter((c) => {
      if (commentFilter === 'open' && c.resolved) return false;
      if (commentFilter === 'resolved' && !c.resolved) return false;
      if (commentScope === 'section' && activeDocId) {
        const loc = locationMap.get(c.id);
        if (!loc || loc.docId !== activeDocId) return false;
      }
      return true;
    });
  }, [comments, commentFilter, commentScope, activeDocId, locationMap]);

  const openCommentCount = useMemo(
    () => comments.filter((c) => !c.resolved).length,
    [comments]
  );

  // --- Snapshots tab state ---
  const [snapshots, setSnapshots] = useState<DocSnapshotMeta[]>([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [busySnapshot, setBusySnapshot] = useState(false);
  const [inspectingSnapshot, setInspectingSnapshot] = useState<DocSnapshot | null>(null);

  const fetchSnapshots = useCallback(async () => {
    if (!activeDocId) {
      setSnapshots([]);
      return;
    }
    setLoadingSnapshots(true);
    try {
      const res = await api.listSnapshots(projectId, activeDocId);
      setSnapshots(res.snapshots);
    } catch {
      setSnapshots([]);
    } finally {
      setLoadingSnapshots(false);
    }
  }, [projectId, activeDocId]);

  useEffect(() => {
    if (tab === 'snapshots') {
      void fetchSnapshots();
    }
  }, [tab, fetchSnapshots]);

  const handleTakeSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDocId || busySnapshot) return;
    setBusySnapshot(true);
    try {
      await onFlushSaves();
      await api.createSnapshot(projectId, activeDocId, {
        label: snapshotLabel.trim() || undefined,
      });
      setSnapshotLabel('');
      broadcastLocalSync(projectId, 'snapshots');
      await fetchSnapshots();
    } finally {
      setBusySnapshot(false);
    }
  };

  const handleOpenDiff = async (snapId: string) => {
    if (!activeDocId) return;
    const res = await api.getSnapshot(projectId, activeDocId, snapId);
    setInspectingSnapshot(res.snapshot);
  };

  const handleRestoreSnapshot = async (snapId: string) => {
    if (!activeDocId || busySnapshot) return;
    const confirmed = window.confirm(
      'Restore this snapshot? Your current section text will first be saved as an automatic "Before restore" snapshot.'
    );
    if (!confirmed) return;
    setBusySnapshot(true);
    try {
      await onFlushSaves();
      const res = await api.restoreSnapshot(projectId, activeDocId, snapId);
      setInspectingSnapshot(null);
      await onSnapshotRestored(activeDocId, res.doc);
      await fetchSnapshots();
    } finally {
      setBusySnapshot(false);
    }
  };

  const handleDeleteSnapshot = async (snapId: string) => {
    if (!activeDocId || busySnapshot) return;
    setBusySnapshot(true);
    try {
      await api.deleteSnapshot(projectId, activeDocId, snapId);
      if (inspectingSnapshot?.id === snapId) setInspectingSnapshot(null);
      broadcastLocalSync(projectId, 'snapshots');
      await fetchSnapshots();
    } finally {
      setBusySnapshot(false);
    }
  };

  const emptyFallbackDoc: TipTapNode = { type: 'doc', content: [{ type: 'paragraph' }] };

  return (
    <div className="sidebar-panel-inner inspector-panel">
      <div className="inspector-tabs" role="tablist">
        <button
          type="button"
          className={`inspector-tab-btn ${tab === 'notes' ? 'active' : ''}`}
          onClick={() => setTab('notes')}
        >
          <ClipboardList size={12} /> Notes
        </button>
        <button
          type="button"
          className={`inspector-tab-btn ${tab === 'comments' ? 'active' : ''}`}
          onClick={() => setTab('comments')}
        >
          <MessageSquarePlus size={12} /> Comments
          {openCommentCount > 0 && <span className="inspector-badge">{openCommentCount}</span>}
        </button>
        <button
          type="button"
          className={`inspector-tab-btn ${tab === 'snapshots' ? 'active' : ''}`}
          onClick={() => setTab('snapshots')}
        >
          <History size={12} /> Snapshots
        </button>
      </div>

      {tab === 'notes' && (
        <div className="inspector-body">
          {!activeDocData ? (
            <div className="sidebar-empty-hint">
              Select a document section in the manuscript to inspect its synopsis, notes, and draft status.
            </div>
          ) : (
            <>
              <div className="inspector-section-title" title={activeDocTitle}>
                {activeDocTitle || 'Active Section'} · {activeDocWords.toLocaleString()} words
              </div>

              <div>
                <div className="inspector-label">Draft Status</div>
                <div className="inspector-status-pills">
                  {STATUS_OPTIONS.map((opt) => {
                    const isActive = activeDocData.status === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        className={`inspector-status-pill status-${opt.value} ${isActive ? 'active' : ''}`}
                        onClick={() =>
                          void onUpdateDocMeta(activeDocData.id, { status: opt.value })
                        }
                      >
                        <span className={`section-status-dot status-${opt.value}`} />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="inspector-label">Section Word Target</label>
                <input
                  type="number"
                  min="0"
                  step="100"
                  className="input"
                  value={targetDraft}
                  onChange={(e) => setTargetDraft(e.target.value)}
                  onBlur={() => {
                    const n = Math.round(Number(targetDraft));
                    const nextVal = Number.isFinite(n) && n > 0 ? n : null;
                    if (nextVal !== (activeDocData.wordTarget ?? null)) {
                      void onUpdateDocMeta(activeDocData.id, { wordTarget: nextVal });
                    }
                  }}
                  placeholder="Optional target (e.g. 2000)"
                />
              </div>

              <div>
                <label className="inspector-label">Synopsis</label>
                <textarea
                  className="textarea"
                  rows={4}
                  value={synopsisDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSynopsisDraft(val);
                    scheduleMetaSave(activeDocData.id, val, notesDraft);
                  }}
                  onBlur={() => {
                    if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
                    if (synopsisDraft !== (activeDocData.synopsis ?? '')) {
                      void onUpdateDocMeta(activeDocData.id, { synopsis: synopsisDraft });
                    }
                  }}
                  placeholder="1–3 sentence summary of what happens in this section…"
                />
              </div>

              <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                <label className="inspector-label">Document Notes</label>
                <textarea
                  className="textarea"
                  rows={8}
                  style={{ flex: 1, minHeight: 140 }}
                  value={notesDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNotesDraft(val);
                    scheduleMetaSave(activeDocData.id, synopsisDraft, val);
                  }}
                  onBlur={() => {
                    if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
                    if (notesDraft !== (activeDocData.notes ?? '')) {
                      void onUpdateDocMeta(activeDocData.id, { notes: notesDraft });
                    }
                  }}
                  placeholder="Private scratchpad notes, research reminders, structural ideas…"
                />
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'comments' && (
        <div className="inspector-body">
          <div className="inspector-filter-bar">
            <div className="segmented-control">
              <button
                type="button"
                className={`seg-btn ${commentScope === 'section' ? 'active' : ''}`}
                onClick={() => setCommentScope('section')}
              >
                Section
              </button>
              <button
                type="button"
                className={`seg-btn ${commentScope === 'all' ? 'active' : ''}`}
                onClick={() => setCommentScope('all')}
              >
                All ({comments.length})
              </button>
            </div>
            <select
              className="select"
              style={{ width: 'auto', padding: '3px 6px', fontSize: 11.5 }}
              value={commentFilter}
              onChange={(e) => setCommentFilter(e.target.value as 'open' | 'all' | 'resolved')}
            >
              <option value="open">Open</option>
              <option value="all">All</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>

          {visibleComments.length === 0 ? (
            <div className="sidebar-empty-hint">
              No matching comments yet. Highlight prose in the editor and click <strong>Comment</strong> (or type <code>/comment</code>).
            </div>
          ) : (
            <div className="inspector-card-list">
              {visibleComments.map((c) => {
                const loc = locationMap.get(c.id);
                return (
                  <div
                    key={c.id}
                    className={`inspector-comment-card color-${c.color} ${c.resolved ? 'is-resolved' : ''}`}
                    onClick={() => {
                      if (loc) onFocusComment(loc.docId, c.id);
                    }}
                  >
                    <div className="inspector-comment-head">
                      <span className="inspector-comment-doc">
                        {loc?.docTitle || 'Unplaced'}
                      </span>
                      <div
                        style={{ display: 'inline-flex', gap: 4 }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="inline-block-icon-btn"
                          title={c.resolved ? 'Reopen comment' : 'Resolve comment'}
                          onClick={async () => {
                            await api.updateComment(projectId, c.id, { resolved: !c.resolved });
                            broadcastLocalSync(projectId, 'comments');
                            await onRefresh();
                          }}
                        >
                          {c.resolved ? <RotateCcw size={12} /> : <CheckCircle2 size={12} />}
                        </button>
                        <button
                          type="button"
                          className="inline-block-icon-btn block-ref-remove-btn"
                          title="Delete comment only (keeps marked text)"
                          onClick={async () => {
                            await api.deleteComment(projectId, c.id);
                            broadcastLocalSync(projectId, 'comments');
                            await onRefresh();
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                    {c.anchorText && (
                      <div className="inspector-comment-anchor">“{c.anchorText}”</div>
                    )}
                    <div className="inspector-comment-body">
                      {c.body.trim() || <span style={{ color: 'var(--ink-muted)' }}>(Empty note)</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'snapshots' && (
        <div className="inspector-body">
          {!activeDocId ? (
            <div className="sidebar-empty-hint">
              Select a document section to view or capture version snapshots.
            </div>
          ) : (
            <>
              <form className="inspector-snap-form" onSubmit={(e) => void handleTakeSnapshot(e)}>
                <input
                  className="input"
                  value={snapshotLabel}
                  onChange={(e) => setSnapshotLabel(e.target.value)}
                  placeholder="Optional label (e.g. Before cut)…"
                />
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={busySnapshot}
                >
                  <Camera size={13} /> Take Snapshot
                </button>
              </form>

              <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                Safety snapshots are captured automatically daily and before Restore, Split, Merge, or Replace All.
              </div>

              {loadingSnapshots ? (
                <div className="sidebar-empty-hint">Loading snapshots…</div>
              ) : snapshots.length === 0 ? (
                <div className="sidebar-empty-hint">
                  No snapshots for this section yet. Click <strong>Take Snapshot</strong> to save your current draft.
                </div>
              ) : (
                <div className="inspector-card-list">
                  {snapshots.map((snap) => (
                    <div key={snap.id} className="inspector-snapshot-card">
                      <div className="inspector-snapshot-top">
                        <strong className="inspector-snapshot-label">{snap.label}</strong>
                        {snap.auto && <span className="badge">Auto</span>}
                      </div>
                      <div className="inspector-snapshot-meta">
                        <span>{new Date(snap.createdAt).toLocaleString()}</span>
                        <span>{snap.wordCount.toLocaleString()} w</span>
                      </div>
                      <div className="inspector-snapshot-actions">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void handleOpenDiff(snap.id)}
                        >
                          <GitCompare size={12} /> Compare Diff
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busySnapshot}
                          onClick={() => void handleRestoreSnapshot(snap.id)}
                        >
                          <RotateCcw size={12} /> Restore
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {inspectingSnapshot && (
        <SnapshotsModal
          snapshot={inspectingSnapshot}
          currentDoc={activeDocData?.doc ?? emptyFallbackDoc}
          entities={entities}
          currentWordCount={activeDocWords}
          busy={busySnapshot}
          onRestore={() => handleRestoreSnapshot(inspectingSnapshot.id)}
          onDelete={() => handleDeleteSnapshot(inspectingSnapshot.id)}
          onClose={() => setInspectingSnapshot(null)}
        />
      )}
    </div>
  );
}
