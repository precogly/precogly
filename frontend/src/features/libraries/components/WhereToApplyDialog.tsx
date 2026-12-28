import { useId, useState } from 'react'
import { toast } from 'sonner'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { ListState } from '@/features/organization/components/ListState'
import { useManagedPortfolioItems } from '@/features/portfolio/api/portfolio'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { errorMessage } from '@/lib/error-message'
import { treeRows } from '@/lib/tree'
import {
  useItemFrameworks,
  useItemPacks,
  useSetItemFramework,
  useSetItemPack,
} from '@/features/libraries/api/item-packs'
import type { PackToApply } from '@/features/libraries/types/packs'
import {
  itemsToApplyTo,
  thingsToApply,
  type ApplyChoice,
  type ThingToApply,
} from '../lib/where-to-apply'
import { ItemTreeChoices } from './ItemTreeChoices'

interface Props {
  /** The imported pack, and those imported with it by choice. */
  packs: PackToApply[]
  onClose: () => void
}

/** Asked right after an import: a pack applies to nothing by itself. */
export function WhereToApplyDialog({ packs, onClose }: Props) {
  const items = useManagedPortfolioItems()
  const itemPacks = useItemPacks()
  const itemFrameworks = useItemFrameworks()

  if (!items.data || !itemPacks.data || !itemFrameworks.data) {
    const error = items.error ?? itemPacks.error ?? itemFrameworks.error
    return error ? <ListState error={error} /> : null
  }
  const maySet = items.data.filter((item) => item.maySetPacks)
  // They imported it for someone else to set.
  if (maySet.length === 0) return null
  return (
    <Choices
      title={packs.length === 1 ? `Where should ${packs[0].name} apply?` : 'Where should these apply?'}
      things={thingsToApply(packs, itemPacks.data, itemFrameworks.data)}
      items={maySet}
      onClose={onClose}
    />
  )
}

function Choices({
  title,
  things,
  items,
  onClose,
}: {
  title: string
  things: ThingToApply[]
  items: PortfolioItem[]
  onClose: () => void
}) {
  const setPack = useSetItemPack()
  const setFramework = useSetItemFramework()
  const root = items.find((item) => item.parent === null)
  const [ticked, setTicked] = useState(() =>
    things
      .filter((thing) => thing.tickedAtTheStart && thing.otherVersionOn.length === 0)
      .map((thing) => thing.key)
  )
  const [choice, setChoice] = useState<ApplyChoice>(
    things.every((thing) => thing.otherVersionOn.length > 0)
      ? 'later'
      : root
        ? 'organization'
        : 'some'
  )
  const [picked, setPicked] = useState<number[]>([])
  const [refusals, setRefusals] = useState<string[]>([])
  const [isApplying, setIsApplying] = useState(false)
  const id = useId()

  const chosen = things.filter((thing) => ticked.includes(thing.key))
  const targets = itemsToApplyTo(choice, root?.id, picked)

  const apply = async () => {
    setIsApplying(true)
    const refused = new Set<string>()
    let doneCount = 0
    for (const portfolioItem of targets) {
      for (const thing of chosen) {
        try {
          await (thing.kind === 'pack'
            ? setPack.mutateAsync({ portfolioItem, libraryPack: thing.id })
            : setFramework.mutateAsync({ portfolioItem, framework: thing.id }))
          doneCount += 1
        } catch (error) {
          refused.add(errorMessage(error))
        }
      }
    }
    setIsApplying(false)
    setRefusals([...refused])
    if (refused.size === 0) {
      if (doneCount > 0) toast.success(`Applied ${chosen.map((thing) => thing.name).join(', ')}`)
      onClose()
    } else if (doneCount > 0) {
      toast.success('The rest was applied')
    }
  }

  const choices: Array<{ value: ApplyChoice; label: string; hint: string }> = [
    ...(root
      ? [
          {
            value: 'organization' as const,
            label: 'The whole organization',
            hint: `Set on the root item, ${root.name}. Every item below gets it.`,
          },
        ]
      : []),
    { value: 'some', label: 'Some items', hint: 'Each covers the items below it.' },
    { value: 'later', label: 'Decide later', hint: 'Nothing changes until it is set on an item.' },
  ]

  return (
    <FormDialog
      title={title}
      submitLabel={choice === 'later' ? 'Done' : 'Apply'}
      isPending={isApplying}
      canSubmit={choice === 'later' || (targets.length > 0 && chosen.length > 0)}
      error={null}
      className="max-h-[90vh] overflow-y-auto"
      onSubmit={apply}
      onClose={onClose}
    >
      <ul className="space-y-1.5">
        {things.map((thing) => {
          const isBlocked = thing.otherVersionOn.length > 0
          return (
            <li key={thing.key}>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={ticked.includes(thing.key)}
                  disabled={isBlocked}
                  onCheckedChange={(checked) =>
                    setTicked(
                      checked
                        ? [...ticked, thing.key]
                        : ticked.filter((other) => other !== thing.key)
                    )
                  }
                />
                <span>
                  {thing.name} <span className="text-muted-foreground">{thing.hint}</span>
                  {isBlocked && (
                    <span className="block text-xs text-muted-foreground">
                      Another version is set on {thing.otherVersionOn.join(', ')}. Switch it there.
                    </span>
                  )}
                </span>
              </label>
            </li>
          )
        })}
      </ul>
      <RadioGroup value={choice} onValueChange={(value) => setChoice(value as ApplyChoice)}>
        {choices.map((option) => (
          <label key={option.value} htmlFor={`${id}-${option.value}`} className="flex gap-2 text-sm">
            <RadioGroupItem id={`${id}-${option.value}`} value={option.value} className="mt-0.5" />
            <span>
              {option.label}
              <span className="block text-xs text-muted-foreground">{option.hint}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
      {choice === 'some' && (
        <ItemTreeChoices
          rows={treeRows(items)}
          selected={picked}
          onChange={setPicked}
          disabledIds={[]}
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
