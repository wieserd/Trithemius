import type {
  AddonManifest,
  ContentBlock,
  DocumentData,
  Entity,
  ProjectMeta,
  TipTapNode,
} from '../../shared/types/index.js';

export type * from '../../shared/types/index.js';

export interface AddonContext {
  project: ProjectMeta;
  docs: Map<string, DocumentData>;
  entities: Entity[];
  blocks: ContentBlock[];
  resolvePlainText: (doc: TipTapNode) => string;
}

export interface AddonDefinition {
  manifest: AddonManifest;
  onProjectOpen?: (ctx: AddonContext) => void | Promise<void>;
  onDocumentSave?: (ctx: AddonContext, docId: string) => void | Promise<void>;
  onBeforeExport?: (ctx: AddonContext, format: 'tex' | 'pdf' | 'epub' | 'scriv') => void | Promise<void>;
  run?: (ctx: AddonContext, input?: Record<string, unknown>) => Promise<Record<string, unknown>> | Record<string, unknown>;
}
