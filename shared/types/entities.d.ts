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
