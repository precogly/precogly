import { Checkbox } from '@/components/ui/checkbox'

export function OrgUnitAdminField({
  orgUnitName,
  checked,
  onChange,
}: {
  orgUnitName: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <Checkbox
        aria-label="Admin of this OU"
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
        className="mt-0.5"
      />
      <span>
        <span className="font-medium">Admin of this OU</span>
        <span className="text-muted-foreground">
          {' '}
          · Adds and removes people in {orgUnitName} and the OUs below, and shares their items. Gives
          at most their own levels.
        </span>
      </span>
    </label>
  )
}
