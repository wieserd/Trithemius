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
  PageNumberingMode,
  PageStartRule,
  ProjectMeta,
  SpecialPageKind,
  TemplateDetail,
} from '../types';
import { moveNodeInTree } from './binderTree';

export interface SpecialPageOption {
  kind: SpecialPageKind;
  label: string;
  shortBadge: string;
  defaultTitle: string;
  defaultPageStart: PageStartRule;
  isAutoOnly?: boolean;
  hint?: string;
}

export const FRONT_PAGE_KINDS: SpecialPageOption[] = [
  {
    kind: 'half-title',
    label: 'Half-Title Page',
    shortBadge: 'Half',
    defaultTitle: 'Half-Title',
    defaultPageStart: 'odd',
    hint: 'Uses printed book title automatically if left empty.',
  },
  {
    kind: 'synopsis',
    label: 'Synopsis / Blurb',
    shortBadge: 'Syn',
    defaultTitle: 'Synopsis',
    defaultPageStart: 'next',
    hint: 'Short blurb or series introduction printed opposite the title.',
  },
  {
    kind: 'title-page',
    label: 'Title Page (Main)',
    shortBadge: 'Title',
    defaultTitle: 'Title Page',
    defaultPageStart: 'odd',
    isAutoOnly: true,
    hint: 'Opens the synchronized Book Title & Design card.',
  },
  {
    kind: 'copyright',
    label: 'Copyright / Imprint',
    shortBadge: '©',
    defaultTitle: 'Copyright',
    defaultPageStart: 'next',
    hint: 'Uses publisher, edition & ISBN automatically if left empty.',
  },
  {
    kind: 'minor-title',
    label: 'Minor Title (Sub-Title Page)',
    shortBadge: 'Minor',
    defaultTitle: 'Minor Title',
    defaultPageStart: 'odd',
    hint: 'Subtle secondary title before dedication or contents.',
  },
  {
    kind: 'dedication',
    label: 'Dedication',
    shortBadge: 'Ded.',
    defaultTitle: 'Dedication',
    defaultPageStart: 'next',
    hint: 'Italicized dedication page.',
  },
  {
    kind: 'toc',
    label: 'Table of Contents (Auto)',
    shortBadge: 'TOC',
    defaultTitle: 'Table of Contents',
    defaultPageStart: 'odd',
    isAutoOnly: true,
    hint: 'Rendered during export at this exact position.',
  },
  {
    kind: 'epigraph',
    label: 'Epigraph / Motto',
    shortBadge: 'Quote',
    defaultTitle: 'Epigraph',
    defaultPageStart: 'next',
    hint: 'Opening quotation before the main narrative.',
  },
  {
    kind: 'blank-page',
    label: 'Blank Page (Recto/Verso Spacer)',
    shortBadge: 'Blank',
    defaultTitle: 'Blank Page',
    defaultPageStart: 'next',
    isAutoOnly: true,
    hint: 'Intentionally blank print page (skipped in e-books).',
  },
  {
    kind: 'foreword',
    label: 'Foreword / Preface',
    shortBadge: 'Forew.',
    defaultTitle: 'Foreword',
    defaultPageStart: 'odd',
    hint: 'Unnumbered opening essay in Front Matter.',
  },
  {
    kind: 'custom',
    label: 'Custom Front-Matter Page',
    shortBadge: 'FM',
    defaultTitle: 'Custom Page',
    defaultPageStart: 'next',
  },
];

export const BACK_PAGE_KINDS: SpecialPageOption[] = [
  {
    kind: 'afterword',
    label: 'Afterword / Appendix',
    shortBadge: 'Afterw.',
    defaultTitle: 'Afterword',
    defaultPageStart: 'odd',
    hint: 'Unnumbered closing section in Back Matter.',
  },
  {
    kind: 'cast-list',
    label: 'Cast of Characters (Auto)',
    shortBadge: 'Cast',
    defaultTitle: 'Cast of Characters',
    defaultPageStart: 'odd',
    isAutoOnly: true,
    hint: 'Generated from marked characters in Story Bible.',
  },
  {
    kind: 'glossary',
    label: 'Glossary (Auto)',
    shortBadge: 'Gloss.',
    defaultTitle: 'Glossary',
    defaultPageStart: 'odd',
    isAutoOnly: true,
    hint: 'Generated from places, terms & concepts.',
  },
  {
    kind: 'index',
    label: 'Subject Index (Auto)',
    shortBadge: 'Index',
    defaultTitle: 'Index',
    defaultPageStart: 'odd',
    isAutoOnly: true,
    hint: 'Back-of-book index in PDF via makeindex.',
  },
  {
    kind: 'colophon',
    label: 'Colophon',
    shortBadge: 'Col.',
    defaultTitle: 'Colophon',
    defaultPageStart: 'next',
  },
  {
    kind: 'blank-page',
    label: 'Blank Page (Spacer)',
    shortBadge: 'Blank',
    defaultTitle: 'Blank Page',
    defaultPageStart: 'next',
    isAutoOnly: true,
  },
  {
    kind: 'custom',
    label: 'Custom Back-Matter Page',
    shortBadge: 'Back',
    defaultTitle: 'Appendix',
    defaultPageStart: 'next',
  },
];

export const ALL_SPECIAL_PAGE_KINDS: SpecialPageOption[] = [...FRONT_PAGE_KINDS, ...BACK_PAGE_KINDS].filter(
  (item, idx, arr) => arr.findIndex((o) => o.kind === item.kind) === idx
);

export const PAGE_START_OPTIONS: Array<{ value: PageStartRule; badge: string; labelKey: string; label: string }> = [
  { value: 'auto', badge: '', labelKey: 'pageStart.auto', label: 'Auto (Default)' },
  { value: 'next', badge: '↵', labelKey: 'pageStart.next', label: 'Next Page' },
  { value: 'odd', badge: 'R', labelKey: 'pageStart.odd', label: 'Odd (Right / Recto)' },
  { value: 'even', badge: 'L', labelKey: 'pageStart.even', label: 'Even (Left / Verso)' },
];

export const NUMBERING_MODE_OPTIONS: Array<{
  value: PageNumberingMode;
  labelKey: string;
  label: string;
}> = [
  {
    value: 'continuous-hidden',
    labelKey: 'pag.continuousHidden',
    label: 'Continuous numbering, hidden in Front Matter (e.g. body starts on p. 9)',
  },
  {
    value: 'restart-hidden',
    labelKey: 'pag.restartHidden',
    label: 'Manuscript restarts at page 1 (Front Matter unnumbered)',
  },
  {
    value: 'roman-front',
    labelKey: 'pag.romanFront',
    label: 'Front Matter roman (i, ii, iii) + Manuscript starts at page 1',
  },
];

export const FRONT_MATTER_PRESETS: Array<{
  id: 'classic-literary' | 'compact-novel' | 'nonfiction';
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'classic-literary',
    label: 'Classic Literary Front Matter (9 Pages)',
    shortLabel: 'Classic Literary (9p)',
    description: 'Half-Title · Synopsis · Title · Copyright · Minor Title · Dedication · TOC · Epigraph · Blank',
  },
  {
    id: 'compact-novel',
    label: 'Compact Novel Front Matter',
    shortLabel: 'Compact Novel',
    description: 'Half-Title · Title Page · Copyright · Dedication',
  },
  {
    id: 'nonfiction',
    label: 'Non-Fiction / Essay',
    shortLabel: 'Non-Fiction',
    description: 'Title Page · Copyright · Foreword · Table of Contents',
  },
];

export function resolveBookTitle(project: ProjectMeta | null | undefined): string {
  if (!project) return '';
  return project.settings.bookMeta?.bookTitle?.trim() || project.title || 'Untitled';
}

export function resolveClientPagination(
  project: ProjectMeta | null | undefined,
  template?: TemplateDetail | null
): BookPaginationSettings {
  const pag = project?.settings.pagination;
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

export function hasExplicitFrontMatter(project: ProjectMeta | null | undefined): boolean {
  return Boolean(project?.frontMatter?.some((n) => n.includeInCompile));
}

export function getSpecialKindMeta(kind: SpecialPageKind | undefined): SpecialPageOption | undefined {
  if (!kind) return undefined;
  return ALL_SPECIAL_PAGE_KINDS.find((k) => k.kind === kind);
}

export function getPageStartBadge(rule: PageStartRule | undefined, pageBreakBefore?: boolean): string {
  if (rule === 'odd') return 'R';
  if (rule === 'even') return 'L';
  if (rule === 'next' || (!rule && pageBreakBefore)) return '↵';
  return '';
}

export function getZoneBadgeSummary(
  zone: BookZone,
  project: ProjectMeta | null | undefined,
  template?: TemplateDetail | null,
  t: (k: string) => string = (k) => k
): string {
  const p = resolveClientPagination(project, template);
  if (zone === 'front') {
    if (p.numberingMode === 'roman-front') return t('zone.front.roman') === 'zone.front.roman' ? 'roman (i, ii)' : t('zone.front.roman');
    if (p.numberingMode === 'restart-hidden') return t('zone.front.restart') === 'zone.front.restart' ? 'no page numbers' : t('zone.front.restart');
    return t('zone.front.continuous') === 'zone.front.continuous'
      ? 'no printed numbers · counts silently'
      : t('zone.front.continuous');
  }
  if (zone === 'body') {
    const start =
      p.bodyStartOn === 'odd'
        ? t('zone.body.odd') === 'zone.body.odd'
          ? 'Odd (Right)'
          : t('zone.body.odd')
        : t('zone.body.next') === 'zone.body.next'
        ? 'Next Page'
        : t('zone.body.next');
    const num =
      p.numberingMode === 'continuous-hidden'
        ? t('zone.body.continuous') === 'zone.body.continuous'
          ? 'continuous numbering'
          : t('zone.body.continuous')
        : t('zone.body.restart') === 'zone.body.restart'
        ? 'starts at page 1'
        : t('zone.body.restart');
    return `${start} · ${num}`;
  }
  return t('book.backMatter') === 'book.backMatter' ? 'Back Matter' : t('book.backMatter');
}

export function getProjectZoneNodes(project: ProjectMeta, zone: BookZone): BinderNode[] {
  if (zone === 'front') return project.frontMatter ?? [];
  if (zone === 'back') return project.backMatter ?? [];
  return project.binder;
}

export function findNodeZone(project: ProjectMeta, nodeId: string): BookZone | null {
  const search = (list: BinderNode[]): boolean =>
    list.some((n) => n.id === nodeId || (n.children ? search(n.children) : false));
  if (search(project.frontMatter ?? [])) return 'front';
  if (search(project.binder)) return 'body';
  if (search(project.backMatter ?? [])) return 'back';
  return null;
}

function removeNodeRecursive(nodes: BinderNode[], removeId: string): { list: BinderNode[]; removed: BinderNode | null } {
  let removed: BinderNode | null = null;
  const list: BinderNode[] = [];
  for (const n of nodes) {
    if (n.id === removeId) {
      removed = { ...n, ...(n.children ? { children: [...n.children] } : {}) };
      continue;
    }
    if (n.children) {
      const res = removeNodeRecursive(n.children, removeId);
      if (res.removed) removed = res.removed;
      list.push({ ...n, children: res.list });
    } else {
      list.push(n);
    }
  }
  return { list, removed };
}

function insertNodeRecursive(
  nodes: BinderNode[],
  targetId: string,
  nodeToInsert: BinderNode,
  position: 'before' | 'after' | 'inside'
): { list: BinderNode[]; inserted: boolean } {
  let inserted = false;
  const out: BinderNode[] = [];
  for (const n of nodes) {
    if (n.id === targetId) {
      inserted = true;
      if (position === 'before') out.push(nodeToInsert, n);
      else if (position === 'after') out.push(n, nodeToInsert);
      else out.push({ ...n, children: [...(n.children ?? []), nodeToInsert] });
      continue;
    }
    if (n.children && !inserted) {
      const res = insertNodeRecursive(n.children, targetId, nodeToInsert, position);
      if (res.inserted) {
        inserted = true;
        out.push({ ...n, children: res.list });
        continue;
      }
    }
    out.push(n);
  }
  return { list: out, inserted };
}

export function moveNodeAcrossZones(
  project: ProjectMeta,
  dragId: string,
  targetZone: BookZone,
  targetId: string | null,
  position: 'before' | 'after' | 'inside'
): { frontMatter: BinderNode[]; binder: BinderNode[]; backMatter: BinderNode[] } | null {
  const sourceZone = findNodeZone(project, dragId);
  if (!sourceZone) return null;

  const front = project.frontMatter ?? [];
  const body = project.binder;
  const back = project.backMatter ?? [];

  if (sourceZone === targetZone) {
    const srcList = getProjectZoneNodes(project, sourceZone);
    const nextList = moveNodeInTree(srcList, dragId, targetId, position);
    if (nextList === srcList) return null;
    return {
      frontMatter: targetZone === 'front' ? nextList : front,
      binder: targetZone === 'body' ? nextList : body,
      backMatter: targetZone === 'back' ? nextList : back,
    };
  }

  const removeFrom = (z: BookZone) =>
    z === sourceZone ? removeNodeRecursive(getProjectZoneNodes(project, z), dragId) : { list: getProjectZoneNodes(project, z), removed: null };

  const fRes = removeFrom('front');
  const mRes = removeFrom('body');
  const bRes = removeFrom('back');
  const removed = fRes.removed ?? mRes.removed ?? bRes.removed;
  if (!removed) return null;

  const adaptedNode: BinderNode = {
    ...removed,
    ...(targetZone === 'front' && !removed.specialKind ? { specialKind: 'custom', compileRole: 'frontmatter' } : {}),
    ...(targetZone === 'back' && !removed.specialKind ? { specialKind: 'afterword', compileRole: 'frontmatter' } : {}),
    ...(targetZone === 'body'
      ? (() => {
          const copy = { ...removed };
          delete copy.specialKind;
          if (copy.compileRole === 'frontmatter') delete copy.compileRole;
          return copy;
        })()
      : {}),
  };

  const applyInsert = (list: BinderNode[]): BinderNode[] => {
    if (!targetId) return [...list, adaptedNode];
    const ins = insertNodeRecursive(list, targetId, adaptedNode, position);
    return ins.inserted ? ins.list : [...list, adaptedNode];
  };

  return {
    frontMatter: targetZone === 'front' ? applyInsert(fRes.list) : fRes.list,
    binder: targetZone === 'body' ? applyInsert(mRes.list) : mRes.list,
    backMatter: targetZone === 'back' ? applyInsert(bRes.list) : bRes.list,
  };
}

function adaptNodeForZone(node: BinderNode, targetZone: BookZone): BinderNode {
  if (targetZone === 'front') {
    return {
      ...node,
      ...(!node.specialKind ? { specialKind: 'custom', compileRole: 'frontmatter' } : {}),
    };
  }
  if (targetZone === 'back') {
    return {
      ...node,
      ...(!node.specialKind ? { specialKind: 'afterword', compileRole: 'frontmatter' } : {}),
    };
  }
  const copy = { ...node };
  delete copy.specialKind;
  if (copy.compileRole === 'frontmatter') delete copy.compileRole;
  return copy;
}

function insertNodesRecursive(
  nodes: BinderNode[],
  targetId: string,
  nodesToInsert: BinderNode[],
  position: 'before' | 'after' | 'inside'
): { list: BinderNode[]; inserted: boolean } {
  let inserted = false;
  const out: BinderNode[] = [];
  for (const n of nodes) {
    if (n.id === targetId) {
      inserted = true;
      if (position === 'before') out.push(...nodesToInsert, n);
      else if (position === 'after') out.push(n, ...nodesToInsert);
      else out.push({ ...n, children: [...(n.children ?? []), ...nodesToInsert] });
      continue;
    }
    if (n.children && !inserted) {
      const res = insertNodesRecursive(n.children, targetId, nodesToInsert, position);
      if (res.inserted) {
        inserted = true;
        out.push({ ...n, children: res.list });
        continue;
      }
    }
    out.push(n);
  }
  return { list: out, inserted };
}

export function moveNodesAcrossZones(
  project: ProjectMeta,
  dragIds: string[],
  targetZone: BookZone,
  targetId: string | null,
  position: 'before' | 'after' | 'inside'
): { frontMatter: BinderNode[]; binder: BinderNode[]; backMatter: BinderNode[] } | null {
  const selectedSet = new Set(dragIds.filter(Boolean));
  if (selectedSet.size === 0) return null;

  // Reject dropping onto a selected node or inside a selected node's subtree
  if (targetId) {
    if (selectedSet.has(targetId)) return null;
    const isUnderSelected = (nodes: BinderNode[], underSelected: boolean): boolean => {
      for (const n of nodes) {
        const curUnder = underSelected || selectedSet.has(n.id);
        if (n.id === targetId && underSelected) return true;
        if (n.children && isUnderSelected(n.children, curUnder)) return true;
      }
      return false;
    };
    if (
      isUnderSelected(project.frontMatter ?? [], false) ||
      isUnderSelected(project.binder, false) ||
      isUnderSelected(project.backMatter ?? [], false)
    ) {
      return null;
    }
  }

  // Extract selected top-most roots across all zones in pre-order (keeps folder subtrees intact)
  const extracted: BinderNode[] = [];
  const extractFromTree = (nodes: BinderNode[]): BinderNode[] => {
    const out: BinderNode[] = [];
    for (const n of nodes) {
      if (selectedSet.has(n.id)) {
        extracted.push({ ...n, ...(n.children ? { children: [...n.children] } : {}) });
        continue;
      }
      if (n.children && n.children.length > 0) {
        out.push({ ...n, children: extractFromTree(n.children) });
      } else {
        out.push(n);
      }
    }
    return out;
  };

  const frontLeft = extractFromTree(project.frontMatter ?? []);
  const bodyLeft = extractFromTree(project.binder);
  const backLeft = extractFromTree(project.backMatter ?? []);

  if (extracted.length === 0) return null;

  const adapted = extracted.map((n) => adaptNodeForZone(n, targetZone));
  const applyInsert = (list: BinderNode[]): BinderNode[] => {
    if (!targetId) return [...list, ...adapted];
    const ins = insertNodesRecursive(list, targetId, adapted, position);
    return ins.inserted ? ins.list : [...list, ...adapted];
  };

  return {
    frontMatter: targetZone === 'front' ? applyInsert(frontLeft) : frontLeft,
    binder: targetZone === 'body' ? applyInsert(bodyLeft) : bodyLeft,
    backMatter: targetZone === 'back' ? applyInsert(backLeft) : backLeft,
  };
}
