/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import {
  Entity,
  EntityFieldKind,
  EntityInsertSpec,
  EntityMilestone,
  EntityPronouns,
  PronounPresetId,
  PronounSlot,
} from '../types';

export const PRONOUN_SLOT_LABELS: Record<PronounSlot, { short: string; label: string }> = {
  subject: { short: 'Subj', label: 'Subject (she/he/they)' },
  object: { short: 'Obj', label: 'Object (her/him/them)' },
  possessive: { short: 'Poss', label: 'Possessive (her/his/their)' },
  possessivePronoun: { short: 'Poss Pron', label: 'Poss. Pronoun (hers/his/theirs)' },
  reflexive: { short: 'Refl', label: 'Reflexive (herself/himself/themself)' },
};

export const PRONOUN_PRESETS: Record<Exclude<PronounPresetId, 'custom'>, EntityPronouns> = {
  'she-her': {
    preset: 'she-her',
    genderLabel: 'Female',
    subject: 'she',
    object: 'her',
    possessive: 'her',
    possessivePronoun: 'hers',
    reflexive: 'herself',
  },
  'he-him': {
    preset: 'he-him',
    genderLabel: 'Male',
    subject: 'he',
    object: 'him',
    possessive: 'his',
    possessivePronoun: 'his',
    reflexive: 'himself',
  },
  'they-them': {
    preset: 'they-them',
    genderLabel: 'Non-binary',
    subject: 'they',
    object: 'them',
    possessive: 'their',
    possessivePronoun: 'theirs',
    reflexive: 'themself',
  },
  'de-sie': {
    preset: 'de-sie',
    genderLabel: 'Weiblich (DE)',
    subject: 'sie',
    object: 'ihr',
    possessive: 'ihre',
    possessivePronoun: 'ihre',
    reflexive: 'sich',
  },
  'de-er': {
    preset: 'de-er',
    genderLabel: 'Männlich (DE)',
    subject: 'er',
    object: 'ihm',
    possessive: 'seine',
    possessivePronoun: 'seine',
    reflexive: 'sich',
  },
};

export function capitalizeWord(text: string): string {
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function applyCapitalize(text: string, capitalize?: unknown): string {
  if (!text) return text;
  if (capitalize === true || capitalize === 'true') {
    return capitalizeWord(text);
  }
  return text;
}

export function resolveEntityLabel(entity: Entity | undefined, attrs?: Record<string, unknown>): string {
  const capitalize = attrs?.capitalize;
  if (entity) {
    const rawField = typeof attrs?.field === 'string' ? attrs.field.trim() : '';
    const variantId = typeof attrs?.variantId === 'string' ? attrs.variantId.trim() : '';
    const field = rawField || (variantId ? 'variant' : 'name');

    if (field === 'variant' && variantId) {
      const variant = entity.variants?.find((v) => v.id === variantId);
      if (variant && variant.value.trim()) {
        return applyCapitalize(variant.value.trim(), capitalize);
      }
    }

    if (field === 'alias') {
      const rawIdx = attrs?.aliasIndex;
      const idx = typeof rawIdx === 'number' ? rawIdx : Number(rawIdx);
      if (Number.isInteger(idx) && idx >= 0 && entity.aliases?.[idx]?.trim()) {
        return applyCapitalize(entity.aliases[idx].trim(), capitalize);
      }
    }

    if (field === 'pronoun') {
      const slot = typeof attrs?.pronounSlot === 'string' ? (attrs.pronounSlot.trim() as PronounSlot) : 'subject';
      const val = entity.pronouns?.[slot]?.trim();
      if (val) {
        return applyCapitalize(val, capitalize);
      }
      const fallback = String(attrs?.label ?? '').trim();
      if (fallback) return applyCapitalize(fallback, capitalize);
    }

    if (field === 'attribute') {
      const key = typeof attrs?.attributeKey === 'string' ? attrs.attributeKey.trim().toLowerCase() : '';
      if (key) {
        const attr = entity.attributes?.find((a) => a.key.trim().toLowerCase() === key);
        if (attr && attr.value.trim()) {
          return applyCapitalize(attr.value.trim(), capitalize);
        }
      }
      const fallback = String(attrs?.label ?? '').trim();
      if (fallback) return applyCapitalize(fallback, capitalize);
    }

    return applyCapitalize(entity.name, capitalize);
  }
  return applyCapitalize(String(attrs?.label ?? '[Unknown Entity]'), capitalize);
}

export interface InsertableEntityField {
  key: string;
  field: EntityFieldKind | 'image';
  category: 'Name' | 'Variant' | 'Alias' | 'Pronoun' | 'Attribute' | 'Portrait';
  label: string;
  value: string;
  spec: EntityInsertSpec;
}

export function getInsertableEntityFields(entity: Entity): InsertableEntityField[] {
  const out: InsertableEntityField[] = [
    {
      key: 'name',
      field: 'name',
      category: 'Name',
      label: 'Primary Name',
      value: entity.name,
      spec: { entityId: entity.id, field: 'name' },
    },
  ];

  for (const v of entity.variants ?? []) {
    if (!v.value.trim()) continue;
    out.push({
      key: `variant:${v.id}`,
      field: 'variant',
      category: 'Variant',
      label: v.label || 'Variant',
      value: v.value.trim(),
      spec: { entityId: entity.id, field: 'variant', variantId: v.id },
    });
  }

  (entity.aliases ?? []).forEach((alias, idx) => {
    const clean = alias.trim();
    if (!clean) return;
    out.push({
      key: `alias:${idx}`,
      field: 'alias',
      category: 'Alias',
      label: 'Alias',
      value: clean,
      spec: { entityId: entity.id, field: 'alias', aliasIndex: idx },
    });
  });

  if (entity.pronouns) {
    const slots: PronounSlot[] = ['subject', 'object', 'possessive', 'possessivePronoun', 'reflexive'];
    for (const slot of slots) {
      const val = entity.pronouns[slot]?.trim();
      if (!val) continue;
      out.push({
        key: `pronoun:${slot}:cap`,
        field: 'pronoun',
        category: 'Pronoun',
        label: `${PRONOUN_SLOT_LABELS[slot].short} (Cap)`,
        value: capitalizeWord(val),
        spec: { entityId: entity.id, field: 'pronoun', pronounSlot: slot, capitalize: true },
      });
      out.push({
        key: `pronoun:${slot}:low`,
        field: 'pronoun',
        category: 'Pronoun',
        label: PRONOUN_SLOT_LABELS[slot].short,
        value: val,
        spec: { entityId: entity.id, field: 'pronoun', pronounSlot: slot, capitalize: false },
      });
    }
  }

  for (const attr of entity.attributes ?? []) {
    const k = attr.key.trim();
    const val = attr.value.trim();
    if (!k || !val) continue;
    out.push({
      key: `attr:${k.toLowerCase()}`,
      field: 'attribute',
      category: 'Attribute',
      label: k,
      value: val,
      spec: { entityId: entity.id, field: 'attribute', attributeKey: k },
    });
  }

  if (entity.portraitFile) {
    out.push({
      key: 'image',
      field: 'image',
      category: 'Portrait',
      label: 'Portrait Figure',
      value: 'Image Block',
      spec: { entityId: entity.id, insertImage: true },
    });
  }

  return out;
}

export function buildEntityRefAttrs(
  entity: Entity,
  spec: EntityInsertSpec
): {
  entityId: string;
  label: string;
  field: EntityFieldKind;
  variantId?: string;
  aliasIndex?: number;
  pronounSlot?: PronounSlot;
  attributeKey?: string;
  capitalize?: boolean;
} {
  const field: EntityFieldKind = spec.field || (spec.variantId ? 'variant' : 'name');
  const attrs: {
    entityId: string;
    label: string;
    field: EntityFieldKind;
    variantId?: string;
    aliasIndex?: number;
    pronounSlot?: PronounSlot;
    attributeKey?: string;
    capitalize?: boolean;
  } = {
    entityId: entity.id,
    label: entity.name,
    field,
  };
  if (field === 'variant' && spec.variantId) attrs.variantId = spec.variantId;
  if (field === 'alias' && typeof spec.aliasIndex === 'number') attrs.aliasIndex = spec.aliasIndex;
  if (field === 'pronoun' && spec.pronounSlot) attrs.pronounSlot = spec.pronounSlot;
  if (field === 'attribute' && spec.attributeKey) attrs.attributeKey = spec.attributeKey;
  if (spec.capitalize) attrs.capitalize = true;
  attrs.label = resolveEntityLabel(entity, attrs);
  return attrs;
}

export function entityPortraitUrl(projectId: string, portraitFile?: string): string | null {
  if (!portraitFile) return null;
  return `/api/projects/${encodeURIComponent(projectId)}/assets/entities/${encodeURIComponent(portraitFile)}`;
}

export function getMilestonesUpToDoc(
  entity: Entity,
  orderedDocIds: string[],
  currentDocId?: string
): EntityMilestone[] {
  const milestones = entity.milestones ?? [];
  if (milestones.length === 0) return [];
  const docOrder = new Map<string, number>();
  orderedDocIds.forEach((id, idx) => docOrder.set(id, idx));

  const cutoff = currentDocId ? docOrder.get(currentDocId) : undefined;

  return milestones
    .filter((m) => {
      if (cutoff === undefined) return true;
      const mIdx = docOrder.get(m.docId);
      return mIdx === undefined || mIdx <= cutoff;
    })
    .slice()
    .sort((a, b) => {
      const ia = docOrder.get(a.docId) ?? Number.MAX_SAFE_INTEGER;
      const ib = docOrder.get(b.docId) ?? Number.MAX_SAFE_INTEGER;
      return ia - ib;
    });
}
