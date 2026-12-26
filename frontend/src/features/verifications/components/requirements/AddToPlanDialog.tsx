import { useState } from 'react'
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
  const [planId, setPlanId] = useState('')
  const { data: plans } = usePlans(portfolioItemId, false, false)
  const addTests = useAddTests()

  return (
    <FormDialog
      title="Add to plan"
      submitLabel={tests.length === 1 ? 'Add 1 test' : `Add ${tests.length} tests`}
      isPending={addTests.isPending}
      canSubmit={planId !== ''}
      error={addTests.error}
      onSubmit={() =>
        addTests.mutate(
          { planId: Number(planId), tests },
          {
            onSuccess: () => {
              toast.success('Added to the plan')
              onAdded()
            },
          }
        )
      }
      onClose={onClose}
    >
      {plans && plans.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          There is no open plan here. Create one under Plans first.
        </p>
      ) : (
        <ChoiceField
          label="Plan"
          value={planId}
          placeholder="Choose a plan"
          choices={(plans ?? []).map((plan) => ({ value: String(plan.id), label: plan.name }))}
          onChange={setPlanId}
        />
      )}
    </FormDialog>
  )
}
