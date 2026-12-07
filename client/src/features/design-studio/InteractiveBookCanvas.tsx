/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { BookDesignSpec, ProjectMeta, PublishingTemplate } from '../../types';
import { resolveBookTitle } from '../../utils/bookStructure';
import { InspectorTab, PreviewSampleData } from './previewSamples';

interface InteractiveBookCanvasProps {
  project: ProjectMeta;
  tplDraft: PublishingTemplate;
  design: BookDesignSpec;
  inspectorTab: InspectorTab;
  setInspectorTab: (tab: InspectorTab) => void;
  sample: PreviewSampleData | null;
  bodyFontCss: string;
  headingFontCss: string;
  aspectRatio: string;
  titleImgUrl: string | null;
}

export function InteractiveBookCanvas({
  project,
  tplDraft,
  design,
  inspectorTab,
  setInspectorTab,
  sample,
  bodyFontCss,
  headingFontCss,
  aspectRatio,
  titleImgUrl,
}: InteractiveBookCanvasProps) {
  return (
    <div className="design-spread-scroll">
      {tplDraft.renderMode === 'html' && tplDraft.customHtml?.css && <style>{tplDraft.customHtml.css}</style>}
      <div className="design-spread-grid">
        {/* LEFT PAGE: Title Page */}
        <div
          className={`design-book-page design-editable ${inspectorTab === 'title' ? 'is-selected' : ''}`}
          style={{
            aspectRatio,
            fontFamily: bodyFontCss,
            color: design.colors.text,
            border: design.titlePage.style === 'framed' ? `1.5px solid ${design.colors.accent}` : undefined,
          }}
          onClick={() => setInspectorTab('title')}
        >
          <span className="design-element-tag">Title Page</span>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              height: '100%',
              textAlign:
                design.titlePage.style === 'modern-left' || design.titlePage.style === 'editorial-rule'
                  ? 'left'
                  : 'center',
              padding: design.titlePage.style === 'framed' ? 14 : 6,
              border: design.titlePage.style === 'framed' ? `1px solid ${design.colors.accent}` : 'none',
            }}
          >
            <div>
              {design.titlePage.style === 'editorial-rule' && (
                <div style={{ height: 3, background: design.colors.accent, marginBottom: 18 }} />
              )}
              <div
                style={{
                  fontFamily: headingFontCss,
                  fontSize: `${Math.round(design.titlePage.titleSizePt * 0.92)}px`,
                  fontWeight: 700,
                  lineHeight: 1.15,
                  color: design.colors.heading,
                  textTransform: design.titlePage.uppercaseTitle ? 'uppercase' : 'none',
                  letterSpacing: design.titlePage.uppercaseTitle ? '0.06em' : '0',
                  marginTop: 22,
                }}
              >
                {resolveBookTitle(project)}
              </div>
              {project.settings.bookMeta?.subtitle && (
                <div
                  style={{
                    fontFamily: headingFontCss,
                    fontSize: `${Math.round(design.titlePage.subtitleSizePt * 0.95)}px`,
                    fontStyle: 'italic',
                    marginTop: 8,
                    color: design.colors.text,
                  }}
                >
                  {project.settings.bookMeta.subtitle}
                </div>
              )}
              {design.titlePage.showRule && (
                <div
                  style={{
                    width:
                      design.titlePage.style === 'modern-left' || design.titlePage.style === 'editorial-rule'
                        ? '36%'
                        : '44%',
                    height: 1.5,
                    background: design.colors.accent,
                    margin:
                      design.titlePage.style === 'modern-left' || design.titlePage.style === 'editorial-rule'
                        ? '14px 0'
                        : '14px auto',
                  }}
                />
              )}
              {design.titlePage.ornament?.trim() && (
                <div style={{ color: design.colors.accent, fontSize: 16, marginTop: 10 }}>
                  {design.titlePage.ornament}
                </div>
              )}
              {titleImgUrl && (
                <img
                  src={titleImgUrl}
                  alt={resolveBookTitle(project)}
                  style={{
                    maxWidth: '42%',
                    maxHeight: 90,
                    objectFit: 'contain',
                    margin:
                      design.titlePage.style === 'modern-left' || design.titlePage.style === 'editorial-rule'
                        ? '12px 0'
                        : '12px auto',
                    display: 'block',
                  }}
                />
              )}
            </div>

            <div style={{ paddingBottom: 10 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: design.colors.heading }}>
                {project.author || 'Author Name'}
              </div>
              {(project.settings.bookMeta?.publisher || project.settings.bookMeta?.edition) && (
                <div style={{ fontSize: 11, opacity: 0.72, marginTop: 4 }}>
                  {[project.settings.bookMeta?.publisher, project.settings.bookMeta?.edition]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT PAGE: Interactive Chapter Spread */}
        <div
          className="design-book-page"
          style={{
            aspectRatio,
            fontFamily: bodyFontCss,
            color: design.colors.text,
            fontSize: `${(tplDraft.typography.fontSizePt * 1.06).toFixed(1)}px`,
            lineHeight: tplDraft.typography.lineSpacing,
            textAlign: tplDraft.typography.textAlign,
          }}
        >
          <div
            className={`design-editable ${inspectorTab === 'chapter' ? 'is-selected' : ''}`}
            style={{
              textAlign: design.chapterOpener.style === 'centered-ornament' ? 'center' : design.chapterOpener.align,
              paddingTop: Math.min(26, Math.max(4, Math.round(tplDraft.chapters.dropSpaceMm * 0.65))),
              marginBottom: 14,
            }}
            onClick={(e) => {
              e.stopPropagation();
              setInspectorTab('chapter');
            }}
          >
            <span className="design-element-tag">Chapter Opener</span>
            {tplDraft.chapters.showNumbers !== false && (
              <div
                style={{
                  fontFamily: headingFontCss,
                  color: design.colors.accent,
                  fontSize: design.chapterOpener.style === 'big-number' ? 34 : 10,
                  fontWeight: design.chapterOpener.style === 'big-number' ? 700 : 600,
                  letterSpacing: design.chapterOpener.style === 'big-number' ? 0 : '0.14em',
                  textTransform: design.chapterOpener.style === 'big-number' ? 'none' : 'uppercase',
                  lineHeight: 1.05,
                  marginBottom: 4,
                }}
              >
                {design.chapterOpener.style === 'big-number' ? '1' : 'Chapter 1'}
              </div>
            )}
            <div
              style={{
                fontFamily: headingFontCss,
                fontSize: `${Math.round(design.chapterOpener.sizePt * 0.9)}px`,
                fontWeight: design.chapterOpener.style === 'centered-ornament' ? 500 : 700,
                lineHeight: 1.18,
                color: design.colors.heading,
                textTransform: design.chapterOpener.uppercase ? 'uppercase' : 'none',
                fontVariant: design.chapterOpener.smallCaps ? 'small-caps' : 'normal',
              }}
            >
              {sample?.chapterTitle}
            </div>
            {design.chapterOpener.style === 'editorial-rule' && (
              <div style={{ height: 1.5, background: design.colors.accent, marginTop: 8 }} />
            )}
            {design.chapterOpener.style === 'centered-ornament' && design.chapterOpener.ornament && (
              <div style={{ color: design.colors.accent, fontSize: 11, marginTop: 6 }}>
                {design.chapterOpener.ornament}
              </div>
            )}
          </div>

          <div
            className={`design-editable ${inspectorTab === 'body' ? 'is-selected' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setInspectorTab('body');
            }}
          >
            <span className="design-element-tag">Body Text</span>
            {sample?.paragraphs.slice(0, 2).map((para, idx) => (
              <p
                key={idx}
                className={idx === 0 && design.chapterOpener.dropCap ? 'preview-dropcap' : ''}
                style={
                  {
                    '--accent-dropcap': design.colors.accent,
                    marginTop: 0,
                    marginBottom: `${tplDraft.typography.paragraphSpacingEm}em`,
                    textIndent:
                      idx === 0 && design.chapterOpener.dropCap
                        ? 0
                        : idx === 0
                        ? 0
                        : `${tplDraft.typography.firstLineIndentEm}em`,
                  } as React.CSSProperties
                }
              >
                {para}
              </p>
            ))}
          </div>

          <div
            className={`design-editable ${inspectorTab === 'body' ? 'is-selected' : ''}`}
            style={{
              textAlign: 'center',
              color: design.colors.accent,
              fontSize: 12,
              letterSpacing: '0.18em',
              margin: '8px 0',
              padding: '2px 0',
            }}
            onClick={(e) => {
              e.stopPropagation();
              setInspectorTab('body');
            }}
          >
            <span className="design-element-tag">Scene Break</span>
            {tplDraft.chapters.continuationSeparator === 'ornament'
              ? tplDraft.chapters.continuationOrnament || '* * *'
              : tplDraft.chapters.continuationSeparator === 'blank-line'
              ? '•   •   •'
              : '·'}
          </div>

          <div
            className={`design-editable ${inspectorTab === 'headings' ? 'is-selected' : ''}`}
            style={{ marginTop: 6, marginBottom: 6 }}
            onClick={(e) => {
              e.stopPropagation();
              setInspectorTab('headings');
            }}
          >
            <span className="design-element-tag">Headers (H1–H3)</span>
            <div
              style={{
                fontFamily: headingFontCss,
                fontSize: `${Math.round(design.headings.h1SizePt * 0.92)}px`,
                color: design.colors.heading,
                fontWeight: design.headings.bold ? 700 : 400,
                fontStyle: design.headings.italic ? 'italic' : 'normal',
                textTransform: design.headings.uppercase ? 'uppercase' : 'none',
                borderBottom: design.headings.underlineRule ? `1px solid ${design.colors.accent}` : 'none',
                paddingBottom: design.headings.underlineRule ? 2 : 0,
              }}
            >
              {sample?.subheading}
            </div>
          </div>

          <div
            className={`design-editable ${inspectorTab === 'quotes' ? 'is-selected' : ''}`}
            style={{
              marginTop: 8,
              fontStyle: 'italic',
              textIndent: 0,
              padding:
                design.quotes.style === 'tinted-box'
                  ? '8px 10px'
                  : design.quotes.style === 'accent-bar'
                  ? '2px 0 2px 10px'
                  : '2px 14px',
              borderLeft:
                design.quotes.style === 'accent-bar' || design.quotes.style === 'tinted-box'
                  ? `2.5px solid ${design.colors.accent}`
                  : 'none',
              background:
                design.quotes.style === 'tinted-box' ? 'rgba(47, 93, 138, 0.07)' : 'transparent',
              borderRadius: design.quotes.style === 'tinted-box' ? 4 : 0,
            }}
            onClick={(e) => {
              e.stopPropagation();
              setInspectorTab('quotes');
            }}
          >
            <span className="design-element-tag">Block Quote</span>
            {sample?.quote}
          </div>
        </div>
      </div>
    </div>
  );
}
