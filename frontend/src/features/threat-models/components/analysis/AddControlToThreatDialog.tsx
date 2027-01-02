import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { useControls } from '@/features/verifications/api/controls'
import { controlInput, formValues } from '@/features/verifications/components/controls/control-form'
import { ControlFields } from '@/features/verifications/components/controls/ControlFields'
import { useThreatModel } from '../../api/threat-models'
import { useLinkControl, useSuggestedControls } from '../../api/threats'
import type { LibraryCountermeasure, LinkControlInput, TargetRef, Threat } from '../../types/threat'
import { CountermeasureList, LinkableControlList } from './ControlLists'
import { TargetChecklist } from './TargetChecklist'
import { controlFor, isStopped } from './controls-for-threat'

type Tab = 'existing' | 'library' | 'custom'

export function AddControlToThreatDialog({
  threat,
  onClose,
}: {
  threat: Threat
  onClose: () => void
}) {
  const { data: threatModel } = useThreatModel(String(threat.threatModel))
  if (!threatModel) return null
  return (
    <AddControlForm
      threat={threat}
      itemId={threatModel.portfolioItem}
      itemName={threatModel.portfolioItemName}
      onClose={onClose}
    />
  )
}

function AddControlForm({
  threat,
  itemId,
  itemName,
  onClose,
}: {
  threat: Threat
  itemId: number
  itemName: string
  onClose: () => void
}) {
  const { t } = useTranslation(['threat-models', 'common'])
  const [tab, setTab] = useState<Tab>('existing')
  const [pickedControls, setPickedControls] = useState<number[]>([])
  const [countermeasure, setCountermeasure] = useState<LibraryCountermeasure | null>(null)
  // A second control for a countermeasure the item has one for already.
  const [separate, setSeparate] = useState(false)
  // Apart, so that trying the other tab loses nothing.
  const [libraryValues, setLibraryValues] = useState(() => formValues())
  const [customValues, setCustomValues] = useState(() => formValues())
  const [targets, setTargets] = useState<TargetRef[]>(threat.targets)
  const { data: controls = [], isLoading } = useControls(itemId, false)
  const { data: suggestions = [] } = useSuggestedControls(threat.id)
  const linkControl = useLinkControl()

  const values = tab === 'library' ? libraryValues : customValues
  const setValues = tab === 'library' ? setLibraryValues : setCustomValues
  const name = values.name.trim()

  const available = controls.filter((control) => !control.optedOutHere)
  const existing = countermeasure && !separate ? controlFor(countermeasure, available) : null
  const alreadyLinked =
    existing !== null &&
    !isStopped(existing.status) &&
    threat.controls.some(({ control }) => control.id === existing.id)
  const everywhere = targets.length === threat.targets.length

  const place = (): Pick<LinkControlInput, 'threat' | 'targets'> => ({
    threat: threat.id,
    // Empty: everywhere the threat applies, also after its places change.
    targets: everywhere ? [] : targets.map(({ type, id }) => ({ type, id })),
  })

  const link = async (inputs: LinkControlInput[]) => {
    try {
      const names = []
      for (const input of inputs) {
        names.push((await linkControl.mutateAsync(input)).control.displayNumber)
      }
      toast.success(t('addControlForm.addedTo', { names: names.join(', '), displayNumber: threat.displayNumber }))
      onClose()
    } catch {
      // The form shows it. What was added before it stays.
    }
  }

  const submit = () => {
    if (tab === 'existing') return link(pickedControls.map((control) => ({ ...place(), control })))
    if (tab === 'custom') {
      return link([{ ...place(), newControl: controlInput(values), status: values.status }])
    }
    if (!countermeasure) return
    if (existing && !isStopped(existing.status)) return link([{ ...place(), control: existing.id }])
    return link([
      {
        ...place(),
        countermeasureLibrary: countermeasure.id,
        ...(existing ? { reopen: true } : { newControl: controlInput(values), status: values.status, separate }),
      },
    ])
  }

  const pickCountermeasure = (picked: LibraryCountermeasure) => {
    setCountermeasure(picked)
    setSeparate(false)
    const { name, description, category } = picked
    setLibraryValues((current) => ({ ...current, name, description, category }))
  }

  const nameIsTaken = separate && name === countermeasure?.name
  const canSubmit = {
    existing: pickedControls.length > 0,
    library: countermeasure !== null && !alreadyLinked && name !== '' && !nameIsTaken,
    custom: name !== '',
  }[tab]

  const submitLabel =
    tab === 'existing'
      ? t('addControlForm.addControls', { count: pickedControls.length })
      : existing
        ? `${isStopped(existing.status) ? t('addControlForm.bringBackAndAdd') : t('common:add')} ${existing.displayNumber}`
        : t('addControlForm.createAndAdd')
  const makesControl = tab === 'custom' || (tab === 'library' && countermeasure !== null && !existing)

  return (
    <FormDialog
      values={{ pickedControls, countermeasure, libraryValues, customValues, targets }}
      title={t('addControlForm.addControlTo', { displayNumber: threat.displayNumber })}
      description={threat.name}
      submitLabel={submitLabel}
      isPending={linkControl.isPending}
      canSubmit={canSubmit && (threat.targets.length === 0 || targets.length > 0)}
      error={linkControl.error}
      // The list of the item's controls is a wide table.
      className={tab === 'existing' ? 'sm:max-w-3xl' : 'sm:max-w-[600px]'}
      onSubmit={submit}
      onClose={onClose}
    >
      <Tabs
        value={tab}
        onValueChange={(value) => {
          setTab(value as Tab)
          linkControl.reset()
        }}
      >
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="existing" className="min-w-0">
            <span className="truncate">{t('addControlForm.alreadyOn', { itemName })}</span>
          </TabsTrigger>
          <TabsTrigger value="library">{t('addControlForm.fromLibrary')}</TabsTrigger>
          <TabsTrigger value="custom">{t('addControlForm.custom')}</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === 'existing' && (
        <LinkableControlList
          itemId={itemId}
          itemName={itemName}
          controls={available}
          isLoading={isLoading}
          linkedIds={threat.controls.map(({ control }) => control.id)}
          suggestions={suggestions}
          picked={pickedControls}
          onPick={setPickedControls}
        />
      )}
      {tab === 'library' && (
        <CountermeasureList
          threat={threat}
          controls={available}
          suggestions={suggestions}
          picked={countermeasure}
          onPick={pickCountermeasure}
        />
      )}
      {tab === 'library' && existing && (
        <p className="text-sm">
          {alreadyLinked
            ? t('addControlForm.threatAlreadyHas', {
                threat: threat.displayNumber,
                control: existing.displayNumber,
              })
            : t('addControlForm.itemAlreadyHas', {
                item: existing.itemName,
                control: existing.displayNumber,
                name: existing.name,
              })}{' '}
          <button
            type="button"
            className="text-primary hover:underline"
            onClick={() => {
              setSeparate(true)
              setLibraryValues((current) => ({ ...current, name: '' }))
            }}
          >
            {t('addControlForm.createASeparateControl')}
          </button>
        </p>
      )}

      {makesControl && (
        <ControlFields
          key={tab}
          values={values}
          nameHint={separate && tab === 'library' ? t('addControlForm.anotherNameThan', { name: countermeasure?.name }) : undefined}
          portfolioItemId={itemId}
          onChange={(changes) => setValues((current) => ({ ...current, ...changes }))}
        />
      )}

      {threat.targets.length > 1 && (
        <TargetChecklist places={threat.targets} picked={targets} onChange={setTargets} />
      )}

      {makesControl && (
        <p className="text-xs text-muted-foreground">
          {t('addControlForm.createsAControlOnSharedBy', { itemName })}
        </p>
      )}
    </FormDialog>
  )
}
