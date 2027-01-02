import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { toast } from 'sonner'
import { useCreatePortfolioItem, useUpdatePortfolioItem } from '@/features/portfolio/api/portfolio'
import {
  CRITICALITY_LABELS,
  LIFECYCLE_LABELS,
  type ItemCriticality,
  type ItemLifecycleState,
  type PortfolioItem,
} from '@/features/portfolio/types/portfolio'
import {
  itemFormFrom,
  itemInputFrom,
  showsSupportDates,
  type ItemForm,
} from '@/features/organization/lib/item-form'
import {
  firstTypeUnder,
  parentChoices,
  typesUnderParent,
} from '@/features/organization/lib/tree-choices'
import type { NodeType, OrgUnit } from '@/features/organization/types/organization'
import { treeRows } from '@/lib/tree'
import { ChoiceField, NONE, type Choice } from './ChoiceField'
import { FormDialog } from './FormDialog'
import { PortfolioDetailsFields } from './PortfolioDetailsFields'
import { TextField } from './TextField'

function labelledChoices(labels: Record<string, string>): Choice[] {
  return [
    { value: NONE, label: i18n.t('organization:portfolioItemFormDialog.notSet') },
    ...Object.entries(labels).map(([value, label]) => ({ value, label })),
  ]
}

/** Adds an item, under `parent` if given, or edits `item`. The root item has no parent and no type. */
export function PortfolioItemFormDialog({
  item,
  parent: givenParent,
  items,
  types,
  units,
  onAdded,
  onClose,
}: {
  item?: PortfolioItem
  parent?: PortfolioItem
  items: PortfolioItem[]
  types: NodeType[]
  units: OrgUnit[]
  onAdded: (item: PortfolioItem) => void
  onClose: () => void
}) {
  const { t } = useTranslation(['organization', 'common'])
  const createItem = useCreatePortfolioItem()
  const updateItem = useUpdatePortfolioItem()
  const saving = item ? updateItem : createItem
  const isRoot = item !== undefined && item.parent === null
  const rootId = items.find((other) => other.parent === null)?.id ?? null
  const ownerOf = (itemId: number | null) =>
    items.find((other) => other.id === itemId)?.owningOrgUnit ?? null

  const [form, setForm] = useState<ItemForm>(() => {
    const parentId = givenParent?.id ?? rootId
    const initial = itemFormFrom(item, parentId)
    if (item) return initial
    return {
      ...initial,
      owningOrgUnit: ownerOf(parentId),
      ...(givenParent && { type: firstTypeUnder(types, items, parentId) }),
    }
  })
  // A new item follows its parent's owner until someone picks another.
  const [ownerPicked, setOwnerPicked] = useState(false)
  const change = (changes: Partial<ItemForm>) => setForm((current) => ({ ...current, ...changes }))

  const changeParent = (value: string) => {
    const parent = Number(value)
    const allowed = typesUnderParent(types, items, parent)
    change({
      parent,
      type: allowed.some((type) => type.id === form.type) ? form.type : null,
      ...(!item && !ownerPicked && { owningOrgUnit: ownerOf(parent) }),
    })
  }

  const submit = () => {
    const input = itemInputFrom(form, item)
    if (item) {
      updateItem.mutate(
        { id: item.id, data: input },
        {
          onSuccess: () => {
            toast.success(t('portfolioItemFormDialog.itemSaved'))
            onClose()
          },
        }
      )
      return
    }
    createItem.mutate(input, {
      onSuccess: (added) => {
        toast.success(t('portfolioItemFormDialog.added', { name: added.name }))
        onAdded(added)
      },
    })
  }

  const parents = parentChoices(items, types, item ? { id: item.id, type: null } : undefined)

  return (
    <FormDialog
      values={form}
      title={item ? t('portfolioItemFormDialog.edit', { name: item.name }) : t('portfolioItemFormDialog.addPortfolioItem')}
      submitLabel={item ? t('common:save') : t('portfolioItemFormDialog.addItem')}
      isPending={saving.isPending}
      canSubmit={Boolean(form.name.trim()) && (isRoot || form.type !== null)}
      error={saving.error}
      className="sm:max-w-2xl"
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField
        label={t('common:name')}
        value={form.name}
        onChange={(event) => change({ name: event.target.value })}
        maxLength={255}
        required
      />
      {!isRoot && (
        <>
          <ChoiceField
            label={t('common:type')}
            value={form.type === null ? '' : String(form.type)}
            placeholder={t('portfolioItemFormDialog.chooseAType')}
            choices={typesUnderParent(types, items, form.parent).map((type) => ({
              value: String(type.id),
              label: type.name,
            }))}
            onChange={(value) => change({ type: Number(value) })}
          />
          <ChoiceField
            label={t('portfolioItemFormDialog.parent')}
            value={String(form.parent)}
            choices={parents.map(({ node, depth }) => ({
              value: String(node.id),
              label: node.name,
              depth,
            }))}
            onChange={changeParent}
          />
        </>
      )}
      <ChoiceField
        label={t('portfolioItemFormDialog.owningOu')}
        value={String(form.owningOrgUnit)}
        choices={treeRows(units).map(({ node, depth }) => ({
          value: String(node.id),
          label: node.name,
          depth,
        }))}
        onChange={(value) => {
          setOwnerPicked(true)
          change({ owningOrgUnit: Number(value) })
        }}
      />
      <ChoiceField
        label={t('portfolioItemFormDialog.criticality')}
        value={form.criticality || NONE}
        choices={labelledChoices(CRITICALITY_LABELS)}
        onChange={(value) =>
          change({ criticality: value === NONE ? '' : (value as ItemCriticality) })
        }
      />
      <ChoiceField
        label={t('portfolioItemFormDialog.lifecycle')}
        value={form.lifecycleState || NONE}
        choices={labelledChoices(LIFECYCLE_LABELS)}
        onChange={(value) =>
          change({ lifecycleState: value === NONE ? '' : (value as ItemLifecycleState) })
        }
      />
      {!isRoot && (
        <TextField
          label={t('portfolioItemFormDialog.versionOptional')}
          placeholder={t('portfolioItemFormDialog.versionExample')}
          value={form.version}
          onChange={(event) => change({ version: event.target.value })}
          maxLength={100}
        />
      )}
      {!isRoot && showsSupportDates(form, item) && (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={t('portfolioItemFormDialog.dateOfPlacingOnTheMarket')}
            type="date"
            value={form.placedOnMarketOn}
            onChange={(event) => change({ placedOnMarketOn: event.target.value })}
          />
          <TextField
            label={t('portfolioItemFormDialog.endOfSupportDateOptional')}
            type="date"
            min={form.placedOnMarketOn || undefined}
            value={form.supportEndsOn}
            onChange={(event) => change({ supportEndsOn: event.target.value })}
          />
        </div>
      )}
      {item && <PortfolioDetailsFields item={item} form={form} onChange={change} />}
    </FormDialog>
  )
}
