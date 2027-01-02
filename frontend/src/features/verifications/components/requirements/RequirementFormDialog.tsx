import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { OwnerField, type OwnerValue } from '@/components/shared/OwnerField'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ChoiceField, NONE } from '@/features/organization/components/ChoiceField'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { TextField } from '@/features/organization/components/TextField'
import {
  useAddressableThreats,
  useCreateRequirement,
  useUpdateRequirement,
} from '../../api/requirements'
import type { Evidence } from '../../types/evidence'
import {
  PRIORITY_LABELS,
  type Requirement,
  type RequirementPriority,
} from '../../types/requirement'
import { CheckList } from '../evidence/CheckList'

/** A new requirement (written, or from an exploratory test), or an edit of one. */
export function RequirementFormDialog({
  portfolioItemId,
  requirement,
  fromTest,
  onClose,
}: {
  portfolioItemId: number
  requirement?: Requirement
  fromTest?: Evidence
  onClose: () => void
}) {
  const { t } = useTranslation(['verifications', 'common'])
  const [name, setName] = useState(requirement?.name ?? '')
  const [rationale, setRationale] = useState(requirement?.rationale ?? fromTest?.text ?? '')
  const [criteria, setCriteria] = useState(
    requirement?.acceptanceCriteria.map((criterion) => criterion.description).join('\n') ?? ''
  )
  const [priority, setPriority] = useState<string>(requirement?.priority || NONE)
  const [threatIds, setThreatIds] = useState(requirement?.threats.map((threat) => threat.id) ?? [])
  const [threatsChanged, setThreatsChanged] = useState(false)
  const [owner, setOwner] = useState<OwnerValue>({
    owner: requirement?.owner ?? null,
    ownerName: requirement?.ownerName ?? '',
  })
  const threats = useAddressableThreats(portfolioItemId, true)
  const create = useCreateRequirement()
  const update = useUpdateRequirement(requirement?.id ?? 0)

  // Threats of items below, which the list above does not offer, stay ticked.
  const threatChoices = [
    ...threats,
    ...(requirement?.threats.filter((threat) => !threats.some((row) => row.id === threat.id)) ??
      []),
  ].map((threat) => ({ id: threat.id, label: `${threat.displayNumber} ${threat.name}` }))

  const submit = () => {
    const values = {
      name: name.trim(),
      rationale: rationale.trim(),
      // Lines that did not change keep what an import brought with them.
      acceptanceCriteria: criteria
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map(
          (line) =>
            requirement?.acceptanceCriteria.find((old) => old.description === line) ?? {
              description: line,
            }
        ),
      priority: priority === NONE ? ('' as const) : (priority as RequirementPriority),
      ...owner,
      ...(threatsChanged ? { threatIds } : {}),
    }
    const callbacks = {
      onSuccess: () => {
        toast.success(requirement ? t('requirementFormDialog.requirementSaved') : t('requirementFormDialog.requirementAdded'))
        onClose()
      },
    }
    if (requirement) update.mutate(values, callbacks)
    else {
      create.mutate(
        {
          ...values,
          ...(fromTest ? { fromTest: fromTest.id } : { portfolioItem: portfolioItemId }),
        },
        callbacks
      )
    }
  }

  return (
    <FormDialog
      values={{ name, rationale, criteria, priority, threatIds, owner }}
      title={requirement ? t('requirementFormDialog.edit', { code: requirement.code }) : t('requirementFormDialog.newRequirement')}
      description={fromTest ? t('requirementFormDialog.fromTest', { name: fromTest.name, planName: fromTest.planName }) : undefined}
      submitLabel={requirement ? t('common:save') : t('requirementFormDialog.addRequirement')}
      isPending={create.isPending || update.isPending}
      canSubmit={name.trim() !== ''}
      error={create.error ?? update.error}
      className="sm:max-w-2xl"
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField
        label={t('common:name')}
        value={name}
        maxLength={255}
        required
        onChange={(event) => setName(event.target.value)}
      />
      <div className="space-y-2">
        <Label htmlFor="requirement-rationale">{t('requirementFormDialog.rationale')}</Label>
        <Textarea
          id="requirement-rationale"
          value={rationale}
          onChange={(event) => setRationale(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="requirement-criteria">{t('requirementFormDialog.acceptanceCriteriaOnePerLine')}</Label>
        <Textarea
          id="requirement-criteria"
          value={criteria}
          onChange={(event) => setCriteria(event.target.value)}
        />
      </div>
      <ChoiceField
        label={t('common:priority')}
        value={priority}
        choices={[
          { value: NONE, label: t('common:none') },
          ...Object.entries(PRIORITY_LABELS).map(([value, label]) => ({ value, label })),
        ]}
        onChange={setPriority}
      />
      <div className="space-y-2">
        <Label htmlFor="requirement-owner">{t('common:owner')}</Label>
        <OwnerField
          id="requirement-owner"
          portfolioItemId={portfolioItemId}
          value={owner}
          currentPerson={requirement?.ownerPerson}
          onChange={setOwner}
        />
      </div>
      {threatChoices.length > 0 && (
        <CheckList
          legend={t('requirementFormDialog.addressesOptional')}
          choices={threatChoices}
          selected={threatIds}
          onChange={(selected) => {
            setThreatIds(selected)
            setThreatsChanged(true)
          }}
        />
      )}
    </FormDialog>
  )
}
