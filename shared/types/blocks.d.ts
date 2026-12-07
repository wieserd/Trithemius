/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import type { ProjectMeta, TipTapNode } from './book.js';

export type BlockDisplayMode = 'link' | 'card' | 'seamless';

export interface ContentBlock {
  id: string;
  title: string;
  folder?: string;
  tags: string[];
  doc: TipTapNode;
  updatedAt: string;
}

export type ConvertBlockPlacement = 'replace-in-place' | 'fold-previous' | 'copy-only';
export type ConvertBlockHierarchyMode = 'nested' | 'merge' | 'parent-only';

export interface ConvertNodeToBlockOptions {
  folder?: string;
  placement?: ConvertBlockPlacement;
  hierarchyMode?: ConvertBlockHierarchyMode;
  includeChildHeadings?: boolean;
  /** Legacy alias kept for compatibility */
  replaceInPreviousDoc?: boolean;
}

export interface ConvertNodeToBlockResult {
  project: ProjectMeta;
  block: ContentBlock;
  createdBlocks: ContentBlock[];
  insertedIntoDocId: string | null;
  placement: ConvertBlockPlacement;
  hierarchyMode: ConvertBlockHierarchyMode;
}
