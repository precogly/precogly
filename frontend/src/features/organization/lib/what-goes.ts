/** What a delete takes with it, in the words of the dialogs and of the record. */

import i18n from '@/i18n'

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

/** One line per kind of thing, without those there are none of. */
export function itemDeleteLines(gone: Partial<ItemDeletePreview>): string[] {
  const { items = [], threatModels = [], signedVersions = 0 } = gone
  const { controls = 0, requirements = 0, evidence = 0 } = gone
  const { verificationPlans = 0, risks = 0, riskAssessments = 0 } = gone
  const threatModelsLine = i18n.t('organization:whatGoes.threatModels', {
    count: threatModels.length,
    names: threatModels.join(', '),
  })
  const lines: Array<[number, string]> = [
    [
      items.length,
      i18n.t('organization:whatGoes.itemsBelow', { count: items.length, names: items.join(', ') }),
    ],
    [
      threatModels.length,
      signedVersions ? withSignedVersions(threatModelsLine, signedVersions) : threatModelsLine,
    ],
    [controls, i18n.t('organization:whatGoes.controls', { count: controls })],
    [requirements, i18n.t('organization:whatGoes.requirements', { count: requirements })],
    [evidence, i18n.t('organization:whatGoes.evidence', { count: evidence })],
    [
      verificationPlans,
      i18n.t('organization:whatGoes.verificationPlans', { count: verificationPlans }),
    ],
    [risks, i18n.t('organization:whatGoes.risks', { count: risks })],
    [riskAssessments, i18n.t('organization:whatGoes.riskAssessments', { count: riskAssessments })],
  ]
  return lines.filter(([number]) => number > 0).map(([, line]) => line)
}

/** "2 threat models: Checkout, Login, with 3 signed versions" */
export function withSignedVersions(what: string, count: number): string {
  return i18n.t('organization:whatGoes.withSignedVersions', { count, what })
}

export function orgUnitDeleteLines(gone: OrgUnitDeletePreview): string[] {
  const { orgUnits, members, invitations, items, movedTo } = gone
  const lines: Array<[number, string]> = [
    [
      orgUnits.length,
      i18n.t('organization:whatGoes.orgUnitsBelow', {
        count: orgUnits.length,
        names: orgUnits.join(', '),
      }),
    ],
    [
      members.length,
      i18n.t('organization:whatGoes.memberships', {
        count: members.length,
        names: members.join(', '),
      }),
    ],
    [invitations, i18n.t('organization:whatGoes.openInvitations', { count: invitations })],
    [
      items.length,
      i18n.t('organization:whatGoes.itemsMove', {
        orgUnit: movedTo ?? i18n.t('organization:whatGoes.orgUnitAbove'),
        items: items.join(', '),
      }),
    ],
  ]
  return lines.filter(([number]) => number > 0).map(([, line]) => line)
}
