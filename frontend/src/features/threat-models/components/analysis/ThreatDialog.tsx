import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { useAddFromLibrary, useCreateThreat, useUpdateThreat } from '../../api/threats'
import { useThreatModel } from '../../api/threat-models'
import type { LibraryPick, TargetRef, Threat, ThreatInput } from '../../types/threat'
import { LibraryThreatPicker, type PickedThreat } from './LibraryThreatPicker'
import { SingleLibraryThreat } from './SingleLibraryThreat'
import { ThreatFields } from './ThreatFields'
import {
  NEW_THREAT,
  hasPlace,
  inputOf,
  valuesOf,
  type ThreatFormValues,
} from './threat-form'

/** Where the person was when they pressed "+ Threat". */
export interface ThreatPlace {
  /** The name of the selected component, flow, zone or abuse case. */
  name?: string
  targets?: TargetRef[]
  wholeSystem?: boolean
  /** Offered under "Applies to", not selected. */
  suggestedTargets?: TargetRef[]
  actorPersona?: number | null
  abuseCaseIds?: number[]
}

export function AddThreatDialog({
  threatModelId,
  place,
  onAdded,
  onClose,
}: {
  threatModelId: string
  place: ThreatPlace
  onAdded?: (threats: Threat[]) => void
  onClose: () => void
}) {
  const { t } = useTranslation('threat-models')
  const { data: threatModel } = useThreatModel(threatModelId)
  const [tab, setTab] = useState<'library' | 'custom'>('library')
  const [picked, setPicked] = useState<PickedThreat[]>([])
  const start: ThreatFormValues = {
    ...NEW_THREAT,
    targets: place.targets ?? [],
    wholeSystem: place.wholeSystem ?? false,
    actorPersona: place.actorPersona ?? null,
  }
  const [custom, setCustom] = useState(start)
  // Where the one library threat applies, and its severity if not the pack's.
  const [chosen, setChosen] = useState<Partial<ThreatFormValues>>({})
  const createThreat = useCreateThreat()
  const addFromLibrary = useAddFromLibrary(threatModelId)

  const placeOf = (threat: PickedThreat) =>
    threat.target
      ? { targets: [threat.target], wholeSystem: false }
      : { targets: start.targets, wholeSystem: start.wholeSystem }
  const single = picked.length === 1 ? picked[0] : null
  const singleValues = single && {
    ...placeOf(single),
    ...chosen,
    severity: chosen.severity ?? single.severity,
  }

  const finish = (threats: Threat[]) => {
    toast.success(t('addThreatDialog.added', { map: threats.map((threat) => threat.displayNumber).join(', ') }))
    onAdded?.(threats)
    onClose()
  }

  const create = (input: ThreatInput & { threatLibrary?: number }) =>
    createThreat.mutate(
      {
        ...input,
        threatModel: Number(threatModelId),
        ...(place.abuseCaseIds && { abuseCaseIds: place.abuseCaseIds }),
        ...(input.threatLibrary !== undefined &&
          place.actorPersona && { actorPersona: place.actorPersona }),
      },
      { onSuccess: (threat) => finish([threat]) }
    )

  const submit = () => {
    if (tab === 'custom') return create(inputOf(custom))
    if (single && singleValues) {
      return create({
        threatLibrary: single.threat.id,
        targets: singleValues.wholeSystem ? [] : singleValues.targets,
        wholeSystem: singleValues.wholeSystem,
        // Left alone, the server works it out for the final place.
        ...(chosen.severity !== undefined && { severity: chosen.severity }),
      })
    }
    const picks: LibraryPick[] = picked.map((threat) => ({
      threatLibrary: threat.threat.id,
      ...placeOf(threat),
    }))
    addFromLibrary.mutate(picks, { onSuccess: finish })
  }

  const canSubmit =
    tab === 'custom'
      ? custom.name.trim() !== '' && hasPlace(custom)
      : picked.length > 0 &&
        (singleValues ? hasPlace(singleValues) : picked.every((threat) => hasPlace(placeOf(threat))))

  return (
    <FormDialog
      title={t('addThreatDialog.addThreat')}
      description={place.name ? t('addThreatDialog.on', { name: place.name }) : undefined}
      submitLabel={
        tab === 'library' && picked.length > 1 ? t('addThreatDialog.addThreats', { count: picked.length }) : t('addThreatDialog.addThreat')
      }
      isPending={createThreat.isPending || addFromLibrary.isPending}
      canSubmit={canSubmit}
      error={createThreat.error ?? addFromLibrary.error}
      className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]"
      onSubmit={submit}
      onClose={onClose}
    >
      <Tabs value={tab} onValueChange={(value) => setTab(value as typeof tab)}>
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="library">{t('addThreatDialog.fromLibrary')}</TabsTrigger>
          <TabsTrigger value="custom">{t('addThreatDialog.custom')}</TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === 'library' ? (
        <>
          <LibraryThreatPicker
            threatModelId={threatModelId}
            targets={place.targets ?? []}
            placeName={place.name}
            picked={picked}
            // With several abuse case links to make, one at a time.
            single={place.abuseCaseIds !== undefined}
            onPick={(threats) => {
              setPicked(threats)
              setChosen({})
            }}
          />
          {singleValues && (
            <SingleLibraryThreat
              threatModelId={threatModelId}
              values={singleValues}
              packName={chosen.severity === undefined ? single.threat.sourcePackName : null}
              suggestedTargets={place.suggestedTargets}
              onChange={(changes) => setChosen((current) => ({ ...current, ...changes }))}
            />
          )}
          {picked.length > 1 && (
            <p className="text-sm text-muted-foreground">
              {t('addThreatDialog.eachOneIsAddedWhereIt')}
            </p>
          )}
        </>
      ) : (
        <ThreatFields
          threatModelId={threatModelId}
          portfolioItemId={threatModel?.portfolioItem}
          values={custom}
          suggestedTargets={place.suggestedTargets}
          onChange={(changes) => setCustom((current) => ({ ...current, ...changes }))}
        />
      )}
    </FormDialog>
  )
}

export function EditThreatDialog({
  threatModelId,
  threat,
  onClose,
}: {
  threatModelId: string
  threat: Threat
  onClose: () => void
}) {
  const { t } = useTranslation(['threat-models', 'common'])
  const { data: threatModel } = useThreatModel(threatModelId)
  const [before] = useState(() => valuesOf(threat))
  const [values, setValues] = useState(before)
  const updateThreat = useUpdateThreat()

  const save = () => {
    const data = inputOf(values, before)
    if (Object.keys(data).length === 0) return onClose()
    updateThreat.mutate({ id: threat.id, data }, { onSuccess: onClose })
  }

  return (
    <FormDialog
      title={t('editThreatDialog.edit', { displayNumber: threat.displayNumber })}
      submitLabel={t('common:save')}
      isPending={updateThreat.isPending}
      canSubmit={values.name.trim() !== '' && hasPlace(values)}
      error={updateThreat.error}
      className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]"
      onSubmit={save}
      onClose={onClose}
    >
      <ThreatFields
        threatModelId={threatModelId}
        portfolioItemId={threatModel?.portfolioItem}
        values={values}
        knownTaxonomies={threat.taxonomyEntries}
        onChange={(changes) => setValues((current) => ({ ...current, ...changes }))}
      />
    </FormDialog>
  )
}
