import { useId } from 'react'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export interface Choice {
  value: string
  label: string
  /** What the choice means, in a few words. */
  note?: string
  /** How far down a tree the choice sits. */
  depth?: number
}

/** The value of "nothing", which the select can't hold as an empty string. */
export const NONE = 'none'

export function ChoiceField({
  label,
  value,
  choices,
  onChange,
  disabled,
  placeholder,
}: {
  label: string
  value: string
  choices: Choice[]
  onChange: (value: string) => void
  disabled?: boolean
  placeholder?: string
}) {
  const id = useId()
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {choices.map((choice) => (
            <SelectItem key={choice.value} value={choice.value}>
              <span style={{ paddingLeft: `${(choice.depth ?? 0) * 0.75}rem` }}>
                {choice.label}
                {choice.note && (
                  <span className="ml-2 text-xs text-muted-foreground">{choice.note}</span>
                )}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
