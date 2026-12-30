/**
 * The flow type filter (the "physical view", plan F22) and the line each flow
 * edge is drawn with. The line carries security; the chip carries flow type.
 *
 * The canvas root stores `visibleFlowTypes`. A missing list means every type
 * is visible, which is what every diagram saved before this change has.
 */

import { FLOW_TYPES, type FlowType } from '@/types/domain'

const ALL_FLOW_TYPES: FlowType[] = FLOW_TYPES.map((entry) => entry.value)

/** Whether a flow of `flowType` is drawn under the filter. Missing list means all visible. */
export function isFlowTypeVisible(
  flowType: FlowType,
  visibleFlowTypes: readonly FlowType[] | null | undefined
): boolean {
  if (!visibleFlowTypes) return true
  return visibleFlowTypes.includes(flowType)
}

/** Whether the filter hides at least one type. */
export function isFlowFilterActive(visibleFlowTypes: readonly FlowType[] | null | undefined): boolean {
  if (!visibleFlowTypes) return false
  return ALL_FLOW_TYPES.some((flowType) => !visibleFlowTypes.includes(flowType))
}

/**
 * The list after ticking or unticking one type. The result is `undefined`
 * (every type visible, nothing stored) as soon as every type is ticked, so a
 * diagram with no filter stays free of the key.
 */
export function toggleFlowTypeVisibility(
  visibleFlowTypes: readonly FlowType[] | null | undefined,
  flowType: FlowType
): FlowType[] | undefined {
  const current = visibleFlowTypes ? [...visibleFlowTypes] : [...ALL_FLOW_TYPES]
  const next = current.includes(flowType)
    ? current.filter((entry) => entry !== flowType)
    : [...current, flowType]
  const everyTypeVisible = ALL_FLOW_TYPES.every((entry) => next.includes(entry))
  if (everyTypeVisible) return undefined
  // Keep the spec order so the stored list reads the same whatever the click order.
  return ALL_FLOW_TYPES.filter((entry) => next.includes(entry))
}

/** A short summary for the toolbar: "All flows" or the ticked type names. */
export function describeVisibleFlowTypes(visibleFlowTypes: readonly FlowType[] | null | undefined): string {
  if (!isFlowFilterActive(visibleFlowTypes)) return 'All flows'
  const names = FLOW_TYPES.filter((entry) => visibleFlowTypes?.includes(entry.value)).map((entry) =>
    entry.label.replace(/ flow$/, '')
  )
  if (names.length === 0) return 'No flows'
  return names.join(', ')
}

/** The short type name shown on the canvas ("Signal", "Control"). */
export function flowTypeShortLabel(flowType: FlowType): string {
  const entry = FLOW_TYPES.find((candidate) => candidate.value === flowType)
  return (entry?.label ?? flowType).replace(/ flow$/, '')
}

export interface FlowLineStyle {
  /** SVG dash pattern; `undefined` draws a solid line. */
  strokeDasharray?: string
  strokeWidth: number
  /** How the line reads in words, for the side panel and for tests. */
  label: string
}

/** The four things a flow line says. Security first, physical medium second. */
export type FlowLineStyleKind = 'encrypted' | 'unencrypted' | 'unknown' | 'physical'

/**
 * How each line style is drawn: solid is encrypted, dotted is not encrypted,
 * dash-dot means no security is recorded, and the long dash is a physical flow.
 */
export const FLOW_LINE_STYLES: Record<FlowLineStyleKind, FlowLineStyle> = {
  encrypted: { strokeWidth: 2, label: 'Encrypted' },
  unencrypted: { strokeDasharray: '2 4', strokeWidth: 2, label: 'Not encrypted' },
  unknown: { strokeDasharray: '8 4 2 4', strokeWidth: 2, label: 'Security not recorded' },
  physical: { strokeDasharray: '20 5', strokeWidth: 3, label: 'Physical' },
}

/**
 * The line for one flow. A physical flow keeps the long dash whatever its
 * security says: the medium is the stronger statement, and a physical flow is
 * not encrypted in transit.
 */
export function getFlowLineStyle(
  flowType: FlowType,
  encrypted: boolean | null | undefined
): FlowLineStyle {
  if (flowType === 'physical') return FLOW_LINE_STYLES.physical
  if (encrypted === true) return FLOW_LINE_STYLES.encrypted
  if (encrypted === false) return FLOW_LINE_STYLES.unencrypted
  return FLOW_LINE_STYLES.unknown
}

/**
 * The chip colour for each flow type. The chip, not the line, names the type,
 * so every flow shows one.
 */
export const FLOW_TYPE_CHIP_CLASSES: Record<FlowType, string> = {
  data: 'bg-gray-100 text-gray-700 border-gray-200 diagram-dark:bg-gray-950 diagram-dark:text-gray-300 diagram-dark:border-gray-800',
  message: 'bg-sky-100 text-sky-700 border-sky-200 diagram-dark:bg-sky-950 diagram-dark:text-sky-300 diagram-dark:border-sky-800',
  event: 'bg-violet-100 text-violet-700 border-violet-200 diagram-dark:bg-violet-950 diagram-dark:text-violet-300 diagram-dark:border-violet-800',
  control: 'bg-amber-100 text-amber-800 border-amber-200 diagram-dark:bg-amber-950 diagram-dark:text-amber-300 diagram-dark:border-amber-800',
  process: 'bg-teal-100 text-teal-700 border-teal-200 diagram-dark:bg-teal-950 diagram-dark:text-teal-300 diagram-dark:border-teal-800',
  signal: 'bg-orange-100 text-orange-700 border-orange-200 diagram-dark:bg-orange-950 diagram-dark:text-orange-300 diagram-dark:border-orange-800',
  financial: 'bg-emerald-100 text-emerald-700 border-emerald-200 diagram-dark:bg-emerald-950 diagram-dark:text-emerald-300 diagram-dark:border-emerald-800',
  energy: 'bg-yellow-100 text-yellow-800 border-yellow-300 diagram-dark:bg-yellow-950 diagram-dark:text-yellow-300 diagram-dark:border-yellow-700',
  physical: 'bg-stone-200 text-stone-800 border-stone-300 diagram-dark:bg-stone-900 diagram-dark:text-stone-300 diagram-dark:border-stone-700',
}
