/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Blocks,
  ChevronDown,
  ChevronUp,
  FileText,
  Replace,
  ReplaceAll,
  Search,
  X,
} from 'lucide-react';
import { api, openDedicatedWindow } from '../api';
import { FindResultItem } from '../types';
import type { EditorSearchController } from './SearchHighlightExtension';

interface FindReplacePanelProps {
  open: boolean;
  scope: 'doc' | 'manuscript';
  onChangeScope: (scope: 'doc' | 'manuscript') => void;
  initialQuery?: string;
  focusNonce: number;
  projectId: string;
  activeDocId: string | null;
  activeDocTitle?: string;
  searchController: EditorSearchController | null;
  onFlushSaves: () => Promise<void>;
  onNavigateToDocMatch: (
    docId: string,
    matchIndex: number,
    opts: { query: string; matchCase: boolean; wholeWord: boolean; regex: boolean }
  ) => void;
  onReplaceCompleted: (affectedDocIds: string[], affectedBlockIds: string[]) => Promise<void>;
  onClose: () => void;
}

export function FindReplacePanel({
  open,
  scope,
  onChangeScope,
  initialQuery,
  focusNonce,
  projectId,
  activeDocId,
  activeDocTitle,
  searchController,
  onFlushSaves,
  onNavigateToDocMatch,
  onReplaceCompleted,
  onClose,
}: FindReplacePanelProps) {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [regex, setRegex] = useState(false);
  const [includeBlocks, setIncludeBlocks] = useState(false);

  const [docMatchCount, setDocMatchCount] = useState(0);
  const [activeDocMatchIdx, setActiveDocMatchIdx] = useState(0);
  const [manuscriptResults, setManuscriptResults] = useState<FindResultItem[]>([]);
  const [manuscriptTotal, setManuscriptTotal] = useState(0);
  const [loadingResults, setLoadingResults] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const findInputRef = useRef<HTMLInputElement | null>(null);
  const lastFocusNonceRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    if (focusNonce !== lastFocusNonceRef.current) {
      lastFocusNonceRef.current = focusNonce;
      if (initialQuery && !initialQuery.includes('\n') && initialQuery.length <= 120) {
        setQuery(initialQuery);
      }
      setStatusMsg(null);
      setTimeout(() => {
        findInputRef.current?.focus();
        findInputRef.current?.select();
      }, 10);
    }
  }, [open, focusNonce, initialQuery]);

  // Clear highlight when closed
  useEffect(() => {
    if (!open && searchController) {
      searchController.setHighlight({
        query: '',
        matchCase: false,
        wholeWord: false,
        regex: false,
        activeIndex: -1,
        scrollIntoView: false,
      });
    }
  }, [open, searchController]);

  // Live highlight in current section editor
  useEffect(() => {
    if (!open || !searchController) {
      setDocMatchCount(0);
      return;
    }
    if (!query) {
      searchController.setHighlight({
        query: '',
        matchCase,
        wholeWord,
        regex,
        activeIndex: -1,
        scrollIntoView: false,
      });
      setDocMatchCount(0);
      setErrorMsg(null);
      return;
    }
    const res = searchController.setHighlight({
      query,
      matchCase,
      wholeWord,
      regex,
      activeIndex: activeDocMatchIdx,
      scrollIntoView: false,
    });
    setDocMatchCount(res.matchCount);
    setErrorMsg(res.error);
    if (res.matchCount === 0) {
      setActiveDocMatchIdx(0);
    } else if (activeDocMatchIdx >= res.matchCount) {
      setActiveDocMatchIdx(0);
    }
  }, [open, searchController, query, matchCase, wholeWord, regex, activeDocMatchIdx]);

  const runManuscriptSearch = useCallback(async () => {
    if (!open || scope !== 'manuscript') return;
    if (!query) {
      setManuscriptResults([]);
      setManuscriptTotal(0);
      setErrorMsg(null);
      return;
    }
    setLoadingResults(true);
    setErrorMsg(null);
    try {
      await onFlushSaves();
      const res = await api.findInProject(projectId, {
        query,
        matchCase,
        wholeWord,
        regex,
        includeBlocks,
      });
      setManuscriptResults(res.items);
      setManuscriptTotal(res.totalMatches);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setManuscriptResults([]);
      setManuscriptTotal(0);
    } finally {
      setLoadingResults(false);
    }
  }, [open, scope, query, matchCase, wholeWord, regex, includeBlocks, projectId, onFlushSaves]);

  useEffect(() => {
    if (!open || scope !== 'manuscript') return;
    if (!query) {
      setManuscriptResults([]);
      setManuscriptTotal(0);
      return;
    }
    const timer = window.setTimeout(() => {
      void runManuscriptSearch();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, scope, query, matchCase, wholeWord, regex, includeBlocks, runManuscriptSearch]);

  const jumpStep = (delta: 1 | -1) => {
    if (!searchController || !query || docMatchCount === 0) return;
    const nextIdx = (activeDocMatchIdx + delta + docMatchCount) % docMatchCount;
    setActiveDocMatchIdx(nextIdx);
    searchController.setHighlight({
      query,
      matchCase,
      wholeWord,
      regex,
      activeIndex: nextIdx,
      scrollIntoView: true,
    });
  };

  const handleReplaceOneInDoc = () => {
    if (!query || !searchController || docMatchCount === 0) return;
    setStatusMsg(null);
    const res = searchController.replaceAt(
      { query, matchCase, wholeWord, regex },
      activeDocMatchIdx,
      replacement
    );
    setDocMatchCount(res.nextCount);
    setActiveDocMatchIdx(Math.max(0, res.nextIndex));
    setStatusMsg('Replaced 1 match');
  };

  const handleReplaceAll = async () => {
    if (!query) return;
    setErrorMsg(null);
    setStatusMsg(null);

    if (scope === 'doc') {
      if (searchController) {
        const count = searchController.replaceAll(
          { query, matchCase, wholeWord, regex },
          replacement
        );
        setDocMatchCount(0);
        setActiveDocMatchIdx(0);
        setStatusMsg(`Replaced ${count} match${count === 1 ? '' : 'es'} in this section`);
        return;
      }
      if (activeDocId) {
        await onFlushSaves();
        const res = await api.replaceInProject(projectId, {
          query,
          replacement,
          matchCase,
          wholeWord,
          regex,
          docId: activeDocId,
        });
        await onReplaceCompleted(res.affectedDocIds, res.affectedBlockIds);
        setStatusMsg(`Replaced ${res.replacedCount} match${res.replacedCount === 1 ? '' : 'es'}`);
      }
      return;
    }

    if (manuscriptTotal === 0) return;
    const scopeLabel = includeBlocks
      ? `${manuscriptResults.length} section(s)/block(s)`
      : `${manuscriptResults.length} section(s)`;
    const confirmed = window.confirm(
      `Replace all ${manuscriptTotal} occurrences of "${query}" with "${replacement}" across ${scopeLabel}?`
    );
    if (!confirmed) return;

    await onFlushSaves();
    try {
      const res = await api.replaceInProject(projectId, {
        query,
        replacement,
        matchCase,
        wholeWord,
        regex,
        includeBlocks,
      });
      await onReplaceCompleted(res.affectedDocIds, res.affectedBlockIds);
      setStatusMsg(
        `Replaced ${res.replacedCount} match${res.replacedCount === 1 ? '' : 'es'} across ${
          res.affectedDocIds.length + res.affectedBlockIds.length
        } item(s)`
      );
      await runManuscriptSearch();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  if (!open) return null;

  return (
    <aside
      className="find-replace-panel"
      aria-label="Find and Replace"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="find-replace-head">
        <div className="segmented-control">
          <button
            type="button"
            className={`seg-btn ${scope === 'doc' ? 'active' : ''}`}
            onClick={() => {
              setStatusMsg(null);
              onChangeScope('doc');
            }}
          >
            This Section
          </button>
          <button
            type="button"
            className={`seg-btn ${scope === 'manuscript' ? 'active' : ''}`}
            onClick={() => {
              setStatusMsg(null);
              onChangeScope('manuscript');
            }}
          >
            Manuscript
          </button>
        </div>

        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} title="Close (Esc)">
          <X size={14} />
        </button>
      </div>

      {scope === 'doc' && activeDocTitle && (
        <div className="find-replace-subtitle">Searching in: {activeDocTitle}</div>
      )}

      <div className="find-replace-row">
        <Search size={13} className="find-replace-icon" />
        <input
          ref={findInputRef}
          className="input find-replace-input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveDocMatchIdx(0);
            setStatusMsg(null);
          }}
          placeholder="Find in prose…"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (scope === 'doc') {
                jumpStep(e.shiftKey ? -1 : 1);
              } else {
                void runManuscriptSearch();
              }
            }
          }}
        />
        <div className="find-replace-flags">
          <button
            type="button"
            className={`find-flag-btn ${matchCase ? 'active' : ''}`}
            onClick={() => setMatchCase((v) => !v)}
            title="Match Case"
          >
            Aa
          </button>
          <button
            type="button"
            className={`find-flag-btn ${wholeWord ? 'active' : ''}`}
            onClick={() => setWholeWord((v) => !v)}
            title="Whole Word"
          >
            W
          </button>
          <button
            type="button"
            className={`find-flag-btn ${regex ? 'active' : ''}`}
            onClick={() => setRegex((v) => !v)}
            title="Regular Expression"
          >
            .*
          </button>
        </div>
      </div>

      <div className="find-replace-row">
        <Replace size={13} className="find-replace-icon" />
        <input
          className="input find-replace-input"
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
          placeholder="Replace with…"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && scope === 'doc') {
              e.preventDefault();
              handleReplaceOneInDoc();
            }
          }}
        />
      </div>

      {scope === 'manuscript' && (
        <label className="find-blocks-toggle">
          <input
            type="checkbox"
            checked={includeBlocks}
            onChange={(e) => setIncludeBlocks(e.target.checked)}
          />
          Include Reusable Blocks (off by default — entity chips &amp; footnotes always protected)
        </label>
      )}

      {errorMsg && <div className="find-replace-error">{errorMsg}</div>}
      {statusMsg && <div className="find-replace-status">{statusMsg}</div>}

      <div className="find-replace-actions">
        {scope === 'doc' ? (
          <>
            <span className="find-match-counter">
              {query
                ? docMatchCount > 0
                  ? `${activeDocMatchIdx + 1} / ${docMatchCount}`
                  : '0 matches'
                : 'Type to search'}
            </span>
            <div style={{ display: 'inline-flex', gap: 4 }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={docMatchCount === 0}
                onClick={() => jumpStep(-1)}
                title="Previous Match (⇧Enter)"
              >
                <ChevronUp size={13} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={docMatchCount === 0}
                onClick={() => jumpStep(1)}
                title="Next Match (Enter)"
              >
                <ChevronDown size={13} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={docMatchCount === 0}
                onClick={handleReplaceOneInDoc}
                title="Replace current match"
              >
                Replace
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={docMatchCount === 0}
                onClick={() => void handleReplaceAll()}
                title="Replace all matches in this section"
              >
                <ReplaceAll size={12} /> All
              </button>
            </div>
          </>
        ) : (
          <>
            <span className="find-match-counter">
              {loadingResults
                ? 'Searching…'
                : query
                ? `${manuscriptTotal} match${manuscriptTotal === 1 ? '' : 'es'} in ${manuscriptResults.length} item(s)`
                : 'Type to search manuscript'}
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!query || manuscriptTotal === 0 || loadingResults}
              onClick={() => void handleReplaceAll()}
            >
              <ReplaceAll size={12} /> Replace All ({manuscriptTotal})
            </button>
          </>
        )}
      </div>

      {scope === 'manuscript' && query && manuscriptResults.length > 0 && (
        <div className="find-results-list">
          {manuscriptResults.map((item) => (
            <div key={`${item.kind}-${item.id}`} className="find-result-group">
              <div className="find-result-group-header">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                  {item.kind === 'block' ? <Blocks size={12} /> : <FileText size={12} />}
                  <strong className="find-result-title">{item.title}</strong>
                </span>
                <span className="badge">{item.matches.length}</span>
              </div>
              {item.matches.slice(0, 8).map((m) => (
                <button
                  key={m.index}
                  type="button"
                  className="find-result-hit"
                  onClick={() => {
                    if (item.kind === 'doc') {
                      onNavigateToDocMatch(item.id, m.index, {
                        query,
                        matchCase,
                        wholeWord,
                        regex,
                      });
                    } else {
                      openDedicatedWindow(
                        `/project/${projectId}/blocks?blockId=${encodeURIComponent(item.id)}`,
                        `trithemius-blocks-${projectId}`,
                        1020,
                        740
                      );
                    }
                  }}
                >
                  <span>{m.snippetBefore}</span>
                  <mark>{m.matchText}</mark>
                  <span>{m.snippetAfter}</span>
                </button>
              ))}
              {item.matches.length > 8 && (
                <div className="find-result-more">+ {item.matches.length - 8} more in this item</div>
              )}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
