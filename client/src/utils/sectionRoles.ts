/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import {
  BinderNode,
  ContinuationSeparator,
  ResolvedSectionRole,
  SectionRole,
  TemplateDetail,
} from '../types';

export const ROLE_OPTIONS: Array<{
  value: SectionRole;
  badge: string;
  label: string;
  description: string;
}> = [
  { value: 'auto', badge: 'Auto', label: 'Auto (Template default)', description: 'Follow template default rules' },
  { value: 'chapter', badge: 'Ch', label: 'Chapter', description: 'Numbered chapter heading, new page' },
  { value: 'section', badge: '§', label: 'Sub-chapter', description: 'Section heading inside current chapter' },
  { value: 'continuation', badge: '¶', label: 'Text only (Part)', description: 'Body text only, no headline or TOC entry' },
  { value: 'frontmatter', badge: 'FM', label: 'Front / Back Matter', description: 'Unnumbered standalone page' },
  { value: 'part', badge: 'Pt', label: 'Book Part', description: 'Major Part divider page' },
];

export const RESOLVED_ROLE_OPTIONS = ROLE_OPTIONS.filter((o) => o.value !== 'auto') as Array<{
  value: ResolvedSectionRole;
  badge: string;
  label: string;
  description: string;
}>;

export const SEPARATOR_OPTIONS: Array<{
  value: 'auto' | ContinuationSeparator;
  label: string;
}> = [
  { value: 'auto', label: 'Template default' },
  { value: 'none', label: 'Seamless (paragraph break)' },
  { value: 'blank-line', label: 'Blank space' },
  { value: 'ornament', label: 'Scene break (* * *)' },
];

export function resolveClientRole(
  node: BinderNode,
  depth: number,
  template?: TemplateDetail | null
): ResolvedSectionRole {
  if (node.compileRole && node.compileRole !== 'auto') {
    return node.compileRole;
  }
  const fallbackTop: ResolvedSectionRole = template?.topLevelHeading === 'section' ? 'section' : 'chapter';
  if (node.type === 'folder') {
    return depth === 0 ? template?.chapters.defaultFolderRole ?? fallbackTop : 'section';
  }
  if (depth === 0) {
    return template?.chapters.defaultTopLevelDocRole ?? fallbackTop;
  }
  return template?.chapters.defaultNestedDocRole ?? 'section';
}

export function roleBadgeText(role: ResolvedSectionRole): string {
  return ROLE_OPTIONS.find((r) => r.value === role)?.badge ?? '§';
}

export function roleLabelText(role: ResolvedSectionRole): string {
  return ROLE_OPTIONS.find((r) => r.value === role)?.label ?? role;
}
