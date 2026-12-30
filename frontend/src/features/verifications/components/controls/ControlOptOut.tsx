import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { errorMessage } from '@/lib/error-message'
import { useEndOptOut, useOptOuts, useRequestOptOut, useWithdraw } from '../../api/approvals'
import type { Control } from '../../types/control'
import { ReasonDialog } from './ReasonDialog'

/** An item says an inherited control does not apply to it, or takes that back. */
export function ControlOptOut({ control, item }: { control: Control; item: PortfolioItem }) {
  const { t } = useTranslation('verifications')
  const { user } = useAuth()
  const [asking, setAsking] = useState(false)
  const canWrite = ['write', 'approve'].includes(item.myLevels?.verifications)
  const { data: optOuts } = useOptOuts(
    item.myLevels?.verifications !== 'invisible' ? item.id : undefined
  )
  const requestOptOut = useRequestOptOut()
  const withdraw = useWithdraw('opt-outs')
  const endOptOut = useEndOptOut()
  const current = optOuts?.find(
    (optOut) => optOut.control === control.id && !optOut.endedAt && optOut.state !== 'rejected'
  )
  const showError = (error: unknown) => toast.error(errorMessage(error))

  if (!optOuts) return null

  return (
    <div className="space-y-2 rounded-md border p-3 text-sm">
      {current?.state === 'approved' ? (
        <p>
          {t('controlOptOut.notApplicableTo', { name: item.name, reason: current.reason })}
        </p>
      ) : current ? (
        <p>{t('controlOptOut.optingOutWaitsForApproval', { name: item.name, reason: current.reason })}</p>
      ) : control.optedOutHere ? (
        <p>{t('controlOptOut.notApplicableHereAnItemAbove', { name: item.name })}</p>
      ) : (
        <p>
          {t('controlOptOut.inheritsThisControlItIsChanged', { name: item.name, itemName: control.itemName })}
        </p>
      )}
      {canWrite && current?.state === 'approved' && (
        <Button
          size="sm"
          variant="outline"
          disabled={endOptOut.isPending}
          onClick={() =>
            endOptOut.mutate(current.id, {
              onSuccess: () => toast.success(t('controlOptOut.optedBackIn')),
              onError: showError,
            })
          }
        >
          {t('controlOptOut.optBackIn')}
        </Button>
      )}
      {current?.state === 'proposed' && current.submittedBy?.id === user?.pk && (
        <Button
          size="sm"
          variant="outline"
          disabled={withdraw.isPending}
          onClick={() =>
            withdraw.mutate(current.id, {
              onSuccess: () => toast.success(t('controlOptOut.requestTakenBack')),
              onError: showError,
            })
          }
        >
          {t('controlOptOut.takeBack')}
        </Button>
      )}
      {canWrite && !current && !control.optedOutHere && (
        <Button size="sm" variant="outline" onClick={() => setAsking(true)}>
          {t('controlOptOut.notApplicableHere')}
        </Button>
      )}
      {asking && (
        <ReasonDialog
          title={t('controlOptOut.optOutOf', { displayNumber: control.displayNumber })}
          description={t('controlOptOut.marksItNotApplicableForAnd', { name: item.name })}
          submitLabel={t('controlOptOut.askForApproval')}
          isPending={requestOptOut.isPending}
          error={requestOptOut.error}
          onSubmit={(reason) =>
            requestOptOut.mutate(
              { portfolioItem: item.id, control: control.id, reason },
              {
                onSuccess: () => {
                  toast.info(t('controlOptOut.waitingForApprovalNothingChanges'))
                  setAsking(false)
                },
              }
            )
          }
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  )
}
