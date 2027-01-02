import i18n from '@/i18n'
import { ownerLabel } from '@/lib/owner-label'
import { VERIFICATION_LABELS, type Verification } from '@/types/verification'
import { STOPPED_STATUSES, type Control } from '../../types/control'

export type VerificationFilter = Verification | 'awaiting-review' | 'all'
export type ControlSort = 'item' | 'number' | 'oldest'

export interface ControlFilters {
  includeChildren: boolean
  /** Rejected and Decommissioned: deleted, with the record kept. */
  showDeleted: boolean
  verification: VerificationFilter
  /** "all", "me", a person's id, or a typed name. */
  owner: string
  sort: ControlSort
  search: string
}

export const VERIFICATION_FILTER_LABELS: Record<VerificationFilter, string> = {
  get all() {
    return i18n.t('verifications:verificationFilterLabels.all')
  },
  get verified() {
    return VERIFICATION_LABELS.verified
  },
  get failing() {
    return VERIFICATION_LABELS.failing
  },
  get 'not-checked'() {
    return VERIFICATION_LABELS['not-checked']
  },
  get 'not-applicable'() {
    return VERIFICATION_LABELS['not-applicable']
  },
  get 'awaiting-review'() {
    return i18n.t('verifications:verificationFilterLabels.awaitingReview')
  },
}

export const SORT_LABELS: Record<ControlSort, string> = {
  get item() {
    return i18n.t('verifications:sortLabels.item')
  },
  get number() {
    return i18n.t('verifications:sortLabels.number')
  },
  get oldest() {
    return i18n.t('verifications:sortLabels.oldest')
  },
}

export function readFilters(params: URLSearchParams): ControlFilters {
  const verification = params.get('verification') ?? ''
  const sort = params.get('sort') ?? ''
  return {
    includeChildren: params.get('children') !== '0',
    showDeleted: params.get('deleted') === '1',
    verification:
      verification in VERIFICATION_FILTER_LABELS ? (verification as VerificationFilter) : 'all',
    owner: params.get('owner') || 'all',
    sort: sort in SORT_LABELS ? (sort as ControlSort) : 'item',
    search: params.get('search') ?? '',
  }
}

/** Defaults stay out of the address, so a plain list has a plain link. */
export function filterParams(filters: ControlFilters): URLSearchParams {
  const params = new URLSearchParams()
  if (!filters.includeChildren) params.set('children', '0')
  if (filters.showDeleted) params.set('deleted', '1')
  if (filters.verification !== 'all') params.set('verification', filters.verification)
  if (filters.owner !== 'all') params.set('owner', filters.owner)
  if (filters.sort !== 'item') params.set('sort', filters.sort)
  if (filters.search) params.set('search', filters.search)
  return params
}

export function ownerChoices(controls: Control[]): Array<{ value: string; label: string }> {
  const choices = new Map<string, string>()
  for (const control of controls) {
    const value = control.owner ? String(control.owner) : control.ownerName
    if (value) choices.set(value, ownerLabel(control))
  }
  return [...choices]
    .map(([value, label]) => ({ value, label }))
    .sort((first, second) => first.label.localeCompare(second.label))
}

export function visibleControls(
  controls: Control[],
  filters: ControlFilters,
  userId: number | undefined,
  inheritedItemIds: Set<number>
): Control[] {
  const search = filters.search.trim().toLowerCase()
  const ownedBy = filters.owner === 'me' ? String(userId) : filters.owner
  const shown = controls.filter((control) => {
    if (!filters.showDeleted && STOPPED_STATUSES.includes(control.status)) return false
    if (filters.verification === 'awaiting-review') {
      if (!control.awaitingReview) return false
    } else if (filters.verification !== 'all' && control.verification !== filters.verification) {
      return false
    }
    if (
      filters.owner !== 'all' &&
      String(control.owner) !== ownedBy &&
      control.ownerName.toLowerCase() !== ownedBy.toLowerCase()
    ) {
      return false
    }
    return (
      !search ||
      `${control.displayNumber} ${control.name} ${control.description}`
        .toLowerCase()
        .includes(search)
    )
  })
  const evidenceTime = (control: Control) =>
    control.evidenceFrom ? Date.parse(control.evidenceFrom) : Number.MAX_SAFE_INTEGER
  return shown.sort((first, second) => {
    if (filters.sort === 'oldest') {
      return evidenceTime(first) - evidenceTime(second) || first.number - second.number
    }
    if (filters.sort === 'item') {
      return (
        Number(inheritedItemIds.has(first.portfolioItem)) -
          Number(inheritedItemIds.has(second.portfolioItem)) ||
        first.itemName.localeCompare(second.itemName) ||
        first.number - second.number
      )
    }
    return first.number - second.number
  })
}
