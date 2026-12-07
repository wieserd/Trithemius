/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { Entity, EntityPronouns, PronounPresetId, PronounSlot } from '../types.js';

export const PRONOUN_SLOT_LABELS: Record<PronounSlot, string> = {
  subject: 'Subject (she/he/they)',
  object: 'Object (her/him/them)',
  possessive: 'Possessive (her/his/their)',
  possessivePronoun: 'Poss. Pronoun (hers/his/theirs)',
  reflexive: 'Reflexive (herself/himself/themself)',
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

function applyCapitalize(text: string, capitalize?: unknown): string {
  if (!text) return text;
  if (capitalize === true || capitalize === 'true') {
    return text.charAt(0).toUpperCase() + text.slice(1);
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
