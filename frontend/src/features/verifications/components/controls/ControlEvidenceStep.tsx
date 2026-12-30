import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { usePortfolioItem } from '@/features/portfolio/api/portfolio'
import type { Control } from '../../types/control'
import { AddEvidenceDialog } from '../evidence/AddEvidenceDialog'
import { nextEvidenceStep } from './evidence-step'

const LINK_CLASS = 'text-xs font-medium text-primary underline underline-offset-4'

/** What to do next about a control's proof, where the control is listed. */
export function ControlEvidenceStep({
  control,
  viewedFromItemId,
  onReview,
}: {
  control: Control
  viewedFromItemId: number | undefined
  /** Opens the control's panel: evidence is read before it is judged. */
  onReview: () => void
}) {
  const { t } = useTranslation('verifications')
  const [adding, setAdding] = useState(false)
  const { data: item } = usePortfolioItem(control.portfolioItem)
  // An inherited control gets its proof on the item it belongs to.
  const level =
    control.portfolioItem === viewedFromItemId ? item?.myLevels?.verifications : undefined
  const step = nextEvidenceStep(control, level)

  return (
    <>
      {step === 'review' && (
        <button type="button" className={LINK_CLASS} onClick={onReview}>
          {t('controlEvidenceStep.reviewEvidence')}
        </button>
      )}
      {step === 'awaiting' && (
        <span className="text-xs text-muted-foreground">{t('controlEvidenceStep.awaitingReview')}</span>
      )}
      {step === 'add' && (
        <button type="button" className={LINK_CLASS} onClick={() => setAdding(true)}>
          {t('controlEvidenceStep.addEvidence')}
        </button>
      )}
      {adding && (
        <AddEvidenceDialog
          portfolioItemId={control.portfolioItem}
          controls={[control.id]}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  )
}
