import i18n from '@/i18n'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import type { LeftRequirement } from '../types/threat'

interface DeleteAnswer {
  deletedThreats?: string[]
  requirementsLeftOpen?: LeftRequirement[]
  warnings?: string[]
}

/** What else went or changed with a delete, one line each. */
export function deleteWarnings(answer: DeleteAnswer | undefined): string[] {
  if (!answer) return []
  return [
    ...(answer.deletedThreats ?? []).map((threat) => i18n.t('threat-models:deleteWarnings.wasDeletedWithIt', { threat })),
    ...(answer.requirementsLeftOpen ?? []).map(
      ({ code, name }) => i18n.t('threat-models:deleteWarnings.staysOpenCloseItIfNobody', { code, name })
    ),
    ...(answer.warnings ?? []),
  ]
}

export async function deleteWithWarnings(endpoint: string): Promise<string[]> {
  return deleteWarnings(await api.delete<DeleteAnswer | undefined>(endpoint))
}

/** Show delete warnings in one toast; does nothing when there are none. */
export function showDeleteWarnings(warnings: string[]): void {
  if (warnings.length === 0) return
  toast.warning(i18n.t('threat-models:deleteWarnings.thisChangedToo'), {
    description: warnings.join('\n'),
  })
}
