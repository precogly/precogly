/** What differs between two versions of a pack, from their previews. */

import { requirementText } from '@/features/compliance/lib/requirement-text'
import type { PackPreviewResponse } from '@/features/libraries/api/packs'

export interface VersionChanges {
  added: string[]
  removed: string[]
  changed: string[]
}

function compare<Entry>(
  before: Entry[],
  after: Entry[],
  keyOf: (entry: Entry) => string,
  labelOf: (entry: Entry) => string,
  textOf: (entry: Entry) => string
): VersionChanges {
  const previous = new Map(before.map((entry) => [keyOf(entry), entry]))
  const next = new Map(after.map((entry) => [keyOf(entry), entry]))
  return {
    added: after.filter((entry) => !previous.has(keyOf(entry))).map(labelOf),
    removed: before.filter((entry) => !next.has(keyOf(entry))).map(labelOf),
    changed: after
      .filter((entry) => {
        const earlier = previous.get(keyOf(entry))
        return earlier !== undefined && textOf(earlier) !== textOf(entry)
      })
      .map(labelOf),
  }
}

export function hasChanges(changes: VersionChanges): boolean {
  return changes.added.length + changes.removed.length + changes.changed.length > 0
}

export function packChanges(before: PackPreviewResponse, after: PackPreviewResponse) {
  const named = (entry: { slug: string }) => entry.slug
  const labelled = (entry: { name: string }) => entry.name
  const text = (entry: { name: string; description: string }) =>
    `${entry.name}\n${entry.description}`
  return {
    components: compare(before.components, after.components, named, labelled, text),
    threats: compare(before.threats, after.threats, named, labelled, text),
    countermeasures: compare(before.countermeasures, after.countermeasures, named, labelled, text),
  }
}

/** A requirement is the same when its section, name and text are. */
export function requirementChanges(
  before: PackPreviewResponse,
  after: PackPreviewResponse,
  frameworkNames: { before: string; after: string }
): VersionChanges {
  return compare(
    before.requirements.filter((requirement) => requirement.frameworkName === frameworkNames.before),
    after.requirements.filter((requirement) => requirement.frameworkName === frameworkNames.after),
    (requirement) => requirement.sectionCode,
    (requirement) => `${requirement.sectionCode} ${requirementText(requirement)}`.trim(),
    (requirement) => `${requirement.name}\n${requirement.description}`
  )
}
