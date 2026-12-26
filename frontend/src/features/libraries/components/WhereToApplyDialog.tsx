import { useId, useState } from 'react'
import { toast } from 'sonner'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { useManagedPortfolioItems } from '@/features/portfolio/api/portfolio'
import { errorMessage } from '@/lib/error-message'
import { treeRows } from '@/lib/tree'
import { useItemPacks, useSetItemPack } from '@/features/libraries/api/item-packs'
import type { LibraryPackListItem } from '@/features/libraries/types/packs'
import { itemsToApplyTo, type ApplyChoice } from '../lib/where-to-apply'
import { ItemTreeChoices } from './ItemTreeChoices'

/** Asked right after an import: a pack applies to nothing by itself. */
export function WhereToApplyDialog({
  pack,
  onClose,
}: {
  pack: Pick<LibraryPackListItem, 'id' | 'slug' | 'name' | 'version'>
  onClose: () => void
}) {
  const items = useManagedPortfolioItems()
  const itemPacks = useItemPacks()
  const setPack = useSetItemPack()
  const [picked, setPicked] = useState<number[]>([])
  const [chosen, setChosen] = useState<ApplyChoice | null>(null)
  const [refusals, setRefusals] = useState<string[]>([])
  const [isApplying, setIsApplying] = useState(false)
  const id = useId()

  const root = items.data?.find((item) => item.parent === null)
  // Setting this version where another is set would switch it without showing
  // what changes, which is done in Settings.
  const onOtherVersion = (itemPacks.data ?? []).filter(
    (row) => row.slug === pack.slug && row.libraryPack !== pack.id
  )
  const choice = chosen ?? (onOtherVersion.length > 0 ? 'later' : 'organization')
  const targets = itemsToApplyTo(choice, root?.id, picked)

  const apply = async () => {
    setRefusals([])
    setIsApplying(true)
    const refused: string[] = []
    const done: number[] = []
    for (const portfolioItem of targets) {
      try {
        await setPack.mutateAsync({ portfolioItem, libraryPack: pack.id })
        done.push(portfolioItem)
      } catch (error) {
        refused.push(errorMessage(error))
      }
    }
    setIsApplying(false)
    setPicked((current) => current.filter((itemId) => !done.includes(itemId)))
    setRefusals(refused)
    if (refused.length === 0) {
      if (done.length > 0) toast.success(`Applied ${pack.name}`)
      onClose()
    }
  }

  const choices: Array<{ value: ApplyChoice; label: string; hint: string; disabled?: boolean }> = [
    {
      value: 'organization',
      label: 'The whole organization',
      hint: `Set on the root item${root ? `, ${root.name}` : ''}. Every item below gets it.`,
      disabled: onOtherVersion.length > 0,
    },
    { value: 'some', label: 'Some items', hint: 'Pick them from the portfolio tree.' },
    { value: 'later', label: 'Decide later', hint: 'It suggests nothing until it is set on an item.' },
  ]

  return (
    <FormDialog
      title={`Where should ${pack.name} apply?`}
      submitLabel="Apply"
      isPending={isApplying}
      canSubmit={choice === 'later' || targets.length > 0}
      error={items.error ?? itemPacks.error}
      onSubmit={apply}
      onClose={onClose}
    >
      {onOtherVersion.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Another version is already set on{' '}
          {onOtherVersion.map((row) => row.portfolioItemName).join(', ')}. To move to {pack.version},
          switch it in Settings, Portfolio tree.
        </p>
      )}
      <RadioGroup value={choice} onValueChange={(value) => setChosen(value as ApplyChoice)}>
        {choices.map((option) => (
          <label key={option.value} htmlFor={`${id}-${option.value}`} className="flex gap-2 text-sm">
            <RadioGroupItem
              id={`${id}-${option.value}`}
              value={option.value}
              disabled={option.disabled}
              className="mt-0.5"
            />
            <span>
              {option.label}
              <span className="block text-xs text-muted-foreground">{option.hint}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
      {choice === 'some' && (
        <ItemTreeChoices
          rows={treeRows(items.data ?? [])}
          selected={picked}
          onChange={setPicked}
          disabledIds={onOtherVersion.map((row) => row.portfolioItem)}
        />
      )}
      {refusals.map((refusal) => (
        <p key={refusal} role="alert" className="text-sm text-destructive">
          {refusal}
        </p>
      ))}
    </FormDialog>
  )
}
