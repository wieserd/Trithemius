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
