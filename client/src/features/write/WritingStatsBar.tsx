/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, Clock, RotateCcw, Target } from 'lucide-react';
import { DocumentData, ProjectMeta, WritingGoals } from '../../types';

interface WritingStatsBarProps {
  projectId: string;
  project: ProjectMeta;
  docsLoaded: boolean;
  activeDocData?: DocumentData | null;
  activeDocTitle?: string;
  activeDocWords: number;
  totalWords: number;
  onUpdateProjectGoals: (goals: WritingGoals) => Promise<void>;
  onUpdateDocTarget: (docId: string, wordTarget: number | undefined) => Promise<void>;
}

function getTodayKey(projectId: string): string {
  const today = new Date().toISOString().slice(0, 10);
  return `trithemius-session-words:${projectId}:${today}`;
}

export function WritingStatsBar({
  projectId,
  project,
  docsLoaded,
  activeDocData,
  activeDocTitle,
  activeDocWords,
  totalWords,
  onUpdateProjectGoals,
  onUpdateDocTarget,
}: WritingStatsBarProps) {
  const [startWords, setStartWords] = useState<number | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const goals = project.settings.goals ?? {};
  const bookTarget = goals.bookWordTarget ?? 0;
  const dailyTarget = goals.dailySessionTarget ?? 0;
  const wordsPerPage = goals.wordsPerPage && goals.wordsPerPage > 0 ? goals.wordsPerPage : 275;
  const docTarget = activeDocData?.wordTarget ?? 0;

  const [dailyDraft, setDailyDraft] = useState(String(dailyTarget || ''));
  const [bookDraft, setBookDraft] = useState(String(bookTarget || ''));
  const [docTargetDraft, setDocTargetDraft] = useState(String(docTarget || ''));
  const [wppDraft, setWppDraft] = useState(String(wordsPerPage));

  useEffect(() => {
    if (!docsLoaded) return;
    const key = getTodayKey(projectId);
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as { startWords?: number };
        if (typeof parsed.startWords === 'number' && Number.isFinite(parsed.startWords)) {
          setStartWords(parsed.startWords);
          return;
        }
      }
      localStorage.setItem(key, JSON.stringify({ startWords: totalWords }));
      setStartWords(totalWords);
    } catch {
      setStartWords(totalWords);
    }
  }, [projectId, docsLoaded, totalWords]);

  useEffect(() => {
    if (!popoverOpen) return;
    setDailyDraft(dailyTarget > 0 ? String(dailyTarget) : '');
    setBookDraft(bookTarget > 0 ? String(bookTarget) : '');
    setDocTargetDraft(docTarget > 0 ? String(docTarget) : '');
    setWppDraft(String(wordsPerPage));
  }, [popoverOpen, dailyTarget, bookTarget, docTarget, wordsPerPage]);

  useEffect(() => {
    if (!popoverOpen) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopoverOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [popoverOpen]);

  const sessionWritten = startWords !== null ? Math.max(0, totalWords - startWords) : 0;
  const estPages = totalWords > 0 ? Math.max(1, Math.ceil(totalWords / wordsPerPage)) : 0;
  const readingMins = totalWords > 0 ? Math.max(1, Math.ceil(totalWords / 230)) : 0;

  const dailyPct = dailyTarget > 0 ? Math.min(100, Math.round((sessionWritten / dailyTarget) * 100)) : 0;
  const bookPct = bookTarget > 0 ? Math.min(100, Math.round((totalWords / bookTarget) * 100)) : 0;
  const docPct = docTarget > 0 ? Math.min(100, Math.round((activeDocWords / docTarget) * 100)) : 0;

  const parsePositiveInt = (raw: string): number | undefined => {
    const n = Math.round(Number(raw));
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };

  const handleSaveGoals = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextGoals: WritingGoals = {
      dailySessionTarget: parsePositiveInt(dailyDraft),
      bookWordTarget: parsePositiveInt(bookDraft),
      wordsPerPage: parsePositiveInt(wppDraft) ?? 275,
    };
    await onUpdateProjectGoals(nextGoals);
    if (activeDocData) {
      const nextDocTarget = parsePositiveInt(docTargetDraft);
      if (nextDocTarget !== activeDocData.wordTarget) {
        await onUpdateDocTarget(activeDocData.id, nextDocTarget);
      }
    }
    setPopoverOpen(false);
  };

  const handleResetSession = () => {
    try {
      localStorage.setItem(getTodayKey(projectId), JSON.stringify({ startWords: totalWords }));
    } catch {
      // ignore
    }
    setStartWords(totalWords);
  };

  return (
    <footer className="writing-stats-bar" ref={wrapRef}>
      <div className="writing-stats-left">
        {activeDocData ? (
          <button
            type="button"
            className="stats-chip-btn"
            onClick={() => setPopoverOpen((v) => !v)}
            title="Active section word count & target"
          >
            <span>
              Section{activeDocTitle ? ` (${activeDocTitle})` : ''}:{' '}
              <strong>{activeDocWords.toLocaleString()}</strong>
              {docTarget > 0 ? ` / ${docTarget.toLocaleString()}` : ' w'}
            </span>
            {docTarget > 0 && (
              <span className="stats-mini-bar">
                <span
                  className={`stats-mini-fill ${docPct >= 100 ? 'is-done' : ''}`}
                  style={{ width: `${docPct}%` }}
                />
              </span>
            )}
          </button>
        ) : (
          <span className="stats-muted">No active section</span>
        )}
      </div>

      <div className="writing-stats-center">
        <button
          type="button"
          className="stats-chip-btn"
          onClick={() => setPopoverOpen((v) => !v)}
          title="Today's writing session progress (click to edit goals)"
        >
          <span className={dailyTarget > 0 && sessionWritten >= dailyTarget ? 'stats-done-text' : ''}>
            Today: <strong>+{sessionWritten.toLocaleString()}</strong>
            {dailyTarget > 0 ? ` / ${dailyTarget.toLocaleString()}` : ' w'}
          </span>
          {dailyTarget > 0 && (
            <span className="stats-mini-bar">
              <span
                className={`stats-mini-fill ${dailyPct >= 100 ? 'is-done' : ''}`}
                style={{ width: `${dailyPct}%` }}
              />
            </span>
          )}
        </button>

        <span className="stats-sep">·</span>

        <button
          type="button"
          className="stats-chip-btn"
          onClick={() => setPopoverOpen((v) => !v)}
          title="Total manuscript word count & book target (click to edit goals)"
        >
          <span>
            Book: <strong>{totalWords.toLocaleString()}</strong>
            {bookTarget > 0 ? ` / ${bookTarget.toLocaleString()} (${bookPct}%)` : ' words'}
          </span>
          {bookTarget > 0 && (
            <span className="stats-mini-bar">
              <span
                className={`stats-mini-fill ${bookPct >= 100 ? 'is-done' : ''}`}
                style={{ width: `${bookPct}%` }}
              />
            </span>
          )}
        </button>
      </div>

      <div className="writing-stats-right">
        <span className="stats-meta" title={`Estimated pages at ${wordsPerPage} words per print page`}>
          <BookOpen size={12} /> ~{estPages.toLocaleString()} pp.
        </span>
        <span className="stats-meta" title="Estimated reading time at ~230 wpm">
          <Clock size={12} /> {readingMins} min read
        </span>
        <button
          type="button"
          className={`btn btn-ghost btn-sm stats-goals-btn ${popoverOpen ? 'active-pill' : ''}`}
          onClick={() => setPopoverOpen((v) => !v)}
        >
          <Target size={12} /> Goals
        </button>
      </div>

      {popoverOpen && (
        <form className="stats-goals-popover" onSubmit={(e) => void handleSaveGoals(e)}>
          <div className="stats-goals-popover-head">
            <strong>Writing Goals &amp; Estimates</strong>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleResetSession}
              title="Set today's session baseline to current manuscript word count"
            >
              <RotateCcw size={12} /> Reset Today (+0)
            </button>
          </div>

          <div className="stats-goals-grid">
            <label>
              <span>Daily Session Goal (words)</span>
              <input
                type="number"
                min="0"
                step="50"
                className="input"
                value={dailyDraft}
                onChange={(e) => setDailyDraft(e.target.value)}
                placeholder="e.g. 500"
              />
            </label>
            <label>
              <span>Total Book Target (words)</span>
              <input
                type="number"
                min="0"
                step="1000"
                className="input"
                value={bookDraft}
                onChange={(e) => setBookDraft(e.target.value)}
                placeholder="e.g. 60000"
              />
            </label>
            {activeDocData && (
              <label>
                <span>Active Section Target</span>
                <input
                  type="number"
                  min="0"
                  step="100"
                  className="input"
                  value={docTargetDraft}
                  onChange={(e) => setDocTargetDraft(e.target.value)}
                  placeholder="e.g. 2000"
                />
              </label>
            )}
            <label>
              <span>Words per Print Page</span>
              <input
                type="number"
                min="100"
                max="800"
                step="25"
                className="input"
                value={wppDraft}
                onChange={(e) => setWppDraft(e.target.value)}
              />
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 10 }}>
            <button type="button" className="btn btn-sm" onClick={() => setPopoverOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              <Check size={12} /> Save Goals
            </button>
          </div>
        </form>
      )}
    </footer>
  );
}
