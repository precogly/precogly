import type { Framework } from '@/features/compliance/types/compliance'
import type { ItemFramework, ItemPack } from '@/features/libraries/types/packs'

/** For each pack version, the items it or one of its frameworks is set on. */
export function itemsByVersion(
  itemPacks: ItemPack[],
  itemFrameworks: ItemFramework[],
  frameworks: Framework[]
): Map<number, string[]> {
  const packOfFramework = new Map(
    frameworks.map((framework) => [framework.id, framework.sourcePack])
  )
  const names = new Map<number, Set<string>>()
  const add = (packId: number | undefined, itemName: string) => {
    if (packId === undefined) return
    names.set(packId, (names.get(packId) ?? new Set()).add(itemName))
  }
  for (const row of itemPacks) add(row.libraryPack, row.portfolioItemName)
  for (const row of itemFrameworks) {
    add(packOfFramework.get(row.framework), row.portfolioItemName)
  }
  return new Map([...names].map(([packId, itemNames]) => [packId, [...itemNames].sort()]))
}
