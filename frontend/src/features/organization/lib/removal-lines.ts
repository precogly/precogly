import { counted } from '@/features/libraries/lib/pack-types'
import type { ItemRemovalPreview } from '@/features/libraries/types/packs'

export type RemovableKind = 'components' | 'requirements' | 'taxonomy'

const WHAT_STAYS: Record<RemovableKind, string> = {
  components:
    'Its components, templates, threats and controls are no longer offered. Those already in use stay.',
  taxonomy: 'Its categories are no longer offered. Categories already on threats stay.',
  requirements: 'Evidence, opt-outs and control links are kept, and count again if you put it back.',
}

/** What removing does, in sentences. */
export function removalLines(kind: RemovableKind, preview: ItemRemovalPreview): string[] {
  const { name, itemName, itemsBelow, stillAppliesFrom } = preview
  if (stillAppliesFrom) {
    return [`${name} is also set on ${stillAppliesFrom}, so it still applies to ${itemName}.`]
  }
  const where = itemsBelow > 0 ? `${itemName} and ${counted(itemsBelow, 'item')} below` : itemName
  const lines = [`${name} stops applying to ${where}.`]
  if (kind === 'requirements' && preview.requirementsWithWork > 0) {
    const count = preview.requirementsWithWork
    lines.push(
      `${counted(count, 'requirement')} ${count === 1 ? 'is Failing or has' : 'are Failing or have'} evidence or an opt-out.`
    )
  }
  return [...lines, WHAT_STAYS[kind], 'Nothing is deleted.']
}
