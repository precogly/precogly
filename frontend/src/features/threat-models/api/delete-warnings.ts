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
    ...(answer.deletedThreats ?? []).map((threat) => `${threat} was deleted with it.`),
    ...(answer.requirementsLeftOpen ?? []).map(
      ({ code, name }) => `${code} ${name} stays open. Close it if nobody needs it any more.`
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
  toast.warning('This changed too', {
    description: warnings.join('\n'),
  })
}
