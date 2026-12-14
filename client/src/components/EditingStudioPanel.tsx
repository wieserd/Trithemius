/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  GitPullRequestDraft,
  ListChecks,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { tipTapToPreviewText } from '../api';
import {
  ContentBlock,
  DocumentData,
  EditorialChecklistItem,
  EditorialPassKey,
  Entity,
  ProjectMeta,
} from '../types';
import { FlatItem } from '../features/write/writeHelpers';
import {
  ProseIssueCategory,
  ProseLang,
  ProseLensConfig,
  analyzeProse,
} from '../utils/proseAnalyzer';
import type { EditorEditingController, RevisionEntry } from './RevisionMarkExtension';

interface EditingStudioPanelProps {
  project: ProjectMeta;
  activeDocId: string | null;
  activeDocTitle?: string;
  activeDocData: DocumentData | null;
  flatItems: FlatItem[];
  docsMap: Record<string, DocumentData>;
  entityMap: Map<string, Entity>;
  blockMap: Map<string, ContentBlock>;
  trackChangesEnabled: boolean;
  onToggleTrackChanges: () => void;
  proseLensLang: ProseLang;
  onChangeProseLensLang: (lang: ProseLang) => void;
  proseLens: ProseLensConfig;
  onToggleProseLens: (category: ProseIssueCategory) => void;
  onClearProseLens: () => void;
  editingController: EditorEditingController | null;
  revisionNonce: number;
  onUpdateChecklists: (items: EditorialChecklistItem[]) => Promise<void>;
  onNavigateToDoc: (docId: string) => void;
}

type StudioTab = 'style' | 'revisions' | 'checklists';

const LENS_ITEMS: Array<{ key: ProseIssueCategory; label: string; color: string }> = [
  { key: 'filler', label: 'Fillers', color: '#d97706' },
  { key: 'repetition', label: 'Repetitions', color: '#9333ea' },
  { key: 'passive', label: 'Passive', color: '#0284c7' },
  { key: 'longSentence', label: 'Long Sentences', color: '#dc2626' },
  { key: 'adverb', label: 'Adverbs', color: '#0d9488' },
  { key: 'dialogueTag', label: 'Dialogue Tags', color: '#6366f1' },
];

const PASS_TABS: Array<{ key: EditorialPassKey; label: string }> = [
  { key: 'structure', label: '1. Structure' },
  { key: 'prose', label: '2. Prose' },
  { key: 'continuity', label: '3. Continuity' },
  { key: 'proofread', label: '4. Proofread' },
];

function createDefaultChecklistItems(): EditorialChecklistItem[] {
  return [
    { id: 'def-str-1', pass: 'structure', label: 'Opening hook & scene goal are clear in every chapter', done: false },
    { id: 'def-str-2', pass: 'structure', label: 'Chapter pacing & scene transitions flow cleanly', done: false },
    { id: 'def-str-3', pass: 'structure', label: 'Subplots advance and resolve without loose ends', done: false },
    { id: 'def-prs-1', pass: 'prose', label: 'Trim filler words and redundant qualifiers', done: false },
    { id: 'def-prs-2', pass: 'prose', label: 'Tighten passive constructions and dialogue tags', done: false },
    { id: 'def-prs-3', pass: 'prose', label: 'Check sentence length rhythm across key scenes', done: false },
    { id: 'def-con-1', pass: 'continuity', label: 'Verify character names, traits, and timelines', done: false },
    { id: 'def-con-2', pass: 'continuity', label: 'Confirm POV & tense consistency in every section', done: false },
    { id: 'def-prf-1', pass: 'proofread', label: 'Resolve all open editorial comments & Track Changes', done: false },
    { id: 'def-prf-2', pass: 'proofread', label: 'Verify quotes, footnotes, and chapter headings in preview', done: false },
  ];
}

export function EditingStudioPanel({
  project,
  activeDocId,
  activeDocTitle,
  activeDocData,
  flatItems,
  docsMap,
  entityMap,
  trackChangesEnabled,
  onToggleTrackChanges,
  proseLensLang,
  onChangeProseLensLang,
  proseLens,
  onToggleProseLens,
  onClearProseLens,
  editingController,
  revisionNonce,
  onUpdateChecklists,
  onNavigateToDoc,
}: EditingStudioPanelProps) {
  const [tab, setTab] = useState<StudioTab>('style');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProseIssueCategory>('all');
  const [showChapters, setShowChapters] = useState(false);
  const [localRevTick, setLocalRevTick] = useState(0);
  const [activePass, setActivePass] = useState<EditorialPassKey>('structure');
  const [newTaskText, setNewTaskText] = useState('');
  const [linkNewTaskToDoc, setLinkNewTaskToDoc] = useState(true);

  const docTitleById = useMemo(() => {
    const m = new Map<string, string>();
    for (const it of flatItems) m.set(it.node.id, it.node.title);
    return m;
  }, [flatItems]);

  const activeText = useMemo(() => {
    if (!activeDocData) return '';
    return tipTapToPreviewText(activeDocData.doc, entityMap);
  }, [activeDocData, entityMap]);

  const report = useMemo(() => {
    return analyzeProse(activeText, proseLensLang);
  }, [activeText, proseLensLang]);

  const chapterBreakdown = useMemo(() => {
    if (!showChapters) return [];
    const docItems = flatItems.filter((f) => f.node.type === 'doc');
    return docItems.map((it) => {
      const d = docsMap[it.node.id];
      const txt = d ? tipTapToPreviewText(d.doc, entityMap) : '';
      const r = analyzeProse(txt, proseLensLang);
      return {
        id: it.node.id,
        title: it.node.title,
        words: r.wordCount,
        flesch: r.fleschScore,
        avgSentence: r.avgSentenceLength,
      };
    });
  }, [showChapters, flatItems, docsMap, entityMap, proseLensLang]);

  const revisions: RevisionEntry[] = useMemo(() => {
    void revisionNonce;
    void localRevTick;
    return editingController ? editingController.listRevisions() : [];
  }, [editingController, revisionNonce, localRevTick]);

  const checklistItems: EditorialChecklistItem[] = useMemo(() => {
    return project.settings.editorialChecklists && project.settings.editorialChecklists.length > 0
      ? project.settings.editorialChecklists
      : createDefaultChecklistItems();
  }, [project.settings.editorialChecklists]);

  const passItems = useMemo(
    () => checklistItems.filter((it) => it.pass === activePass),
    [checklistItems, activePass]
  );

  const visibleIssues = useMemo(() => {
    const list =
      categoryFilter === 'all'
        ? report.issues
        : report.issues.filter((iss) => iss.category === categoryFilter);
    return list.slice(0, 80);
  }, [report.issues, categoryFilter]);

  const hasAnyLens =
    proseLens.filler ||
    proseLens.repetition ||
    proseLens.passive ||
    proseLens.longSentence ||
    proseLens.adverb ||
    proseLens.dialogueTag;

  const doneCount = passItems.filter((it) => it.done).length;
  const maxSentenceLen = Math.max(25, ...report.sentenceLengths);

  const handleToggleChecklistItem = async (id: string) => {
    const next = checklistItems.map((it) => (it.id === id ? { ...it, done: !it.done } : it));
    await onUpdateChecklists(next);
  };

  const handleAddChecklistItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newTaskText.trim();
    if (!label) return;
    const item: EditorialChecklistItem = {
      id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pass: activePass,
      label,
      done: false,
      ...(linkNewTaskToDoc && activeDocId ? { docId: activeDocId } : {}),
    };
    setNewTaskText('');
    await onUpdateChecklists([...checklistItems, item]);
  };

  const handleDeleteChecklistItem = async (id: string) => {
    const next = checklistItems.filter((it) => it.id !== id);
    await onUpdateChecklists(next);
  };

  const handleResetPass = async () => {
    const defaultsForPass = createDefaultChecklistItems().filter((it) => it.pass === activePass);
    const others = checklistItems.filter((it) => it.pass !== activePass);
    await onUpdateChecklists([...others, ...defaultsForPass]);
  };

  return (
    <div className="sidebar-panel-wrap editing-studio-wrap">
      <div className="inspector-subtabs">
        <button
          type="button"
          className={`inspector-subtab ${tab === 'style' ? 'active' : ''}`}
          onClick={() => setTab('style')}
        >
          <Sparkles size={12} /> Style
        </button>
        <button
          type="button"
          className={`inspector-subtab ${tab === 'revisions' ? 'active' : ''}`}
          onClick={() => setTab('revisions')}
        >
          <GitPullRequestDraft size={12} /> Track ({revisions.length})
        </button>
        <button
          type="button"
          className={`inspector-subtab ${tab === 'checklists' ? 'active' : ''}`}
          onClick={() => setTab('checklists')}
        >
          <ListChecks size={12} /> Passes
        </button>
      </div>

      {tab === 'style' && (
        <div className="editing-studio-body">
          <div className="editing-studio-head-row">
            <span className="editing-doc-label" title={activeDocTitle || 'Active Section'}>
              {activeDocTitle || 'No section selected'}
            </span>
            <select
              className="select editing-lang-select"
              value={proseLensLang}
              onChange={(e) => onChangeProseLensLang(e.target.value as ProseLang)}
              title="Analysis language (German / English)"
            >
              <option value="auto">Auto ({report.language.toUpperCase()})</option>
              <option value="de">Deutsch (DE)</option>
              <option value="en">English (EN)</option>
            </select>
          </div>

          <div className="editing-readability-card">
            <div className="editing-readability-main">
              <div>
                <div className="editing-score-num">{report.fleschScore}</div>
                <div className="editing-score-sub">Flesch ({report.language.toUpperCase()})</div>
              </div>
              <div className="editing-readability-meta">
                <span className="badge">{report.difficultyLabel}</span>
                <span className="editing-meta-line">
                  {report.secondaryLabel}: <strong>{report.secondaryValue}</strong>
                </span>
                <span className="editing-meta-line">
                  Avg sentence: <strong>{report.avgSentenceLength} w</strong> · Syll/word:{' '}
                  <strong>{report.avgSyllablesPerWord}</strong>
                </span>
              </div>
            </div>

            {report.sentenceLengths.length > 0 && (
              <div className="editing-rhythm-wrap">
                <div className="editing-rhythm-label">Sentence Length Rhythm</div>
                <div className="editing-rhythm-spark">
                  {report.sentenceLengths.map((len, i) => {
                    const pct = Math.max(8, Math.round((len / maxSentenceLen) * 100));
                    const cls = len > 26 ? 'is-long' : len <= 10 ? 'is-short' : '';
                    return (
                      <span
                        key={i}
                        className={`editing-rhythm-bar ${cls}`}
                        style={{ height: `${pct}%` }}
                        title={`Sentence ${i + 1}: ${len} words`}
                      />
                    );
                  })}
                </div>
                <div className="editing-bucket-row">
                  <span>≤10w: {report.sentenceBuckets.short}</span>
                  <span>11–20w: {report.sentenceBuckets.medium}</span>
                  <span>21–26w: {report.sentenceBuckets.long}</span>
                  <span>27+w: {report.sentenceBuckets.veryLong}</span>
                </div>
              </div>
            )}
          </div>

          <div className="editing-section-block">
            <div className="editing-section-header">
              <span>Live Highlight Lenses</span>
              {hasAnyLens && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={onClearProseLens}
                  title="Turn off all live editor highlights"
                >
                  <X size={11} /> Clear
                </button>
              )}
            </div>
            <div className="editing-lens-grid">
              {LENS_ITEMS.map((item) => {
                const active = proseLens[item.key];
                const cnt = report.counts[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`editing-lens-chip ${active ? 'is-active' : ''}`}
                    style={
                      active
                        ? { borderColor: item.color, color: item.color, backgroundColor: `${item.color}14` }
                        : undefined
                    }
                    onClick={() => onToggleProseLens(item.key)}
                    title={`Toggle live highlights for ${item.label}`}
                  >
                    <span className="editing-lens-dot" style={{ background: item.color }} />
                    <span>{item.label}</span>
                    <strong>{cnt}</strong>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="editing-section-block">
            <div className="editing-section-header">
              <span>Findings ({report.issues.length})</span>
              <select
                className="select editing-filter-select"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | ProseIssueCategory)}
              >
                <option value="all">All Categories</option>
                {LENS_ITEMS.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label} ({report.counts[item.key]})
                  </option>
                ))}
              </select>
            </div>
            <div className="editing-findings-list">
              {visibleIssues.length === 0 ? (
                <div className="editing-muted-empty">No findings in this category.</div>
              ) : (
                visibleIssues.map((iss) => {
                  const meta = LENS_ITEMS.find((l) => l.key === iss.category);
                  return (
                    <button
                      key={iss.id}
                      type="button"
                      className="editing-finding-row"
                      onClick={() => editingController?.jumpToSnippet(iss.snippet)}
                      title={iss.message}
                    >
                      <span className="editing-lens-dot" style={{ background: meta?.color ?? 'var(--accent)' }} />
                      <span className="editing-finding-snippet">{iss.snippet}</span>
                      <span className="editing-finding-msg">{iss.message}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="editing-section-block">
            <button
              type="button"
              className="editing-collapse-btn"
              onClick={() => setShowChapters((v) => !v)}
            >
              {showChapters ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <span>Readability by Section</span>
            </button>
            {showChapters && (
              <div className="editing-chapter-list">
                {chapterBreakdown.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    className={`editing-chapter-row ${ch.id === activeDocId ? 'is-active' : ''}`}
                    onClick={() => onNavigateToDoc(ch.id)}
                  >
                    <span className="editing-chapter-title">{ch.title}</span>
                    <span className="editing-chapter-metrics">
                      {ch.words}w · F:{ch.flesch} · ⌀{ch.avgSentence}w
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {report.topWords.length > 0 && (
            <div className="editing-section-block">
              <div className="editing-section-header">
                <span>Top Content Words</span>
              </div>
              <div className="editing-topwords">
                {report.topWords.map((tw) => (
                  <button
                    key={tw.word}
                    type="button"
                    className="editing-word-chip"
                    onClick={() => editingController?.jumpToSnippet(tw.word)}
                    title={`Click to jump to "${tw.word}"`}
                  >
                    {tw.word} <span>{tw.count}×</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'revisions' && (
        <div className="editing-studio-body">
          <div className="editing-track-banner">
            <label className="editing-track-toggle">
              <input
                type="checkbox"
                checked={trackChangesEnabled}
                onChange={onToggleTrackChanges}
              />
              <span>
                <strong>Track Changes</strong> ({trackChangesEnabled ? 'Recording ON' : 'OFF'})
              </span>
            </label>
            <p className="editing-track-hint">
              Deletions stay struck through (never exported to PDF/EPUB); new text highlights until accepted.
            </p>
          </div>

          <div className="editing-section-header">
            <span>Pending Revisions ({revisions.length})</span>
            {revisions.length > 0 && (
              <div style={{ display: 'inline-flex', gap: 4 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    editingController?.acceptAllRevisions();
                    setLocalRevTick((n) => n + 1);
                  }}
                >
                  <Check size={11} /> Accept All
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    editingController?.rejectAllRevisions();
                    setLocalRevTick((n) => n + 1);
                  }}
                >
                  <X size={11} /> Reject All
                </button>
              </div>
            )}
          </div>

          <div className="editing-findings-list">
            {revisions.length === 0 ? (
              <div className="editing-muted-empty">
                No tracked insertions or deletions in {activeDocTitle || 'this section'}.
              </div>
            ) : (
              revisions.map((rev) => (
                <div key={`${rev.id}-${rev.from}`} className="editing-revision-row">
                  <button
                    type="button"
                    className="editing-revision-jump"
                    onClick={() => editingController?.jumpToRange(rev.from, rev.to)}
                  >
                    <span className={`editing-rev-tag ${rev.kind === 'insert' ? 'is-ins' : 'is-del'}`}>
                      {rev.kind === 'insert' ? 'INS' : 'DEL'}
                    </span>
                    <span className="editing-rev-text">{rev.text}</span>
                  </button>
                  <button
                    type="button"
                    className="sidebar-action-btn"
                    title="Accept change"
                    onClick={() => {
                      editingController?.acceptRevision(rev);
                      setLocalRevTick((n) => n + 1);
                    }}
                  >
                    <Check size={12} />
                  </button>
                  <button
                    type="button"
                    className="sidebar-action-btn"
                    title="Reject change"
                    onClick={() => {
                      editingController?.rejectRevision(rev);
                      setLocalRevTick((n) => n + 1);
                    }}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'checklists' && (
        <div className="editing-studio-body">
          <div className="editing-pass-tabs">
            {PASS_TABS.map((p) => (
              <button
                key={p.key}
                type="button"
                className={`editing-pass-pill ${activePass === p.key ? 'active' : ''}`}
                onClick={() => setActivePass(p.key)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="editing-section-header">
            <span>
              <CheckSquare size={12} /> {doneCount}/{passItems.length} completed
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void handleResetPass()}
              title="Restore default checklist tasks for this pass"
            >
              <RotateCcw size={11} /> Reset Pass
            </button>
          </div>

          <div className="editing-checklist-items">
            {passItems.map((it) => {
              const linkedTitle = it.docId ? docTitleById.get(it.docId) : undefined;
              return (
                <div key={it.id} className={`editing-check-row ${it.done ? 'is-done' : ''}`}>
                  <input
                    type="checkbox"
                    checked={it.done}
                    onChange={() => void handleToggleChecklistItem(it.id)}
                  />
                  <div className="editing-check-content">
                    <span>{it.label}</span>
                    {it.docId && (
                      <button
                        type="button"
                        className="editing-check-link"
                        onClick={() => onNavigateToDoc(it.docId!)}
                      >
                        → {linkedTitle || 'Linked section'}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    className="sidebar-action-btn"
                    onClick={() => void handleDeleteChecklistItem(it.id)}
                    title="Remove task"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              );
            })}
          </div>

          <form className="editing-add-task-form" onSubmit={(e) => void handleAddChecklistItem(e)}>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                className="input"
                value={newTaskText}
                onChange={(e) => setNewTaskText(e.target.value)}
                placeholder="Add editorial task…"
                style={{ fontSize: 12, padding: '5px 8px' }}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={12} /> Add
              </button>
            </div>
            {activeDocId && (
              <label className="editing-link-checkbox">
                <input
                  type="checkbox"
                  checked={linkNewTaskToDoc}
                  onChange={(e) => setLinkNewTaskToDoc(e.target.checked)}
                />
                <span>Link to active section ({activeDocTitle || 'Current'})</span>
              </label>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
