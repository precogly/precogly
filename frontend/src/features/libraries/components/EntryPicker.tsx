import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export interface EntryOption {
  id: number
  label: string
  hint?: string
}

const SHOWN = 50

/** A searchable tick list. The ticked ones stay on top. */
export function EntryPicker({
  label,
  options,
  selected,
  onChange,
}: {
  label: string
  options: EntryOption[]
  selected: number[]
  onChange: (selected: number[]) => void
}) {
  const { t } = useTranslation(['libraries', 'common'])
  const [search, setSearch] = useState('')
  const id = useId()
  const wanted = search.trim().toLowerCase()
  const ticked = options.filter((option) => selected.includes(option.id))
  const matches = options.filter(
    (option) =>
      !selected.includes(option.id) &&
      `${option.label} ${option.hint ?? ''}`.toLowerCase().includes(wanted)
  )

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t('common:search')}
      />
      <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-md border p-2">
        {[...ticked, ...matches.slice(0, SHOWN)].map((option) => (
          <label key={option.id} className="flex items-start gap-2 text-sm">
            <Checkbox
              className="mt-0.5"
              checked={selected.includes(option.id)}
              onCheckedChange={(checked) =>
                onChange(
                  checked
                    ? [...selected, option.id]
                    : selected.filter((entryId) => entryId !== option.id)
                )
              }
            />
            <span>
              {option.label}
              {option.hint && <span className="text-muted-foreground"> · {option.hint}</span>}
            </span>
          </label>
        ))}
        {matches.length > SHOWN && (
          <p className="text-xs text-muted-foreground">
            {t('entryPicker.moreSearchToNarrowTheList', { count: matches.length - SHOWN })}
          </p>
        )}
        {ticked.length + matches.length === 0 && (
          <p className="text-xs text-muted-foreground">{t('entryPicker.nothingFound')}</p>
        )}
      </div>
    </div>
  )
}
