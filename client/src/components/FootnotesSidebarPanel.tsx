/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useMemo, useState } from 'react';
import { ExternalLink, MessageSquareQuote, Search, Trash2 } from 'lucide-react';
import { api, openDedicatedWindow, tipTapToPreviewText } from '../api';
import { broadcastLocalSync } from '../hooks/useProjectSync';
import { Entity, Footnote, FootnoteLocation, FootnoteNumberingMode, ProjectMeta } from '../types';

interface FootnotesSidebarPanelProps {
  project: ProjectMeta;
  footnotes: Footnote[];
  footnoteLocations: FootnoteLocation[];
  entities: Entity[];
  activeDocId: string | null;
  onNavigateToDoc: (docId: string) => void;
  onRefresh: () => Promise<void>;
}

export function FootnotesSidebarPanel({
  project,
  footnotes,
  footnoteLocations,
  entities,
  activeDocId,
  onNavigateToDoc,
  onRefresh,
}: FootnotesSidebarPanelProps) {
  const [query, setQuery] = useState('');
  const [savingMode, setSavingMode] = useState(false);
  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const locMap = useMemo(
    () => new Map(footnoteLocations.map((loc) => [loc.footnoteId, loc])),
    [footnoteLocations]
  );

  const numberingMode: FootnoteNumberingMode =
    project.settings.footnoteNumbering === 'per-chapter' ? 'per-chapter' : 'continuous';

  const orderedFootnotes = useMemo(() => {
    const orderIdx = new Map<string, number>(footnoteLocations.map((l, idx) => [l.footnoteId, idx]));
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

  const handleModeChange = async (mode: FootnoteNumberingMode) => {
    if (savingMode || mode === numberingMode) return;
    setSavingMode(true);
    try {
      await api.updateProject(project.id, {
        settings: {
          ...project.settings,
          footnoteNumbering: mode,
        },
      });
      broadcastLocalSync(project.id, 'project');
      await onRefresh();
    } finally {
      setSavingMode(false);
    }
  };

  return (
    <div className="blocks-sidebar-panel footnotes-sidebar-panel">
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
              placeholder="Filter footnotes…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              openDedicatedWindow(
                `/project/${project.id}/footnotes`,
                `trithemius-footnotes-${project.id}`,
                980,
                720
              )
            }
            title="Open dedicated Footnotes window"
          >
            <ExternalLink size={12} />
          </button>
        </div>

        <div
          className="segmented-control"
          style={{ width: '100%' }}
          title="Choose continuous numbering across the book or restart per chapter"
        >
          <button
            type="button"
            style={{ flex: 1, justifyContent: 'center' }}
            className={`seg-btn ${numberingMode === 'continuous' ? 'active' : ''}`}
            disabled={savingMode}
            onClick={() => void handleModeChange('continuous')}
          >
            Continuous (1..N)
          </button>
          <button
            type="button"
            style={{ flex: 1, justifyContent: 'center' }}
            className={`seg-btn ${numberingMode === 'per-chapter' ? 'active' : ''}`}
            disabled={savingMode}
            onClick={() => void handleModeChange('per-chapter')}
          >
            Per Chapter
          </button>
        </div>
      </div>

      <div className="blocks-sidebar-list">
        {orderedFootnotes.length === 0 ? (
          <div style={{ padding: 14, color: 'var(--ink-muted)', fontSize: 12.5 }}>
            No footnotes yet. Highlight text in the editor and click <strong>Footnote</strong> (or type{' '}
            <code>/footnote</code>).
          </div>
        ) : (
          orderedFootnotes.map((fn) => {
            const loc = locMap.get(fn.id);
            const preview = tipTapToPreviewText(fn.doc, entityMap).trim();
            const isHere = Boolean(activeDocId && loc?.docId === activeDocId);
            return (
              <div key={fn.id} className="blocks-sidebar-item footnote-sidebar-item">
                <div className="blocks-sidebar-row" style={{ alignItems: 'flex-start' }}>
                  <span className="footnote-num-badge" style={{ flexShrink: 0, marginTop: 1 }}>
                    {loc ? loc.number : '•'}
                  </span>
                  <div className="footnote-sidebar-anchor">
                    {fn.anchorText || <span style={{ color: 'var(--ink-muted)', fontStyle: 'italic' }}>Cursor footnote</span>}
                  </div>
                </div>

                {preview && <div className="footnote-sidebar-preview">{preview}</div>}

                <div className="blocks-sidebar-actions" style={{ marginTop: 4 }}>
                  {loc && (
                    <button
                      type="button"
                      className={`btn btn-ghost btn-sm ${isHere ? 'is-current' : ''}`}
                      style={{
                        padding: '2px 6px',
                        fontSize: 11,
                        maxWidth: 150,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      onClick={() => onNavigateToDoc(loc.docId)}
                      title={`Jump to ${loc.docPath}`}
                    >
                      <MessageSquareQuote size={11} /> {loc.docTitle}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ padding: '2px 6px', fontSize: 11, marginLeft: 'auto' }}
                    onClick={() =>
                      openDedicatedWindow(
                        `/project/${project.id}/footnotes?footnoteId=${encodeURIComponent(fn.id)}`,
                        `trithemius-footnotes-${project.id}`,
                        980,
                        720
                      )
                    }
                    title="Edit footnote"
                  >
                    <ExternalLink size={11} /> Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm block-ref-remove-btn"
                    style={{ padding: '2px 6px', fontSize: 11 }}
                    onClick={async () => {
                      if (
                        !confirm(
                          'Delete this footnote? Only the footnote and its superscript marker will be removed; the marked manuscript text remains untouched.'
                        )
                      ) {
                        return;
                      }
                      await api.deleteFootnote(project.id, fn.id);
                      broadcastLocalSync(project.id, 'footnotes');
                      await onRefresh();
                    }}
                    title="Delete footnote only (keeps marked manuscript text)"
                    aria-label="Delete footnote"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
