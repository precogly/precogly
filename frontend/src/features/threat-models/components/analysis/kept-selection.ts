import {
  threatHomeSelection,
  type AnalysisSelection,
} from '@/features/dfd-editor/components/threat-analysis/analysis-selection'
import type { UseCaseViewSelection } from '@/features/dfd-editor/components/threat-analysis/use-case-view-utils'
import type { Threat } from '../../types/threat'

/** What is selected in Threat Analysis. The views share it, so that switching
 *  between them keeps the open threat. */
export interface KeptSelection {
  /** Null: nothing chosen there, so it follows the open threat. */
  place: AnalysisSelection | null
  useCase: UseCaseViewSelection | null
  threatId: number | null
}

/** The place Component View starts at. Null leaves the choice to the view. */
export function placeOf(kept: KeptSelection, threats: Threat[]): AnalysisSelection | null {
  const threat = threats.find(({ id }) => id === kept.threatId)
  return kept.place ?? (threat ? threatHomeSelection(threat) : null)
}

/** The selection of By Use Case: an abuse case of the open threat, if it has one. */
export function chosenUseCase(kept: KeptSelection, threats: Threat[]): UseCaseViewSelection | null {
  const { useCase } = kept
  const abuseCases = threats.find(({ id }) => id === kept.threatId)?.abuseCases ?? []
  const isShown =
    useCase?.kind === 'abuseCase' && abuseCases.some(({ id }) => id === useCase.abuseCaseId)
  if (abuseCases.length === 0 || isShown) return useCase
  return { kind: 'abuseCase', abuseCaseId: abuseCases[0].id }
}
