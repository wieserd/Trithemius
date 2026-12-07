/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Minus, Plus } from 'lucide-react';
import { BookDesignSpec, PublishingTemplate } from '../../types';
import { InspectorTab } from './previewSamples';

interface DesignQuickbarProps {
  inspectorTab: InspectorTab;
  design: BookDesignSpec;
  tplDraft: PublishingTemplate;
  updateDesign: (patch: Partial<BookDesignSpec>) => void;
  updateTitlePage: (patch: Partial<BookDesignSpec['titlePage']>) => void;
  updateChapterOpener: (patch: Partial<BookDesignSpec['chapterOpener']>) => void;
  updateHeadings: (patch: Partial<BookDesignSpec['headings']>) => void;
  updateTypography: (patch: Partial<PublishingTemplate['typography']>) => void;
}

export function DesignQuickbar({
  inspectorTab,
  design,
  tplDraft,
  updateDesign,
  updateTitlePage,
  updateChapterOpener,
  updateHeadings,
  updateTypography,
}: DesignQuickbarProps) {
  return (
    <div className="design-quickbar">
      <span className="design-quickbar-label">
        {inspectorTab === 'title'
          ? 'Title Page'
          : inspectorTab === 'chapter'
          ? 'Chapter Opener'
          : inspectorTab === 'headings'
          ? 'Headers (H1–H3)'
          : inspectorTab === 'body'
          ? 'Body Text'
          : inspectorTab === 'quotes'
          ? 'Block Quotes'
          : inspectorTab === 'colors'
          ? 'Palette'
          : inspectorTab === 'html'
          ? 'HTML/CSS Mode'
          : 'Click any book element below to edit it'}
      </span>

      {inspectorTab === 'title' && (
        <>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => updateTitlePage({ titleSizePt: Math.max(16, design.titlePage.titleSizePt - 2) })}
          >
            <Minus size={12} />
          </button>
          <span style={{ fontSize: 12 }}>{design.titlePage.titleSizePt}pt</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => updateTitlePage({ titleSizePt: Math.min(54, design.titlePage.titleSizePt + 2) })}
          >
            <Plus size={12} />
          </button>
          <button
            type="button"
            className={`btn btn-sm ${design.titlePage.uppercaseTitle ? 'btn-accent' : ''}`}
            onClick={() => updateTitlePage({ uppercaseTitle: !design.titlePage.uppercaseTitle })}
          >
            AA
          </button>
          <button
            type="button"
            className={`btn btn-sm ${design.titlePage.showRule ? 'btn-accent' : ''}`}
            onClick={() => updateTitlePage({ showRule: !design.titlePage.showRule })}
          >
            Rule
          </button>
        </>
      )}

      {inspectorTab === 'chapter' && (
        <>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => updateChapterOpener({ sizePt: Math.max(14, design.chapterOpener.sizePt - 1) })}
          >
            <Minus size={12} />
          </button>
          <span style={{ fontSize: 12 }}>{design.chapterOpener.sizePt}pt</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => updateChapterOpener({ sizePt: Math.min(42, design.chapterOpener.sizePt + 1) })}
          >
            <Plus size={12} />
          </button>
          <button
            type="button"
            className={`btn btn-sm ${design.chapterOpener.align === 'left' ? 'btn-accent' : ''}`}
            onClick={() => updateChapterOpener({ align: 'left' })}
          >
            <AlignLeft size={12} />
          </button>
          <button
            type="button"
            className={`btn btn-sm ${design.chapterOpener.align === 'center' ? 'btn-accent' : ''}`}
            onClick={() => updateChapterOpener({ align: 'center' })}
          >
            <AlignCenter size={12} />
          </button>
          <button
            type="button"
            className={`btn btn-sm ${design.chapterOpener.align === 'right' ? 'btn-accent' : ''}`}
            onClick={() => updateChapterOpener({ align: 'right' })}
          >
            <AlignRight size={12} />
          </button>
          <button
            type="button"
            className={`btn btn-sm ${design.chapterOpener.dropCap ? 'btn-accent' : ''}`}
            onClick={() => updateChapterOpener({ dropCap: !design.chapterOpener.dropCap })}
          >
            Drop Cap
          </button>
        </>
      )}

      {inspectorTab === 'headings' && (
        <>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => updateHeadings({ h1SizePt: Math.max(11, design.headings.h1SizePt - 0.5) })}
          >
            <Minus size={12} />
          </button>
          <span style={{ fontSize: 12 }}>H1: {design.headings.h1SizePt}pt</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => updateHeadings({ h1SizePt: Math.min(28, design.headings.h1SizePt + 0.5) })}
          >
            <Plus size={12} />
          </button>
          <button
            type="button"
            className={`btn btn-sm ${design.headings.bold ? 'btn-accent' : ''}`}
            onClick={() => updateHeadings({ bold: !design.headings.bold })}
          >
            <strong>B</strong>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${design.headings.italic ? 'btn-accent' : ''}`}
            onClick={() => updateHeadings({ italic: !design.headings.italic })}
          >
            <em>I</em>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${design.headings.underlineRule ? 'btn-accent' : ''}`}
            onClick={() => updateHeadings({ underlineRule: !design.headings.underlineRule })}
          >
            Rule
          </button>
        </>
      )}

      {inspectorTab === 'body' && (
        <>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              updateTypography({ fontSizePt: Math.max(8, Number((tplDraft.typography.fontSizePt - 0.5).toFixed(1))) })
            }
          >
            <Minus size={12} />
          </button>
          <span style={{ fontSize: 12 }}>{tplDraft.typography.fontSizePt}pt</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              updateTypography({ fontSizePt: Math.min(18, Number((tplDraft.typography.fontSizePt + 0.5).toFixed(1))) })
            }
          >
            <Plus size={12} />
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tplDraft.typography.textAlign === 'justify' ? 'btn-accent' : ''}`}
            onClick={() => updateTypography({ textAlign: 'justify' })}
          >
            <AlignJustify size={12} />
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tplDraft.typography.textAlign === 'left' ? 'btn-accent' : ''}`}
            onClick={() => updateTypography({ textAlign: 'left' })}
          >
            <AlignLeft size={12} />
          </button>
          <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            Leading: {tplDraft.typography.lineSpacing.toFixed(2)}
          </span>
        </>
      )}

      {inspectorTab === 'quotes' && (
        <>
          {(['italic-indent', 'accent-bar', 'tinted-box'] as const).map((qs) => (
            <button
              key={qs}
              type="button"
              className={`btn btn-sm ${design.quotes.style === qs ? 'btn-accent' : ''}`}
              onClick={() => updateDesign({ quotes: { style: qs } })}
            >
              {qs === 'italic-indent' ? 'Italic' : qs === 'accent-bar' ? 'Accent Bar' : 'Tinted Box'}
            </button>
          ))}
        </>
      )}
    </div>
  );
}
