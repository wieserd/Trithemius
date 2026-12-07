/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Columns2,
  ExternalLink,
  FileText,
  Grid,
  RefreshCw,
  X,
} from 'lucide-react';
import { api } from '../api';
import { PdfPreviewMeta, PublishingTemplate } from '../types';

interface PrintPreviewPaneProps {
  projectId: string;
  templateId?: string;
  templateOverride?: PublishingTemplate;
  activeNodeId?: string;
  includeToc?: boolean;
  includeCastList?: boolean;
  includeGlossary?: boolean;
  includeIndex?: boolean;
  exportDate?: string;
  refreshTrigger: number;
  defaultScope?: 'chapter' | 'full';
  title?: string;
  onClose?: () => void;
}

export function PrintPreviewPane({
  projectId,
  templateId,
  templateOverride,
  activeNodeId,
  includeToc = false,
  includeCastList = false,
  includeGlossary = false,
  includeIndex = false,
  exportDate,
  refreshTrigger,
  defaultScope = 'full',
  title = 'Print Preview',
  onClose,
}: PrintPreviewPaneProps) {
  const [scope, setScope] = useState<'chapter' | 'full'>(
    defaultScope === 'chapter' && activeNodeId ? 'chapter' : 'full'
  );
  const [layout, setLayout] = useState<'spread' | 'single'>('spread');
  const [showGuides, setShowGuides] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [preview, setPreview] = useState<PdfPreviewMeta | null>(null);
  const [compiling, setCompiling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reqSeq = useRef(0);
  const effectiveScope: 'chapter' | 'full' = scope === 'chapter' && activeNodeId ? 'chapter' : 'full';

  const runCompile = useCallback(async () => {
    const seq = ++reqSeq.current;
    setCompiling(true);
    setError(null);
    try {
      const res = await api.createPdfPreview(projectId, {
        templateId,
        templateOverride,
        scope: effectiveScope,
        activeNodeId: effectiveScope === 'chapter' ? activeNodeId : undefined,
        includeToc: effectiveScope === 'full' ? includeToc : false,
        includeCastList: effectiveScope === 'full' ? includeCastList : false,
        includeGlossary: effectiveScope === 'full' ? includeGlossary : false,
        includeIndex: effectiveScope === 'full' ? includeIndex : false,
        date: exportDate?.trim() || undefined,
      });
      if (seq === reqSeq.current) {
        setPreview(res.preview);
      }
    } catch (err) {
      if (seq === reqSeq.current) {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (seq === reqSeq.current) {
        setCompiling(false);
      }
    }
  }, [
    projectId,
    templateId,
    templateOverride,
    effectiveScope,
    activeNodeId,
    includeToc,
    includeCastList,
    includeGlossary,
    includeIndex,
    exportDate,
  ]);

  // Initial mount compile & scope switches
  useEffect(() => {
    runCompile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, effectiveScope, activeNodeId]);

  // Debounced auto-recompile when refreshTrigger changes
  useEffect(() => {
    if (!autoRefresh || refreshTrigger === 0) return;
    const timer = window.setTimeout(() => {
      runCompile();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [refreshTrigger, autoRefresh, runCompile]);

  // Build rows for Single vs 2-Page Book Spread
  const pageRows = useMemo<Array<[number | null, number | null] | [number]>>(() => {
    if (!preview) return [];
    const total = preview.pageCount;
    if (layout === 'single') {
      return Array.from({ length: total }, (_, i) => [i + 1]);
    }
    const rows: Array<[number | null, number | null]> = [];
    if (preview.templateMeta.twoSided) {
      // Page 1 sits on right (recto) opposite blank inside cover
      rows.push([null, 1]);
      for (let p = 2; p <= total; p += 2) {
        rows.push([p, p + 1 <= total ? p + 1 : null]);
      }
    } else {
      for (let p = 1; p <= total; p += 2) {
        rows.push([p, p + 1 <= total ? p + 1 : null]);
      }
    }
    return rows;
  }, [preview, layout]);

  const renderGuides = (pageNum: number) => {
    if (!showGuides || !preview) return null;
    const { width, height, bleed, twoSided, margins } = preview.templateMeta;
    const totalW = Math.max(1, width + bleed * 2);
    const totalH = Math.max(1, height + bleed * 2);
    const isVerso = twoSided && pageNum % 2 === 0;

    const leftMm = (isVerso ? margins.outer : margins.inner) + bleed;
    const rightMm = (isVerso ? margins.inner : margins.outer) + bleed;
    const topMm = margins.top + bleed;
    const bottomMm = margins.bottom + bleed;

    return (
      <div className="pdf-page-guides" aria-hidden="true">
        {bleed > 0 && (
          <div
            className="guide-trim-box"
            style={{
              left: `${(bleed / totalW) * 100}%`,
              right: `${(bleed / totalW) * 100}%`,
              top: `${(bleed / totalH) * 100}%`,
              bottom: `${(bleed / totalH) * 100}%`,
            }}
          />
        )}
        <div
          className="guide-margin-box"
          style={{
            left: `${(leftMm / totalW) * 100}%`,
            right: `${(rightMm / totalW) * 100}%`,
            top: `${(topMm / totalH) * 100}%`,
            bottom: `${(bottomMm / totalH) * 100}%`,
          }}
        />
      </div>
    );
  };

  const renderPageSlot = (pageNum: number | null, side: 'left' | 'right' | 'single') => {
    if (!preview) return null;
    const aspectRatio = `${preview.widthPt} / ${preview.heightPt}`;
    if (pageNum === null) {
      return (
        <div className="pdf-page-slot is-blank" style={{ aspectRatio }}>
          <span>Inside cover / blank</span>
        </div>
      );
    }

    return (
      <div className="pdf-page-col">
        <div className={`pdf-page-frame side-${side}`} style={{ aspectRatio }}>
          <img
            src={`/api/previews/${preview.previewId}/page/${pageNum}`}
            alt={`Page ${pageNum}`}
            loading="lazy"
          />
          {renderGuides(pageNum)}
        </div>
        <div className="pdf-page-caption">
          Page {pageNum}
          {preview.templateMeta.twoSided && layout === 'spread'
            ? pageNum % 2 === 0
              ? ' · Verso'
              : ' · Recto'
            : ''}
        </div>
      </div>
    );
  };

  return (
    <aside className="print-preview-pane">
      <div className="print-preview-toolbar">
        <div className="print-preview-title-row">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13 }}>
            <BookOpen size={14} /> {title}
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {preview && (
              <span className="badge">
                {preview.pageCount} pp · {preview.templateMeta.width}×{preview.templateMeta.height}{' '}
                {preview.templateMeta.unit}
              </span>
            )}
            {compiling && (
              <span className="badge" style={{ color: 'var(--accent)' }}>
                Typesetting…
              </span>
            )}
            {onClose && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} title="Close Preview">
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="print-preview-controls">
          {activeNodeId && (
            <div className="segmented-control" title="Choose preview scope">
              <button
                type="button"
                className={`seg-btn ${effectiveScope === 'chapter' ? 'active' : ''}`}
                onClick={() => setScope('chapter')}
              >
                Chapter
              </button>
              <button
                type="button"
                className={`seg-btn ${effectiveScope === 'full' ? 'active' : ''}`}
                onClick={() => setScope('full')}
              >
                Full Book
              </button>
            </div>
          )}

          <div className="segmented-control" title="Book spread or single page">
            <button
              type="button"
              className={`seg-btn ${layout === 'spread' ? 'active' : ''}`}
              onClick={() => setLayout('spread')}
            >
              <Columns2 size={12} /> Spread
            </button>
            <button
              type="button"
              className={`seg-btn ${layout === 'single' ? 'active' : ''}`}
              onClick={() => setLayout('single')}
            >
              <FileText size={12} /> Single
            </button>
          </div>

          <button
            type="button"
            className={`btn btn-sm ${showGuides ? 'btn-accent' : ''}`}
            onClick={() => setShowGuides((v) => !v)}
            title="Show mirrored inner/outer margin & bleed guides"
          >
            <Grid size={12} /> Guides
          </button>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--ink-muted)' }}>
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            Auto
          </label>

          <button type="button" className="btn btn-sm" onClick={runCompile} disabled={compiling} title="Recompile PDF preview now">
            <RefreshCw size={12} className={compiling ? 'spin-icon' : ''} /> Refresh
          </button>

          {preview && (
            <a
              className="btn btn-ghost btn-sm"
              href={`/api/previews/${preview.previewId}/pdf`}
              target="_blank"
              rel="noreferrer"
              title="Open raw PDF in new window"
            >
              <ExternalLink size={12} /> PDF
            </a>
          )}
        </div>
      </div>

      <div className={`print-preview-viewport ${compiling && preview ? 'is-updating' : ''}`}>
        {error && (
          <div className="card" style={{ borderColor: '#ebc9c9', background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: 12.5, whiteSpace: 'pre-wrap' }}>
            {error}
          </div>
        )}

        {!preview && !error && (
          <div style={{ padding: 36, textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13.5 }}>
            Typesetting XeLaTeX print preview…
          </div>
        )}

        {preview && (
          <div className="print-preview-pages">
            {pageRows.map((row, idx) =>
              row.length === 1 ? (
                <div key={`s-${row[0]}`} className="book-single-row">
                  {renderPageSlot(row[0], 'single')}
                </div>
              ) : (
                <div key={`sp-${idx}`} className="book-spread">
                  {renderPageSlot(row[0], 'left')}
                  {renderPageSlot(row[1], 'right')}
                </div>
              )
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
