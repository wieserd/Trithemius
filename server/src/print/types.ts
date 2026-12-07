/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { ProjectMeta } from '../types.js';
import { resolveBookTitle } from '../latex/sectionRoles.js';

export interface HtmlPrintOptions {
  includeToc?: boolean;
  includeCastList?: boolean;
  includeGlossary?: boolean;
  date?: string;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function expandHeaderToken(
  raw: string | undefined,
  project: ProjectMeta,
  fallbackChapter: string
): string {
  const bookTitle = resolveBookTitle(project);
  return (raw ?? '')
    .replaceAll('{{title}}', bookTitle)
    .replaceAll('{{author}}', project.author || 'Anonymous')
    .replaceAll('{{chapter}}', fallbackChapter)
    .trim();
}

export function cssString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}
