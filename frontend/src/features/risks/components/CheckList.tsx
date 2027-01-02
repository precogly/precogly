import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'

export interface CheckOption<Value> {
  value: Value
  label: string
  detail?: ReactNode
}

/** Pick several from a list, with a search box once it is long. */
export function CheckList<Value extends string | number>({
  label,
  options,
  selected,
  onChange,
  emptyText,
}: {
  label: string
  options: CheckOption<Value>[]
  selected: Value[]
  onChange: (selected: Value[]) => void
  emptyText: string
}) {
  const { t } = useTranslation(['risks', 'common'])
  const id = useId()
  const [search, setSearch] = useState('')
  const shown = options.filter((option) =>
    option.label.toLowerCase().includes(search.trim().toLowerCase())
  )
  const toggle = (value: Value) =>
    onChange(
      selected.includes(value)
        ? selected.filter((other) => other !== value)
        : [...selected, value]
    )

  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      {options.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <>
          {options.length > 8 && (
            <Input
              aria-label={t('checkList.search', { label })}
              placeholder={t('common:search')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          )}
          <ul className="max-h-44 space-y-1 overflow-y-auto rounded-md border p-2">
            {shown.map((option) => (
              <li key={option.value}>
                <label htmlFor={`${id}-${option.value}`} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    id={`${id}-${option.value}`}
                    checked={selected.includes(option.value)}
                    onCheckedChange={() => toggle(option.value)}
                  />
                  <span className="flex-1">{option.label}</span>
                  {option.detail}
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
    </fieldset>
  )
}
