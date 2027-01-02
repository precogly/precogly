import type { FrameworkRequirement } from '@/features/compliance/types/compliance'

export interface Section {
  name: string
  requirements: FrameworkRequirement[]
}

/** Sections are the first part of each requirement's code: 3 of 3.5.1. */
export function sectionsOf(requirements: FrameworkRequirement[]): Section[] {
  const sections = new Map<string, FrameworkRequirement[]>()
  for (const requirement of requirements) {
    const name = requirement.sectionCode.split(/[.-]/)[0]
    sections.set(name, [...(sections.get(name) ?? []), requirement])
  }
  return [...sections]
    .map(([name, inSection]) => ({
      name,
      requirements: [...inSection].sort((first, second) =>
        first.sectionCode.localeCompare(second.sectionCode, undefined, { numeric: true })
      ),
    }))
    .sort((first, second) => first.name.localeCompare(second.name, undefined, { numeric: true }))
}
