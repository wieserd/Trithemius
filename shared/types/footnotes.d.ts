import type { TipTapNode } from './book.js';

export type FootnoteNumberingMode = 'continuous' | 'per-chapter';

export interface Footnote {
  id: string;
  /** Full marked text anchored to this footnote (never summarized). */
  anchorText: string;
  /** Rich TipTap content for the footnote body. */
  doc: TipTapNode;
  updatedAt: string;
}

export interface FootnoteLocation {
  footnoteId: string;
  number: number;
  docId: string;
  docTitle: string;
  docPath: string;
  chapterIndex: number;
}
