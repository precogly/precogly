import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import {
  useByHandEntries,
  useDeleteByHandEntry,
  type ByHandEntries as Entries,
  type ByHandType,
} from '@/features/libraries/api/by-hand'
import { ComponentEntryForm } from './ComponentEntryForm'
import { CountermeasureEntryForm } from './CountermeasureEntryForm'
import { RequirementEntryForm } from './RequirementEntryForm'
import { ThreatEntryForm } from './ThreatEntryForm'

function EntryList<Type extends ByHandType>({
  type,
  title,
  Form,
}: {
  type: Type
  title: string
  Form: (props: { entry?: Entries[Type]; title: string; onClose: () => void }) => ReactNode
}) {
  const { t } = useTranslation(['libraries', 'common'])
  const entries = useByHandEntries(type)
  const remove = useDeleteByHandEntry(type)
  const [editing, setEditing] = useState<Entries[Type] | null>(null)
  const [removing, setRemoving] = useState<Entries[Type] | null>(null)

  if (!entries.data?.length) return null

  return (
    <div className="space-y-1">
      <h4 className="text-sm font-medium">
        {title} ({entries.data.length})
      </h4>
      <ul>
        {entries.data.map((entry) => (
          <li key={entry.id} className="flex items-center gap-1 text-sm">
            <span className="flex-1">{entry.name}</span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('entryList.edit', { name: entry.name })}
              onClick={() => setEditing(entry)}
            >
              <Pencil className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('entryList.delete', { name: entry.name })}
              onClick={() => setRemoving(entry)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </li>
        ))}
      </ul>
      {editing && (
        <Form entry={editing} title={t('entryList.edit', { name: editing.name })} onClose={() => setEditing(null)} />
      )}
      {removing && (
        <ConfirmDialog
          title={t('entryList.deleteTitle', { name: removing.name })}
          description={t('entryList.thisCantBeUndone')}
          confirmLabel={t('common:delete')}
          isPending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })}
          onClose={() => {
            remove.reset()
            setRemoving(null)
          }}
        />
      )}
    </div>
  )
}

/** The entries added by hand, which an Admin can change and delete. */
export function ByHandEntries() {
  const { t } = useTranslation(['libraries', 'common'])
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <EntryList type="components" title={t('common:components')} Form={ComponentEntryForm} />
      <EntryList type="threats" title={t('common:threats')} Form={ThreatEntryForm} />
      <EntryList type="countermeasures" title={t('byHandEntries.countermeasures')} Form={CountermeasureEntryForm} />
      <EntryList type="requirements" title={t('byHandEntries.requirements')} Form={RequirementEntryForm} />
    </div>
  )
}
