/** Filtering, grouping and counting of requirement rows. */

import i18n from '@/i18n'
import {
  REQUIREMENT_STATUS_LABELS,
  type Requirement,
  type RequirementSource,
  type RequirementStatus,
} from '../../types/requirement'

export interface RequirementFilters {
  source: Exclude<RequirementSource, 'framework'> | null
  frameworkId: number | null
  gapsOnly: boolean
  showClosed: boolean
  /** Null until the person chooses: then it follows whether the item has children. */
  includeChildren: boolean | null
}

const OWN_SOURCES = ['threat', 'test', 'written'] as const

export function readFilters(params: URLSearchParams): RequirementFilters {
  const source = OWN_SOURCES.find((candidate) => candidate === params.get('source')) ?? null
  const children = params.get('children')
  return {
    source,
    frameworkId: Number(params.get('framework')) || null,
    gapsOnly: params.get('gaps') === '1',
    showClosed: params.get('closed') === '1',
    includeChildren: children === null ? null : children === '1',
  }
}

/** The URL's other parameters stay as they are. */
export function writeFilters(
  params: URLSearchParams,
  changes: Partial<RequirementFilters>
): URLSearchParams {
  const filters = { ...readFilters(params), ...changes }
  const next = new URLSearchParams(params)
  const set = (name: string, value: string | null) =>
    value === null ? next.delete(name) : next.set(name, value)
  set('source', filters.source)
  set('framework', filters.frameworkId === null ? null : String(filters.frameworkId))
  set('gaps', filters.gapsOnly ? '1' : null)
  set('closed', filters.showClosed ? '1' : null)
  set(
    'children',
    filters.includeChildren === null ? null : filters.includeChildren ? '1' : '0'
  )
  return next
}

const statusesOf = (requirement: Requirement): RequirementStatus[] => {
  if (requirement.statuses.length > 0) return requirement.statuses.map((entry) => entry.status)
  return requirement.status ? [requirement.status] : []
}

export function isGap(requirement: Requirement): boolean {
  return statusesOf(requirement).some(
    (status) => status !== 'met' && status !== 'not-applicable'
  )
}

export function filterRequirements(
  requirements: Requirement[],
  filters: RequirementFilters
): Requirement[] {
  return requirements.filter(
    (requirement) =>
      (filters.showClosed || !requirement.closedAt) &&
      (!filters.source || requirement.source === filters.source) &&
      (!filters.frameworkId || requirement.framework === filters.frameworkId) &&
      (!filters.gapsOnly || (!requirement.closedAt && isGap(requirement)))
  )
}

/** Rolled-up rows on some of the items: without the ones that apply to none of them. */
export function onItems(
  requirements: Requirement[],
  covers: (itemId: number) => boolean
): Requirement[] {
  return requirements
    .map((requirement) => ({
      ...requirement,
      statuses: requirement.statuses.filter((entry) => covers(entry.portfolioItem)),
    }))
    .filter((requirement) => requirement.statuses.length > 0)
}

export interface FilterChip {
  key: string
  label: string
  count: number
  source: RequirementFilters['source']
  frameworkId: number | null
}

const SOURCE_LABELS = { get threat() { return i18n.t('verifications:sourceLabels.threat') }, get test() { return i18n.t('verifications:sourceLabels.test') }, get written() { return i18n.t('verifications:sourceLabels.written') } } as const

function frameworksIn(requirements: Requirement[]) {
  const names = new Map<number, string>()
  for (const requirement of requirements) {
    if (requirement.framework !== null) {
      names.set(requirement.framework, requirement.frameworkName)
    }
  }
  return [...names].sort((first, second) => first[1].localeCompare(second[1]))
}

/** "All (17) Threats (2) ... PCI DSS v4.0 (9)", counted before the other filters. */
export function filterChips(requirements: Requirement[], showClosed: boolean): FilterChip[] {
  const listed = requirements.filter((requirement) => showClosed || !requirement.closedAt)
  return [
    { key: 'all', label: i18n.t('verifications:requirementList.all'), count: listed.length, source: null, frameworkId: null },
    ...OWN_SOURCES.map((source) => ({
      key: source,
      label: SOURCE_LABELS[source],
      count: listed.filter((requirement) => requirement.source === source).length,
      source,
      frameworkId: null,
    })),
    ...frameworksIn(listed).map(([frameworkId, label]) => ({
      key: `framework-${frameworkId}`,
      label,
      count: listed.filter((requirement) => requirement.framework === frameworkId).length,
      source: null,
      frameworkId,
    })),
  ]
}

const WORST_FIRST: RequirementStatus[] = [
  'failing',
  'no-control',
  'not-checked',
  'met',
  'not-applicable',
]

const rank = (requirement: Requirement) => {
  if (requirement.closedAt) return WORST_FIRST.length
  const ranks = statusesOf(requirement).map((status) => WORST_FIRST.indexOf(status))
  return ranks.length > 0 ? Math.min(...ranks) : WORST_FIRST.length
}

export interface RequirementGroup {
  key: string
  label: string
  requirements: Requirement[]
}

/** The team's own sources first, then each framework. Gaps first inside a group. */
export function groupRequirements(requirements: Requirement[]): RequirementGroup[] {
  const groups = [
    ...OWN_SOURCES.map((source) => ({
      key: source as string,
      label: SOURCE_LABELS[source],
      requirements: requirements.filter((requirement) => requirement.source === source),
    })),
    ...frameworksIn(requirements).map(([frameworkId, label]) => ({
      key: `framework-${frameworkId}`,
      label,
      requirements: requirements.filter((requirement) => requirement.framework === frameworkId),
    })),
  ]
  return groups
    .filter((group) => group.requirements.length > 0)
    .map((group) => ({
      ...group,
      requirements: [...group.requirements].sort((first, second) => rank(first) - rank(second)),
    }))
}

/** "2 met · 1 failing" */
export function countsText(statuses: RequirementStatus[]): string {
  return (['met', 'failing', 'not-checked', 'no-control', 'not-applicable'] as const)
    .map((status) => ({
      status,
      count: statuses.filter((candidate) => candidate === status).length,
    }))
    .filter(({ count }) => count > 0)
    .map(({ status, count }) => `${count} ${REQUIREMENT_STATUS_LABELS[status].toLowerCase()}`)
    .join(' · ')
}

/** One line per item. Closed requirements are left out of counts. */
export function itemSummaries(requirements: Requirement[]) {
  const items = new Map<number, { name: string; statuses: RequirementStatus[] }>()
  for (const requirement of requirements) {
    if (requirement.closedAt) continue
    for (const entry of requirement.statuses) {
      const item = items.get(entry.portfolioItem) ?? { name: entry.itemName, statuses: [] }
      item.statuses.push(entry.status)
      items.set(entry.portfolioItem, item)
    }
  }
  return [...items]
    .map(([portfolioItem, { name, statuses }]) => ({
      portfolioItem,
      name,
      summary: countsText(statuses),
    }))
    .sort((first, second) => first.name.localeCompare(second.name))
}

/**
 * The item whose page shows the requirement. One that belongs to an item below
 * does not apply here, so it opens on its owner.
 */
export function itemShowing(
  requirement: Requirement,
  item: { id: number; path: Array<{ id: number }> }
): number {
  const owner = requirement.portfolioItem
  if (owner === null || owner === item.id) return item.id
  return item.path.some((above) => above.id === owner) ? item.id : owner
}
