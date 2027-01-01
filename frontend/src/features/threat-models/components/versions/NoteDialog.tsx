import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAddNote, useModelChanges } from '@/features/threat-models/api/versions'

const SHOWN = 8

export function NoteDialog({ threatModelId, onClose }: { threatModelId: string; onClose: () => void }) {
  const { t } = useTranslation('threat-models')
  const [note, setNote] = useState('')
  const id = useId()
  const addNote = useAddNote(threatModelId)
  const { data: page } = useModelChanges(threatModelId)

  // Newest first: what comes before the last note is what this one would name.
  const lines = page?.results ?? []
  const lastNote = lines.findIndex((line) => line.kind === 'note')
  const covered = lastNote < 0 ? lines : lines.slice(0, lastNote)

  return (
    <FormDialog
      values={note}
      title={t('noteDialog.addANote')}
      description={t('noteDialog.aLabelInTheChangeLog')}
      submitLabel={t('noteDialog.addNote')}
      isPending={addNote.isPending}
      canSubmit={!!note.trim()}
      error={addNote.error}
      onSubmit={() =>
        addNote.mutate(note.trim(), {
          onSuccess: () => {
            toast.success(t('noteDialog.noteAdded'))
            onClose()
          },
        })
      }
      onClose={onClose}
    >
      <div className="space-y-2">
        <Label htmlFor={id}>{t('noteDialog.note')}</Label>
        <Input
          id={id}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={t('noteDialog.pr482RefundExport')}
          autoFocus
        />
      </div>
      {covered.length > 0 && (
        <div className="text-sm text-muted-foreground">
          <p>{t('noteDialog.latestChangesSinceTheLastNote')}</p>
          <ul className="ml-4 list-disc">
            {covered.slice(0, SHOWN).map((line) => (
              <li key={line.id}>{line.summary}</li>
            ))}
          </ul>
        </div>
      )}
    </FormDialog>
  )
}
