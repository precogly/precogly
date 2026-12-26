import type { ControlStatus } from '@/types/verification'
import type { Control, ControlCategory, ControlInput, MitigatedThreat } from '../../types/control'

export interface ControlFormValues {
  name: string
  description: string
  category: ControlCategory | ''
  status: ControlStatus
  owner: number | null
  ownerName: string
  implementedBy: string
  effectivenessPercent: string
  externalTicketUrl: string
}

export function formValues(control?: Control): ControlFormValues {
  return {
    name: control?.name ?? '',
    description: control?.description ?? '',
    category: control?.category ?? '',
    status: control?.status ?? 'proposed',
    owner: control?.owner ?? null,
    ownerName: control?.ownerName ?? '',
    implementedBy: control?.implementedByParties?.join(', ') ?? '',
    effectivenessPercent:
      control?.effectiveness == null ? '' : String(Math.round(control.effectiveness * 100)),
    externalTicketUrl: control?.externalTicketUrl ?? '',
  }
}

/** Everything but the status, which has its own call on an existing control. */
export function controlInput(values: ControlFormValues): ControlInput {
  return {
    name: values.name.trim(),
    description: values.description.trim(),
    category: values.category,
    owner: values.owner,
    ownerName: values.ownerName,
    implementedByParties: values.implementedBy
      .split(',')
      .map((party) => party.trim())
      .filter(Boolean),
    effectiveness:
      values.effectivenessPercent === '' ? null : Number(values.effectivenessPercent) / 100,
    externalTicketUrl: values.externalTicketUrl.trim(),
  }
}

/** How many of the fields under "More details" have something in them. */
export function countControlDetails(values: ControlFormValues): number {
  return [
    values.owner !== null || values.ownerName !== '',
    values.implementedBy.trim() !== '',
    values.effectivenessPercent !== '',
    values.externalTicketUrl.trim() !== '',
  ].filter(Boolean).length
}

/** 'T2 in "Checkout"; T1, T4 in "Refunds"': where a change shows as well.
 *  Without `openedFromThreat`, everywhere the control is used. */
export function usedByText(mitigates: MitigatedThreat[], openedFromThreat?: number): string {
  const numbersByModel = new Map<string, string[]>()
  for (const { threat, threatModelName, displayNumber } of mitigates) {
    if (threat === openedFromThreat) continue
    numbersByModel.set(threatModelName, [
      ...(numbersByModel.get(threatModelName) ?? []),
      displayNumber,
    ])
  }
  return [...numbersByModel]
    .map(([modelName, numbers]) => `${numbers.join(', ')} in "${modelName}"`)
    .join('; ')
}
