import {
  BinderNode,
  ContinuationSeparator,
  ResolvedSectionRole,
  SectionRole,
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
