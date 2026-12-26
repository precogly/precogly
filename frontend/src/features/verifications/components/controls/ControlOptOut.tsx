import { useState } from 'react'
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
          Not applicable to {item.name}: {current.reason}
        </p>
      ) : current ? (
        <p>Opting {item.name} out waits for approval: {current.reason}</p>
      ) : control.optedOutHere ? (
        <p>Not applicable here: an item above {item.name} opted out of it.</p>
      ) : (
        <p>
          {item.name} inherits this control. It is changed and verified on {control.itemName}.
        </p>
      )}
      {canWrite && current?.state === 'approved' && (
        <Button
          size="sm"
          variant="outline"
          disabled={endOptOut.isPending}
          onClick={() =>
            endOptOut.mutate(current.id, {
              onSuccess: () => toast.success('Opted back in'),
              onError: showError,
            })
          }
        >
          Opt back in
        </Button>
      )}
      {current?.state === 'proposed' && current.submittedBy?.id === user?.pk && (
        <Button
          size="sm"
          variant="outline"
          disabled={withdraw.isPending}
          onClick={() =>
            withdraw.mutate(current.id, {
              onSuccess: () => toast.success('Request taken back'),
              onError: showError,
            })
          }
        >
          Take back
        </Button>
      )}
      {canWrite && !current && !control.optedOutHere && (
        <Button size="sm" variant="outline" onClick={() => setAsking(true)}>
          Not applicable here
        </Button>
      )}
      {asking && (
        <ReasonDialog
          title={`Opt out of ${control.displayNumber}`}
          description={`Marks it Not applicable for ${item.name} and the items below. A second person approves this.`}
          submitLabel="Ask for approval"
          isPending={requestOptOut.isPending}
          error={requestOptOut.error}
          onSubmit={(reason) =>
            requestOptOut.mutate(
              { portfolioItem: item.id, control: control.id, reason },
              {
                onSuccess: () => {
                  toast.info('Waiting for approval. Nothing changes until someone approves it.')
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
