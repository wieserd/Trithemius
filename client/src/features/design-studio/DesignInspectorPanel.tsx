/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { AlignJustify, BookOpen, Code2, Eye, Palette, RotateCcw, Sparkles, Type } from 'lucide-react';
import { FontSelect } from '../../components/FontSelect';
import { HtmlDesignEditor } from '../../components/HtmlDesignEditor';
import {
  BookDesignSpec,
  ChapterOpenerStyle,
  PublishingTemplate,
  QuoteStyle,
  TemplateDetail,
  TitlePageStyle,
} from '../../types';
import { applyPresetToTemplate, BOOK_DESIGN_PRESETS } from '../../utils/bookPresets';
import { InspectorTab } from './previewSamples';

interface DesignInspectorPanelProps {
  projectId: string;
  inspectorTab: InspectorTab;
  setInspectorTab: (tab: InspectorTab) => void;
  tplDraft: PublishingTemplate;
  setTplDraft: (next: PublishingTemplate) => void;
  tplDetail: TemplateDetail | null;
  design: BookDesignSpec;
  updateDesign: (patch: Partial<BookDesignSpec>) => void;
  updateTitlePage: (patch: Partial<BookDesignSpec['titlePage']>) => void;
  updateChapterOpener: (patch: Partial<BookDesignSpec['chapterOpener']>) => void;
  updateHeadings: (patch: Partial<BookDesignSpec['headings']>) => void;
  updateColors: (patch: Partial<BookDesignSpec['colors']>) => void;
  updateTypography: (patch: Partial<PublishingTemplate['typography']>) => void;
  updateChapters: (patch: Partial<PublishingTemplate['chapters']>) => void;
  onUploadHtmlDesign: (file: File, target: 'update' | 'new') => Promise<void>;
  onPreviewHtml: () => Promise<void>;
}

export function DesignInspectorPanel({
  projectId,
  inspectorTab,
  setInspectorTab,
  tplDraft,
  setTplDraft,
  tplDetail,
  design,
  updateDesign,
  updateTitlePage,
  updateChapterOpener,
  updateHeadings,
  updateColors,
  updateTypography,
  updateChapters,
  onUploadHtmlDesign,
  onPreviewHtml,
}: DesignInspectorPanelProps) {
  return (
    <aside className="design-inspector">
      <div className="design-inspector-tabs">
        {(
          [
            ['presets', 'Presets', <Sparkles size={12} key="p" />],
            ['title', 'Title', <Type size={12} key="t" />],
            ['chapter', 'Chapter', <BookOpen size={12} key="c" />],
            ['headings', 'Headers', <Type size={12} key="h" />],
            ['body', 'Text', <AlignJustify size={12} key="b" />],
            ['quotes', 'Quotes', <Eye size={12} key="q" />],
            ['colors', 'Colors', <Palette size={12} key="col" />],
            ['html', 'HTML/CSS', <Code2 size={12} key="html" />],
          ] as const
        ).map(([key, label, icon]) => (
          <button
            key={key}
            type="button"
            className={`design-insp-pill ${inspectorTab === key ? 'active' : ''}`}
            onClick={() => setInspectorTab(key)}
          >
            {icon} {label}
          </button>
        ))}
      </div>

      <div className="design-inspector-body">
        {inspectorTab === 'presets' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 13 }}>Book Design Presets</strong>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setTplDraft(applyPresetToTemplate(tplDraft, 'classic-literary'))}
              >
                <RotateCcw size={12} /> Reset
              </button>
            </div>
            {BOOK_DESIGN_PRESETS.map((preset) => {
              const active = tplDraft.design?.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`preset-card ${active ? 'active' : ''}`}
                  onClick={() => setTplDraft(applyPresetToTemplate(tplDraft, preset.id))}
                >
                  <div className="preset-swatch-row">
                    <span className="preset-swatch" style={{ background: preset.design.colors.text }} />
                    <span className="preset-swatch" style={{ background: preset.design.colors.heading }} />
                    <span className="preset-swatch" style={{ background: preset.design.colors.accent }} />
                    <span className="badge" style={{ marginLeft: 'auto', fontSize: 10 }}>
                      {preset.headingFont}
                    </span>
                  </div>
                  <strong style={{ fontSize: 13 }}>{preset.name}</strong>
                  <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{preset.tagline}</span>
                </button>
              );
            })}
          </div>
        )}

        {inspectorTab === 'title' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <strong style={{ fontSize: 13 }}>Title Page Formatting</strong>
            <div>
              <label className="entity-popover-label">Layout Style</label>
              <select
                className="select"
                value={design.titlePage.style}
                onChange={(e) => updateTitlePage({ style: e.target.value as TitlePageStyle })}
              >
                <option value="classic-centered">Classic Centered</option>
                <option value="modern-left">Modern Left-Aligned</option>
                <option value="editorial-rule">Editorial Top Rule</option>
                <option value="framed">Framed Literary Box</option>
              </select>
            </div>
            <div>
              <div className="range-row">
                <label className="entity-popover-label">Title Size</label>
                <strong>{design.titlePage.titleSizePt} pt</strong>
              </div>
              <input
                type="range"
                min={16}
                max={52}
                step={1}
                value={design.titlePage.titleSizePt}
                onChange={(e) => updateTitlePage({ titleSizePt: Number(e.target.value) })}
              />
            </div>
            <div>
              <div className="range-row">
                <label className="entity-popover-label">Subtitle Size</label>
                <strong>{design.titlePage.subtitleSizePt} pt</strong>
              </div>
              <input
                type="range"
                min={10}
                max={28}
                step={1}
                value={design.titlePage.subtitleSizePt}
                onChange={(e) => updateTitlePage({ subtitleSizePt: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="entity-popover-label">Title Ornament</label>
              <select
                className="select"
                value={design.titlePage.ornament}
                onChange={(e) => updateTitlePage({ ornament: e.target.value })}
              >
                <option value="">None</option>
                <option value="❧">Aldine Leaf (❧)</option>
                <option value="✦">Fleuron (✦)</option>
                <option value="* * *">Asterism (* * *)</option>
                <option value="—">Em Rule (—)</option>
              </select>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={design.titlePage.showRule}
                onChange={(e) => updateTitlePage({ showRule: e.target.checked })}
              />
              Show accent rule below title
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={design.titlePage.uppercaseTitle}
                onChange={(e) => updateTitlePage({ uppercaseTitle: e.target.checked })}
              />
              Uppercase title
            </label>
          </div>
        )}

        {inspectorTab === 'chapter' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <strong style={{ fontSize: 13 }}>Chapter Openers</strong>
            <div>
              <label className="entity-popover-label">Opener Style</label>
              <select
                className="select"
                value={design.chapterOpener.style}
                onChange={(e) => updateChapterOpener({ style: e.target.value as ChapterOpenerStyle })}
              >
                <option value="classic">Classic Stacked</option>
                <option value="centered-ornament">Centered + Ornament</option>
                <option value="big-number">Oversized Chapter Numeral</option>
                <option value="editorial-rule">Editorial Underline Rule</option>
                <option value="modern-sans">Clean Inline Heading</option>
              </select>
            </div>
            <div>
              <label className="entity-popover-label">Alignment</label>
              <div className="segmented-control">
                {(['left', 'center', 'right'] as const).map((al) => (
                  <button
                    key={al}
                    type="button"
                    className={`seg-btn ${design.chapterOpener.align === al ? 'active' : ''}`}
                    onClick={() => updateChapterOpener({ align: al })}
                  >
                    {al.charAt(0).toUpperCase() + al.slice(1)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="range-row">
                <label className="entity-popover-label">Chapter Heading Size</label>
                <strong>{design.chapterOpener.sizePt} pt</strong>
              </div>
              <input
                type="range"
                min={14}
                max={42}
                step={1}
                value={design.chapterOpener.sizePt}
                onChange={(e) => updateChapterOpener({ sizePt: Number(e.target.value) })}
              />
            </div>
            <div>
              <div className="range-row">
                <label className="entity-popover-label">Top Drop Space</label>
                <strong>{tplDraft.chapters.dropSpaceMm} mm</strong>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                step={2}
                value={tplDraft.chapters.dropSpaceMm}
                onChange={(e) => updateChapters({ dropSpaceMm: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="entity-popover-label">Ornament</label>
              <select
                className="select"
                value={design.chapterOpener.ornament}
                onChange={(e) => updateChapterOpener({ ornament: e.target.value })}
              >
                <option value="">None</option>
                <option value="* * *">* * *</option>
                <option value="✦ ✦ ✦">✦ ✦ ✦</option>
                <option value="❧">❧</option>
                <option value="—">—</option>
              </select>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={design.chapterOpener.dropCap}
                onChange={(e) => updateChapterOpener({ dropCap: e.target.checked })}
              />
              Drop Cap (Initiale) on first paragraph
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={design.chapterOpener.smallCaps}
                onChange={(e) => updateChapterOpener({ smallCaps: e.target.checked })}
              />
              Small Caps
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={design.chapterOpener.uppercase}
                onChange={(e) => updateChapterOpener({ uppercase: e.target.checked })}
              />
              Uppercase
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={tplDraft.chapters.showNumbers}
                onChange={(e) => updateChapters({ showNumbers: e.target.checked })}
              />
              Show Chapter Numbers
            </label>
          </div>
        )}

        {inspectorTab === 'headings' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <strong style={{ fontSize: 13 }}>Headers &amp; Subheaders (H1, H2, H3)</strong>
            <div>
              <label className="entity-popover-label">Heading Font</label>
              <FontSelect
                value={tplDraft.typography.headingFont}
                onChange={(fontFamily) => updateTypography({ headingFont: fontFamily })}
              />
            </div>
            <div>
              <div className="range-row">
                <label className="entity-popover-label">H1 / Section Size</label>
                <strong>{design.headings.h1SizePt} pt</strong>
              </div>
              <input
                type="range"
                min={11}
                max={28}
                step={0.5}
                value={design.headings.h1SizePt}
                onChange={(e) => updateHeadings({ h1SizePt: Number(e.target.value) })}
              />
            </div>
            <div>
              <div className="range-row">
                <label className="entity-popover-label">H2 / Subheader Size</label>
                <strong>{design.headings.h2SizePt} pt</strong>
              </div>
              <input
                type="range"
                min={10}
                max={22}
                step={0.5}
                value={design.headings.h2SizePt}
                onChange={(e) => updateHeadings({ h2SizePt: Number(e.target.value) })}
              />
            </div>
            <div>
              <div className="range-row">
                <label className="entity-popover-label">H3 / Minor Size</label>
                <strong>{design.headings.h3SizePt} pt</strong>
              </div>
              <input
                type="range"
                min={9.5}
                max={18}
                step={0.5}
                value={design.headings.h3SizePt}
                onChange={(e) => updateHeadings({ h3SizePt: Number(e.target.value) })}
              />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={design.headings.bold}
                onChange={(e) => updateHeadings({ bold: e.target.checked })}
              />
              Bold Headings
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={design.headings.italic}
                onChange={(e) => updateHeadings({ italic: e.target.checked })}
              />
              Italic Headings
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={design.headings.uppercase}
                onChange={(e) => updateHeadings({ uppercase: e.target.checked })}
              />
              Small Caps / Uppercase
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={design.headings.underlineRule}
                onChange={(e) => updateHeadings({ underlineRule: e.target.checked })}
              />
              Underline Rule on H1
            </label>
          </div>
        )}

        {inspectorTab === 'body' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <strong style={{ fontSize: 13 }}>Body Text, Paragraphs &amp; Scene Breaks</strong>
            <div>
              <label className="entity-popover-label">Body Font</label>
              <FontSelect
                value={tplDraft.typography.bodyFont}
                onChange={(fontFamily) => updateTypography({ bodyFont: fontFamily })}
              />
            </div>
            <div>
              <div className="range-row">
                <label className="entity-popover-label">Font Size</label>
                <strong>{tplDraft.typography.fontSizePt} pt</strong>
              </div>
              <input
                type="range"
                min={8.5}
                max={16}
                step={0.5}
                value={tplDraft.typography.fontSizePt}
                onChange={(e) => updateTypography({ fontSizePt: Number(e.target.value) })}
              />
            </div>
            <div>
              <div className="range-row">
                <label className="entity-popover-label">Line Spacing</label>
                <strong>{tplDraft.typography.lineSpacing.toFixed(2)}</strong>
              </div>
              <input
                type="range"
                min={1.05}
                max={2.0}
                step={0.05}
                value={tplDraft.typography.lineSpacing}
                onChange={(e) => updateTypography({ lineSpacing: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="entity-popover-label">Text Alignment</label>
              <div className="segmented-control">
                <button
                  type="button"
                  className={`seg-btn ${tplDraft.typography.textAlign === 'justify' ? 'active' : ''}`}
                  onClick={() => updateTypography({ textAlign: 'justify' })}
                >
                  Justified
                </button>
                <button
                  type="button"
                  className={`seg-btn ${tplDraft.typography.textAlign === 'left' ? 'active' : ''}`}
                  onClick={() => updateTypography({ textAlign: 'left' })}
                >
                  Left / Ragged
                </button>
              </div>
            </div>
            <div>
              <div className="range-row">
                <label className="entity-popover-label">First-Line Indent</label>
                <strong>{tplDraft.typography.firstLineIndentEm.toFixed(1)} em</strong>
              </div>
              <input
                type="range"
                min={0}
                max={2.5}
                step={0.1}
                value={tplDraft.typography.firstLineIndentEm}
                onChange={(e) => updateTypography({ firstLineIndentEm: Number(e.target.value) })}
              />
            </div>
            <div>
              <div className="range-row">
                <label className="entity-popover-label">Paragraph Spacing</label>
                <strong>{tplDraft.typography.paragraphSpacingEm.toFixed(2)} em</strong>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={tplDraft.typography.paragraphSpacingEm}
                onChange={(e) => updateTypography({ paragraphSpacingEm: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="entity-popover-label">Scene Break Style</label>
              <select
                className="select"
                value={tplDraft.chapters.continuationSeparator ?? 'none'}
                onChange={(e) =>
                  updateChapters({
                    continuationSeparator: e.target.value as 'none' | 'blank-line' | 'ornament',
                  })
                }
              >
                <option value="none">Seamless Paragraph</option>
                <option value="blank-line">Blank Space</option>
                <option value="ornament">Scene Ornament</option>
              </select>
            </div>
            {tplDraft.chapters.continuationSeparator === 'ornament' && (
              <div>
                <label className="entity-popover-label">Scene Ornament</label>
                <select
                  className="select"
                  value={tplDraft.chapters.continuationOrnament ?? '* * *'}
                  onChange={(e) => updateChapters({ continuationOrnament: e.target.value })}
                >
                  <option value="* * *">* * *</option>
                  <option value="✦ ✦ ✦">✦ ✦ ✦</option>
                  <option value="❧">❧</option>
                  <option value="—">—</option>
                </select>
              </div>
            )}
          </div>
        )}

        {inspectorTab === 'quotes' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong style={{ fontSize: 13 }}>Block Quote Formatting</strong>
            {(
              [
                ['italic-indent', 'Italic Indented', 'Classic literary indented quotation in italics.'],
                ['accent-bar', 'Left Accent Bar', 'Crisp vertical accent line beside indented italic text.'],
                ['tinted-box', 'Tinted Editorial Box', 'Subtle tinted callout card with left accent bar.'],
              ] as Array<[QuoteStyle, string, string]>
            ).map(([key, title, desc]) => (
              <button
                key={key}
                type="button"
                className={`preset-card ${design.quotes.style === key ? 'active' : ''}`}
                onClick={() => updateDesign({ quotes: { style: key } })}
              >
                <strong style={{ fontSize: 13 }}>{title}</strong>
                <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{desc}</span>
              </button>
            ))}
          </div>
        )}

        {inspectorTab === 'colors' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <strong style={{ fontSize: 13 }}>Book Color Palette</strong>
            <div>
              <label className="entity-popover-label">Body Text Color</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="color"
                  className="input"
                  style={{ width: 52, height: 36, padding: 3 }}
                  value={design.colors.text}
                  onChange={(e) => updateColors({ text: e.target.value })}
                />
                <code style={{ fontSize: 12 }}>{design.colors.text}</code>
              </div>
            </div>
            <div>
              <label className="entity-popover-label">Headings &amp; Author Color</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="color"
                  className="input"
                  style={{ width: 52, height: 36, padding: 3 }}
                  value={design.colors.heading}
                  onChange={(e) => updateColors({ heading: e.target.value })}
                />
                <code style={{ fontSize: 12 }}>{design.colors.heading}</code>
              </div>
            </div>
            <div>
              <label className="entity-popover-label">Accent Color (Rules, Drop Caps, Bars)</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="color"
                  className="input"
                  style={{ width: 52, height: 36, padding: 3 }}
                  value={design.colors.accent}
                  onChange={(e) => updateColors({ accent: e.target.value })}
                />
                <code style={{ fontSize: 12 }}>{design.colors.accent}</code>
              </div>
            </div>
          </div>
        )}

        {inspectorTab === 'html' && (
          <HtmlDesignEditor
            projectId={projectId}
            template={tplDraft}
            assets={tplDetail?.assets ?? []}
            onChange={setTplDraft}
            onUploadDesign={onUploadHtmlDesign}
            onPreviewHtml={onPreviewHtml}
          />
        )}
      </div>
    </aside>
  );
}
