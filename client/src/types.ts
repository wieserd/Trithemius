export type NodeType = 'folder' | 'doc';

export type BookZone = 'front' | 'body' | 'back';
export type PageStartRule = 'auto' | 'next' | 'odd' | 'even';
export type GlobalStartRule = 'odd' | 'next';
export type PageNumberingMode = 'continuous-hidden' | 'restart-hidden' | 'roman-front';
export type SpecialPageKind =
  | 'half-title'
  | 'synopsis'
  | 'title-page'
  | 'copyright'
  | 'minor-title'
  | 'dedication'
  | 'epigraph'
  | 'toc'
  | 'blank-page'
  | 'foreword'
  | 'afterword'
  | 'cast-list'
  | 'glossary'
  | 'index'
  | 'colophon'
  | 'custom';

export interface BookPaginationSettings {
  numberingMode: PageNumberingMode;
  bodyStartOn: GlobalStartRule;
  chapterStartOn: GlobalStartRule;
  partStartOn: GlobalStartRule;
}

export type SectionRole = 'auto' | 'part' | 'chapter' | 'section' | 'continuation' | 'frontmatter';
export type ResolvedSectionRole = Exclude<SectionRole, 'auto'>;
export type ContinuationSeparator = 'none' | 'blank-line' | 'ornament';

export interface BinderNode {
  id: string;
  title: string;
  type: NodeType;
  includeInCompile: boolean;
  compileRole?: SectionRole;
  specialKind?: SpecialPageKind;
  pageStart?: PageStartRule;
  pageBreakBefore?: boolean;
  separatorBefore?: 'auto' | ContinuationSeparator;
  createdAt: string;
  updatedAt: string;
  scrivenerUuid?: string;
  children?: BinderNode[];
}

export type ExportFormat = 'pdf' | 'epub' | 'tex' | 'scriv';

export type UiLanguage = 'en' | 'de' | 'es' | 'it' | 'ru';

export interface AppSettings {
  language: UiLanguage;
  uiDensity: 'comfortable' | 'compact';
  editorFontSize: 'small' | 'normal' | 'large';
  defaultEditorFont: 'serif' | 'sans' | 'mono';
  defaultWriteView: 'continuous' | 'single' | 'print';
}

export interface BookMetadata {
  bookTitle?: string;
  subtitle?: string;
  publisher?: string;
  edition?: string;
  isbn?: string;
  titleImageFile?: string;
  includeCopyrightPage?: boolean;
  copyrightText?: string;
}

export interface ProjectMeta {
  id: string;
  title: string;
  author: string;
  createdAt: string;
  updatedAt: string;
  frontMatter?: BinderNode[];
  binder: BinderNode[];
  backMatter?: BinderNode[];
  trash: BinderNode[];
  settings: {
    defaultTemplateId: string;
    fontFamily: 'serif' | 'sans' | 'mono';
    exportFormat?: ExportFormat;
    includeToc?: boolean;
    includeCastList?: boolean;
    includeGlossary?: boolean;
    includeIndex?: boolean;
    exportDate?: string;
    bookMeta?: BookMetadata;
    pagination?: BookPaginationSettings;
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

export interface EntityVariant {
  id: string;
  label: string;
  value: string;
}

export interface EntityAttribute {
  key: string;
  value: string;
}

export interface EntityRelationship {
  id: string;
  targetEntityId: string;
  label: string;
  notes?: string;
}

export interface EntityMilestone {
  id: string;
  docId: string;
  summary: string;
}

export interface Entity {
  id: string;
  name: string;
  kind: EntityKind;
  folder?: string;
  shortDescription?: string;
  aliases: string[];
  variants?: EntityVariant[];
  attributes?: EntityAttribute[];
  relationships?: EntityRelationship[];
  milestones?: EntityMilestone[];
  portraitFile?: string;
  includeInCastList?: boolean;
  includeInIndex?: boolean;
  notes: string;
  color: string;
}

export interface UnlinkedMentionMatch {
  docId: string;
  docTitle: string;
  docPath: string;
  entityId: string;
  entityName: string;
  matchedText: string;
  variantId?: string;
  count: number;
  preview: string;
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
  snippets?: string[];
}

export interface UsageStat {
  count: number;
  docIds: string[];
  locations: UsageLocation[];
}

export type LatexEngine = 'xelatex' | 'lualatex' | 'pdflatex';
export type RenderMode = 'latex' | 'html';
export type PagePreset = '5x8in' | '5.5x8.5in' | '6x9in' | 'a5' | 'a4' | 'letter' | 'custom';
export type PageNumberPlacement = 'bottom-center' | 'bottom-outer' | 'top-outer' | 'none';
export type TitlePageStyle = 'classic-centered' | 'modern-left' | 'editorial-rule' | 'framed';
export type ChapterOpenerStyle = 'classic' | 'centered-ornament' | 'big-number' | 'editorial-rule' | 'modern-sans';
export type QuoteStyle = 'italic-indent' | 'accent-bar' | 'tinted-box';

export interface BookDesignSpec {
  presetId?: string;
  colors: {
    text: string;
    heading: string;
    accent: string;
  };
  titlePage: {
    style: TitlePageStyle;
    titleSizePt: number;
    subtitleSizePt: number;
    uppercaseTitle: boolean;
    showRule: boolean;
    ornament: string;
  };
  chapterOpener: {
    style: ChapterOpenerStyle;
    sizePt: number;
    align: 'left' | 'center' | 'right';
    uppercase: boolean;
    smallCaps: boolean;
    ornament: string;
    dropCap: boolean;
  };
  headings: {
    h1SizePt: number;
    h2SizePt: number;
    h3SizePt: number;
    bold: boolean;
    italic: boolean;
    uppercase: boolean;
    underlineRule: boolean;
  };
  quotes: {
    style: QuoteStyle;
  };
}

export interface PublishingTemplate {
  schemaVersion: 1;
  id: string;
  name: string;
  description: string;
  renderMode?: RenderMode;
  design?: BookDesignSpec;
  customHtml?: {
    html?: string;
    css?: string;
  };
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
  renderMode?: RenderMode;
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
