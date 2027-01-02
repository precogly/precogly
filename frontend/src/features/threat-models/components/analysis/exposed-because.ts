import i18n from '@/i18n'
import type { Threat } from '../../types/threat'
import { isStopped } from './controls-for-threat'

/** Why the server counts a threat as exposed: the rule of its `status_threat`
 *  view in words. Null for any other status. */
export function exposedBecause(threat: Pick<Threat, 'status' | 'controls'>): string | null {
  if (threat.status !== 'exposed') return null
  const inUse = threat.controls.map(({ control }) => control).filter(({ status }) => !isStopped(status))
  const failing = inUse.filter(
    ({ status, verification }) => status !== 'recommended' && verification === 'failing'
  )
  if (failing.length > 0) {
    return i18n.t('threat-models:exposedBecause.failing', {
      count: failing.length,
      controls: failing.map(({ displayNumber }) => displayNumber).join(', '),
    })
  }
  if (inUse.length === 0) return i18n.t('threat-models:exposedBecause.noControl')
  // An agreed one would count, unless the item opted out or was moved away from it.
  if (inUse.some(({ status }) => status !== 'proposed' && status !== 'recommended')) {
    return i18n.t('threat-models:exposedBecause.noneApplies')
  }
  if (inUse.length > 1) return i18n.t('threat-models:exposedBecause.noneAgreed')
  const [{ status, displayNumber: controls }] = inUse
  return status === 'proposed'
    ? i18n.t('threat-models:exposedBecause.onlyProposed', { controls })
    : i18n.t('threat-models:exposedBecause.onlyRecommended', { controls })
}
