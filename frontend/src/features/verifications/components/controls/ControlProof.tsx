import { useTranslation } from 'react-i18next'
import { ActivityList } from '../ActivityList'
import { EvidenceSection } from '../evidence/EvidenceSection'
import type { Control } from '../../types/control'

/** Evidence and Activity, or why they are not shown. */
export function ControlProof({
  control,
  canWrite,
  canApprove,
  onDraftChange,
}: {
  control: Control
  canWrite: boolean
  canApprove: boolean
  /** Whether a comment is written and not sent. */
  onDraftChange?: (hasDraft: boolean) => void
}) {
  const { t } = useTranslation('verifications')
  if (!control.canSeeProof) {
    return (
      <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
        {t('controlProof.itsEvidenceAndActivityAreVisible', { itemName: control.itemName })}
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
      <ActivityList
        subject={{ control: control.id }}
        canComment={canWrite}
        onDraftChange={onDraftChange}
      />
    </>
  )
}
