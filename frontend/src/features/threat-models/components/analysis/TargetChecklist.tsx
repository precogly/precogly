import { Checkbox } from '@/components/ui/checkbox'
import type { TargetRef, Threat } from '../../types/threat'

/** A control applies where its threat does, or in some of those places. */
export function TargetChecklist({
  places,
  picked,
  onChange,
}: {
  places: Threat['targets']
  picked: TargetRef[]
  onChange: (picked: TargetRef[]) => void
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">Applies to</legend>
      {places.map((place) => {
        const isPicked = picked.some(({ type, id }) => type === place.type && id === place.id)
        return (
          <label key={`${place.type}:${place.id}`} className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={isPicked}
              onCheckedChange={() =>
                onChange(
                  isPicked
                    ? picked.filter(({ type, id }) => type !== place.type || id !== place.id)
                    : [...picked, place]
                )
              }
            />
            {place.name}
          </label>
        )
      })}
    </fieldset>
  )
}
