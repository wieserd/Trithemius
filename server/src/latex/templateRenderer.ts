/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import {
  ContinuationSeparator,
  PagePreset,
  PublishingTemplate,
  RenderMode,
  ResolvedSectionRole,
} from '../types.js';
import { VALID_RESOLVED_ROLES, VALID_SEPARATORS } from './sectionRoles.js';
import { normalizeBookDesign } from './bookPresets.js';

export const TRIM_PRESETS: Record<
  Exclude<PagePreset, 'custom'>,
  { label: string; width: number; height: number; unit: 'mm' | 'in' }
> = {
  '6x9in': { label: '6 × 9 in (KDP / Trade Paperback)', width: 152.4, height: 228.6, unit: 'mm' },
  '5x8in': { label: '5 × 8 in (Pocket Paperback)', width: 127, height: 203.2, unit: 'mm' },
  '5.5x8.5in': { label: '5.5 × 8.5 in (Digest Paperback)', width: 139.7, height: 215.9, unit: 'mm' },
  a5: { label: 'A5 (148 × 210 mm)', width: 148, height: 210, unit: 'mm' },
  a4: { label: 'A4 (210 × 297 mm)', width: 210, height: 297, unit: 'mm' },
  letter: { label: 'US Letter (8.5 × 11 in)', width: 8.5, height: 11, unit: 'in' },
};

function expandFurniture(raw: string): string {
  return raw
    .replaceAll('{{title}}', '%%TRITHEMIUS_TITLE%%')
    .replaceAll('{{author}}', '%%TRITHEMIUS_AUTHOR%%')
    .replaceAll('{{chapter}}', '\\nouppercase{\\leftmark}')
    .trim();
}

function sanitizeTexDimension(n: number, unit: 'mm' | 'in', min = 0): string {
  const safe = Number.isFinite(n) ? Math.max(min, Number(n.toFixed(3))) : min;
  return `${safe}${unit}`;
}

export function normalizePublishingTemplate(
  raw: Partial<PublishingTemplate> & { engine?: string; topLevelHeading?: string; mainTex?: string }
): PublishingTemplate {
  const preset = (raw.page?.preset ?? '6x9in') as PagePreset;
  const presetSpec = preset !== 'custom' && TRIM_PRESETS[preset] ? TRIM_PRESETS[preset] : TRIM_PRESETS['6x9in'];
  const unit: 'mm' | 'in' = raw.page?.unit === 'in' ? 'in' : 'mm';

  const engine =
    raw.advanced?.engine ??
    (raw.engine === 'lualatex' || raw.engine === 'pdflatex' ? raw.engine : 'xelatex');

  const topLevelHeading =
    raw.chapters?.topLevelHeading ??
    (raw.topLevelHeading === 'section' ? 'section' : 'chapter');

  const defaultTopRole: ResolvedSectionRole = topLevelHeading === 'chapter' ? 'chapter' : 'section';
  const rawFolderRole = raw.chapters?.defaultFolderRole;
  const rawTopDocRole = raw.chapters?.defaultTopLevelDocRole;
  const rawNestedDocRole = raw.chapters?.defaultNestedDocRole;
  const rawSep = raw.chapters?.continuationSeparator;
  const renderMode: RenderMode = raw.renderMode === 'html' ? 'html' : 'latex';

  return {
    schemaVersion: 1,
    id: String(raw.id || 'custom-template'),
    name: String(raw.name || 'Custom Template'),
    description: String(raw.description || ''),
    renderMode,
    design: normalizeBookDesign(raw.design),
    ...(raw.customHtml && (raw.customHtml.html || raw.customHtml.css)
      ? {
          customHtml: {
            ...(raw.customHtml.html ? { html: String(raw.customHtml.html) } : {}),
            ...(raw.customHtml.css ? { css: String(raw.customHtml.css) } : {}),
          },
        }
      : {}),
    page: {
      preset,
      width: Number(raw.page?.width ?? presetSpec.width),
      height: Number(raw.page?.height ?? presetSpec.height),
      unit: raw.page?.unit ?? presetSpec.unit ?? unit,
      twoSided: raw.page?.twoSided ?? true,
      margins: {
        inner: Number(raw.page?.margins?.inner ?? 19),
        outer: Number(raw.page?.margins?.outer ?? 15),
        top: Number(raw.page?.margins?.top ?? 18),
        bottom: Number(raw.page?.margins?.bottom ?? 20),
      },
      bleed: Number(raw.page?.bleed ?? 0),
    },
    typography: {
      bodyFont: String(raw.typography?.bodyFont ?? 'Baskerville'),
      headingFont: String(raw.typography?.headingFont ?? raw.typography?.bodyFont ?? 'Baskerville'),
      fontSizePt: Number(raw.typography?.fontSizePt ?? 11),
      lineSpacing: Number(raw.typography?.lineSpacing ?? 1.3),
      textAlign: raw.typography?.textAlign === 'left' ? 'left' : 'justify',
      firstLineIndentEm: Number(raw.typography?.firstLineIndentEm ?? 1.2),
      paragraphSpacingEm: Number(raw.typography?.paragraphSpacingEm ?? 0),
      language:
        raw.typography?.language === 'de' ||
        raw.typography?.language === 'fr' ||
        raw.typography?.language === 'es'
          ? raw.typography.language
          : 'en',
    },
    chapters: {
      topLevelHeading,
      openOn: raw.chapters?.openOn === 'any' ? 'any' : 'right',
      showNumbers: raw.chapters?.showNumbers ?? true,
      dropSpaceMm: Number(raw.chapters?.dropSpaceMm ?? 24),
      tocDepth: raw.chapters?.tocDepth === 1 || raw.chapters?.tocDepth === 3 ? raw.chapters.tocDepth : 2,
      defaultFolderRole:
        rawFolderRole && VALID_RESOLVED_ROLES.has(rawFolderRole as ResolvedSectionRole)
          ? (rawFolderRole as ResolvedSectionRole)
          : defaultTopRole,
      defaultTopLevelDocRole:
        rawTopDocRole && VALID_RESOLVED_ROLES.has(rawTopDocRole as ResolvedSectionRole)
          ? (rawTopDocRole as ResolvedSectionRole)
          : defaultTopRole,
      defaultNestedDocRole:
        rawNestedDocRole && VALID_RESOLVED_ROLES.has(rawNestedDocRole as ResolvedSectionRole)
          ? (rawNestedDocRole as ResolvedSectionRole)
          : 'section',
      continuationSeparator:
        rawSep && VALID_SEPARATORS.has(rawSep as ContinuationSeparator)
          ? (rawSep as ContinuationSeparator)
          : 'none',
      continuationOrnament: String(raw.chapters?.continuationOrnament ?? '* * *'),
      stripContinuationHeadings: raw.chapters?.stripContinuationHeadings ?? true,
    },
    runningFurniture: {
      headerLeft: String(raw.runningFurniture?.headerLeft ?? '{{author}}'),
      headerRight: String(raw.runningFurniture?.headerRight ?? '{{title}}'),
      pageNumbers: raw.runningFurniture?.pageNumbers ?? 'bottom-outer',
      suppressOnChapterPages: raw.runningFurniture?.suppressOnChapterPages ?? true,
    },
    epub: {
      chapterSplitLevel: raw.epub?.chapterSplitLevel === 2 ? 2 : 1,
      customCss: String(raw.epub?.customCss ?? ''),
    },
    advanced: {
      engine,
      customLatexPreamble: String(raw.advanced?.customLatexPreamble ?? ''),
      ...(raw.advanced?.overrideMainTex ? { overrideMainTex: raw.advanced.overrideMainTex } : {}),
    },
    scope: raw.scope,
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

function texHex(hex: string | undefined, fallback: string): string {
  const clean = (hex ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  return fallback;
}

function texSafeInline(str: string): string {
  return str
    .replace(/\\/g, '')
    .replace(/[{}#$%&_^~]/g, '')
    .trim();
}

export function generateMainTexFromTemplate(tpl: PublishingTemplate): string {
  if (tpl.advanced.overrideMainTex?.trim()) {
    return tpl.advanced.overrideMainTex;
  }

  const design = normalizeBookDesign(tpl.design);
  const isBook = tpl.chapters.topLevelHeading === 'chapter';
  const docClass = isBook ? 'book' : 'article';
  const basePt = tpl.typography.fontSizePt <= 10.2 ? '10pt' : tpl.typography.fontSizePt >= 11.6 ? '12pt' : '11pt';
  const sideOpt = tpl.page.twoSided ? 'twoside' : 'oneside';
  const classOpts = [basePt, sideOpt];
  if (isBook) {
    classOpts.push(tpl.chapters.openOn === 'right' ? 'openright' : 'openany');
  }

  const unit = tpl.page.unit;
  const bleed = Math.max(0, tpl.page.bleed || 0);
  const paperW = sanitizeTexDimension(tpl.page.width + bleed * 2, unit, 1);
  const paperH = sanitizeTexDimension(tpl.page.height + bleed * 2, unit, 1);
  const mInner = sanitizeTexDimension(tpl.page.margins.inner + bleed, unit, 0);
  const mOuter = sanitizeTexDimension(tpl.page.margins.outer + bleed, unit, 0);
  const mTop = sanitizeTexDimension(tpl.page.margins.top + bleed, unit, 0);
  const mBottom = sanitizeTexDimension(tpl.page.margins.bottom + bleed, unit, 0);

  const lines: string[] = [
    `\\documentclass[${classOpts.join(',')}]{${docClass}}`,
    `\\usepackage[paperwidth=${paperW},paperheight=${paperH},inner=${mInner},outer=${mOuter},top=${mTop},bottom=${mBottom}]{geometry}`,
  ];

  const bodyFont = tpl.typography.bodyFont.trim() || 'Baskerville';
  const headingFont = (tpl.typography.headingFont || bodyFont).trim() || bodyFont;

  if (tpl.advanced.engine !== 'pdflatex') {
    lines.push('\\usepackage{fontspec}');
    lines.push(`\\setmainfont{${bodyFont}}`);
    lines.push(`\\newfontfamily\\trithHeadingFont{${headingFont}}`);
  } else {
    lines.push('\\usepackage[T1]{fontenc}');
    lines.push('\\newcommand{\\trithHeadingFont}{}');
  }

  const babelLangMap: Record<string, string> = {
    en: 'english',
    de: 'ngerman',
    fr: 'french',
    es: 'spanish',
  };
  lines.push(`\\usepackage[${babelLangMap[tpl.typography.language] ?? 'english'}]{babel}`);
  lines.push('\\usepackage{setspace}');
  lines.push('\\usepackage{fancyhdr}');
  lines.push('\\usepackage{titlesec}');
  lines.push('\\usepackage{ragged2e}');
  lines.push('\\usepackage{xcolor}');
  lines.push('\\usepackage{graphicx}');
  lines.push('\\usepackage{framed}');
  if (design.chapterOpener.dropCap) {
    lines.push('\\usepackage{lettrine}');
  }
  lines.push('\\usepackage[normalem]{ulem}');
  lines.push('\\usepackage[hidelinks]{hyperref}');
  lines.push('');

  // Book color palette
  lines.push(`\\definecolor{trithText}{HTML}{${texHex(design.colors.text, '1E1B18')}}`);
  lines.push(`\\definecolor{trithHead}{HTML}{${texHex(design.colors.heading, '1E1B18')}}`);
  lines.push(`\\definecolor{trithAccent}{HTML}{${texHex(design.colors.accent, '7A5C3E')}}`);
  lines.push('\\colorlet{shadecolor}{trithAccent!8!white}');
  lines.push('');

  // Typography & paragraph rhythm
  lines.push(`\\setstretch{${Number(tpl.typography.lineSpacing || 1.25).toFixed(2)}}`);
  lines.push(`\\setlength{\\parindent}{${Number(tpl.typography.firstLineIndentEm ?? 1.2)}em}`);
  lines.push(`\\setlength{\\parskip}{${Number(tpl.typography.paragraphSpacingEm ?? 0)}em}`);
  lines.push('\\widowpenalty=10000');
  lines.push('\\clubpenalty=10000');

  if (Math.abs(tpl.typography.fontSizePt - parseInt(basePt, 10)) > 0.15) {
    const leading = (tpl.typography.fontSizePt * 1.2).toFixed(2);
    lines.push(`\\AtBeginDocument{\\fontsize{${tpl.typography.fontSizePt}pt}{${leading}pt}\\selectfont\\color{trithText}}`);
  } else {
    lines.push('\\AtBeginDocument{\\color{trithText}}');
  }

  if (!tpl.chapters.showNumbers) {
    lines.push('\\setcounter{secnumdepth}{-1}');
  }

  const tocDepthSetting = tpl.chapters.tocDepth === 1 || tpl.chapters.tocDepth === 3 ? tpl.chapters.tocDepth : 2;
  const texTocDepth = isBook ? tocDepthSetting - 1 : tocDepthSetting;
  lines.push(`\\setcounter{tocdepth}{${texTocDepth}}`);

  // Chapter opener styling
  const co = design.chapterOpener;
  const coSize = Math.max(14, co.sizePt || 22);
  const coLead = (coSize * 1.18).toFixed(1);
  const coAlignCmd = co.align === 'center' ? '\\centering' : co.align === 'right' ? '\\raggedleft' : '\\raggedright';
  const coCaseCmd = co.uppercase ? '\\MakeUppercase' : co.smallCaps ? '\\scshape' : '';
  const coOrn = texSafeInline(co.ornament || '* * *');

  if (isBook) {
    const drop = Math.max(0, tpl.chapters.dropSpaceMm || 0);
    if (co.style === 'centered-ornament') {
      lines.push(
        `\\titleformat{\\chapter}[display]{\\trithHeadingFont\\centering\\color{trithHead}}{\\small\\color{trithAccent}${tpl.chapters.showNumbers ? '\\thechapter' : coOrn}}{6pt}{\\fontsize{${coSize}pt}{${coLead}pt}\\selectfont${co.smallCaps ? '\\scshape' : ''}${co.uppercase ? '\\MakeUppercase' : ''}}[\\vspace{6pt}\\small\\color{trithAccent}${coOrn}]`
      );
    } else if (co.style === 'big-number') {
      lines.push(
        `\\titleformat{\\chapter}[display]{\\trithHeadingFont${coAlignCmd}\\color{trithHead}}{${tpl.chapters.showNumbers ? '\\fontsize{44pt}{46pt}\\selectfont\\bfseries\\color{trithAccent}\\thechapter' : ''}}{4pt}{\\fontsize{${coSize}pt}{${coLead}pt}\\selectfont\\bfseries${coCaseCmd}}`
      );
    } else if (co.style === 'editorial-rule') {
      lines.push(
        `\\titleformat{\\chapter}[display]{\\trithHeadingFont${coAlignCmd}\\color{trithHead}}{${tpl.chapters.showNumbers ? '\\small\\scshape\\color{trithAccent}\\chaptername\\ \\thechapter' : ''}}{4pt}{\\fontsize{${coSize}pt}{${coLead}pt}\\selectfont\\bfseries${coCaseCmd}}[{\\color{trithAccent}\\vspace{5pt}\\titlerule[0.8pt]}]`
      );
    } else if (co.style === 'modern-sans') {
      lines.push(
        `\\titleformat{\\chapter}[hang]{\\trithHeadingFont${coAlignCmd}\\fontsize{${coSize}pt}{${coLead}pt}\\selectfont\\bfseries\\color{trithHead}${coCaseCmd}}{${tpl.chapters.showNumbers ? '{\\color{trithAccent}\\thechapter}\\hspace{0.5em}' : ''}}{0pt}{}`
      );
    } else {
      lines.push(
        `\\titleformat{\\chapter}[display]{\\trithHeadingFont${coAlignCmd}\\color{trithHead}}{${tpl.chapters.showNumbers ? '\\large\\color{trithAccent}\\chaptername\\ \\thechapter' : ''}}{8pt}{\\fontsize{${coSize}pt}{${coLead}pt}\\selectfont\\bfseries${coCaseCmd}}`
      );
    }
    lines.push(`\\titlespacing*{\\chapter}{0pt}{${drop}mm}{12mm}`);
  }

  // H1, H2, H3 styling
  const hd = design.headings;
  const hdWeight = `${hd.bold ? '\\bfseries' : '\\normalfont'}${hd.italic ? '\\itshape' : ''}${hd.uppercase ? '\\scshape' : ''}`;
  const hdRule = hd.underlineRule ? '[{\\color{trithAccent}\\vspace{2pt}\\titlerule[0.4pt]}]' : '';
  const numSep = tpl.chapters.showNumbers ? '\\thesection\\hspace{0.5em}' : '';
  const subNumSep = tpl.chapters.showNumbers ? '\\thesubsection\\hspace{0.5em}' : '';
  const s1 = Math.max(11, hd.h1SizePt || 16);
  const s2 = Math.max(10, hd.h2SizePt || 13.5);
  const s3 = Math.max(9.5, hd.h3SizePt || 11.5);

  lines.push(
    `\\titleformat{\\section}{\\trithHeadingFont\\fontsize{${s1}pt}{${(s1 * 1.22).toFixed(1)}pt}\\selectfont${hdWeight}\\color{trithHead}}{${numSep}}{0pt}{}${hdRule}`
  );
  lines.push(
    `\\titleformat{\\subsection}{\\trithHeadingFont\\fontsize{${s2}pt}{${(s2 * 1.22).toFixed(1)}pt}\\selectfont${hdWeight}\\color{trithHead}}{${subNumSep}}{0pt}{}`
  );
  lines.push(
    `\\titleformat{\\subsubsection}{\\trithHeadingFont\\fontsize{${s3}pt}{${(s3 * 1.22).toFixed(1)}pt}\\selectfont${hdWeight}\\color{trithHead}}{}{0pt}{}`
  );

  // Quote style
  if (design.quotes.style === 'accent-bar') {
    lines.push(
      '\\renewenvironment{quote}{\\def\\FrameCommand{\\hspace{0.8em}{\\color{trithAccent}\\vrule width 2.2pt}\\hspace{0.9em}}\\MakeFramed{\\advance\\hsize-\\width\\FrameRestore}\\noindent\\itshape}{\\endMakeFramed}'
    );
  } else if (design.quotes.style === 'tinted-box') {
    lines.push('\\renewenvironment{quote}{\\begin{shaded}\\noindent\\itshape}{\\end{shaded}}');
  } else {
    lines.push(
      '\\renewenvironment{quote}{\\list{}{\\rightmargin\\leftmargin}\\item\\relax\\itshape}{\\endlist}'
    );
  }

  // Running headers & page numbers
  lines.push('');
  lines.push('\\pagestyle{fancy}');
  lines.push('\\fancyhf{}');
  const hLeft = expandFurniture(tpl.runningFurniture.headerLeft);
  const hRight = expandFurniture(tpl.runningFurniture.headerRight);
  if (tpl.page.twoSided) {
    if (hLeft) lines.push(`\\fancyhead[LE]{\\small\\textit{${hLeft}}}`);
    if (hRight) lines.push(`\\fancyhead[RO]{\\small\\textit{${hRight}}}`);
  } else {
    if (hLeft) lines.push(`\\fancyhead[L]{\\small\\textit{${hLeft}}}`);
    if (hRight) lines.push(`\\fancyhead[R]{\\small\\textit{${hRight}}}`);
  }

  const pn = tpl.runningFurniture.pageNumbers;
  if (pn === 'bottom-center') {
    lines.push('\\fancyfoot[C]{\\small\\thepage}');
  } else if (pn === 'bottom-outer') {
    lines.push(tpl.page.twoSided ? '\\fancyfoot[LE,RO]{\\small\\thepage}' : '\\fancyfoot[R]{\\small\\thepage}');
  } else if (pn === 'top-outer') {
    lines.push(tpl.page.twoSided ? '\\fancyhead[LE,RO]{\\small\\thepage}' : '\\fancyhead[R]{\\small\\thepage}');
  }

  if (!hLeft && !hRight && pn !== 'top-outer') {
    lines.push('\\renewcommand{\\headrulewidth}{0pt}');
  } else {
    lines.push('\\renewcommand{\\headrulewidth}{0.35pt}');
  }

  if (tpl.runningFurniture.suppressOnChapterPages) {
    if (pn === 'bottom-center') {
      lines.push('\\fancypagestyle{plain}{\\fancyhf{}\\renewcommand{\\headrulewidth}{0pt}\\fancyfoot[C]{\\small\\thepage}}');
    } else if (pn === 'bottom-outer') {
      lines.push(
        `\\fancypagestyle{plain}{\\fancyhf{}\\renewcommand{\\headrulewidth}{0pt}${
          tpl.page.twoSided ? '\\fancyfoot[LE,RO]{\\small\\thepage}' : '\\fancyfoot[R]{\\small\\thepage}'
        }}`
      );
    } else {
      lines.push('\\fancypagestyle{plain}{\\fancyhf{}\\renewcommand{\\headrulewidth}{0pt}}');
    }
  }

  lines.push('');
  lines.push('\\makeatletter');
  lines.push('\\def\\cleardoublepage{\\clearpage\\if@twoside \\ifodd\\c@page\\else');
  lines.push('  \\hbox{}\\thispagestyle{empty}\\newpage\\if@twocolumn\\hbox{}\\newpage\\fi\\fi\\fi}');
  lines.push('\\newcommand{\\trithClearOddPage}{\\clearpage\\ifodd\\value{page}\\else\\hbox{}\\thispagestyle{empty}\\clearpage\\fi}');
  lines.push('\\newcommand{\\trithClearEvenPage}{\\clearpage\\ifodd\\value{page}\\hbox{}\\thispagestyle{empty}\\clearpage\\fi}');
  lines.push('\\newcommand{\\trithBlankPage}{\\clearpage\\hbox{}\\thispagestyle{empty}\\clearpage}');
  lines.push('\\newcommand{\\trithOpenRight}{\\@ifundefined{@openrighttrue}{}{\\@openrighttrue}}');
  lines.push('\\newcommand{\\trithOpenAny}{\\@ifundefined{@openrightfalse}{}{\\@openrightfalse}}');
  lines.push('\\let\\ps@trithSavedPlain\\ps@plain');
  lines.push('\\newcommand{\\trithHideFrontNumbers}{\\let\\ps@plain\\ps@empty\\pagestyle{empty}}');
  lines.push('\\newcommand{\\trithRestoreBodyNumbers}{\\let\\ps@plain\\ps@trithSavedPlain\\pagestyle{fancy}}');
  lines.push('\\makeatother');

  if (tpl.advanced.customLatexPreamble.trim()) {
    lines.push('');
    lines.push(tpl.advanced.customLatexPreamble.trim());
  }

  lines.push('');
  lines.push('\\title{\\textbf{%%TRITHEMIUS_TITLE%%}}');
  lines.push('\\author{%%TRITHEMIUS_AUTHOR%%}');
  lines.push('\\date{%%TRITHEMIUS_DATE%%}');
  lines.push('');
  lines.push('\\begin{document}');
  lines.push('%%TRITHEMIUS_FRONTMATTER%%');
  lines.push('%%TRITHEMIUS_BODY_TRANSITION%%');
  lines.push('%%TRITHEMIUS_BODY%%');
  lines.push('\\end{document}');
  lines.push('');

  return lines.join('\n');
}
