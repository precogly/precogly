import { idsBelow, type TreeNode } from '@/lib/tree'
import type { Scope } from '@/features/organization/types/organization'

const EVERYTHING: Scope = { orgUnit: null, includesChildren: true }

/**
 * The saved scope, unless it can't be chosen any more: the person sees one OU
 * (no selector to change it back) or has lost sight of the saved one.
 */
export function usableScope(saved: Scope | undefined, orgUnits: TreeNode[]): Scope {
  if (!saved || orgUnits.length <= 1) return EVERYTHING
  if (saved.orgUnit !== null && !orgUnits.some((unit) => unit.id === saved.orgUnit)) {
    return EVERYTHING
  }
  return saved
}

/** The items owned by the scope's OUs, and everything under those items. */
export function itemsInScope<Item extends TreeNode & { owningOrgUnit: number }>(
  items: Item[],
  orgUnits: TreeNode[],
  scope: Scope
): Item[] {
  if (scope.orgUnit === null) return items
  const owners = scope.includesChildren
    ? idsBelow(orgUnits, scope.orgUnit)
    : new Set([scope.orgUnit])
  const keptIds = new Set<number>()
  for (const item of items) {
    if (owners.has(item.owningOrgUnit) && !keptIds.has(item.id)) {
      idsBelow(items, item.id).forEach((id) => keptIds.add(id))
    }
  }
  return items.filter((item) => keptIds.has(item.id))
}

/** The scope a link carries. It holds for that visit; the saved one stays. */
export function scopeFromUrl(params: URLSearchParams): Scope | undefined {
  const linked = params.get('scope')
  if (linked === null) return undefined
  const orgUnit = Number(linked)
  return {
    orgUnit: Number.isInteger(orgUnit) && orgUnit > 0 ? orgUnit : null,
    includesChildren: params.get('subOrgUnits') !== 'false',
  }
}

/** The parameters with this scope in them, or without any. */
export function writeScope(params: URLSearchParams, scope: Scope | null): URLSearchParams {
  const next = new URLSearchParams(params)
  next.delete('scope')
  next.delete('subOrgUnits')
  if (!scope) return next
  next.set('scope', scope.orgUnit === null ? 'all' : String(scope.orgUnit))
  if (!scope.includesChildren) next.set('subOrgUnits', 'false')
  return next
}

export function portfolioLink(search: string, scope: Scope): string {
  return `/?${writeScope(new URLSearchParams(search ? { q: search } : {}), scope)}`
}
