import { useWorkspace } from '@/contexts/WorkspaceContext'
import { AREAS } from '@/features/organization/lib/presets'

/** The areas to show levels for. Risk Assessments goes when the organization
 *  turned it off; levels saved for it are kept and come back with it. */
export function useShownAreas() {
  const { usesRisks } = useWorkspace()
  return usesRisks ? AREAS : AREAS.filter(({ area }) => area !== 'risk_assessments')
}
