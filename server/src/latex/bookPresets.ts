/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { BookDesignSpec } from '../types.js';

export const DEFAULT_BOOK_DESIGN: BookDesignSpec = {
  presetId: 'classic-literary',
  colors: {
    text: '#1e1b18',
    heading: '#1e1b18',
    accent: '#7a5c3e',
  },
  titlePage: {
    style: 'classic-centered',
    titleSizePt: 26,
    subtitleSizePt: 13,
    uppercaseTitle: false,
    showRule: true,
    ornament: '',
  },
  chapterOpener: {
    style: 'classic',
    sizePt: 22,
    align: 'left',
    uppercase: false,
    smallCaps: false,
    ornament: '* * *',
    dropCap: false,
  },
  headings: {
    h1SizePt: 16,
    h2SizePt: 13.5,
    h3SizePt: 11.5,
    bold: true,
    italic: false,
    uppercase: false,
    underlineRule: false,
  },
  quotes: {
    style: 'italic-indent',
  },
};

export interface BookPresetDefinition {
  id: string;
  name: string;
  tagline: string;
  bodyFont: string;
  headingFont: string;
  firstLineIndentEm: number;
  paragraphSpacingEm: number;
  textAlign: 'justify' | 'left';
  lineSpacing: number;
  design: BookDesignSpec;
}

export const BOOK_DESIGN_PRESETS: BookPresetDefinition[] = [
  {
    id: 'classic-literary',
    name: 'Classic Literary',
    tagline: 'Baskerville serif, small-caps chapter openers & classic drop caps',
    bodyFont: 'Baskerville',
    headingFont: 'Baskerville',
    firstLineIndentEm: 1.2,
    paragraphSpacingEm: 0,
    textAlign: 'justify',
    lineSpacing: 1.3,
    design: {
      presetId: 'classic-literary',
      colors: { text: '#1e1b18', heading: '#1e1b18', accent: '#7a5c3e' },
      titlePage: {
        style: 'classic-centered',
        titleSizePt: 28,
        subtitleSizePt: 13,
        uppercaseTitle: false,
        showRule: true,
        ornament: '❧',
      },
      chapterOpener: {
        style: 'centered-ornament',
        sizePt: 22,
        align: 'center',
        uppercase: false,
        smallCaps: true,
        ornament: '* * *',
        dropCap: true,
      },
      headings: {
        h1SizePt: 15,
        h2SizePt: 13,
        h3SizePt: 11.5,
        bold: false,
        italic: true,
        uppercase: false,
        underlineRule: false,
      },
      quotes: { style: 'italic-indent' },
    },
  },
  {
    id: 'modern-nonfiction',
    name: 'Modern Non-Fiction',
    tagline: 'Georgia body paired with Helvetica Neue headings, rules & tinted quote boxes',
    bodyFont: 'Georgia',
    headingFont: 'Helvetica Neue',
    firstLineIndentEm: 0,
    paragraphSpacingEm: 0.55,
    textAlign: 'left',
    lineSpacing: 1.32,
    design: {
      presetId: 'modern-nonfiction',
      colors: { text: '#1a1d21', heading: '#183552', accent: '#2f5d8a' },
      titlePage: {
        style: 'modern-left',
        titleSizePt: 30,
        subtitleSizePt: 14,
        uppercaseTitle: false,
        showRule: true,
        ornament: '',
      },
      chapterOpener: {
        style: 'editorial-rule',
        sizePt: 24,
        align: 'left',
        uppercase: false,
        smallCaps: false,
        ornament: '—',
        dropCap: false,
      },
      headings: {
        h1SizePt: 16,
        h2SizePt: 13.5,
        h3SizePt: 11.5,
        bold: true,
        italic: false,
        uppercase: false,
        underlineRule: true,
      },
      quotes: { style: 'tinted-box' },
    },
  },
  {
    id: 'swiss-editorial',
    name: 'Swiss Editorial',
    tagline: 'Bold oversized chapter numerals, uppercase titles & crisp accent bars',
    bodyFont: 'Palatino',
    headingFont: 'Helvetica Neue',
    firstLineIndentEm: 0,
    paragraphSpacingEm: 0.5,
    textAlign: 'justify',
    lineSpacing: 1.28,
    design: {
      presetId: 'swiss-editorial',
      colors: { text: '#111111', heading: '#111111', accent: '#b23a2c' },
      titlePage: {
        style: 'editorial-rule',
        titleSizePt: 30,
        subtitleSizePt: 13,
        uppercaseTitle: true,
        showRule: true,
        ornament: '',
      },
      chapterOpener: {
        style: 'big-number',
        sizePt: 23,
        align: 'left',
        uppercase: true,
        smallCaps: false,
        ornament: '—',
        dropCap: false,
      },
      headings: {
        h1SizePt: 15,
        h2SizePt: 12.5,
        h3SizePt: 11,
        bold: true,
        italic: false,
        uppercase: true,
        underlineRule: false,
      },
      quotes: { style: 'accent-bar' },
    },
  },
  {
    id: 'ornamental-novel',
    name: 'Ornamental Novel',
    tagline: 'Framed literary title page, centered flourishes & drop-cap openings',
    bodyFont: 'Hoefler Text',
    headingFont: 'Hoefler Text',
    firstLineIndentEm: 1.3,
    paragraphSpacingEm: 0,
    textAlign: 'justify',
    lineSpacing: 1.32,
    design: {
      presetId: 'ornamental-novel',
      colors: { text: '#221e1b', heading: '#3c2a1e', accent: '#8c5a2b' },
      titlePage: {
        style: 'framed',
        titleSizePt: 27,
        subtitleSizePt: 13,
        uppercaseTitle: false,
        showRule: true,
        ornament: '✦',
      },
      chapterOpener: {
        style: 'centered-ornament',
        sizePt: 22,
        align: 'center',
        uppercase: false,
        smallCaps: false,
        ornament: '✦ ✦ ✦',
        dropCap: true,
      },
      headings: {
        h1SizePt: 15,
        h2SizePt: 13,
        h3SizePt: 11.5,
        bold: false,
        italic: true,
        uppercase: false,
        underlineRule: false,
      },
      quotes: { style: 'italic-indent' },
    },
  },
  {
    id: 'academic-monograph',
    name: 'Academic Monograph',
    tagline: 'Structured numbered headings, underline section rules & accent blockquotes',
    bodyFont: 'Times New Roman',
    headingFont: 'Palatino',
    firstLineIndentEm: 1.2,
    paragraphSpacingEm: 0.25,
    textAlign: 'justify',
    lineSpacing: 1.25,
    design: {
      presetId: 'academic-monograph',
      colors: { text: '#111111', heading: '#111111', accent: '#374151' },
      titlePage: {
        style: 'classic-centered',
        titleSizePt: 24,
        subtitleSizePt: 13,
        uppercaseTitle: false,
        showRule: true,
        ornament: '',
      },
      chapterOpener: {
        style: 'classic',
        sizePt: 20,
        align: 'left',
        uppercase: false,
        smallCaps: false,
        ornament: '',
        dropCap: false,
      },
      headings: {
        h1SizePt: 15,
        h2SizePt: 13,
        h3SizePt: 11.5,
        bold: true,
        italic: false,
        uppercase: false,
        underlineRule: true,
      },
      quotes: { style: 'accent-bar' },
    },
  },
];

function sanitizeHexColor(val: string | undefined, fallback: string): string {
  const clean = (val ?? '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toLowerCase();
  return fallback;
}

export function normalizeBookDesign(raw?: Partial<BookDesignSpec>): BookDesignSpec {
  const tpStyle = raw?.titlePage?.style;
  const coStyle = raw?.chapterOpener?.style;
  const coAlign = raw?.chapterOpener?.align;
  const qStyle = raw?.quotes?.style;

  return {
    ...(raw?.presetId ? { presetId: String(raw.presetId) } : {}),
    colors: {
      text: sanitizeHexColor(raw?.colors?.text, DEFAULT_BOOK_DESIGN.colors.text),
      heading: sanitizeHexColor(raw?.colors?.heading, DEFAULT_BOOK_DESIGN.colors.heading),
      accent: sanitizeHexColor(raw?.colors?.accent, DEFAULT_BOOK_DESIGN.colors.accent),
    },
    titlePage: {
      style:
        tpStyle === 'modern-left' || tpStyle === 'editorial-rule' || tpStyle === 'framed'
          ? tpStyle
          : 'classic-centered',
      titleSizePt: Number(raw?.titlePage?.titleSizePt ?? DEFAULT_BOOK_DESIGN.titlePage.titleSizePt),
      subtitleSizePt: Number(raw?.titlePage?.subtitleSizePt ?? DEFAULT_BOOK_DESIGN.titlePage.subtitleSizePt),
      uppercaseTitle: Boolean(raw?.titlePage?.uppercaseTitle ?? DEFAULT_BOOK_DESIGN.titlePage.uppercaseTitle),
      showRule: raw?.titlePage?.showRule ?? DEFAULT_BOOK_DESIGN.titlePage.showRule,
      ornament: String(raw?.titlePage?.ornament ?? DEFAULT_BOOK_DESIGN.titlePage.ornament),
    },
    chapterOpener: {
      style:
        coStyle === 'centered-ornament' ||
        coStyle === 'big-number' ||
        coStyle === 'editorial-rule' ||
        coStyle === 'modern-sans'
          ? coStyle
          : 'classic',
      sizePt: Number(raw?.chapterOpener?.sizePt ?? DEFAULT_BOOK_DESIGN.chapterOpener.sizePt),
      align: coAlign === 'center' || coAlign === 'right' ? coAlign : 'left',
      uppercase: Boolean(raw?.chapterOpener?.uppercase ?? DEFAULT_BOOK_DESIGN.chapterOpener.uppercase),
      smallCaps: Boolean(raw?.chapterOpener?.smallCaps ?? DEFAULT_BOOK_DESIGN.chapterOpener.smallCaps),
      ornament: String(raw?.chapterOpener?.ornament ?? DEFAULT_BOOK_DESIGN.chapterOpener.ornament),
      dropCap: Boolean(raw?.chapterOpener?.dropCap ?? DEFAULT_BOOK_DESIGN.chapterOpener.dropCap),
    },
    headings: {
      h1SizePt: Number(raw?.headings?.h1SizePt ?? DEFAULT_BOOK_DESIGN.headings.h1SizePt),
      h2SizePt: Number(raw?.headings?.h2SizePt ?? DEFAULT_BOOK_DESIGN.headings.h2SizePt),
      h3SizePt: Number(raw?.headings?.h3SizePt ?? DEFAULT_BOOK_DESIGN.headings.h3SizePt),
      bold: raw?.headings?.bold ?? DEFAULT_BOOK_DESIGN.headings.bold,
      italic: Boolean(raw?.headings?.italic ?? DEFAULT_BOOK_DESIGN.headings.italic),
      uppercase: Boolean(raw?.headings?.uppercase ?? DEFAULT_BOOK_DESIGN.headings.uppercase),
      underlineRule: Boolean(raw?.headings?.underlineRule ?? DEFAULT_BOOK_DESIGN.headings.underlineRule),
    },
    quotes: {
      style: qStyle === 'accent-bar' || qStyle === 'tinted-box' ? qStyle : 'italic-indent',
    },
  };
}
