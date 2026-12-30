import { useState } from 'react'
import { useTranslation } from 'react-i18next'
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

function usePlanFields(portfolioItemId: number, plan?: Plan) {
  const { t } = useTranslation(['verifications', 'common'])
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
          label={t('common:name')}
          value={name}
          required
          maxLength={255}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <ChoiceField
            label={t('common:type')}
            value={type}
            choices={Object.entries(PLAN_TYPE_LABELS).map(([value, label]) => ({ value, label }))}
            onChange={(value) => setType(value as PlanType)}
          />
          <ChoiceField
            label={t('common:owner')}
            value={owner}
            placeholder={t('usePlanFields.chooseAPerson')}
            choices={candidates.map((person) => ({
              value: String(person.id),
              label: person.name || person.email,
            }))}
            onChange={setOwner}
          />
          <TextField
            label={t('usePlanFields.due')}
            type="date"
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="plan-description">{t('common:description')}</Label>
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
  const { t } = useTranslation('verifications')
  const form = usePlanFields(item.id)
  const [picked, setPicked] = useState(NOTHING_PICKED)
  const picker = useTestPicker(item.id, picked)
  const create = useCreatePlan()

  return (
    <FormDialog
      values={{ plan: form.values, ...picked, ticked: [...picked.ticked] }}
      title={t('newPlanDialog.newPlan')}
      description={t('newPlanDialog.coversAndTheItemsBelowIt', { name: item.name })}
      submitLabel={t('newPlanDialog.createPlanWith', { count: picker.tests.length })}
      isPending={create.isPending}
      canSubmit={form.name.trim() !== ''}
      error={create.error}
      className="sm:max-w-3xl"
      onSubmit={() =>
        create.mutate(
          { portfolioItem: item.id, ...form.values, newTests: picker.tests },
          {
            onSuccess: (plan) => {
              toast.success(t('newPlanDialog.planCreated'))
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
  const { t } = useTranslation(['verifications', 'common'])
  const form = usePlanFields(plan.portfolioItem, plan)
  const update = useUpdatePlan(plan.id)

  return (
    <FormDialog
      values={form.values}
      title={t('editPlanDialog.editPlan')}
      submitLabel={t('common:save')}
      isPending={update.isPending}
      canSubmit={form.name.trim() !== ''}
      error={update.error}
      className="sm:max-w-2xl"
      onSubmit={() =>
        update.mutate(form.values, {
          onSuccess: () => {
            toast.success(t('editPlanDialog.planSaved'))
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
  const { t } = useTranslation('verifications')
  const [picked, setPicked] = useState(NOTHING_PICKED)
  const picker = useTestPicker(plan.portfolioItem, picked)
  const addTests = useAddTests()

  return (
    <FormDialog
      values={{ ...picked, ticked: [...picked.ticked] }}
      title={t('addTestDialog.addTests')}
      description={t('addTestDialog.eachTickBecomesOneTestTo')}
      submitLabel={t('addTestDialog.add', { count: picker.tests.length })}
      isPending={addTests.isPending}
      canSubmit={picker.tests.length > 0}
      error={addTests.error}
      className="sm:max-w-3xl"
      onSubmit={() =>
        addTests.mutate(
          { planId: plan.id, tests: picker.tests },
          {
            onSuccess: () => {
              toast.success(t('addTestDialog.testsAdded', { count: picker.tests.length }))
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
