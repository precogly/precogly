import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { MoreDetails } from '@/components/shared/MoreDetails'
import { OwnerField } from '@/components/shared/OwnerField'
import { ChoiceField, NONE } from '@/features/organization/components/ChoiceField'
import { TextField } from '@/features/organization/components/TextField'
import type { Person } from '@/features/organization/types/organization'
import type { ControlStatus } from '@/types/verification'
import { CATEGORY_LABELS, type ControlCategory } from '../../types/control'
import { countControlDetails, type ControlFormValues } from './control-form'
import { statusChoices } from './control-status'

/** The one form of a control, for a new one and for editing. */
export function ControlFields({
  values,
  nameHint,
  portfolioItemId,
  currentOwner,
  onChange,
}: {
  values: ControlFormValues
  nameHint?: string
  portfolioItemId: number
  currentOwner?: Person | null
  onChange: (changes: Partial<ControlFormValues>) => void
}) {
  return (
    <>
      <TextField
        label="Name"
        required
        maxLength={255}
        hint={nameHint}
        value={values.name}
        onChange={(event) => onChange({ name: event.target.value })}
      />
      <div className="space-y-2">
        <Label htmlFor="control-description">Description</Label>
        <Textarea
          id="control-description"
          value={values.description}
          onChange={(event) => onChange({ description: event.target.value })}
        />
      </div>
      <ChoiceField
        label="Category"
        value={values.category || NONE}
        choices={[
          { value: NONE, label: 'None' },
          ...Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label })),
        ]}
        onChange={(value) =>
          onChange({ category: value === NONE ? '' : (value as ControlCategory) })
        }
      />
      <ChoiceField
        label="Implementation status"
        value={values.status}
        choices={statusChoices(values.status)}
        onChange={(status) => onChange({ status: status as ControlStatus })}
      />
      <MoreDetails filledIn={countControlDetails(values)}>
        <div className="space-y-2">
          <Label htmlFor="control-owner">Owner</Label>
          <OwnerField
            id="control-owner"
            portfolioItemId={portfolioItemId}
            value={{ owner: values.owner, ownerName: values.ownerName }}
            currentPerson={currentOwner}
            onChange={onChange}
          />
        </div>
        <TextField
          label="Implemented by"
          hint="Teams or vendors, separated by commas"
          value={values.implementedBy}
          onChange={(event) => onChange({ implementedBy: event.target.value })}
        />
        <TextField
          label="Effectiveness (%)"
          type="number"
          min={0}
          max={100}
          value={values.effectivenessPercent}
          onChange={(event) => onChange({ effectivenessPercent: event.target.value })}
        />
        <TextField
          label="Ticket link"
          type="url"
          placeholder="https://"
          value={values.externalTicketUrl}
          onChange={(event) => onChange({ externalTicketUrl: event.target.value })}
        />
      </MoreDetails>
    </>
  )
}
