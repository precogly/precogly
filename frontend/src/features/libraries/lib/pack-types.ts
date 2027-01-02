/** The three lists of packs, and what a pack holds in a few words. */

import i18n from '@/i18n'
import type { PackContentSummary, PackType } from '@/features/libraries/types/packs'

export const PACK_TYPES: PackType[] = ['components', 'requirements', 'taxonomy']

export const PACK_TYPE_HEADINGS: Record<PackType, string> = {
  get components() {
    return i18n.t('libraries:packTypes.components')
  },
  get requirements() {
    return i18n.t('libraries:packTypes.requirements')
  },
  get taxonomy() {
    return i18n.t('libraries:packTypes.taxonomies')
  },
}

/** One group per type that has packs, in the order of the page. */
export function byPackType<Pack>(
  packs: Pack[],
  typeOf: (pack: Pack) => string
): Array<{ type: PackType; heading: string; packs: Pack[] }> {
  return PACK_TYPES.map((type) => ({
    type,
    heading: PACK_TYPE_HEADINGS[type],
    packs: packs.filter((pack) => typeOf(pack) === type),
  })).filter((group) => group.packs.length > 0)
}

/** "a", "a and b", "a, b and c" */
export function joinWithAnd(parts: string[]): string {
  if (parts.length <= 1) return parts.join('')
  return i18n.t('libraries:packContents.listWithAnd', {
    first: parts.slice(0, -1).join(', '),
    last: parts[parts.length - 1],
  })
}

/** What a pack of components holds, by which of the three it has. */
function componentPackLabel({ components, threats, countermeasures }: PackContentSummary) {
  const has = [components > 0, threats > 0, countermeasures > 0].map(Number).join('')
  switch (has) {
    case '111':
      return i18n.t('libraries:packLabel.componentsThreatsAndControls')
    case '110':
      return i18n.t('libraries:packLabel.componentsAndThreats')
    case '101':
      return i18n.t('libraries:packLabel.componentsAndControls')
    case '011':
      return i18n.t('libraries:packLabel.threatsAndControls')
    case '100':
      return i18n.t('libraries:packLabel.componentsOnly')
    case '010':
      return i18n.t('libraries:packLabel.threatsOnly')
    case '001':
      return i18n.t('libraries:packLabel.controlsOnly')
    default:
      return null
  }
}

/**
 * What is inside, from the counts, so an author never types it in:
 * "Components only", "Components, threats and controls",
 * "3 requirement sets, 278 requirements", "1 taxonomy, 116 entries".
 */
export function packLabel(counts: PackContentSummary): string {
  const parts: string[] = []
  const componentsLabel = componentPackLabel(counts)
  if (componentsLabel) parts.push(componentsLabel)
  else if (counts.templates > 0) parts.push(i18n.t('libraries:packLabel.diagramTemplatesOnly'))
  if (counts.frameworks > 0) {
    parts.push(
      i18n.t('libraries:packContents.requirementSets', { count: counts.frameworks }),
      i18n.t('libraries:packContents.requirements', { count: counts.requirements })
    )
  }
  if (counts.taxonomies > 0) {
    parts.push(
      i18n.t('libraries:packContents.taxonomies', { count: counts.taxonomies }),
      i18n.t('libraries:packContents.entries', { count: counts.taxonomyEntries })
    )
  }
  return parts.join(', ')
}
