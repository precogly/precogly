import i18n from '@/i18n'
import type { ItemRemovalPreview } from '@/features/libraries/types/packs'

export type RemovableKind = 'components' | 'requirements' | 'taxonomy'

const WHAT_STAYS: Record<RemovableKind, string> = {
  get components() {
    return i18n.t('organization:removal.componentsStay')
  },
  get taxonomy() {
    return i18n.t('organization:removal.taxonomyStays')
  },
  get requirements() {
    return i18n.t('organization:removal.requirementsStay')
  },
}

/** What removing does, in sentences. */
export function removalLines(kind: RemovableKind, preview: ItemRemovalPreview): string[] {
  const { name, itemName, itemsBelow, stillAppliesFrom } = preview
  if (stillAppliesFrom) {
    return [i18n.t('organization:removal.stillApplies', { name, stillAppliesFrom, itemName })]
  }
  const lines = [
    itemsBelow > 0
      ? i18n.t('organization:removal.stopsApplyingWithItemsBelow', {
          count: itemsBelow,
          name,
          itemName,
        })
      : i18n.t('organization:removal.stopsApplying', { name, itemName }),
  ]
  if (kind === 'requirements' && preview.requirementsWithWork > 0) {
    lines.push(
      i18n.t('organization:removal.requirementsWithWork', { count: preview.requirementsWithWork })
    )
  }
  return [...lines, WHAT_STAYS[kind], i18n.t('organization:removal.nothingIsDeleted')]
}
