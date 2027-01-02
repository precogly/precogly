import i18n from '@/i18n'
import type { TargetRef, Threat, ThreatAnalysis } from '@/features/threat-models/types/threat'
import { isActiveThreat } from '@/types/triage'
import type { DiagramEdge, DiagramNode } from '../types'
import { nodeSupportsComponentThreats } from '../types/diagram'

type Shape = DiagramNode | DiagramEdge

const isEdge = (shape: Shape): shape is DiagramEdge => 'source' in shape

export function canHaveThreats(shape: Shape): boolean {
  return isEdge(shape) || shape.type === 'trustZone' || nodeSupportsComponentThreats(shape.type)
}

const TYPE_NAMES: Record<string, string> = {
  get trustZone() {
    return i18n.t('dfd-editor:typeNames.trustZone')
  },
  get dataFlow() {
    return i18n.t('dfd-editor:typeNames.dataFlow')
  },
  get trustBoundary() {
    return i18n.t('dfd-editor:typeNames.trustBoundary')
  },
}

export function nameOfShape(shape: Shape): string {
  return shape.data?.label || TYPE_NAMES[shape.type ?? ''] || i18n.t('common:component')
}

/** What the shape stands for in the threat model. Null before the first save. */
export function targetOfShape(
  shape: Shape,
  analysis: Pick<ThreatAnalysis, 'nodeComponentMap' | 'edgeFlowMap'> | undefined
): TargetRef | null {
  const data = (shape.data ?? {}) as {
    componentId?: number
    trustZoneId?: number
    dataflowId?: number
    trustBoundaryId?: number
  }
  const [type, id]: [TargetRef['type'], number | undefined] = isEdge(shape)
    ? shape.type === 'trustBoundary'
      ? ['boundary', data.trustBoundaryId]
      : ['flow', data.dataflowId ?? analysis?.edgeFlowMap[shape.id]?.flowId]
    : shape.type === 'trustZone'
      ? ['zone', data.trustZoneId]
      : ['component', data.componentId ?? analysis?.nodeComponentMap[shape.id]?.componentId]
  return id === undefined ? null : { type, id }
}

export function threatsOn(target: TargetRef, threats: readonly Threat[] | undefined): Threat[] {
  return (threats ?? []).filter((threat) =>
    threat.targets.some(({ type, id }) => type === target.type && id === target.id)
  )
}

/** For the badge on a shape: the threats still open or being mitigated. A shape
 *  or arrow is known by its id on the canvas. */
export function countActiveOnCanvas(
  threats: readonly Threat[] | undefined,
  canvasElementId: string
): number {
  return (threats ?? []).filter(
    (threat) =>
      isActiveThreat(threat.triageStatus) &&
      threat.targets.some(
        ({ nodeId, edgeId }) => nodeId === canvasElementId || edgeId === canvasElementId
      )
  ).length
}
