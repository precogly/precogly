import { api } from '@/lib/api'
import type { ImportResult } from '@/features/libraries/api/packs'
import type { LibraryPack } from '@/features/libraries/types/packs'

export interface PackToApply {
  id: number
  slug: string
  name: string
  version: string
}

/** The pack to ask "Where should this apply?" about after a catalog import, or null. */
export function packToApply(result: ImportResult): PackToApply | null {
  if (!result.asksWhereToApply || result.packId === null) return null
  return {
    id: result.packId,
    slug: result.packSlug,
    name: result.packName,
    version: result.version,
  }
}

/** An upload's answer doesn't say whether to ask, so the imported pack does. */
export async function uploadedPackToApply(result: ImportResult): Promise<PackToApply | null> {
  if (result.packId === null) return null
  const pack = await api.get<LibraryPack>(`/packs/${result.packId}/`)
  return packToApply({ ...result, asksWhereToApply: pack.asksWhereToApply })
}

export type ApplyChoice = 'organization' | 'some' | 'later'

/** The items a choice sets the pack on. */
export function itemsToApplyTo(
  choice: ApplyChoice,
  rootId: number | undefined,
  pickedIds: number[]
): number[] {
  if (choice === 'organization') return rootId === undefined ? [] : [rootId]
  return choice === 'some' ? pickedIds : []
}
