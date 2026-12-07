/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

export type EntityKind = 'character' | 'place' | 'concept' | 'term';

export type PronounPresetId = 'she-her' | 'he-him' | 'they-them' | 'de-sie' | 'de-er' | 'custom';
export type PronounSlot = 'subject' | 'object' | 'possessive' | 'possessivePronoun' | 'reflexive';

export interface EntityPronouns {
  preset?: PronounPresetId;
  genderLabel?: string;
  subject: string;
  object: string;
  possessive: string;
  possessivePronoun: string;
  reflexive: string;
}

export type EntityFieldKind = 'name' | 'variant' | 'alias' | 'pronoun' | 'attribute';
export type EntityImageSize = 'small' | 'medium' | 'full';

export interface EntityInsertSpec {
  entityId: string;
  field?: EntityFieldKind;
  variantId?: string;
  aliasIndex?: number;
  pronounSlot?: PronounSlot;
  attributeKey?: string;
  capitalize?: boolean;
  insertImage?: boolean;
}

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
  pronouns?: EntityPronouns;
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
  field?: EntityFieldKind;
  variantId?: string;
  aliasIndex?: number;
  pronounSlot?: PronounSlot;
  attributeKey?: string;
  capitalize?: boolean;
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

export interface ParentBlockUsage {
  blockId: string;
  title: string;
  count: number;
}

export interface IndirectUsageLocation {
  docId: string;
  title: string;
  path: string;
  viaBlockId: string;
  viaBlockTitle: string;
  count: number;
}

export interface UsageStat {
  count: number;
  docIds: string[];
  locations: UsageLocation[];
  parentBlocks?: ParentBlockUsage[];
  indirectLocations?: IndirectUsageLocation[];
}
