/** The three lists of packs, and what a pack holds in a few words. */

import type { PackContentSummary, PackType } from '@/features/libraries/types/packs'

export const PACK_TYPES: PackType[] = ['components', 'requirements', 'taxonomy']

export const PACK_TYPE_HEADINGS: Record<PackType, string> = {
  components: 'Components',
  requirements: 'Requirements',
  taxonomy: 'Taxonomies',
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

export function counted(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`
}

/** "a", "a and b", "a, b and c" */
export function joinWithAnd(parts: string[]): string {
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/**
 * What is inside, from the counts, so an author never types it in:
 * "Components only", "Components, threats and controls",
 * "3 requirement sets, 278 requirements", "1 taxonomy, 116 entries".
 */
export function packLabel(counts: PackContentSummary): string {
  const parts: string[] = []
  const kinds = [
    counts.components > 0 && 'components',
    counts.threats > 0 && 'threats',
    counts.countermeasures > 0 && 'controls',
  ].filter((kind): kind is string => kind !== false)
  if (kinds.length === 0 && counts.templates > 0) kinds.push('diagram templates')
  if (kinds.length > 0) {
    const words = joinWithAnd(kinds)
    parts.push(
      words[0].toUpperCase() + words.slice(1) + (kinds.length === 1 ? ' only' : '')
    )
  }
  if (counts.frameworks > 0) {
    parts.push(
      counted(counts.frameworks, 'requirement set'),
      counted(counts.requirements, 'requirement')
    )
  }
  if (counts.taxonomies > 0) {
    parts.push(
      counted(counts.taxonomies, 'taxonomy', 'taxonomies'),
      counted(counts.taxonomyEntries, 'entry', 'entries')
    )
  }
  return parts.join(', ')
}
