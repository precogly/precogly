/**
 * What a hand-written entry can link to: the newest version of every pack, and
 * what it already links to (`linked`), so that can be unticked.
 */

import { useQuery } from '@tanstack/react-query'
import { complianceKeys, useFrameworks } from '@/features/compliance/api/compliance'
import { requirementText } from '@/features/compliance/lib/requirement-text'
import type { FrameworkRequirement } from '@/features/compliance/types/compliance'
import { api } from '@/lib/api'
import {
  useComponentLibraries,
  useCountermeasureLibraries,
  useTaxonomyEntries,
  useThreatLibraries,
} from '@/features/libraries/api/libraries'
import { usePacks } from '@/features/libraries/api/packs'
import { newestPackIds } from '../lib/versions'
import type { EntryOption } from './EntryPicker'

function useNewestPackIds() {
  const packs = usePacks()
  return newestPackIds(packs.data ?? [])
}

export function useComponentOptions(linked: number[]): EntryOption[] {
  const newest = useNewestPackIds()
  const { data = [] } = useComponentLibraries()
  return data
    .filter((component) => newest.has(component.sourcePack) || linked.includes(component.id))
    .map((component) => ({
      id: component.id,
      label: component.name,
      hint: component.sourcePackName,
    }))
}

export function useThreatOptions(linked: number[]): EntryOption[] {
  const newest = useNewestPackIds()
  const { data = [] } = useThreatLibraries()
  return data
    .filter((threat) => newest.has(threat.sourcePack) || linked.includes(threat.id))
    .map((threat) => ({ id: threat.id, label: threat.name, hint: threat.sourcePackName }))
}

export function useCountermeasureOptions(linked: number[]): EntryOption[] {
  const newest = useNewestPackIds()
  const { data = [] } = useCountermeasureLibraries()
  return data
    .filter(
      (countermeasure) =>
        newest.has(countermeasure.sourcePack) || linked.includes(countermeasure.id)
    )
    .map((countermeasure) => ({
      id: countermeasure.id,
      label: countermeasure.name,
      hint: countermeasure.sourcePackName,
    }))
}

function useAllRequirements() {
  const { data = [] } = useQuery({
    queryKey: complianceKeys.requirements(),
    queryFn: () => api.get<FrameworkRequirement[]>('/framework-requirements/'),
  })
  return data
}

export function useRequirementOptions(linked: number[]): EntryOption[] {
  const newest = useNewestPackIds()
  const frameworks = useFrameworks()
  const requirements = useAllRequirements()
  const current = new Set(
    (frameworks.data ?? [])
      .filter((framework) => newest.has(framework.sourcePack))
      .map((framework) => framework.id)
  )
  return requirements
    .filter(
      (requirement) => current.has(requirement.framework) || linked.includes(requirement.id)
    )
    .map((requirement) => ({
      id: requirement.id,
      label: `${requirement.sectionCode} ${requirementText(requirement)}`,
      hint: requirement.frameworkName,
    }))
}

export function useTaxonomyOptions(linked: number[]): EntryOption[] {
  const { data = [] } = useTaxonomyEntries()
  // Every version of a taxonomy pack has its own rows: the latest one stands.
  const latest = new Map(
    [...data]
      .sort((first, second) => (first.id ?? 0) - (second.id ?? 0))
      .map((entry) => [`${entry.taxonomySlug}/${entry.externalId}`, entry])
  )
  const shown = new Set([...latest.values()].map((entry) => entry.id))
  return data
    .filter((entry) => shown.has(entry.id) || linked.includes(entry.id!))
    .map((entry) => ({
      id: entry.id!,
      label: `${entry.externalId} ${entry.title}`,
      hint: entry.taxonomyName,
    }))
}
