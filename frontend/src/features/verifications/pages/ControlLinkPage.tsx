import { useTranslation } from 'react-i18next'
import { Navigate, useParams } from 'react-router-dom'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { NotFoundNotice } from '@/components/shared/NotFoundNotice'
import { VerificationBadge } from '@/components/shared/StatusBadges'
import { ListState } from '@/features/organization/components/ListState'
import { usePortfolioItems } from '@/features/portfolio/api/portfolio'
import { formatDate } from '@/lib/format'
import { useControlByNumber } from '../api/controls'
import { ControlFacts } from '../components/controls/ControlFacts'
import { ControlRequirements } from '../components/controls/ControlRequirements'

/** /controls/C9 */
export function ControlLinkPage() {
  const { t } = useTranslation('verifications')
  const { controlNumber } = useParams()
  const number = Number(/^C?([1-9]\d*)$/i.exec(controlNumber ?? '')?.[1]) || undefined
  const { data: control, error, isLoading } = useControlByNumber(number)
  const { data: items, error: itemsError } = usePortfolioItems()

  if (!number) return <NotFoundNotice />
  if (error || itemsError) return <ListState error={error ?? itemsError} />
  if (isLoading || !items) return <ListState />
  if (!control) return <NotFoundNotice />

  const owningItem = items.find((item) => item.id === control.portfolioItem)
  if (owningItem && owningItem.myLevels?.verifications !== 'invisible') {
    return (
      <Navigate to={`/portfolio/${owningItem.id}/verifications/controls/${control.id}`} replace />
    )
  }

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">
        {control.displayNumber} {control.name}
      </h1>
      <div className="flex flex-wrap items-center gap-2">
        <VerificationBadge verification={control.verification} />
        {control.evidenceFrom && (
          <span className="text-sm text-muted-foreground">
            {t('controlLinkPage.evidenceFrom', { date: formatDate(control.evidenceFrom) })}
          </span>
        )}
        <CopyLinkButton path={`/controls/${control.displayNumber}`} />
      </div>
      <ControlFacts control={control} />
      <ControlRequirements control={control} itemId={control.portfolioItem} canWrite={false} />
      <p className="text-sm text-muted-foreground">{t('controlLinkPage.readOnly')}</p>
    </div>
  )
}
