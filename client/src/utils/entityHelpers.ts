import { Entity, EntityMilestone } from '../types';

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
