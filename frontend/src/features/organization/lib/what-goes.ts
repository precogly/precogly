/** What a delete takes with it, in the words of the dialogs and of the record. */

export interface ItemDeletePreview {
  /** The names of the items below. */
  items: string[]
  threatModels: string[]
  signedVersions: number
  controls: number
  requirements: number
  evidence: number
  verificationPlans: number
  risks: number
  riskAssessments: number
}

export interface OrgUnitDeletePreview {
  /** The names of the OUs below. */
  orgUnits: string[]
  members: string[]
  invitations: number
  /** The items it owns, which move to the OU above. */
  items: string[]
  movedTo: string | null
}

export function counted(number: number, one: string, many = `${one}s`): string {
  return `${number} ${number === 1 ? one : many}`
}

/** One line per kind of thing, without those there are none of. */
export function itemDeleteLines(gone: Partial<ItemDeletePreview>): string[] {
  const { items = [], threatModels = [], signedVersions = 0 } = gone
  const signed = signedVersions
    ? `, with ${counted(signedVersions, 'signed version')}`
    : ''
  const lines: Array<[number, string]> = [
    [items.length, `${counted(items.length, 'item')} below: ${items.join(', ')}`],
    [
      threatModels.length,
      `${counted(threatModels.length, 'threat model')}: ${threatModels.join(', ')}${signed}`,
    ],
    [gone.controls ?? 0, counted(gone.controls ?? 0, 'control')],
    [gone.requirements ?? 0, counted(gone.requirements ?? 0, 'requirement')],
    [gone.evidence ?? 0, counted(gone.evidence ?? 0, 'evidence record')],
    [gone.verificationPlans ?? 0, counted(gone.verificationPlans ?? 0, 'verification plan')],
    [gone.risks ?? 0, counted(gone.risks ?? 0, 'risk')],
    [gone.riskAssessments ?? 0, counted(gone.riskAssessments ?? 0, 'risk assessment')],
  ]
  return lines.filter(([number]) => number > 0).map(([, line]) => line)
}

export function orgUnitDeleteLines(gone: OrgUnitDeletePreview): string[] {
  const { orgUnits, members, invitations, items, movedTo } = gone
  const lines: Array<[number, string]> = [
    [orgUnits.length, `${counted(orgUnits.length, 'OU')} below: ${orgUnits.join(', ')}`],
    [
      members.length,
      `The membership of ${counted(members.length, 'person', 'people')}: ${members.join(', ')}. Their accounts stay.`,
    ],
    [invitations, counted(invitations, 'open invitation')],
    [
      items.length,
      `Nothing in the portfolio is deleted. ${movedTo ?? 'The OU above'} becomes the owner of ${items.join(', ')}.`,
    ],
  ]
  return lines.filter(([number]) => number > 0).map(([, line]) => line)
}
