import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ChoiceField } from '@/features/organization/components/ChoiceField'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { useAddTests, usePlans } from '../../api/plans'
import type { PlanTestInput } from '../../types/plan'

/** Puts one test of each ticked row in an open plan of this item. */
export function AddToPlanDialog({
  portfolioItemId,
  tests,
  onAdded,
  onClose,
}: {
  portfolioItemId: number
  tests: PlanTestInput[]
  onAdded: () => void
  onClose: () => void
}) {
  const { t } = useTranslation('verifications')
  const [planId, setPlanId] = useState('')
  const { data: plans } = usePlans(portfolioItemId, false, false)
  const addTests = useAddTests()

  return (
    <FormDialog
      values={planId}
      title={t('addToPlanDialog.addToPlan')}
      submitLabel={t('addToPlanDialog.addTests', { count: tests.length })}
      isPending={addTests.isPending}
      canSubmit={planId !== ''}
      error={addTests.error}
      onSubmit={() =>
        addTests.mutate(
          { planId: Number(planId), tests },
          {
            onSuccess: () => {
              toast.success(t('addToPlanDialog.addedToThePlan'))
              onAdded()
            },
          }
        )
      }
      onClose={onClose}
    >
      {plans && plans.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('addToPlanDialog.thereIsNoOpenPlanHere')}
        </p>
      ) : (
        <ChoiceField
          label={t('addToPlanDialog.plan')}
          value={planId}
          placeholder={t('addToPlanDialog.chooseAPlan')}
          choices={(plans ?? []).map((plan) => ({ value: String(plan.id), label: plan.name }))}
          onChange={setPlanId}
        />
      )}
    </FormDialog>
  )
}
