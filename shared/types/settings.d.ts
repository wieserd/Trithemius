/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

export type UiLanguage = 'en' | 'de' | 'es' | 'it' | 'ru';
export type AppTheme = 'light' | 'sepia' | 'dark';
export type DictationLanguage = 'auto' | 'de-DE' | 'en-US' | 'en-GB';

export interface AppSettings {
  language: UiLanguage;
  uiDensity: 'comfortable' | 'compact';
  editorFontSize: 'small' | 'normal' | 'large';
  defaultEditorFont: 'serif' | 'sans' | 'mono';
  defaultWriteView: 'continuous' | 'single' | 'print';
  theme?: AppTheme;
  typewriterScroll?: boolean;
  smartTypography?: boolean;
  dictationEnabled?: boolean;
  dictationLanguage?: DictationLanguage;
  editingStudioEnabled?: boolean;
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
  type: 'project' | 'doc' | 'entities' | 'blocks' | 'footnotes' | 'comments' | 'snapshots' | 'templates';
  targetId?: string;
  timestamp: string;
}
