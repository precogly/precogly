import { useState, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useFrameworks } from '@/features/compliance/api/compliance'
import { TextField } from '@/features/organization/components/TextField'
import { useManagedPortfolioItems } from '@/features/portfolio/api/portfolio'
import { useItemFrameworks } from '@/features/libraries/api/item-packs'
import { usePacks } from '@/features/libraries/api/packs'
import type { ByHandRequirement } from '@/features/libraries/types/libraries'
import { treeRows } from '@/lib/tree'
import { DescriptionField, EntryForm } from './EntryForm'
import { EntryPicker } from './EntryPicker'
import { ItemTreeChoices } from './ItemTreeChoices'
import { itemsToApplyTo, type ApplyChoice } from '../lib/where-to-apply'
import { useCountermeasureOptions } from './useEntryOptions'

/** Whether the organization's own requirement set is set somewhere. Null while loading. */
function useByHandFrameworkIsSet(): boolean | null {
  const packs = usePacks()
  const frameworks = useFrameworks()
  const rows = useItemFrameworks()
  if (!packs.data || !frameworks.data || !rows.data) return null
  const byHand = packs.data.find((pack) => pack.source === 'by-hand')
  const own = new Set(
    frameworks.data
      .filter((framework) => framework.sourcePack === byHand?.id)
      .map((framework) => framework.id)
  )
  return rows.data.some((row) => own.has(row.framework))
}

export function RequirementEntryForm({
  entry,
  title,
  tabs,
  onClose,
}: {
  entry?: ByHandRequirement
  title: string
  tabs?: ReactNode
  onClose: () => void
}) {
  const { t } = useTranslation(['libraries', 'common'])
  const { organization } = useWorkspace()
  const [form, setForm] = useState({
    sectionCode: entry?.sectionCode ?? '',
    name: entry?.name ?? '',
    description: entry?.description ?? '',
    countermeasures: entry?.countermeasures ?? [],
  })
  const change = (changes: Partial<typeof form>) => setForm({ ...form, ...changes })
  const countermeasures = useCountermeasureOptions(form.countermeasures)
  const items = useManagedPortfolioItems()
  const isSet = useByHandFrameworkIsSet()
  const [choice, setChoice] = useState<ApplyChoice>('organization')
  const [picked, setPicked] = useState<number[]>([])

  const asksWhere = !entry && isSet === false
  const root = items.data?.find((item) => item.parent === null)
  // The API takes one item with the requirement.
  const [portfolioItem] = itemsToApplyTo(choice, root?.id, picked)

  const applyChoices = [
    ['organization', t('requirementEntryForm.theWholeOrganization')],
    ['some', t('requirementEntryForm.oneItemAndEverythingBelowIt')],
    ['later', t('requirementEntryForm.decideLater')],
  ] as const

  return (
    <EntryForm
      type="requirements"
      entryId={entry?.id}
      title={title}
      tabs={tabs}
      data={{ ...form, ...(asksWhere && portfolioItem !== undefined && { portfolioItem }) }}
      canSubmit={
        Boolean(form.sectionCode.trim() && form.name.trim()) &&
        (entry !== undefined || isSet !== null) &&
        (!asksWhere || choice === 'later' || portfolioItem !== undefined)
      }
      onClose={onClose}
    >
      <p className="text-sm">
        <Trans t={t} i18nKey="requirementEntryForm.requirementSetTheOrganizationsOwn" values={{ name: organization?.name }} components={{ span: <span className="font-medium" />, span2: <span className="text-muted-foreground" /> }} />
      </p>
      <TextField
        label={t('requirementEntryForm.section')}
        hint={t('requirementEntryForm.mustBeUniqueInTheSet')}
        value={form.sectionCode}
        onChange={(event) => change({ sectionCode: event.target.value })}
        maxLength={50}
        required
      />
      <TextField
        label={t('common:name')}
        value={form.name}
        onChange={(event) => change({ name: event.target.value })}
        required
      />
      <DescriptionField value={form.description} onChange={(description) => change({ description })} />
      <EntryPicker
        label={t('requirementEntryForm.satisfiedByCountermeasures')}
        options={countermeasures}
        selected={form.countermeasures}
        onChange={(selected) => change({ countermeasures: selected })}
      />
      {asksWhere && (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">
            {t('requirementEntryForm.whereShouldTheRequirementsOfApply', { name: organization?.name })}
          </legend>
          <RadioGroup value={choice} onValueChange={(value) => setChoice(value as ApplyChoice)}>
            {applyChoices.map(([value, label]) => (
              <label key={value} className="flex items-center gap-2 text-sm">
                <RadioGroupItem value={value} />
                {label}
              </label>
            ))}
          </RadioGroup>
          {choice === 'some' && (
            <ItemTreeChoices
              rows={treeRows(items.data ?? [])}
              selected={picked}
              // One item: ticking another moves the tick.
              onChange={(selected) => setPicked(selected.slice(-1))}
              disabledIds={[]}
            />
          )}
        </fieldset>
      )}
    </EntryForm>
  )
}
