import { useTranslation } from 'react-i18next'
import {
  EVERY_LEVEL,
  isWithin,
  LEVEL_LABELS,
  levelsUpTo,
  PRESET_LABELS,
  PRESET_LEVELS,
  presetOf,
  type NamedPreset,
} from '@/features/organization/lib/presets'
import type { AccessLevel, AccessLevels } from '@/features/organization/types/organization'
import { ChoiceField } from './ChoiceField'
import { useShownAreas } from './useShownAreas'

/** A preset that fills three levels; changing one makes it "custom". Nothing
 *  above ``highest`` is offered. */
export function LevelSelects({
  levels,
  highest = EVERY_LEVEL,
  onChange,
}: {
  levels: AccessLevels
  highest?: AccessLevels
  onChange: (levels: AccessLevels) => void
}) {
  const { t } = useTranslation('organization')
  const areas = useShownAreas()
  const preset = presetOf(levels)
  const presetChoices = (Object.keys(PRESET_LEVELS) as NamedPreset[])
    .filter((name) => isWithin(PRESET_LEVELS[name], highest))
    .map((name) => ({ value: name as string, label: PRESET_LABELS[name] }))
  if (preset === 'custom') presetChoices.push({ value: 'custom', label: PRESET_LABELS.custom })

  return (
    <>
      <ChoiceField
        label={t('levelSelects.preset')}
        value={preset}
        choices={presetChoices}
        onChange={(name) => name !== 'custom' && onChange(PRESET_LEVELS[name as NamedPreset])}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        {areas.map(({ field, label }) => (
          <ChoiceField
            key={field}
            label={label}
            value={levels[field]}
            choices={levelsUpTo(highest[field]).map((level) => ({
              value: level,
              label: LEVEL_LABELS[level],
            }))}
            onChange={(level) => onChange({ ...levels, [field]: level as AccessLevel })}
          />
        ))}
      </div>
    </>
  )
}
