import { Entity } from '../types.js';

export function resolveEntityLabel(entity: Entity | undefined, attrs?: Record<string, unknown>): string {
  if (entity) {
    const variantId = typeof attrs?.variantId === 'string' ? attrs.variantId.trim() : '';
    if (variantId) {
      const variant = entity.variants?.find((v) => v.id === variantId);
      if (variant && variant.value.trim()) {
        return variant.value.trim();
      }
    }
    return entity.name;
  }
  return String(attrs?.label ?? '[Unknown Entity]');
}
