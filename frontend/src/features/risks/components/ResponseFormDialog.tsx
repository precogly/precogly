import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { OwnerField } from '@/components/shared/OwnerField'
import { ChoiceField, NONE } from '@/features/organization/components/ChoiceField'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { TextField } from '@/features/organization/components/TextField'
import { CONTROL_STATUS_LABELS } from '@/types/verification'
import { useLinkable, useSaveResponse } from '../api/risks'
import { missingReason } from '../lib/responses'
import {
  COST_LABELS,
  PRIORITY_LABELS,
  STRATEGY_LABELS,
  type ResponseCost,
  type ResponsePriority,
  type ResponseStatus,
  type ResponseStrategy,
  type RiskDetail,
  type RiskResponse,
} from '../types/risk'
import { CheckList } from './CheckList'
import { TextAreaField } from './TextAreaField'

const choicesOf = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }))
const optionalChoices = (labels: Record<string, string>) => [
  { value: NONE, label: i18n.t('risks:responseFormDialog.notSet') },
  ...choicesOf(labels),
]

export function ResponseFormDialog({
  risk,
  response,
  onClose,
}: {
  risk: RiskDetail
  /** Without it: a new response. */
  response?: RiskResponse
  onClose: () => void
}) {
  const { t } = useTranslation(['risks', 'common'])
  const [form, setForm] = useState({
    strategy: response?.strategy ?? ('reduce' as ResponseStrategy),
    description: response?.description ?? '',
    status: response?.status ?? ('planned' as ResponseStatus),
    controlIds: response?.controls.map((control) => control.id) ?? [],
    owner: response?.owner ?? null,
    ownerName: response?.ownerName ?? '',
    targetDate: response?.targetDate ?? '',
    cost: response?.cost ?? ('' as ResponseCost | ''),
    priority: response?.priority ?? ('' as ResponsePriority | ''),
    percentage:
      response?.effectiveness == null ? '' : String(Math.round(response.effectiveness * 100)),
  })
  const change = (changes: Partial<typeof form>) => setForm({ ...form, ...changes })
  const save = useSaveResponse()
  const { data: linkable } = useLinkable(risk.portfolioItem)
  const controls = [
    ...(linkable?.controls ?? []),
    ...(response?.controls.filter(
      (linked) => !linkable?.controls.some((control) => control.id === linked.id)
    ) ?? []),
  ]
  const reasonMissing = missingReason(form.strategy, form.description)

  const submit = () => {
    const { percentage, targetDate, ...values } = form
    save.mutate(
      {
        id: response?.id,
        data: {
          ...values,
          targetDate: targetDate || null,
          effectiveness: percentage === '' ? null : Number(percentage) / 100,
          ...(response ? {} : { risk: risk.id }),
        },
      },
      { onSuccess: onClose }
    )
  }

  return (
    <FormDialog
      title={response ? t('responseFormDialog.editResponse') : t('responseFormDialog.addAResponse')}
      submitLabel={response ? t('common:save') : t('responseFormDialog.addResponse')}
      isPending={save.isPending}
      canSubmit={!reasonMissing}
      error={save.error}
      className="max-h-[90vh] overflow-y-auto sm:max-w-xl"
      onSubmit={submit}
      onClose={onClose}
    >
      <ChoiceField
        label={t('responseFormDialog.response')}
        value={form.strategy}
        choices={choicesOf(STRATEGY_LABELS)}
        onChange={(strategy) => change({ strategy: strategy as ResponseStrategy })}
      />
      <TextAreaField
        label={form.strategy === 'accept' ? t('responseFormDialog.why') : t('responseFormDialog.whatWeDo')}
        hint={reasonMissing ? t('responseFormDialog.sayWhyTheRiskIsAccepted') : undefined}
        value={form.description}
        onChange={(event) => change({ description: event.target.value })}
      />
      <CheckList
        label={t('common:controls')}
        emptyText={t('responseFormDialog.noControlsOnThisItemOr')}
        options={controls.map((control) => ({
          value: control.id,
          label: `${control.displayNumber} ${control.name}`,
          detail: <span className="text-xs text-muted-foreground">{control.itemName}</span>,
        }))}
        selected={form.controlIds}
        onChange={(controlIds) => change({ controlIds })}
      />
      <div className="space-y-2">
        <label htmlFor="response-owner" className="text-sm font-medium">
          {t('common:owner')}
        </label>
        <OwnerField
          id="response-owner"
          portfolioItemId={risk.portfolioItem}
          value={form}
          currentPerson={response?.ownerPerson}
          onChange={(owner) => change(owner)}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <ChoiceField
          label={t('common:status')}
          value={form.status}
          choices={choicesOf(CONTROL_STATUS_LABELS)}
          onChange={(status) => change({ status: status as ResponseStatus })}
        />
        <TextField
          label={t('responseFormDialog.targetDate')}
          type="date"
          value={form.targetDate}
          onChange={(event) => change({ targetDate: event.target.value })}
        />
        <ChoiceField
          label={t('responseFormDialog.cost')}
          value={form.cost || NONE}
          choices={optionalChoices(COST_LABELS)}
          onChange={(cost) => change({ cost: cost === NONE ? '' : (cost as ResponseCost) })}
        />
        <ChoiceField
          label={t('common:priority')}
          value={form.priority || NONE}
          choices={optionalChoices(PRIORITY_LABELS)}
          onChange={(priority) =>
            change({ priority: priority === NONE ? '' : (priority as ResponsePriority) })
          }
        />
        <TextField
          label={t('responseFormDialog.effectiveness')}
          hint={t('responseFormDialog.aNoteOnlyItDoesNot')}
          type="number"
          min={0}
          max={100}
          value={form.percentage}
          onChange={(event) => change({ percentage: event.target.value })}
        />
      </div>
    </FormDialog>
  )
}
