/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { RotateCcw, Sparkles } from 'lucide-react';
import { FontSelect } from './FontSelect';
import {
  BookDesignSpec,
  ChapterOpenerStyle,
  PublishingTemplate,
  QuoteStyle,
  TitlePageStyle,
} from '../types';
import {
  applyPresetToTemplate,
  BOOK_DESIGN_PRESETS,
  DEFAULT_CLIENT_DESIGN,
} from '../utils/bookPresets';

interface BookDesignEditorProps {
  template: PublishingTemplate;
  onChange: (next: PublishingTemplate) => void;
}

export function BookDesignEditor({ template, onChange }: BookDesignEditorProps) {
  const design: BookDesignSpec = template.design ?? DEFAULT_CLIENT_DESIGN;

  const updateDesign = (patch: Partial<BookDesignSpec>) => {
    onChange({
      ...template,
      design: { ...design, ...patch, presetId: undefined },
    });
  };

  const updateColors = (patch: Partial<BookDesignSpec['colors']>) =>
    updateDesign({ colors: { ...design.colors, ...patch } });

  const updateTitlePage = (patch: Partial<BookDesignSpec['titlePage']>) =>
    updateDesign({ titlePage: { ...design.titlePage, ...patch } });

  const updateChapterOpener = (patch: Partial<BookDesignSpec['chapterOpener']>) =>
    updateDesign({ chapterOpener: { ...design.chapterOpener, ...patch } });

  const updateHeadings = (patch: Partial<BookDesignSpec['headings']>) =>
    updateDesign({ headings: { ...design.headings, ...patch } });

  const updateTypography = (patch: Partial<PublishingTemplate['typography']>) =>
    onChange({
      ...template,
      typography: { ...template.typography, ...patch },
    });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Preset Gallery */}
      <div className="design-section-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div className="design-section-title">
              <Sparkles size={13} /> Design Presets (One-Click Book Style)
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              Choose a starting aesthetic for title page, chapters, headers, quotes, and colors, then fine-tune below.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onChange(applyPresetToTemplate(template, 'classic-literary'))}
            title="Reset to Classic Literary defaults"
          >
            <RotateCcw size={12} /> Reset
          </button>
        </div>

        <div className="preset-grid">
          {BOOK_DESIGN_PRESETS.map((preset) => {
            const active = template.design?.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                className={`preset-card ${active ? 'active' : ''}`}
                onClick={() => onChange(applyPresetToTemplate(template, preset.id))}
              >
                <div className="preset-swatch-row">
                  <span className="preset-swatch" style={{ background: preset.design.colors.text }} title="Body Text" />
                  <span className="preset-swatch" style={{ background: preset.design.colors.heading }} title="Headings" />
                  <span className="preset-swatch" style={{ background: preset.design.colors.accent }} title="Accent" />
                  <span className="badge" style={{ marginLeft: 'auto', fontSize: 10 }}>
                    {preset.headingFont}
                  </span>
                </div>
                <strong style={{ fontSize: 13 }}>{preset.name}</strong>
                <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', lineHeight: 1.35 }}>
                  {preset.tagline}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. Title Page Styling */}
      <div className="design-section-card">
        <div className="design-section-title">1. Title Page Formatting</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          <div>
            <label className="entity-popover-label">Title Page Layout</label>
            <select
              className="select"
              value={design.titlePage.style}
              onChange={(e) => updateTitlePage({ style: e.target.value as TitlePageStyle })}
            >
              <option value="classic-centered">Classic Centered</option>
              <option value="modern-left">Modern Left-Aligned</option>
              <option value="editorial-rule">Editorial Top Rule</option>
              <option value="framed">Framed Box</option>
            </select>
          </div>
          <div>
            <label className="entity-popover-label">Title Size (pt)</label>
            <input
              type="number"
              className="input"
              min={14}
              max={64}
              value={design.titlePage.titleSizePt}
              onChange={(e) => updateTitlePage({ titleSizePt: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Subtitle Size (pt)</label>
            <input
              type="number"
              className="input"
              min={9}
              max={32}
              value={design.titlePage.subtitleSizePt}
              onChange={(e) => updateTitlePage({ subtitleSizePt: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Title Ornament (optional)</label>
            <input
              className="input"
              value={design.titlePage.ornament}
              onChange={(e) => updateTitlePage({ ornament: e.target.value })}
              placeholder="e.g. ❧ or ✦ or empty"
            />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={design.titlePage.showRule}
              onChange={(e) => updateTitlePage({ showRule: e.target.checked })}
            />
            Show decorative accent line under title
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={design.titlePage.uppercaseTitle}
              onChange={(e) => updateTitlePage({ uppercaseTitle: e.target.checked })}
            />
            Uppercase Book Title
          </label>
        </div>
      </div>

      {/* 2. Chapter Openers */}
      <div className="design-section-card">
        <div className="design-section-title">2. Chapter Openers</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          <div>
            <label className="entity-popover-label">Opener Style</label>
            <select
              className="select"
              value={design.chapterOpener.style}
              onChange={(e) => updateChapterOpener({ style: e.target.value as ChapterOpenerStyle })}
            >
              <option value="classic">Classic Stacked</option>
              <option value="centered-ornament">Centered + Ornament</option>
              <option value="big-number">Oversized Chapter Number</option>
              <option value="editorial-rule">Editorial Rule</option>
              <option value="modern-sans">Clean Inline Heading</option>
            </select>
          </div>
          <div>
            <label className="entity-popover-label">Alignment</label>
            <select
              className="select"
              value={design.chapterOpener.align}
              onChange={(e) => updateChapterOpener({ align: e.target.value as 'left' | 'center' | 'right' })}
            >
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </select>
          </div>
          <div>
            <label className="entity-popover-label">Chapter Title Size (pt)</label>
            <input
              type="number"
              className="input"
              min={12}
              max={48}
              value={design.chapterOpener.sizePt}
              onChange={(e) => updateChapterOpener({ sizePt: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Chapter Ornament</label>
            <input
              className="input"
              value={design.chapterOpener.ornament}
              onChange={(e) => updateChapterOpener({ ornament: e.target.value })}
              placeholder="* * * or ✦ ✦ ✦"
            />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={design.chapterOpener.dropCap}
              onChange={(e) => updateChapterOpener({ dropCap: e.target.checked })}
            />
            Drop Cap (Initiale) on first paragraph of chapter
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={design.chapterOpener.smallCaps}
              onChange={(e) => updateChapterOpener({ smallCaps: e.target.checked })}
            />
            Small Caps
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={design.chapterOpener.uppercase}
              onChange={(e) => updateChapterOpener({ uppercase: e.target.checked })}
            />
            Uppercase
          </label>
        </div>
      </div>

      {/* 3. Headers & Subheaders (H1, H2, H3) */}
      <div className="design-section-card">
        <div className="design-section-title">3. Headers & Subheaders (Heading Font + H1 / H2 / H3)</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10 }}>
          <div>
            <label className="entity-popover-label">Heading Font</label>
            <FontSelect
              value={template.typography.headingFont}
              onChange={(fontFamily) => updateTypography({ headingFont: fontFamily })}
              showSpecimen={false}
            />
          </div>
          <div>
            <label className="entity-popover-label">H1 / Section (pt)</label>
            <input
              type="number"
              step="0.5"
              className="input"
              value={design.headings.h1SizePt}
              onChange={(e) => updateHeadings({ h1SizePt: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">H2 / Subheader (pt)</label>
            <input
              type="number"
              step="0.5"
              className="input"
              value={design.headings.h2SizePt}
              onChange={(e) => updateHeadings({ h2SizePt: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">H3 / Minor (pt)</label>
            <input
              type="number"
              step="0.5"
              className="input"
              value={design.headings.h3SizePt}
              onChange={(e) => updateHeadings({ h3SizePt: Number(e.target.value) })}
            />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={design.headings.bold}
              onChange={(e) => updateHeadings({ bold: e.target.checked })}
            />
            Bold Headings
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={design.headings.italic}
              onChange={(e) => updateHeadings({ italic: e.target.checked })}
            />
            Italic Headings
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={design.headings.uppercase}
              onChange={(e) => updateHeadings({ uppercase: e.target.checked })}
            />
            Small-Caps / Uppercase
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={design.headings.underlineRule}
              onChange={(e) => updateHeadings({ underlineRule: e.target.checked })}
            />
            Underline Rule on H1
          </label>
        </div>
      </div>

      {/* 4. Body Text & Quotes */}
      <div className="design-section-card">
        <div className="design-section-title">4. Body Text, Paragraph Rhythm & Block Quotes</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10 }}>
          <div>
            <label className="entity-popover-label">Body Font</label>
            <FontSelect
              value={template.typography.bodyFont}
              onChange={(fontFamily) => updateTypography({ bodyFont: fontFamily })}
              showSpecimen={false}
            />
          </div>
          <div>
            <label className="entity-popover-label">Body Size (pt)</label>
            <input
              type="number"
              step="0.5"
              className="input"
              value={template.typography.fontSizePt}
              onChange={(e) => updateTypography({ fontSizePt: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Line Spacing</label>
            <input
              type="number"
              step="0.05"
              className="input"
              value={template.typography.lineSpacing}
              onChange={(e) => updateTypography({ lineSpacing: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Alignment</label>
            <select
              className="select"
              value={template.typography.textAlign}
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
              className="input"
              value={template.typography.firstLineIndentEm}
              onChange={(e) => updateTypography({ firstLineIndentEm: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Paragraph Gap (em)</label>
            <input
              type="number"
              step="0.1"
              className="input"
              value={template.typography.paragraphSpacingEm}
              onChange={(e) => updateTypography({ paragraphSpacingEm: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="entity-popover-label">Quote Style</label>
            <select
              className="select"
              value={design.quotes.style}
              onChange={(e) => updateDesign({ quotes: { style: e.target.value as QuoteStyle } })}
            >
              <option value="italic-indent">Italic Indented</option>
              <option value="accent-bar">Left Accent Bar</option>
              <option value="tinted-box">Tinted Editorial Box</option>
            </select>
          </div>
          <div>
            <label className="entity-popover-label">Language</label>
            <select
              className="select"
              value={template.typography.language}
              onChange={(e) => updateTypography({ language: e.target.value as 'en' | 'de' | 'fr' | 'es' })}
            >
              <option value="en">English</option>
              <option value="de">Deutsch</option>
              <option value="fr">Français</option>
              <option value="es">Español</option>
            </select>
          </div>
        </div>
      </div>

      {/* 5. Color Palette */}
      <div className="design-section-card">
        <div className="design-section-title">5. Color Palette</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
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
            <label className="entity-popover-label">Headings Color</label>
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
            <label className="entity-popover-label">Accent Color (Rules, Numbers, Quotes)</label>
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
      </div>
    </div>
  );
}
