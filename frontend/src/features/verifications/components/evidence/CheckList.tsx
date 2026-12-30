import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export interface CheckListChoice {
  id: number
  label: string
}

/** A searchable list of tick boxes. Ticked ones stay in view. */
export function CheckList({
  legend,
  choices,
  selected,
  onChange,
}: {
  legend: string
  choices: CheckListChoice[]
  selected: number[]
  onChange: (selected: number[]) => void
}) {
  const { t } = useTranslation(['verifications', 'common'])
  const [search, setSearch] = useState('')
  const wanted = search.trim().toLowerCase()
  const shown = choices.filter(
    (choice) => selected.includes(choice.id) || choice.label.toLowerCase().includes(wanted)
  )

  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      {choices.length > 6 && (
        <Input
          aria-label={t('checkList.search', { legend: legend.toLowerCase() })}
          placeholder={t('common:search')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      )}
      <div className="max-h-40 space-y-2 overflow-y-auto rounded-md border p-2">
        {shown.length === 0 && <p className="text-sm text-muted-foreground">{t('checkList.nothingToPick')}</p>}
        {shown.map((choice) => (
          <Label key={choice.id} className="flex items-start gap-2 font-normal">
            <Checkbox
              checked={selected.includes(choice.id)}
              onCheckedChange={(checked) =>
                onChange(
                  checked === true
                    ? [...selected, choice.id]
                    : selected.filter((id) => id !== choice.id)
                )
              }
            />
            <span>{choice.label}</span>
          </Label>
        ))}
      </div>
    </fieldset>
  )
}
