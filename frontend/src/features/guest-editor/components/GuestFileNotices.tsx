import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ChevronDown, ChevronRight, Info, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface GuestFileNoticesProps {
  /** What the last opened file could not be read as it was (plan 11.9: shown, never logged). */
  warnings: string[]
  onDismissWarnings: () => void
  hiddenBlueprintCount: number
  hiddenElementCount: number
}

/**
 * The notices under the header: the import warnings panel and the standing
 * notes about content the file carries that this editor does not show (G8).
 */
export function GuestFileNotices({ warnings, onDismissWarnings, hiddenBlueprintCount, hiddenElementCount }: GuestFileNoticesProps) {
  const { t } = useTranslation('guest-editor')
  const [expanded, setExpanded] = useState(true)
  const hasWarnings = warnings.length > 0
  if (!hasWarnings && hiddenBlueprintCount === 0 && hiddenElementCount === 0) return null

  return (
    <div className="border-b bg-amber-50 text-amber-900 text-sm dark:bg-amber-950 dark:text-amber-200" data-testid="guest-file-notices">
      {(hiddenBlueprintCount > 0 || hiddenElementCount > 0) && (
        <div className="flex flex-col gap-1 px-4 py-2 border-b border-amber-200 dark:border-amber-800" data-testid="guest-hidden-notice">
          {hiddenBlueprintCount > 0 && (
            <p className="flex items-center gap-2">
              <Info className="h-4 w-4 shrink-0" />
              <span>
                {t('fileNotices.hiddenBlueprints', { count: hiddenBlueprintCount })}
              </span>
            </p>
          )}
          {hiddenElementCount > 0 && (
            <p className="flex items-center gap-2">
              <Info className="h-4 w-4 shrink-0" />
              <span>
                {t('fileNotices.hiddenElements', { count: hiddenElementCount })}
              </span>
            </p>
          )}
        </div>
      )}
      {hasWarnings && (
        <div className="px-4 py-2" data-testid="guest-import-warnings">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="flex items-center gap-2 font-medium"
              onClick={() => setExpanded((previous) => !previous)}
              aria-expanded={expanded}
            >
              {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              <AlertTriangle className="h-4 w-4" />
              {t('fileNotices.couldNotBeReadAsItWas', { count: warnings.length })}
            </button>
            <Button variant="ghost" size="icon" className="h-6 w-6 ml-auto" onClick={onDismissWarnings} aria-label={t('fileNotices.dismiss')}>
              <X className="h-4 w-4" />
            </Button>
          </div>
          {expanded && (
            <ul className="mt-1 pl-6 list-disc space-y-0.5 max-h-40 overflow-y-auto text-xs">
              {warnings.map((warning, index) => (
                <li key={`${index}-${warning.slice(0, 24)}`}>{warning}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
