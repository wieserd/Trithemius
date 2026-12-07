/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { Camera, Check, Code2, FileCode2, Sparkles } from 'lucide-react';
import { api } from '../../api';
import { broadcastLocalSync } from '../../hooks/useProjectSync';
import { useI18n } from '../../i18n';
import { BookMetadata, ExportFormat, ProjectMeta, PublishingTemplate } from '../../types';
import { hasExplicitFrontMatter } from '../../utils/bookStructure';

interface ExportOverviewTabProps {
  project: ProjectMeta;
  titleImageUrl: string | null;
  exportFormat: ExportFormat;
  setExportFormat: (v: ExportFormat) => void;
  tplDraft: PublishingTemplate | null;
  setTplDraft: React.Dispatch<React.SetStateAction<PublishingTemplate | null>>;
  bookMetaDraft: BookMetadata;
  setBookMetaDraft: (v: BookMetadata) => void;
  titleDraft: string;
  setTitleDraft: (v: string) => void;
  authorDraft: string;
  setAuthorDraft: (v: string) => void;
  exportDate: string;
  setExportDate: (v: string) => void;
  includeToc: boolean;
  setIncludeToc: (v: boolean) => void;
  includeCastList: boolean;
  setIncludeCastList: (v: boolean) => void;
  includeGlossary: boolean;
  setIncludeGlossary: (v: boolean) => void;
  includeIndex: boolean;
  setIncludeIndex: (v: boolean) => void;
  codePreview: { kind: 'tex' | 'html'; content: string } | null;
  busy: string | null;
  onSaveSettings: () => Promise<void>;
  onCompileNow: () => Promise<void>;
  onPreviewTex: () => Promise<void>;
  onPreviewHtml: (openWindow: boolean) => Promise<void>;
  onRefreshAll: () => Promise<void>;
  onBumpPreview: () => void;
}

export function ExportOverviewTab({
  project,
  titleImageUrl,
  exportFormat,
  setExportFormat,
  tplDraft,
  setTplDraft,
  bookMetaDraft,
  setBookMetaDraft,
  titleDraft,
  setTitleDraft,
  authorDraft,
  setAuthorDraft,
  exportDate,
  setExportDate,
  includeToc,
  setIncludeToc,
  includeCastList,
  setIncludeCastList,
  includeGlossary,
  setIncludeGlossary,
  includeIndex,
  setIncludeIndex,
  codePreview,
  busy,
  onSaveSettings,
  onCompileNow,
  onPreviewTex,
  onPreviewHtml,
  onRefreshAll,
  onBumpPreview,
}: ExportOverviewTabProps) {
  const { t } = useI18n();

  return (
    <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 17 }}>Book Metadata, Title Page &amp; Compile Settings</h3>
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
            Configure your title page details, copyright page, and what <strong>Publish ▸ Compile</strong> outputs.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={() => void onSaveSettings()}>
            <Check size={14} /> Save Metadata
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void onCompileNow()}
            disabled={busy !== null}
          >
            <Sparkles size={14} /> {busy === 'compile' ? 'Compiling…' : 'Compile Now'}
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: 10 }}>
        <div>
          <label className="entity-popover-label">Output Format</label>
          <select
            className="select"
            value={exportFormat}
            onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
          >
            <option value="pdf">PDF (Paperback / Print)</option>
            <option value="epub">EPUB (E-Book .epub)</option>
            <option value="tex">LaTeX Source (.tex)</option>
            <option value="scriv">Manuscript Package (.scriv.zip)</option>
          </select>
        </div>

        {tplDraft && (
          <div>
            <label className="entity-popover-label">PDF Render Engine</label>
            <select
              className="select"
              value={tplDraft.renderMode ?? 'latex'}
              onChange={(e) =>
                setTplDraft({ ...tplDraft, renderMode: e.target.value as 'latex' | 'html' })
              }
            >
              <option value="latex">XeLaTeX (Classic Book Engine)</option>
              <option value="html">HTML / CSS Print (Custom Design)</option>
            </select>
          </div>
        )}

        <div>
          <label className="entity-popover-label">{t('card.printedTitle')}</label>
          <input
            className="input"
            value={bookMetaDraft.bookTitle ?? ''}
            onChange={(e) => setBookMetaDraft({ ...bookMetaDraft, bookTitle: e.target.value })}
            placeholder={`Uses "${project.title}" if empty`}
          />
        </div>

        <div>
          <label className="entity-popover-label">{t('card.internalTitle')}</label>
          <input className="input" value={titleDraft} onChange={(e) => setTitleDraft(e.target.value)} />
        </div>

        <div>
          <label className="entity-popover-label">Subtitle</label>
          <input
            className="input"
            value={bookMetaDraft.subtitle ?? ''}
            onChange={(e) => setBookMetaDraft({ ...bookMetaDraft, subtitle: e.target.value })}
            placeholder="Optional book subtitle"
          />
        </div>

        <div>
          <label className="entity-popover-label">Author</label>
          <input
            className="input"
            value={authorDraft}
            onChange={(e) => setAuthorDraft(e.target.value)}
            placeholder="Author name"
          />
        </div>

        <div>
          <label className="entity-popover-label">Publisher / Imprint</label>
          <input
            className="input"
            value={bookMetaDraft.publisher ?? ''}
            onChange={(e) => setBookMetaDraft({ ...bookMetaDraft, publisher: e.target.value })}
            placeholder="Optional publisher / press"
          />
        </div>

        <div>
          <label className="entity-popover-label">Edition / Version</label>
          <input
            className="input"
            value={bookMetaDraft.edition ?? ''}
            onChange={(e) => setBookMetaDraft({ ...bookMetaDraft, edition: e.target.value })}
            placeholder="e.g. First Edition"
          />
        </div>

        <div>
          <label className="entity-popover-label">ISBN (optional)</label>
          <input
            className="input"
            value={bookMetaDraft.isbn ?? ''}
            onChange={(e) => setBookMetaDraft({ ...bookMetaDraft, isbn: e.target.value })}
            placeholder="978-..."
          />
        </div>

        <div>
          <label className="entity-popover-label">Publication Date</label>
          <input
            className="input"
            value={exportDate}
            onChange={(e) => setExportDate(e.target.value)}
            placeholder="Defaults to today"
          />
        </div>
      </div>

      <div className="design-section-card">
        <div className="design-section-title">Title Page Graphic &amp; Copyright Page</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          {titleImageUrl && (
            <img src={titleImageUrl} alt="Title Page Graphic" className="title-image-preview" />
          )}
          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
            <Camera size={13} /> {titleImageUrl ? 'Change Title Image / Logo' : 'Upload Title Image / Logo'}
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.gif,image/*"
              style={{ display: 'none' }}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                await api.uploadBookTitleImage(project.id, f);
                broadcastLocalSync(project.id, 'project');
                await onRefreshAll();
                onBumpPreview();
              }}
            />
          </label>
          {titleImageUrl && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                await api.deleteBookTitleImage(project.id);
                broadcastLocalSync(project.id, 'project');
                await onRefreshAll();
                onBumpPreview();
              }}
            >
              Remove Image
            </button>
          )}
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={Boolean(bookMetaDraft.includeCopyrightPage)}
              onChange={(e) =>
                setBookMetaDraft({ ...bookMetaDraft, includeCopyrightPage: e.target.checked })
              }
            />
            Include Copyright / Imprint Page after Title Page
          </label>
        </div>

        {bookMetaDraft.includeCopyrightPage && (
          <textarea
            className="textarea"
            rows={2}
            value={bookMetaDraft.copyrightText ?? ''}
            onChange={(e) => setBookMetaDraft({ ...bookMetaDraft, copyrightText: e.target.value })}
            placeholder={`Copyright © ${new Date().getFullYear()} ${authorDraft || 'Author'}. All rights reserved.`}
          />
        )}
      </div>

      {hasExplicitFrontMatter(project) && (
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 8,
            background: 'rgba(139, 94, 60, 0.08)',
            border: '1px solid var(--border)',
            fontSize: 12.5,
            color: 'var(--ink-muted)',
          }}
        >
          <strong>{t('export.frontMatterNotice')}</strong> {t('export.frontMatterNoticeDesc')}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5 }}>
            <input type="checkbox" checked={includeToc} onChange={(e) => setIncludeToc(e.target.checked)} />
            Include Table of Contents
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5 }}>
            <input
              type="checkbox"
              checked={includeCastList}
              onChange={(e) => setIncludeCastList(e.target.checked)}
            />
            Include Cast List
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5 }}>
            <input
              type="checkbox"
              checked={includeGlossary}
              onChange={(e) => setIncludeGlossary(e.target.checked)}
            />
            Include Glossary
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5 }}>
            <input type="checkbox" checked={includeIndex} onChange={(e) => setIncludeIndex(e.target.checked)} />
            Include Back-of-Book Index (PDF)
          </label>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="btn btn-sm" onClick={() => void onPreviewTex()} disabled={busy !== null}>
            <FileCode2 size={14} /> Inspect .tex
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void onPreviewHtml(false)} disabled={busy !== null}>
            <Code2 size={14} /> Inspect .html
          </button>
        </div>
      </div>

      {codePreview && (
        <textarea
          className="textarea code-editor-area"
          rows={12}
          readOnly
          value={codePreview.content}
        />
      )}
    </section>
  );
}
