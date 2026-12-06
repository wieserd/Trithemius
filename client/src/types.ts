export type NodeType = 'folder' | 'doc';

export type SectionRole = 'auto' | 'part' | 'chapter' | 'section' | 'continuation' | 'frontmatter';
export type ResolvedSectionRole = Exclude<SectionRole, 'auto'>;
export type ContinuationSeparator = 'none' | 'blank-line' | 'ornament';

export interface BinderNode {
  id: string;
  title: string;
  type: NodeType;
  includeInCompile: boolean;
  compileRole?: SectionRole;
  pageBreakBefore?: boolean;
  separatorBefore?: 'auto' | ContinuationSeparator;
  createdAt: string;
  updatedAt: string;
  scrivenerUuid?: string;
  children?: BinderNode[];
}

export type ExportFormat = 'pdf' | 'epub' | 'tex' | 'scriv';

export interface ProjectMeta {
  id: string;
  title: string;
  author: string;
  createdAt: string;
  updatedAt: string;
  binder: BinderNode[];
  trash: BinderNode[];
  settings: {
    defaultTemplateId: string;
    fontFamily: 'serif' | 'sans' | 'mono';
    exportFormat?: ExportFormat;
    includeToc?: boolean;
    exportDate?: string;
  };
}

export interface ProjectSummary {
  id: string;
  title: string;
  author: string;
  docCount: number;
  wordCount: number;
  updatedAt: string;
  createdAt: string;
}

export interface TipTapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  text?: string;
}

export interface DocumentData {
  id: string;
  doc: TipTapNode;
  synopsis: string;
  notes: string;
  updatedAt: string;
}

export type EntityKind = 'character' | 'place' | 'concept' | 'term';

export interface Entity {
  id: string;
  name: string;
  kind: EntityKind;
  aliases: string[];
  notes: string;
  color: string;
}

export type BlockDisplayMode = 'link' | 'card' | 'seamless';

export interface ContentBlock {
  id: string;
  title: string;
  folder?: string;
  tags: string[];
  doc: TipTapNode;
  updatedAt: string;
}

export interface UsageLocation {
  docId: string;
  title: string;
  path: string;
  count: number;
}

export interface UsageStat {
  count: number;
  docIds: string[];
  locations: UsageLocation[];
}

export type LatexEngine = 'xelatex' | 'lualatex' | 'pdflatex';
export type PagePreset = '5x8in' | '5.5x8.5in' | '6x9in' | 'a5' | 'a4' | 'letter' | 'custom';
export type PageNumberPlacement = 'bottom-center' | 'bottom-outer' | 'top-outer' | 'none';

export interface PublishingTemplate {
  schemaVersion: 1;
  id: string;
  name: string;
  description: string;
  page: {
    preset: PagePreset;
    width: number;
    height: number;
    unit: 'mm' | 'in';
    twoSided: boolean;
    margins: {
      inner: number;
      outer: number;
      top: number;
      bottom: number;
    };
    bleed: number;
  };
  typography: {
    bodyFont: string;
    headingFont: string;
    fontSizePt: number;
    lineSpacing: number;
    textAlign: 'justify' | 'left';
    firstLineIndentEm: number;
    paragraphSpacingEm: number;
    language: 'en' | 'de' | 'fr' | 'es';
  };
  chapters: {
    topLevelHeading: 'chapter' | 'section';
    openOn: 'right' | 'any';
    showNumbers: boolean;
    dropSpaceMm: number;
    tocDepth?: 1 | 2 | 3;
    defaultFolderRole?: ResolvedSectionRole;
    defaultTopLevelDocRole?: ResolvedSectionRole;
    defaultNestedDocRole?: ResolvedSectionRole;
    continuationSeparator?: ContinuationSeparator;
    continuationOrnament?: string;
    stripContinuationHeadings?: boolean;
  };
  runningFurniture: {
    headerLeft: string;
    headerRight: string;
    pageNumbers: PageNumberPlacement;
    suppressOnChapterPages: boolean;
  };
  epub: {
    chapterSplitLevel: 1 | 2;
    customCss: string;
  };
  advanced: {
    engine: LatexEngine;
    customLatexPreamble: string;
    overrideMainTex?: string;
  };
  scope?: 'global' | 'project';
  updatedAt: string;
}

export interface TemplateManifest {
  id: string;
  name: string;
  description: string;
  engine: LatexEngine;
  topLevelHeading: 'chapter' | 'section';
  scope?: 'global' | 'project';
  updatedAt: string;
}

export interface TemplateDetail extends PublishingTemplate {
  engine: LatexEngine;
  topLevelHeading: 'chapter' | 'section';
  mainTex: string;
  assets: string[];
}

export interface ImportReport {
  projectId: string;
  importedDocs: number;
  importedFolders: number;
  wordCount: number;
  warnings: string[];
  sourcePaths: string[];
  importToken?: string;
  createdNodeIds?: string[];
  importedTemplates?: Array<{ id: string; name: string }>;
}

export interface PdfPreviewMeta {
  previewId: string;
  pageCount: number;
  widthPt: number;
  heightPt: number;
  compiledAt: string;
  scope: 'chapter' | 'full';
  templateMeta: {
    name: string;
    width: number;
    height: number;
    unit: 'mm' | 'in';
    bleed: number;
    twoSided: boolean;
    margins: {
      inner: number;
      outer: number;
      top: number;
      bottom: number;
    };
  };
}

export interface AddonManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  capabilities: string[];
  source?: 'builtin' | 'external';
  dir?: string;
}

export interface AddonLoadError {
  folder: string;
  message: string;
}

export interface SearchHit {
  id: string;
  kind: 'doc' | 'entity' | 'block';
  title: string;
  snippet: string;
}

declare global {
  interface Window {
    trithemiusNative?: {
      isNativeMacApp: boolean;
      pickPaths: (opts?: { allowDirectories?: boolean; multiple?: boolean }) => Promise<string[]>;
      openInBrowser?: () => void;
      revealFolder?: (kind: 'projects' | 'addons' | 'templates') => void;
    };
  }
}
