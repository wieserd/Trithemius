import {
  ContinuationSeparator,
  PagePreset,
  PublishingTemplate,
  ResolvedSectionRole,
} from '../types.js';
import { VALID_RESOLVED_ROLES, VALID_SEPARATORS } from './sectionRoles.js';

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

  return {
    schemaVersion: 1,
    id: String(raw.id || 'custom-template'),
    name: String(raw.name || 'Custom Template'),
    description: String(raw.description || ''),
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

export function generateMainTexFromTemplate(tpl: PublishingTemplate): string {
  if (tpl.advanced.overrideMainTex?.trim()) {
    return tpl.advanced.overrideMainTex;
  }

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

  if (tpl.advanced.engine !== 'pdflatex') {
    lines.push('\\usepackage{fontspec}');
    const bodyFont = tpl.typography.bodyFont.trim();
    if (bodyFont) {
      lines.push(`\\setmainfont{${bodyFont}}`);
    }
  } else {
    lines.push('\\usepackage[T1]{fontenc}');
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
  lines.push('\\usepackage[normalem]{ulem}');
  lines.push('\\usepackage[hidelinks]{hyperref}');
  lines.push('');

  // Typography & paragraph rhythm
  lines.push(`\\setstretch{${Number(tpl.typography.lineSpacing || 1.25).toFixed(2)}}`);
  lines.push(`\\setlength{\\parindent}{${Number(tpl.typography.firstLineIndentEm ?? 1.2)}em}`);
  lines.push(`\\setlength{\\parskip}{${Number(tpl.typography.paragraphSpacingEm ?? 0)}em}`);
  lines.push('\\widowpenalty=10000');
  lines.push('\\clubpenalty=10000');

  if (Math.abs(tpl.typography.fontSizePt - parseInt(basePt, 10)) > 0.15) {
    const leading = (tpl.typography.fontSizePt * 1.2).toFixed(2);
    lines.push(`\\AtBeginDocument{\\fontsize{${tpl.typography.fontSizePt}pt}{${leading}pt}\\selectfont}`);
  }

  if (!tpl.chapters.showNumbers) {
    lines.push('\\setcounter{secnumdepth}{-1}');
  }

  const tocDepthSetting = tpl.chapters.tocDepth === 1 || tpl.chapters.tocDepth === 3 ? tpl.chapters.tocDepth : 2;
  const texTocDepth = isBook ? tocDepthSetting - 1 : tocDepthSetting;
  lines.push(`\\setcounter{tocdepth}{${texTocDepth}}`);

  if (isBook) {
    const drop = Math.max(0, tpl.chapters.dropSpaceMm || 0);
    lines.push(`\\titlespacing*{\\chapter}{0pt}{${drop}mm}{12mm}`);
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
    lines.push('\\fancypagestyle{plain}{\\fancyhf{}\\renewcommand{\\headrulewidth}{0pt}}');
  }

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
  if (isBook) lines.push('\\frontmatter');
  lines.push('\\maketitle');
  if (tpl.typography.textAlign === 'left') {
    lines.push('\\RaggedRight');
  }
  if (isBook) lines.push('\\mainmatter');
  lines.push('%%TRITHEMIUS_BODY%%');
  lines.push('\\end{document}');
  lines.push('');

  return lines.join('\n');
}
