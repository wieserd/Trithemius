/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import type { SectionStatus, TipTapNode } from './book.js';

export interface DocSnapshotMeta {
  id: string;
  docId: string;
  title: string;
  label: string;
  auto?: boolean;
  wordCount: number;
  createdAt: string;
}

export interface DocSnapshot extends DocSnapshotMeta {
  doc: TipTapNode;
  synopsis: string;
  notes: string;
  status?: SectionStatus;
  wordTarget?: number;
}
