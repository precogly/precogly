import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  SORT_LABELS,
  VERIFICATION_FILTER_LABELS,
  type ControlFilters,
  type ControlSort,
  type VerificationFilter,
} from './control-filters'

type Choices = Array<{ value: string; label: string }>

function FilterSelect({
  label,
  value,
  choices,
  onChange,
}: {
  label: string
  value: string
  choices: Choices
  onChange: (value: string) => void
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="w-auto">
        <span className="text-muted-foreground">{label}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {choices.map((choice) => (
          <SelectItem key={choice.value} value={choice.value}>
            {choice.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

const toChoices = (labels: Record<string, string>): Choices =>
  Object.entries(labels).map(([value, label]) => ({ value, label }))

export function ControlFilterBar({
  filters,
  owners,
  link,
  deletedCount,
  onChange,
}: {
  filters: ControlFilters
  owners: Choices
  link: string
  deletedCount: number
  onChange: (changes: Partial<ControlFilters>) => void
}) {
  const ownerChoices: Choices = [
    { value: 'all', label: 'anyone' },
    { value: 'me', label: 'me' },
    ...owners,
  ]
  // A link can name an owner this list has no control for.
  if (!ownerChoices.some((choice) => choice.value === filters.owner)) {
    ownerChoices.push({ value: filters.owner, label: filters.owner })
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Label className="flex items-center gap-2 font-normal">
        <Checkbox
          checked={filters.includeChildren}
          onCheckedChange={(checked) => onChange({ includeChildren: checked === true })}
        />
        include child items
      </Label>
      {(deletedCount > 0 || filters.showDeleted) && (
        <Label className="flex items-center gap-2 font-normal">
          <Checkbox
            checked={filters.showDeleted}
            onCheckedChange={(checked) => onChange({ showDeleted: checked === true })}
          />
          show deleted ({deletedCount})
        </Label>
      )}
      <FilterSelect
        label="Verification"
        value={filters.verification}
        choices={toChoices(VERIFICATION_FILTER_LABELS)}
        onChange={(value) => onChange({ verification: value as VerificationFilter })}
      />
      <FilterSelect
        label="Owner"
        value={filters.owner}
        choices={ownerChoices}
        onChange={(owner) => onChange({ owner })}
      />
      <FilterSelect
        label="Sort"
        value={filters.sort}
        choices={toChoices(SORT_LABELS)}
        onChange={(value) => onChange({ sort: value as ControlSort })}
      />
      <Input
        aria-label="Search controls"
        placeholder="Search"
        className="w-48"
        value={filters.search}
        onChange={(event) => onChange({ search: event.target.value })}
      />
      <CopyLinkButton path={link} />
    </div>
  )
}
