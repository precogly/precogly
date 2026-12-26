import { useState } from 'react'
import { toast } from 'sonner'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/contexts/AuthContext'
import { ChoiceField } from '@/features/organization/components/ChoiceField'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { TextField } from '@/features/organization/components/TextField'
import { useItemPeople } from '@/features/portfolio/api/portfolio'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { useAddTests, useCreatePlan, useUpdatePlan } from '../../api/plans'
import { PLAN_TYPE_LABELS, type Plan, type PlanType } from '../../types/plan'
import { TestPicker } from './TestPicker'
import { NOTHING_PICKED, useTestPicker } from './use-test-picker'

const testCount = (count: number) => (count === 1 ? '1 test' : `${count} tests`)

function usePlanFields(portfolioItemId: number, plan?: Plan) {
  const { user } = useAuth()
  const { data: people = [] } = useItemPeople(portfolioItemId)
  const [name, setName] = useState(plan?.name ?? '')
  const [type, setType] = useState<PlanType>(plan?.type ?? 'pentest')
  const [owner, setOwner] = useState(String(plan?.owner ?? user?.pk ?? ''))
  const [dueDate, setDueDate] = useState(plan?.dueDate ?? '')
  const [description, setDescription] = useState(plan?.description ?? '')
  const saved = plan?.ownerPerson
  const candidates = saved && !people.some((person) => person.id === saved.id)
    ? [...people, saved]
    : people

  return {
    name,
    values: {
      name: name.trim(),
      type,
      description: description.trim(),
      dueDate: dueDate || null,
      ...(owner ? { owner: Number(owner) } : {}),
    },
    fields: (
      <>
        <TextField
          label="Name"
          value={name}
          required
          maxLength={255}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <ChoiceField
            label="Type"
            value={type}
            choices={Object.entries(PLAN_TYPE_LABELS).map(([value, label]) => ({ value, label }))}
            onChange={(value) => setType(value as PlanType)}
          />
          <ChoiceField
            label="Owner"
            value={owner}
            placeholder="Choose a person"
            choices={candidates.map((person) => ({
              value: String(person.id),
              label: person.name || person.email,
            }))}
            onChange={setOwner}
          />
          <TextField
            label="Due"
            type="date"
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="plan-description">Description</Label>
          <Textarea
            id="plan-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
      </>
    ),
  }
}

export function NewPlanDialog({
  item,
  onCreated,
  onClose,
}: {
  item: PortfolioItem
  onCreated: (planId: number) => void
  onClose: () => void
}) {
  const form = usePlanFields(item.id)
  const [picked, setPicked] = useState(NOTHING_PICKED)
  const picker = useTestPicker(item.id, picked)
  const create = useCreatePlan()

  return (
    <FormDialog
      title="New plan"
      description={`Covers ${item.name} and the items below it.`}
      submitLabel={`Create plan with ${testCount(picker.tests.length)}`}
      isPending={create.isPending}
      canSubmit={form.name.trim() !== ''}
      error={create.error}
      className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl"
      onSubmit={() =>
        create.mutate(
          { portfolioItem: item.id, ...form.values, newTests: picker.tests },
          {
            onSuccess: (plan) => {
              toast.success('Plan created')
              onCreated(plan.id)
            },
          }
        )
      }
      onClose={onClose}
    >
      {form.fields}
      <TestPicker picker={picker} picked={picked} onChange={setPicked} />
    </FormDialog>
  )
}

export function EditPlanDialog({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const form = usePlanFields(plan.portfolioItem, plan)
  const update = useUpdatePlan(plan.id)

  return (
    <FormDialog
      title="Edit plan"
      submitLabel="Save"
      isPending={update.isPending}
      canSubmit={form.name.trim() !== ''}
      error={update.error}
      className="sm:max-w-2xl"
      onSubmit={() =>
        update.mutate(form.values, {
          onSuccess: () => {
            toast.success('Plan saved')
            onClose()
          },
        })
      }
      onClose={onClose}
    >
      {form.fields}
    </FormDialog>
  )
}

export function AddTestDialog({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const [picked, setPicked] = useState(NOTHING_PICKED)
  const picker = useTestPicker(plan.portfolioItem, picked)
  const addTests = useAddTests()

  return (
    <FormDialog
      title="Add tests"
      description="Each tick becomes one test. To retest something, tick it again."
      submitLabel={`Add ${testCount(picker.tests.length)}`}
      isPending={addTests.isPending}
      canSubmit={picker.tests.length > 0}
      error={addTests.error}
      className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl"
      onSubmit={() =>
        addTests.mutate(
          { planId: plan.id, tests: picker.tests },
          {
            onSuccess: () => {
              toast.success(picker.tests.length === 1 ? 'Test added' : 'Tests added')
              onClose()
            },
          }
        )
      }
      onClose={onClose}
    >
      <TestPicker picker={picker} picked={picked} onChange={setPicked} />
    </FormDialog>
  )
}
