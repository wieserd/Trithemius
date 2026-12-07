/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

export type CommentColor = 'amber' | 'blue' | 'rose' | 'green';

export interface EditorialComment {
  id: string;
  anchorText: string;
  body: string;
  resolved: boolean;
  color: CommentColor;
  createdAt: string;
  updatedAt: string;
}

export interface CommentLocation {
  commentId: string;
  docId: string;
  docTitle: string;
  docPath: string;
}
