/** What a requirement says. Those from packs mostly have a text and no name. */
export function requirementText(requirement: { name: string; description: string }): string {
  return requirement.name || requirement.description
}
