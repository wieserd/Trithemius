/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import type { ContinuationSeparator, ResolvedSectionRole } from './book.js';

export type LatexEngine = 'xelatex' | 'lualatex' | 'pdflatex';
export type RenderMode = 'latex' | 'html';
export type PagePreset = '5x8in' | '5.5x8.5in' | '6x9in' | 'a5' | 'a4' | 'letter' | 'custom';
export type PageNumberPlacement = 'bottom-center' | 'bottom-outer' | 'top-outer' | 'none';
export type TitlePageStyle = 'classic-centered' | 'modern-left' | 'editorial-rule' | 'framed';
export type ChapterOpenerStyle = 'classic' | 'centered-ornament' | 'big-number' | 'editorial-rule' | 'modern-sans';
export type QuoteStyle = 'italic-indent' | 'accent-bar' | 'tinted-box';

export interface BookDesignSpec {
  presetId?: string;
  colors: {
    text: string;
    heading: string;
    accent: string;
  };
  titlePage: {
    style: TitlePageStyle;
    titleSizePt: number;
    subtitleSizePt: number;
    uppercaseTitle: boolean;
    showRule: boolean;
    ornament: string;
  };
  chapterOpener: {
    style: ChapterOpenerStyle;
    sizePt: number;
    align: 'left' | 'center' | 'right';
    uppercase: boolean;
    smallCaps: boolean;
    ornament: string;
    dropCap: boolean;
  };
  headings: {
    h1SizePt: number;
    h2SizePt: number;
    h3SizePt: number;
    bold: boolean;
    italic: boolean;
    uppercase: boolean;
    underlineRule: boolean;
  };
  quotes: {
    style: QuoteStyle;
  };
}

export interface PublishingTemplate {
  schemaVersion: 1;
  id: string;
  name: string;
  description: string;
  renderMode?: RenderMode;
  design?: BookDesignSpec;
  customHtml?: {
    html?: string;
    css?: string;
  };
  page: {
    preset: PagePreset;
    width: number;
    height: number;
    unit: 'mm' | 'in';
    twoSided: boolean;
    margins: {
      inner: number;
      outer: number;
      top: number;
      bottom: number;
    };
    bleed: number;
  };
  typography: {
    bodyFont: string;
    headingFont: string;
    fontSizePt: number;
    lineSpacing: number;
    textAlign: 'justify' | 'left';
    firstLineIndentEm: number;
    paragraphSpacingEm: number;
    language: 'en' | 'de' | 'fr' | 'es';
  };
  chapters: {
    topLevelHeading: 'chapter' | 'section';
    openOn: 'right' | 'any';
    showNumbers: boolean;
    dropSpaceMm: number;
    tocDepth?: 1 | 2 | 3;
    defaultFolderRole?: ResolvedSectionRole;
    defaultTopLevelDocRole?: ResolvedSectionRole;
    defaultNestedDocRole?: ResolvedSectionRole;
    continuationSeparator?: ContinuationSeparator;
    continuationOrnament?: string;
    stripContinuationHeadings?: boolean;
  };
  runningFurniture: {
    headerLeft: string;
    headerRight: string;
    pageNumbers: PageNumberPlacement;
    suppressOnChapterPages: boolean;
  };
  epub: {
    chapterSplitLevel: 1 | 2;
    customCss: string;
  };
  advanced: {
    engine: LatexEngine;
    customLatexPreamble: string;
    overrideMainTex?: string;
  };
  scope?: 'global' | 'project';
  updatedAt: string;
}

export interface TemplateManifest {
  id: string;
  name: string;
  description: string;
  renderMode?: RenderMode;
  engine: LatexEngine;
  topLevelHeading: 'chapter' | 'section';
  scope?: 'global' | 'project';
  updatedAt: string;
}

export interface TemplateDetail extends PublishingTemplate {
  engine: LatexEngine;
  topLevelHeading: 'chapter' | 'section';
  mainTex: string;
  assets: string[];
}
