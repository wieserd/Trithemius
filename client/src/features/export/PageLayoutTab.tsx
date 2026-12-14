/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { Check } from 'lucide-react';
import { FontSelect } from '../../components/FontSelect';
import { useI18n } from '../../i18n';
import {
  BookPaginationSettings,
  ContinuationSeparator,
  FootnoteNumberingMode,
  GlobalStartRule,
  PageNumberingMode,
  PageNumberPlacement,
  PagePreset,
  PublishingTemplate,
  ResolvedSectionRole,
  SmartTypographyPreset,
} from '../../types';
import { NUMBERING_MODE_OPTIONS } from '../../utils/bookStructure';
import { RESOLVED_ROLE_OPTIONS } from '../../utils/sectionRoles';
import { TRIM_OPTIONS } from './constants';

interface PageLayoutTabProps {
  tplDraft: PublishingTemplate;
  paginationDraft: BookPaginationSettings;
  setPaginationDraft: (v: BookPaginationSettings) => void;
  footnoteNumbering: FootnoteNumberingMode;
  setFootnoteNumbering: (v: FootnoteNumberingMode) => void;
  smartTypographyPreset: SmartTypographyPreset;
  setSmartTypographyPreset: (v: SmartTypographyPreset) => void;
  smartTypographyEnabled: boolean;
  setSmartTypographyEnabled: (v: boolean) => void;
  updatePage: (patch: Partial<PublishingTemplate['page']>) => void;
  updateMargins: (patch: Partial<PublishingTemplate['page']['margins']>) => void;
  updateTypography: (patch: Partial<PublishingTemplate['typography']>) => void;
  updateChapters: (patch: Partial<PublishingTemplate['chapters']>) => void;
  updateFurniture: (patch: Partial<PublishingTemplate['runningFurniture']>) => void;
  onSavePagination: () => Promise<void>;
}

export function PageLayoutTab({
  tplDraft,
  paginationDraft,
  setPaginationDraft,
  footnoteNumbering,
  setFootnoteNumbering,
  smartTypographyPreset,
  setSmartTypographyPreset,
  smartTypographyEnabled,
  setSmartTypographyEnabled,
  updatePage,
  updateMargins,
  updateTypography,
  updateChapters,
  updateFurniture,
  onSavePagination,
}: PageLayoutTabProps) {
  const { t } = useI18n();

  return (
    <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <div className="design-section-title">Paperback Page Trim, Bleed &amp; Mirrored Margins</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10 }}>
          <div>
            <label className="entity-popover-label">Trim Preset</label>
            <select
              className="select"
              value={tplDraft.page.preset}
              onChange={(e) => {
                const preset = e.target.value as PagePreset;
                const match = TRIM_OPTIONS.find((o) => o.id === preset);
                if (match && preset !== 'custom') {
                  updatePage({ preset, width: match.width, height: match.height, unit: match.unit });
                } else {
                  updatePage({ preset });
                }
              }}
            >
              {TRIM_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="entity-popover-label">Width ({tplDraft.page.unit})</label>
            <input
              type="number"
              step="0.1"
              className="input"
              value={tplDraft.page.width}
              onChange={(e) => updatePage({ preset: 'custom', width: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Height ({tplDraft.page.unit})</label>
            <input
              type="number"
              step="0.1"
              className="input"
              value={tplDraft.page.height}
              onChange={(e) => updatePage({ preset: 'custom', height: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Unit</label>
            <select
              className="select"
              value={tplDraft.page.unit}
              onChange={(e) => updatePage({ unit: e.target.value as 'mm' | 'in' })}
            >
              <option value="mm">mm</option>
              <option value="in">inches (in)</option>
            </select>
          </div>
          <div>
            <label className="entity-popover-label">Inner / Gutter ({tplDraft.page.unit})</label>
            <input
              type="number"
              step="0.5"
              className="input"
              value={tplDraft.page.margins.inner}
              onChange={(e) => updateMargins({ inner: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Outer ({tplDraft.page.unit})</label>
            <input
              type="number"
              step="0.5"
              className="input"
              value={tplDraft.page.margins.outer}
              onChange={(e) => updateMargins({ outer: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Top ({tplDraft.page.unit})</label>
            <input
              type="number"
              step="0.5"
              className="input"
              value={tplDraft.page.margins.top}
              onChange={(e) => updateMargins({ top: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Bottom ({tplDraft.page.unit})</label>
            <input
              type="number"
              step="0.5"
              className="input"
              value={tplDraft.page.margins.bottom}
              onChange={(e) => updateMargins({ bottom: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Bleed ({tplDraft.page.unit})</label>
            <input
              type="number"
              step="0.1"
              min="0"
              className="input"
              value={tplDraft.page.bleed}
              onChange={(e) => updatePage({ bleed: Number(e.target.value) })}
            />
          </div>
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, marginTop: 10 }}>
          <input
            type="checkbox"
            checked={tplDraft.page.twoSided}
            onChange={(e) => updatePage({ twoSided: e.target.checked })}
          />
          Two-sided book layout (mirrors Inner/Outer margins for left &amp; right pages)
        </label>
      </div>

      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
        <div className="design-section-title">Fonts &amp; Typography</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          <div>
            <label className="entity-popover-label">Body Font</label>
            <FontSelect
              value={tplDraft.typography.bodyFont}
              onChange={(fontFamily) => updateTypography({ bodyFont: fontFamily })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Heading Font</label>
            <FontSelect
              value={tplDraft.typography.headingFont}
              onChange={(fontFamily) => updateTypography({ headingFont: fontFamily })}
            />
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10, marginTop: 10 }}>
          <div>
            <label className="entity-popover-label">Body Size (pt)</label>
            <input
              type="number"
              step="0.5"
              min="7"
              max="24"
              className="input"
              value={tplDraft.typography.fontSizePt}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) updateTypography({ fontSizePt: v });
              }}
            />
          </div>
          <div>
            <label className="entity-popover-label">Line Spacing</label>
            <input
              type="number"
              step="0.05"
              min="1"
              max="2.5"
              className="input"
              value={tplDraft.typography.lineSpacing}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) updateTypography({ lineSpacing: v });
              }}
            />
          </div>
          <div>
            <label className="entity-popover-label">Text Alignment</label>
            <select
              className="select"
              value={tplDraft.typography.textAlign}
              onChange={(e) => updateTypography({ textAlign: e.target.value as 'justify' | 'left' })}
            >
              <option value="justify">Justified (Book)</option>
              <option value="left">Left / Ragged Right</option>
            </select>
          </div>
          <div>
            <label className="entity-popover-label">First-Line Indent (em)</label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="4"
              className="input"
              value={tplDraft.typography.firstLineIndentEm}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) updateTypography({ firstLineIndentEm: v });
              }}
            />
          </div>
          <div>
            <label className="entity-popover-label">Paragraph Spacing (em)</label>
            <input
              type="number"
              step="0.05"
              min="0"
              max="3"
              className="input"
              value={tplDraft.typography.paragraphSpacingEm}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) updateTypography({ paragraphSpacingEm: v });
              }}
            />
          </div>
        </div>
      </div>

      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
          <div className="design-section-title" style={{ marginBottom: 0 }}>
            {t('pag.sectionTitle')}
          </div>
          <button type="button" className="btn btn-sm" onClick={() => void onSavePagination()}>
            <Check size={13} /> {t('pag.saveRules')}
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
          <div style={{ gridColumn: 'span 2' }}>
            <label className="entity-popover-label">{t('pag.numberingMode')}</label>
            <select
              className="select"
              value={paginationDraft.numberingMode}
              onChange={(e) =>
                setPaginationDraft({
                  ...paginationDraft,
                  numberingMode: e.target.value as PageNumberingMode,
                })
              }
            >
              {NUMBERING_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(opt.labelKey)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="entity-popover-label">{t('pag.bodyStartsOn')}</label>
            <select
              className="select"
              value={paginationDraft.bodyStartOn}
              onChange={(e) =>
                setPaginationDraft({
                  ...paginationDraft,
                  bodyStartOn: e.target.value as GlobalStartRule,
                })
              }
            >
              <option value="odd">{t('pag.oddOpt')}</option>
              <option value="next">{t('pag.nextOpt')}</option>
            </select>
          </div>
          <div>
            <label className="entity-popover-label">{t('pag.partsStartOn')}</label>
            <select
              className="select"
              value={paginationDraft.partStartOn}
              onChange={(e) =>
                setPaginationDraft({
                  ...paginationDraft,
                  partStartOn: e.target.value as GlobalStartRule,
                })
              }
            >
              <option value="odd">{t('pag.oddOpt')}</option>
              <option value="next">{t('pag.nextOpt')}</option>
            </select>
          </div>
          <div>
            <label className="entity-popover-label">Footnote Numbering Scope</label>
            <select
              className="select"
              value={footnoteNumbering}
              onChange={(e) => setFootnoteNumbering(e.target.value as FootnoteNumberingMode)}
            >
              <option value="continuous">Continuous across book (1, 2, 3…)</option>
              <option value="per-chapter">Restart each chapter (1, 2…)</option>
            </select>
          </div>
          <div>
            <label className="entity-popover-label">Smart Typography Quote &amp; Dash Style</label>
            <select
              className="select"
              value={smartTypographyPreset}
              onChange={(e) => setSmartTypographyPreset(e.target.value as SmartTypographyPreset)}
            >
              <option value="auto">Auto (Follow UI / Book Language)</option>
              <option value="en">English (“…” / ‘…’ / -- → —)</option>
              <option value="de">German („…“ / ‚…‘ / -- → – / --- → —)</option>
              <option value="guillemets-fr">Guillemets («…» / -- → —)</option>
              <option value="guillemets-de">German Guillemets (»…« / -- → – / --- → —)</option>
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 6 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={smartTypographyEnabled}
                onChange={(e) => setSmartTypographyEnabled(e.target.checked)}
              />
              Enable Smart Typography in this book
            </label>
          </div>
        </div>
      </div>

      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
        <div className="design-section-title">Running Headers, Page Numbers &amp; Chapters</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: 10 }}>
          <div>
            <label className="entity-popover-label">Top Heading</label>
            <select
              className="select"
              value={tplDraft.chapters.topLevelHeading}
              onChange={(e) => updateChapters({ topLevelHeading: e.target.value as 'chapter' | 'section' })}
            >
              <option value="chapter">Book (\chapter)</option>
              <option value="section">Article (\section)</option>
            </select>
          </div>
          <div>
            <label className="entity-popover-label">{t('pag.chaptersStartOn')}</label>
            <select
              className="select"
              value={paginationDraft.chapterStartOn}
              onChange={(e) => {
                const val = e.target.value as GlobalStartRule;
                setPaginationDraft({ ...paginationDraft, chapterStartOn: val });
                updateChapters({ openOn: val === 'odd' ? 'right' : 'any' });
              }}
            >
              <option value="odd">{t('pag.oddOpt')}</option>
              <option value="next">{t('pag.nextOpt')}</option>
            </select>
          </div>
          <div>
            <label className="entity-popover-label">Chapter Top Drop (mm)</label>
            <input
              type="number"
              className="input"
              value={tplDraft.chapters.dropSpaceMm}
              onChange={(e) => updateChapters({ dropSpaceMm: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Left / Even Header</label>
            <input
              className="input"
              value={tplDraft.runningFurniture.headerLeft}
              onChange={(e) => updateFurniture({ headerLeft: e.target.value })}
              placeholder="{{author}}"
            />
          </div>
          <div>
            <label className="entity-popover-label">Right / Odd Header</label>
            <input
              className="input"
              value={tplDraft.runningFurniture.headerRight}
              onChange={(e) => updateFurniture({ headerRight: e.target.value })}
              placeholder="{{title}} or {{chapter}}"
            />
          </div>
          <div>
            <label className="entity-popover-label">Page Numbers</label>
            <select
              className="select"
              value={tplDraft.runningFurniture.pageNumbers}
              onChange={(e) => updateFurniture({ pageNumbers: e.target.value as PageNumberPlacement })}
            >
              <option value="bottom-outer">Bottom Outer</option>
              <option value="bottom-center">Bottom Center</option>
              <option value="top-outer">Top Outer</option>
              <option value="none">None</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 10 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={tplDraft.chapters.showNumbers}
              onChange={(e) => updateChapters({ showNumbers: e.target.checked })}
            />
            Show Chapter &amp; Section Numbers
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={tplDraft.runningFurniture.suppressOnChapterPages}
              onChange={(e) => updateFurniture({ suppressOnChapterPages: e.target.checked })}
            />
            Hide running headers on chapter opening pages
          </label>
        </div>
      </div>

      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
        <div className="design-section-title">Document Roles, Text-Only Parts &amp; TOC Depth</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
          <div>
            <label className="entity-popover-label">Default Folder Role</label>
            <select
              className="select"
              value={tplDraft.chapters.defaultFolderRole ?? 'chapter'}
              onChange={(e) => updateChapters({ defaultFolderRole: e.target.value as ResolvedSectionRole })}
            >
              {RESOLVED_ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="entity-popover-label">Default Top-Level Document</label>
            <select
              className="select"
              value={tplDraft.chapters.defaultTopLevelDocRole ?? 'chapter'}
              onChange={(e) => updateChapters({ defaultTopLevelDocRole: e.target.value as ResolvedSectionRole })}
            >
              {RESOLVED_ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="entity-popover-label">Default Nested Document</label>
            <select
              className="select"
              value={tplDraft.chapters.defaultNestedDocRole ?? 'section'}
              onChange={(e) => updateChapters({ defaultNestedDocRole: e.target.value as ResolvedSectionRole })}
            >
              {RESOLVED_ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="entity-popover-label">Text-Only Separator</label>
            <select
              className="select"
              value={tplDraft.chapters.continuationSeparator ?? 'none'}
              onChange={(e) => updateChapters({ continuationSeparator: e.target.value as ContinuationSeparator })}
            >
              <option value="none">Seamless (paragraph break)</option>
              <option value="blank-line">Blank space</option>
              <option value="ornament">Scene ornament (* * *)</option>
            </select>
          </div>
          {(tplDraft.chapters.continuationSeparator ?? 'none') === 'ornament' && (
            <div>
              <label className="entity-popover-label">Ornament Symbol</label>
              <input
                className="input"
                value={tplDraft.chapters.continuationOrnament ?? '* * *'}
                onChange={(e) => updateChapters({ continuationOrnament: e.target.value })}
              />
            </div>
          )}
          <div>
            <label className="entity-popover-label">TOC Depth</label>
            <select
              className="select"
              value={tplDraft.chapters.tocDepth ?? 2}
              onChange={(e) => updateChapters({ tocDepth: Number(e.target.value) as 1 | 2 | 3 })}
            >
              <option value={1}>Chapters only</option>
              <option value={2}>Chapters &amp; Sub-chapters</option>
              <option value={3}>Up to Sub-sections</option>
            </select>
          </div>
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, marginTop: 10 }}>
          <input
            type="checkbox"
            checked={tplDraft.chapters.stripContinuationHeadings ?? true}
            onChange={(e) => updateChapters({ stripContinuationHeadings: e.target.checked })}
          />
          Strip headings inside Text-Only (Part) documents during export
        </label>
      </div>
    </section>
  );
}
