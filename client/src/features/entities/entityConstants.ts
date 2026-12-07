/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { BinderNode, EntityKind } from '../../types';

export const KIND_COLORS: Record<EntityKind, string> = {
  character: '#2F5D8A',
  place: '#2E6F40',
  concept: '#6D4FA8',
  term: '#9A5B13',
};

export const ATTRIBUTE_PRESETS: Record<EntityKind, string[]> = {
  character: ['Role', 'Age', 'Appearance', 'Motivation', 'Voice / Speech'],
  place: ['Region', 'Atmosphere', 'Significance'],
  concept: ['Origin', 'Rules / Limits'],
  term: ['Pronunciation', 'Definition'],
};

export function flattenDocOptions(
  nodes: BinderNode[],
  trail: string[] = []
): Array<{ id: string; label: string }> {
  const out: Array<{ id: string; label: string }> = [];
  for (const n of nodes) {
    const nextTrail = [...trail, n.title];
    if (n.type === 'doc') {
      out.push({ id: n.id, label: nextTrail.join(' › ') });
    }
    if (n.children?.length) {
      out.push(...flattenDocOptions(n.children, nextTrail));
    }
  }
  return out;
}
