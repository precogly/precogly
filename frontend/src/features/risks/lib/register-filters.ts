/** The Risk Register's filters live in the address, so "Copy link" carries them. */

import type { Scope } from '@/features/organization/types/organization'
import type { Severity } from '@/types/severity'
import { SEVERITIES } from '@/types/severity'
import type { Risk } from '../types/risk'

export interface RegisterFilters {
  /** 'me', a person's id, or a typed name. */
  owner: string
  residual: Severity | ''
  aboveTarget: boolean
}

export function readFilters(params: URLSearchParams): RegisterFilters {
  const residual = params.get('residual') as Severity | null
  return {
    owner: params.get('owner') ?? '',
    residual: residual && SEVERITIES.includes(residual) ? residual : '',
    aboveTarget: params.get('above_target') === 'true',
  }
}

export function writeFilters(
  params: URLSearchParams,
  filters: RegisterFilters
): URLSearchParams {
  const next = new URLSearchParams(params)
  const values = {
    owner: filters.owner,
    residual: filters.residual,
    above_target: filters.aboveTarget ? 'true' : '',
  }
  for (const [name, value] of Object.entries(values)) {
    if (value) next.set(name, value)
    else next.delete(name)
  }
  return next
}

/** A scope in a link applies to that visit only. Null when the link has none. */
export function readLinkScope(params: URLSearchParams): Scope | null {
  const asked = params.get('scope')
  if (!asked) return null
  const orgUnit = /^\d+$/.test(asked) ? Number(asked) : null
  return { orgUnit, includesChildren: params.get('sub_ous') !== 'false' }
}

function withScope(filters: RegisterFilters, scope: Scope): URLSearchParams {
  const params = writeFilters(new URLSearchParams(), filters)
  params.set('scope', scope.orgUnit === null ? 'all' : String(scope.orgUnit))
  if (!scope.includesChildren) params.set('sub_ous', 'false')
  return params
}

export function registerLink(filters: RegisterFilters, scope: Scope): string {
  return `/risk-register?${withScope(filters, scope)}`
}

/** The same rules as the server's, so the CSV holds what the page shows. */
export function filterRisks(
  risks: Risk[],
  filters: RegisterFilters,
  personId: number | undefined
): Risk[] {
  const { owner, residual, aboveTarget } = filters
  return risks.filter((risk) => {
    if (owner === 'me') {
      if (risk.owner !== personId) return false
    } else if (/^\d+$/.test(owner)) {
      if (risk.owner !== Number(owner)) return false
    } else if (owner && risk.ownerName.toLowerCase() !== owner.toLowerCase()) {
      return false
    }
    if (residual && risk.residual.level !== residual) return false
    return !aboveTarget || risk.aboveTarget
  })
}

/** The CSV of what the page shows. */
export function exportPath(filters: RegisterFilters, scope: Scope): string {
  return `/risks/export/?${withScope(filters, scope)}`
}
