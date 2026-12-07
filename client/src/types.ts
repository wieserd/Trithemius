/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

export type * from '../../shared/types/index';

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

export interface SearchHit {
  id: string;
  kind: 'doc' | 'entity' | 'block';
  title: string;
  snippet: string;
}

export interface FindMatchHit {
  index: number;
  matchText: string;
  snippetBefore: string;
  snippetAfter: string;
}

export interface FindResultItem {
  id: string;
  kind: 'doc' | 'block';
  title: string;
  path: string;
  matches: FindMatchHit[];
}

export interface FindProjectResponse {
  totalMatches: number;
  items: FindResultItem[];
}

export interface ReplaceProjectResponse {
  replacedCount: number;
  affectedDocIds: string[];
  affectedBlockIds: string[];
}

declare global {
  interface Window {
    trithemiusNative?: {
      isNativeMacApp: boolean;
      pickPaths: (opts?: { allowDirectories?: boolean; multiple?: boolean }) => Promise<string[]>;
      openInBrowser?: () => void;
      revealFolder?: (kind: 'projects' | 'addons' | 'templates') => void;
      startDictation?: (opts: { locale: 'de-DE' | 'en-US' | 'en-GB'; preferOnDevice?: boolean }) => Promise<{
        ok: boolean;
        sessionId?: string;
        locale?: string;
        onDevice?: boolean;
        error?: string;
      }>;
      stopDictation?: () => Promise<{ ok: boolean }>;
      getDictationCapabilities?: () => Promise<{
        supported: boolean;
        native: boolean;
        locales: Array<{ code: string; available: boolean; onDevice: boolean }>;
      }>;
    };
  }
}
