import { useId } from 'react'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import type { SettingOption } from '@/features/organization/lib/organization-settings'

export function SettingChoice<Value extends string>({
  title,
  description,
  options,
  value,
  onChange,
  disabled,
}: {
  title: string
  description?: string
  options: SettingOption<Value>[]
  value: Value
  onChange: (value: Value) => void
  disabled: boolean
}) {
  const id = useId()
  return (
    <div className="space-y-2">
      <h3 id={id} className="text-sm font-semibold">
        {title}
      </h3>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
      <RadioGroup
        aria-labelledby={id}
        value={value}
        onValueChange={(next) => onChange(next as Value)}
        disabled={disabled}
      >
        {options.map((option) => (
          <label key={option.value} className="flex items-start gap-3 text-sm">
            <RadioGroupItem value={option.value} className="mt-0.5 shrink-0" />
            <span>
              <span className="font-medium">{option.label}</span>
              <span className="text-muted-foreground"> · {option.explanation}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
    </div>
  )
}
