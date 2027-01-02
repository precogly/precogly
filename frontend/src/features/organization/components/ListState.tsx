import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { errorMessage } from '@/lib/error-message'

/** What a settings page shows while its lists load, or when they can't. */
export function ListState({ error }: { error?: unknown }) {
  const { t } = useTranslation('organization')
  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {errorMessage(error, t('listState.couldNotLoadThisPageRefresh'))}
      </p>
    )
  }
  return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
}
