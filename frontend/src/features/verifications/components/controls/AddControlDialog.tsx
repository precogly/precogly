import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { FormError } from '@/features/organization/components/FormError'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useCountermeasureSearch, useCreateControl } from '../../api/controls'
import type { CreateControlInput, CreatedControl, LibraryCountermeasure } from '../../types/control'
import { ControlFields } from './ControlFields'
import { controlInput, formValues } from './control-form'

function hasStoppedControl(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    typeof error.data === 'object' &&
    error.data !== null &&
    'existingControl' in error.data
  )
}

export function AddControlDialog({
  portfolioItemId,
  requirementIds,
  onClose,
  onCreated,
}: {
  portfolioItemId: number
  /** Requirements the control satisfies on this item. */
  requirementIds?: number[]
  onClose: () => void
  onCreated?: (controlId: number) => void
}) {
  const { t } = useTranslation('verifications')
  const [source, setSource] = useState<'library' | 'custom'>('library')
  const [countermeasure, setCountermeasure] = useState<LibraryCountermeasure | null>(null)
  // Apart, so that trying the other tab loses nothing.
  const [libraryValues, setLibraryValues] = useState(() => formValues())
  const [customValues, setCustomValues] = useState(() => formValues())
  const [found, setFound] = useState<CreatedControl | null>(null)
  const createControl = useCreateControl()
  const fromLibrary = source === 'library'
  const values = fromLibrary ? libraryValues : customValues
  const setValues = fromLibrary ? setLibraryValues : setCustomValues

  const finish = (control: CreatedControl, message: string) => {
    toast.success(message)
    onCreated?.(control.id)
    onClose()
  }

  const create = (extra: Pick<CreateControlInput, 'separate' | 'reopen'> = {}) => {
    createControl.mutate(
      {
        ...controlInput(values),
        countermeasureLibrary: fromLibrary ? countermeasure?.id : null,
        status: values.status,
        portfolioItem: portfolioItemId,
        requirementIds,
        ...extra,
      },
      {
        onSuccess: (control) => {
          if (control.created) finish(control, t('addControlDialog.added', { displayNumber: control.displayNumber }))
          else if (extra.reopen) finish(control, t('addControlDialog.reopened', { displayNumber: control.displayNumber }))
          else setFound(control)
        },
      }
    )
  }

  if (found || hasStoppedControl(createControl.error)) {
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('addControlDialog.sameControlOrASeparateOne')}</DialogTitle>
            <DialogDescription>
              {found
                ? t('addControlDialog.onComesFromTheSameCountermeasure', { displayNumber: found.displayNumber, name: found.name, itemName: found.itemName })
                : t('addControlDialog.aControlFromTheSameCountermeasure')}
            </DialogDescription>
          </DialogHeader>
          {!found && <FormError error={createControl.error} />}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={createControl.isPending}
              onClick={() => {
                setFound(null)
                create({ separate: true })
              }}
            >
              {t('addControlDialog.makeASeparateControl')}
            </Button>
            {found ? (
              <Button onClick={() => finish(found, t('addControlDialog.using', { displayNumber: found.displayNumber }))}>
                {t('addControlDialog.use', { displayNumber: found.displayNumber })}
              </Button>
            ) : (
              <Button disabled={createControl.isPending} onClick={() => create({ reopen: true })}>
                {t('addControlDialog.reopenIt')}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <FormDialog
      values={{ countermeasure, libraryValues, customValues }}
      title={t('addControlDialog.addControl')}
      submitLabel={t('addControlDialog.addControl')}
      isPending={createControl.isPending}
      canSubmit={(!fromLibrary || countermeasure !== null) && values.name.trim() !== ''}
      error={createControl.error}
      className="sm:max-w-[600px]"
      onSubmit={() => create()}
      onClose={onClose}
    >
      <Tabs value={source} onValueChange={(value) => setSource(value as 'library' | 'custom')}>
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="library">{t('addControlDialog.fromLibrary')}</TabsTrigger>
          <TabsTrigger value="custom">{t('addControlDialog.custom')}</TabsTrigger>
        </TabsList>
      </Tabs>
      {fromLibrary && (
        <CountermeasurePicker
          selected={countermeasure}
          onSelect={(picked) => {
            const { name, description, category } = picked
            setCountermeasure(picked)
            setLibraryValues((current) => ({ ...current, name, description, category }))
          }}
        />
      )}
      {(!fromLibrary || countermeasure) && (
        <ControlFields
          key={source}
          values={values}
          portfolioItemId={portfolioItemId}
          onChange={(changes) => setValues((current) => ({ ...current, ...changes }))}
        />
      )}
    </FormDialog>
  )
}

function CountermeasurePicker({
  selected,
  onSelect,
}: {
  selected: LibraryCountermeasure | null
  onSelect: (countermeasure: LibraryCountermeasure) => void
}) {
  const { t } = useTranslation('verifications')
  const [search, setSearch] = useState('')
  const { data: countermeasures = [] } = useCountermeasureSearch(search.trim(), true)

  return (
    <div className="space-y-2">
      <Input
        aria-label={t('countermeasurePicker.searchTheLibrary')}
        placeholder={t('countermeasurePicker.searchTheLibrary')}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <ul className="max-h-48 overflow-y-auto rounded-md border">
        {countermeasures.length === 0 && (
          <li className="p-2 text-sm text-muted-foreground">{t('countermeasurePicker.nothingFound')}</li>
        )}
        {countermeasures.slice(0, 50).map((countermeasure) => (
          <li key={countermeasure.id}>
            <button
              type="button"
              aria-pressed={selected?.id === countermeasure.id}
              className={cn(
                'w-full p-2 text-left text-sm hover:bg-muted',
                selected?.id === countermeasure.id && 'bg-muted font-medium'
              )}
              onClick={() => onSelect(countermeasure)}
            >
              {countermeasure.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
