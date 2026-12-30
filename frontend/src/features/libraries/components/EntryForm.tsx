import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { useSaveByHandEntry, type ByHandType } from '@/features/libraries/api/by-hand'

export function DescriptionField({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const { t } = useTranslation(['libraries', 'common'])
  return (
    <div className="space-y-2">
      <Label htmlFor="entry-description">{t('common:description')}</Label>
      <Textarea
        id="entry-description"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}

/** What the four forms of "+ Add" share: the dialog and the saving. */
export function EntryForm({
  type,
  entryId,
  title,
  data,
  canSubmit,
  tabs,
  onClose,
  children,
}: {
  type: ByHandType
  /** Set when editing. */
  entryId?: number
  title: string
  data: { name: string }
  canSubmit: boolean
  tabs?: ReactNode
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation(['libraries', 'common'])
  const save = useSaveByHandEntry(type)
  const [isDone, setIsDone] = useState(false)

  return (
    <FormDialog
      title={title}
      description={t('entryForm.everyItemCanUseItLike')}
      submitLabel={entryId ? t('common:save') : t('common:add')}
      isPending={save.isPending}
      canSubmit={canSubmit && !isDone}
      error={save.error}
      className="max-h-[90vh] overflow-y-auto sm:max-w-xl"
      onSubmit={() =>
        save.mutate(
          { id: entryId, data },
          {
            onSuccess: () => {
              setIsDone(true)
              toast.success(t('entryForm.saved', { name: data.name }))
              onClose()
            },
          }
        )
      }
      onClose={onClose}
    >
      {tabs}
      {children}
    </FormDialog>
  )
}
