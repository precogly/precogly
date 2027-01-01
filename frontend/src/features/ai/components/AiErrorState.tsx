/**
 * What an AI feature shows when the call fails.
 *
 * The status codes carry distinct, actionable meanings and are worth separating
 * rather than collapsing into one "something went wrong":
 *
 * ```text
 *   400   configured -> unconfigured between the availability check and the
 *         request. Nothing to retry; the user needs to set up a provider.
 *   503   provider error — the backend reached the provider but got back an
 *         error (billing, auth, model not found, unreachable, …). The real
 *         error message is surfaced from the response body when available.
 *   else  unknown. Offer the retry and say plainly what was being attempted.
 *   ```
 *
 * Provider setup is routed to internally, so a caller only has to say what it
 * was doing and how to try again.
 */

import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { AI_PROVIDER_SETTINGS_PATH } from '../constants'

interface AiErrorStateProps {
  error: unknown
  /**
   * What failed, in the user's terms — shown verbatim for any status other than
   * the two handled specially. "Something went wrong ranking these threats."
   */
  fallbackMessage: string
  onRetry: () => void
}

/** Extract the provider error message from a 503 response body, if available. */
function extractProviderMessage(error: unknown): string | undefined {
  if (!(error instanceof ApiError) || !error.data) return undefined
  const data = error.data as Record<string, unknown>
  if (typeof data.error === 'string') return data.error
  return undefined
}

export function AiErrorState({ error, fallbackMessage, onRetry }: AiErrorStateProps) {
  const { t } = useTranslation(['ai', 'common'])
  const navigate = useNavigate()
  const status = error instanceof ApiError ? error.status : undefined

  if (status === 400) {
    return (
      <div className="space-y-2 p-4 py-10 text-center text-sm">
        <p className="text-muted-foreground">{t('aiErrorState.aiIsntConfiguredForThisOrganization')}</p>
        <Button size="sm" variant="outline" onClick={() => navigate(AI_PROVIDER_SETTINGS_PATH)}>
          {t('aiErrorState.setUpAProvider')}
        </Button>
      </div>
    )
  }

  const providerMessage = status === 503 ? extractProviderMessage(error) : undefined

  return (
    <div className="space-y-2 p-4 py-10 text-center text-sm">
      <div className="flex items-center justify-center gap-1.5 text-muted-foreground">
        <AlertTriangle className="h-4 w-4" />
        {providerMessage ?? fallbackMessage}
      </div>
      <Button size="sm" variant="outline" className="gap-1.5" onClick={onRetry}>
        <RefreshCw className="h-3.5 w-3.5" />
        {t('common:tryAgain')}
      </Button>
    </div>
  )
}
