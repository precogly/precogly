import { Trans, useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'

/**
 * Where the full packs are published. Named here, not read from the server:
 * the server's answer is the slow request this notice waits on.
 */
export const PACK_LIBRARY_URL = 'https://github.com/precogly/library-packs'

/** Shown on the Libraries page while the pack list loads, which can be slow on a slow network. */
export function PacksLoadingNotice() {
  const { t } = useTranslation('libraries')
  return (
    <div
      className="flex flex-col items-center justify-center gap-3 py-16 text-center"
      role="status"
      data-testid="packs-loading-notice"
    >
      <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
      <p className="text-sm text-muted-foreground">
        <Trans t={t} i18nKey="packsLoadingNotice.loadingLibraryPacksFrom" values={{ packLibraryUrl: PACK_LIBRARY_URL }} components={{ link: <a href={PACK_LIBRARY_URL} target="_blank" rel="noopener noreferrer" className="underline" /> }} />
      </p>
    </div>
  )
}
