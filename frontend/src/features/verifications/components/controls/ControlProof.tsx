import { ActivityList } from '../ActivityList'
import { EvidenceSection } from '../evidence/EvidenceSection'
import type { Control } from '../../types/control'

/** Evidence and Activity, or why they are not shown. */
export function ControlProof({
  control,
  canWrite,
  canApprove,
}: {
  control: Control
  canWrite: boolean
  canApprove: boolean
}) {
  if (!control.canSeeProof) {
    return (
      <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
        Its evidence and activity are visible to people with access to Verifications on{' '}
        {control.itemName}.
      </p>
    )
  }
  return (
    <>
      <EvidenceSection
        subject={{ control: control.id }}
        portfolioItemId={control.portfolioItem}
        canWrite={canWrite}
        canApprove={canApprove}
      />
      <ActivityList subject={{ control: control.id }} canComment={canWrite} />
    </>
  )
}
