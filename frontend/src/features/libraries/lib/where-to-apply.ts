import i18n from '@/i18n'
import type { ItemFramework, ItemPack, PackToApply } from '@/features/libraries/types/packs'

export type ApplyChoice = 'organization' | 'some' | 'later'

/** The items a choice sets things on. */
export function itemsToApplyTo(
  choice: ApplyChoice,
  rootId: number | undefined,
  pickedIds: number[]
): number[] {
  if (choice === 'organization') return rootId === undefined ? [] : [rootId]
  return choice === 'some' ? pickedIds : []
}

/** One thing that can be set on an item: a pack, or one requirement set of a pack. */
export interface ThingToApply {
  key: string
  name: string
  hint: string
  kind: 'pack' | 'framework'
  id: number
  tickedAtTheStart: boolean
  /** Items with another version of it. Switching is done there, where it shows what changes. */
  otherVersionOn: string[]
}

/** Requirement sets one by one, because a pack can hold several, such as levels. */
export function thingsToApply(
  packs: PackToApply[],
  itemPacks: ItemPack[],
  itemFrameworks: ItemFramework[]
): ThingToApply[] {
  return packs.flatMap((pack): ThingToApply[] => {
    if (pack.packType !== 'requirements') {
      return [
        {
          key: `pack-${pack.id}`,
          name: pack.name,
          hint: pack.packType === 'taxonomy' ? i18n.t('libraries:whereToApply.taxonomy') : i18n.t('common:components'),
          kind: 'pack',
          id: pack.id,
          tickedAtTheStart: true,
          otherVersionOn: itemPacks
            .filter((row) => row.slug === pack.slug && row.libraryPack !== pack.id)
            .map((row) => row.portfolioItemName),
        },
      ]
    }
    return pack.frameworks.map((framework) => ({
      key: `framework-${framework.id}`,
      name: `${framework.name} ${framework.version}`.trim(),
      hint: i18n.t('libraries:whereToApply.requirements', { requirementCount: framework.requirementCount }),
      kind: 'framework',
      id: framework.id,
      tickedAtTheStart: pack.frameworks.length === 1,
      otherVersionOn: itemFrameworks
        .filter((row) => row.slug === framework.slug && row.framework !== framework.id)
        .map((row) => row.portfolioItemName),
    }))
  })
}
