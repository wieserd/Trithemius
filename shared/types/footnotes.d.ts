/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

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
