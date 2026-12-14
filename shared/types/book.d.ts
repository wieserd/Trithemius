/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import type { FootnoteNumberingMode } from './footnotes.js';

export type NodeType = 'folder' | 'doc';

export type BookZone = 'front' | 'body' | 'back';
export type PageStartRule = 'auto' | 'next' | 'odd' | 'even';
export type GlobalStartRule = 'odd' | 'next';
export type PageNumberingMode = 'continuous-hidden' | 'restart-hidden' | 'roman-front';
export type SpecialPageKind =
  | 'half-title'
  | 'synopsis'
  | 'title-page'
  | 'copyright'
  | 'minor-title'
  | 'dedication'
  | 'epigraph'
  | 'toc'
  | 'blank-page'
  | 'foreword'
  | 'afterword'
  | 'cast-list'
  | 'glossary'
  | 'index'
  | 'colophon'
  | 'custom';

export interface BookPaginationSettings {
  numberingMode: PageNumberingMode;
  bodyStartOn: GlobalStartRule;
  chapterStartOn: GlobalStartRule;
  partStartOn: GlobalStartRule;
}

export type SectionRole = 'auto' | 'part' | 'chapter' | 'section' | 'continuation' | 'frontmatter';
export type ResolvedSectionRole = Exclude<SectionRole, 'auto'>;
export type ContinuationSeparator = 'none' | 'blank-line' | 'ornament';

export interface BinderNode {
  id: string;
  title: string;
  type: NodeType;
  includeInCompile: boolean;
  compileRole?: SectionRole;
  specialKind?: SpecialPageKind;
  pageStart?: PageStartRule;
  pageBreakBefore?: boolean;
  separatorBefore?: 'auto' | ContinuationSeparator;
  createdAt: string;
  updatedAt: string;
  scrivenerUuid?: string;
  children?: BinderNode[];
}

export type ExportFormat = 'pdf' | 'epub' | 'tex' | 'scriv';
export type SectionStatus = 'outline' | 'draft' | 'revised' | 'final';
export type EditorialPassKey = 'structure' | 'prose' | 'continuity' | 'proofread';
export type SmartTypographyPreset = 'auto' | 'en' | 'de' | 'guillemets-fr' | 'guillemets-de';

export interface EditorialChecklistItem {
  id: string;
  pass: EditorialPassKey;
  label: string;
  done: boolean;
  docId?: string;
}

export interface WritingHistoryEntry {
  date: string; // YYYY-MM-DD
  wordsAdded: number;
  totalWords: number;
}

export interface WritingGoals {
  bookWordTarget?: number;
  dailySessionTarget?: number;
  wordsPerPage?: number;
  writingHistory?: WritingHistoryEntry[];
}

export interface BookMetadata {
  bookTitle?: string;
  subtitle?: string;
  publisher?: string;
  edition?: string;
  isbn?: string;
  titleImageFile?: string;
  includeCopyrightPage?: boolean;
  copyrightText?: string;
}

export interface ProjectSettings {
  defaultTemplateId: string;
  fontFamily: 'serif' | 'sans' | 'mono';
  exportFormat?: ExportFormat;
  includeToc?: boolean;
  includeCastList?: boolean;
  includeGlossary?: boolean;
  includeIndex?: boolean;
  exportDate?: string;
  bookMeta?: BookMetadata;
  pagination?: BookPaginationSettings;
  footnoteNumbering?: FootnoteNumberingMode;
  goals?: WritingGoals;
  smartTypographyPreset?: SmartTypographyPreset;
  smartTypographyEnabled?: boolean;
  editorialChecklists?: EditorialChecklistItem[];
}

export interface ProjectMeta {
  id: string;
  title: string;
  author: string;
  createdAt: string;
  updatedAt: string;
  frontMatter?: BinderNode[];
  binder: BinderNode[];
  backMatter?: BinderNode[];
  trash: BinderNode[];
  settings: ProjectSettings;
}

export interface ProjectSummary {
  id: string;
  title: string;
  author: string;
  docCount: number;
  wordCount: number;
  updatedAt: string;
  createdAt: string;
}

export interface TipTapMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface TipTapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
  marks?: TipTapMark[];
  text?: string;
}

export interface DocumentData {
  id: string;
  doc: TipTapNode;
  synopsis: string;
  notes: string;
  status?: SectionStatus;
  wordTarget?: number;
  updatedAt: string;
}
