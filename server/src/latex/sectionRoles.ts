/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import {
  BinderNode,
  BookPaginationSettings,
  BookZone,
  ContinuationSeparator,
  Entity,
  PageStartRule,
  ProjectMeta,
  PublishingTemplate,
  ResolvedSectionRole,
  SectionRole,
  SpecialPageKind,
  TemplateDetail,
  TipTapNode,
} from '../types.js';

export const VALID_SECTION_ROLES = new Set<SectionRole>([
  'auto',
  'part',
  'chapter',
  'section',
  'continuation',
  'frontmatter',
]);

export const VALID_RESOLVED_ROLES = new Set<ResolvedSectionRole>([
  'part',
  'chapter',
  'section',
  'continuation',
  'frontmatter',
]);

export const VALID_SEPARATORS = new Set<ContinuationSeparator>(['none', 'blank-line', 'ornament']);

export const VALID_BOOK_ZONES = new Set<BookZone>(['front', 'body', 'back']);

export const VALID_PAGE_STARTS = new Set<PageStartRule>(['auto', 'next', 'odd', 'even']);

export const VALID_SPECIAL_KINDS = new Set<SpecialPageKind>([
  'half-title',
  'synopsis',
  'title-page',
  'copyright',
  'minor-title',
  'dedication',
  'epigraph',
  'toc',
  'blank-page',
  'foreword',
  'afterword',
  'cast-list',
  'glossary',
  'index',
  'colophon',
  'custom',
]);

export function resolveBookTitle(project: ProjectMeta): string {
  return project.settings.bookMeta?.bookTitle?.trim() || project.title || 'Untitled';
}

export function resolveBookPagination(
  project: ProjectMeta,
  template?: PublishingTemplate
): BookPaginationSettings {
  const pag = project.settings.pagination;
  return {
    numberingMode:
      pag?.numberingMode === 'restart-hidden' || pag?.numberingMode === 'roman-front'
        ? pag.numberingMode
        : 'continuous-hidden',
    bodyStartOn: pag?.bodyStartOn === 'next' ? 'next' : 'odd',
    chapterStartOn:
      pag?.chapterStartOn === 'next' || pag?.chapterStartOn === 'odd'
        ? pag.chapterStartOn
        : template?.chapters.openOn === 'any'
        ? 'next'
        : 'odd',
    partStartOn: pag?.partStartOn === 'next' ? 'next' : 'odd',
  };
}

export function hasExplicitFrontMatter(project: ProjectMeta): boolean {
  return Boolean(project.frontMatter?.some((n) => n.includeInCompile));
}

function hasSpecialKindInList(nodes: BinderNode[] | undefined, kind: SpecialPageKind): boolean {
  if (!nodes) return false;
  for (const n of nodes) {
    if (!n.includeInCompile) continue;
    if (n.specialKind === kind) return true;
    if (n.children && hasSpecialKindInList(n.children, kind)) return true;
  }
  return false;
}

export function findSpecialNodeInZones(project: ProjectMeta, kind: SpecialPageKind): boolean {
  return hasSpecialKindInList(project.frontMatter, kind) || hasSpecialKindInList(project.backMatter, kind);
}

export function projectNeedsToc(project: ProjectMeta, includeTocOption?: boolean): boolean {
  if (hasExplicitFrontMatter(project)) {
    return findSpecialNodeInZones(project, 'toc');
  }
  return Boolean(includeTocOption) || findSpecialNodeInZones(project, 'toc');
}

export function projectNeedsIndex(
  project: ProjectMeta,
  entities: Entity[],
  includeIndexOption?: boolean
): boolean {
  return (
    (Boolean(includeIndexOption) || findSpecialNodeInZones(project, 'index')) &&
    entities.some((e) => e.includeInIndex)
  );
}

export function resolveNodeRole(
  node: BinderNode,
  depth: number,
  template: TemplateDetail
): ResolvedSectionRole {
  if (node.compileRole && node.compileRole !== 'auto' && VALID_RESOLVED_ROLES.has(node.compileRole)) {
    return node.compileRole;
  }

  const fallbackTop: ResolvedSectionRole = template.topLevelHeading === 'chapter' ? 'chapter' : 'section';
  if (node.type === 'folder') {
    if (depth === 0) {
      return template.chapters.defaultFolderRole ?? fallbackTop;
    }
    return 'section';
  }

  if (depth === 0) {
    return template.chapters.defaultTopLevelDocRole ?? fallbackTop;
  }
  return template.chapters.defaultNestedDocRole ?? 'section';
}

export function resolveContinuationSeparator(
  node: BinderNode,
  template: TemplateDetail
): ContinuationSeparator {
  if (node.separatorBefore && node.separatorBefore !== 'auto' && VALID_SEPARATORS.has(node.separatorBefore)) {
    return node.separatorBefore;
  }
  return template.chapters.continuationSeparator ?? 'none';
}

export function stripHeadingsFromTipTap(node: TipTapNode): TipTapNode {
  if (!node.content || node.content.length === 0) {
    return { ...node };
  }
  const filteredContent: TipTapNode[] = [];
  for (const child of node.content) {
    if (child.type === 'heading') continue;
    filteredContent.push(stripHeadingsFromTipTap(child));
  }
  return {
    ...node,
    content: filteredContent,
  };
}
