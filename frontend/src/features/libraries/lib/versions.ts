/** The versions of a pack, grouped the way the page shows them. */

import type { LibraryPackListItem } from '@/features/libraries/types/packs'

export interface PackGroup {
  slug: string
  /** The name of the newest version. */
  name: string
  /** Newest first. */
  versions: LibraryPackListItem[]
}

/** Versions are dates with a counter, such as 2026.11.27.1, compared number by number. */
export function compareVersions(first: string, second: string): number {
  return first.localeCompare(second, undefined, { numeric: true })
}

export function groupByPack(packs: LibraryPackListItem[]): PackGroup[] {
  const bySlug = new Map<string, LibraryPackListItem[]>()
  for (const pack of packs) bySlug.set(pack.slug, [...(bySlug.get(pack.slug) ?? []), pack])
  return [...bySlug.entries()]
    .map(([slug, versions]) => {
      const newestFirst = [...versions].sort((first, second) =>
        compareVersions(second.version, first.version)
      )
      return { slug, name: newestFirst[0].name, versions: newestFirst }
    })
    .sort((first, second) => first.name.localeCompare(second.name, undefined, { sensitivity: 'base' }))
}

/** The ids of the newest imported version of every pack. */
export function newestPackIds(packs: LibraryPackListItem[]): Set<number> {
  return new Set(groupByPack(packs).map((group) => group.versions[0].id))
}
