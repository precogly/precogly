import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import type { NodeType } from '@/features/organization/types/organization'
import { movedBy } from '@/features/organization/lib/tree-choices'
import { FormDialog } from './FormDialog'

interface TypeDraft {
  key: string
  id: number | null
  name: string
  canNest: boolean
}

export function EditTypesDialog({
  title,
  types,
  suggestedNames,
  save,
  onClose,
}: {
  title: string
  types: NodeType[]
  /** What the list starts with when there are no types yet. */
  suggestedNames: string[]
  save: {
    mutate: (types: NodeType[], options: { onSuccess: () => void }) => void
    isPending: boolean
    error: unknown
  }
  onClose: () => void
}) {
  const [drafts, setDrafts] = useState<TypeDraft[]>(() =>
    types.length === 0
      ? suggestedNames.map((name) => ({ key: name, id: null, name, canNest: false }))
      : types.map((type) => ({
          key: String(type.id),
          id: type.id ?? null,
          name: type.name,
          canNest: type.canNest,
        }))
  )

  const change = (key: string, changes: Partial<TypeDraft>) =>
    setDrafts((current) =>
      current.map((draft) => (draft.key === key ? { ...draft, ...changes } : draft))
    )

  const add = () =>
    setDrafts((current) => [
      ...current,
      { key: `new-${performance.now()}`, id: null, name: '', canNest: false },
    ])

  const submit = () =>
    save.mutate(
      drafts.map(({ id, name, canNest }) => ({ id, name: name.trim(), canNest })),
      {
        onSuccess: () => {
          toast.success('Types saved')
          onClose()
        },
      }
    )

  return (
    <FormDialog
      title={title}
      description={
        (types.length === 0 ? 'A suggestion. Use the names your organization uses. ' : '') +
        "In order, from the top. A child's type comes later in the list than its parent's."
      }
      submitLabel="Save"
      isPending={save.isPending}
      canSubmit={
        drafts.every((draft) => draft.name.trim()) && (types.length > 0 || drafts.length > 0)
      }
      error={save.error}
      className="sm:max-w-xl"
      onSubmit={submit}
      onClose={onClose}
    >
      <ol className="space-y-2">
        {drafts.map((draft, index) => (
          <li key={draft.key} className="flex items-center gap-2">
            <span className="w-5 text-sm text-muted-foreground">{index + 1}</span>
            <Input
              aria-label={`Type ${index + 1}`}
              value={draft.name}
              maxLength={100}
              onChange={(event) => change(draft.key, { name: event.target.value })}
            />
            <label className="flex items-center gap-2 text-sm whitespace-nowrap">
              <Checkbox
                checked={draft.canNest}
                onCheckedChange={(checked) => change(draft.key, { canNest: checked === true })}
              />
              Can contain the same type
            </label>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Move type ${index + 1} up`}
              disabled={index === 0}
              onClick={() => setDrafts((current) => movedBy(current, index, -1))}
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Move type ${index + 1} down`}
              disabled={index === drafts.length - 1}
              onClick={() => setDrafts((current) => movedBy(current, index, 1))}
            >
              <ArrowDown className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove type ${index + 1}`}
              onClick={() =>
                setDrafts((current) => current.filter((other) => other.key !== draft.key))
              }
            >
              <X className="h-4 w-4" />
            </Button>
          </li>
        ))}
      </ol>
      <Button type="button" variant="outline" size="sm" onClick={add}>
        <Plus className="mr-1 h-4 w-4" />
        Type
      </Button>
    </FormDialog>
  )
}
