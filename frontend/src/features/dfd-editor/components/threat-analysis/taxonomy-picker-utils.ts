/**
 * Rules for the threat category picker (TaxonomyCategoryPicker).
 *
 * The model's methodologies decide which taxonomies are one click away: a
 * methodology whose lowercase name is an installed taxonomy slug ("STRIDE"
 * and `stride`) shows that taxonomy's entries as chips, when it is small
 * enough to show whole. Every installed taxonomy is also searchable, grouped
 * by taxonomy, with the quick ones first.
 */
import { formatTaxonomyEntryLabel, type TaxonomyEntry } from '@/types/domain'

/** A taxonomy with more entries than this is search-only, never chips. */
export const MAX_CHIP_ENTRIES = 20

export interface TaxonomyGroup {
  slug: string
  name: string
  entries: TaxonomyEntry[]
}

/** Installed taxonomies, grouped, keeping the API's entry order inside each. */
export function groupTaxonomyEntries(entries: TaxonomyEntry[]): TaxonomyGroup[] {
  const groups = new Map<string, TaxonomyGroup>()
  for (const entry of entries) {
    let group = groups.get(entry.taxonomySlug)
    if (!group) {
      group = { slug: entry.taxonomySlug, name: entry.taxonomyName ?? entry.taxonomySlug, entries: [] }
      groups.set(entry.taxonomySlug, group)
    }
    group.entries.push(entry)
  }
  return [...groups.values()]
}

/** Slugs of the installed taxonomies that match the model's methodologies, in methodology order. */
export function methodologyTaxonomySlugs(methodologies: string[], groups: TaxonomyGroup[]): string[] {
  const installed = new Set(groups.map((group) => group.slug))
  const slugs: string[] = []
  for (const methodology of methodologies) {
    const slug = methodology.trim().toLowerCase()
    if (installed.has(slug) && !slugs.includes(slug)) slugs.push(slug)
  }
  return slugs
}

/** The taxonomies shown as chips: the methodology ones small enough to show whole. */
export function chipGroups(groups: TaxonomyGroup[], quickSlugs: string[]): TaxonomyGroup[] {
  return quickSlugs
    .map((slug) => groups.find((group) => group.slug === slug))
    .filter((group): group is TaxonomyGroup => !!group && group.entries.length <= MAX_CHIP_ENTRIES)
}

/** Groups for the search list: the methodology taxonomies first, then the rest by name. */
export function orderedSearchGroups(groups: TaxonomyGroup[], quickSlugs: string[]): TaxonomyGroup[] {
  const quick = quickSlugs
    .map((slug) => groups.find((group) => group.slug === slug))
    .filter((group): group is TaxonomyGroup => !!group)
  const rest = groups
    .filter((group) => !quickSlugs.includes(group.slug))
    .sort((left, right) => left.name.localeCompare(right.name))
  return [...quick, ...rest]
}

/**
 * The label in lists and chips. STRIDE shows its category name; every other
 * taxonomy shows its id and title ("T1005 Data from Local System"), since an
 * id alone means little to most people.
 */
export function taxonomyEntryLabel(entry: Pick<TaxonomyEntry, 'taxonomySlug' | 'externalId' | 'title'>): string {
  const shortLabel = formatTaxonomyEntryLabel(entry)
  if (entry.taxonomySlug === 'stride' || !entry.title || entry.title === shortLabel) return shortLabel
  return `${shortLabel} ${entry.title}`
}

/** The text the search box matches: id, short label and title. */
export function taxonomyEntrySearchText(entry: TaxonomyEntry): string {
  return `${entry.externalId} ${formatTaxonomyEntryLabel(entry)} ${entry.title}`.toLowerCase()
}

/** Toggle one entry id in a selection, keeping the order. */
export function toggleEntryId(selectedIds: number[], entryId: number): number[] {
  return selectedIds.includes(entryId)
    ? selectedIds.filter((selectedId) => selectedId !== entryId)
    : [...selectedIds, entryId]
}
