export type UiLanguage = 'en' | 'de' | 'es' | 'it' | 'ru';
export type AppTheme = 'light' | 'sepia' | 'dark';

export interface AppSettings {
  language: UiLanguage;
  uiDensity: 'comfortable' | 'compact';
  editorFontSize: 'small' | 'normal' | 'large';
  defaultEditorFont: 'serif' | 'sans' | 'mono';
  defaultWriteView: 'continuous' | 'single' | 'print';
  theme?: AppTheme;
  typewriterScroll?: boolean;
  smartTypography?: boolean;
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

export interface SyncEvent {
  type: 'project' | 'doc' | 'entities' | 'blocks' | 'footnotes' | 'templates';
  targetId?: string;
  timestamp: string;
}
