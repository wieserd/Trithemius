/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { PagePreset } from '../../types';

export type PublishTab = 'overview' | 'layout' | 'backup';

export const TRIM_OPTIONS: Array<{
  id: PagePreset;
  label: string;
  width: number;
  height: number;
  unit: 'mm' | 'in';
}> = [
  { id: '6x9in', label: '6 × 9 in (KDP Paperback)', width: 152.4, height: 228.6, unit: 'mm' },
  { id: '5x8in', label: '5 × 8 in (Pocket Paperback)', width: 127, height: 203.2, unit: 'mm' },
  { id: '5.5x8.5in', label: '5.5 × 8.5 in (Digest)', width: 139.7, height: 215.9, unit: 'mm' },
  { id: 'a5', label: 'A5 (148 × 210 mm)', width: 148, height: 210, unit: 'mm' },
  { id: 'a4', label: 'A4 (210 × 297 mm)', width: 210, height: 297, unit: 'mm' },
  { id: 'letter', label: 'US Letter (8.5 × 11 in)', width: 8.5, height: 11, unit: 'in' },
  { id: 'custom', label: 'Custom Dimensions', width: 152.4, height: 228.6, unit: 'mm' },
];
