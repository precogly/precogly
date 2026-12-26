import {
  AREAS,
  LEVEL_LABELS,
  PRESET_LABELS,
  PRESET_LEVELS,
  presetOf,
  type NamedPreset,
} from '@/features/organization/lib/presets'
import type { AccessLevel, AccessLevels } from '@/features/organization/types/organization'
import { ChoiceField } from './ChoiceField'

const LEVEL_CHOICES = Object.entries(LEVEL_LABELS).map(([value, label]) => ({ value, label }))

/** A preset that fills three levels; changing one makes it "custom". */
export function LevelSelects({
  levels,
  onChange,
}: {
  levels: AccessLevels
  onChange: (levels: AccessLevels) => void
}) {
  const preset = presetOf(levels)
  const presetChoices = Object.keys(PRESET_LEVELS).map((name) => ({
    value: name,
    label: PRESET_LABELS[name as NamedPreset],
  }))
  if (preset === 'custom') presetChoices.push({ value: 'custom', label: PRESET_LABELS.custom })

  return (
    <>
      <ChoiceField
        label="Preset"
        value={preset}
        choices={presetChoices}
        onChange={(name) => name !== 'custom' && onChange(PRESET_LEVELS[name as NamedPreset])}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        {AREAS.map(({ field, label }) => (
          <ChoiceField
            key={field}
            label={label}
            value={levels[field]}
            choices={LEVEL_CHOICES}
            onChange={(level) => onChange({ ...levels, [field]: level as AccessLevel })}
          />
        ))}
      </div>
    </>
  )
}
