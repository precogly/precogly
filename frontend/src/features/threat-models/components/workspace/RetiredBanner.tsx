import { Trans, useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/error-message'
import { formatDate } from '@/lib/format'
import { useBringBackThreatModel } from '@/features/threat-models/api/threat-models'
import type { ThreatModel } from '@/features/threat-models/types/core'

export function RetiredBanner({
  threatModel,
  canBringBack,
}: {
  threatModel: ThreatModel
  canBringBack: boolean
}) {
  const { t } = useTranslation('threat-models')
  const bringBack = useBringBackThreatModel()

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 border-b bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200"
    >
      <span>
        <Trans
          t={t}
          i18nKey={
            threatModel.retiredByEmail ? 'retiredBanner.retiredBy' : 'retiredBanner.retired'
          }
          values={{
            date: formatDate(threatModel.retiredAt),
            email: threatModel.retiredByEmail,
          }}
          components={{ strong: <strong /> }}
        />
      </span>
      {canBringBack && (
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs"
          disabled={bringBack.isPending}
          onClick={() =>
            bringBack.mutate(threatModel.id, {
              onError: (error) => toast.error(errorMessage(error)),
            })
          }
        >
          {t('retiredBanner.bringBack')}
        </Button>
      )}
    </div>
  )
}
