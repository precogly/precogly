import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { formatDate } from '@/lib/format'
import { useDeleteReference, useExternalReferences } from '../api'
import { referenceLabel, syncText } from '../lib/reference-text'
import { RELATION_LABELS, type ExternalReference, type ReferenceSubject } from '../types'
import { ReferenceFormDialog } from './ReferenceFormDialog'

/** The records in other tools that belong with this one. Who can't edit it sees
 *  the section only when there is something in it. */
export function ExternalReferences({
  subject,
  canEdit,
}: {
  subject: ReferenceSubject
  canEdit: boolean
}) {
  const { t } = useTranslation(['references', 'common'])
  const { data: references = [], error } = useExternalReferences(subject)
  const [editing, setEditing] = useState<ExternalReference | 'new' | null>(null)
  const [removing, setRemoving] = useState<ExternalReference | null>(null)
  const remove = useDeleteReference()

  if (references.length === 0 && !canEdit && !error) return null

  return (
    <section className="space-y-2" aria-label={t('externalReferences.externalReferences')}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{t('externalReferences.externalReferences')}</h3>
        {canEdit && (
          <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
            <Plus className="mr-1 h-4 w-4" />
            {t('externalReferences.reference')}
          </Button>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{t('externalReferences.theExternalReferencesDidNotLoad')}</p>}
      {references.length > 0 && (
        <ul className="divide-y rounded-md border text-sm">
          {references.map((reference) => (
            <ReferenceRow
              key={reference.id}
              reference={reference}
              canEdit={canEdit}
              onEdit={() => setEditing(reference)}
              onRemove={() => setRemoving(reference)}
            />
          ))}
        </ul>
      )}
      {editing && (
        <ReferenceFormDialog
          subject={subject}
          reference={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t('externalReferences.removeThisExternalReference')}
          description={t('externalReferences.itselfDoesNotChange', { referenceLabel: referenceLabel(removing) })}
          confirmLabel={t('common:remove')}
          isPending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })}
          onClose={() => {
            remove.reset()
            setRemoving(null)
          }}
        />
      )}
    </section>
  )
}

export function ReferenceRow({
  reference,
  canEdit,
  onEdit,
  onRemove,
}: {
  reference: ExternalReference
  canEdit: boolean
  onEdit: () => void
  onRemove: () => void
}) {
  const { t } = useTranslation('references')
  const label = referenceLabel(reference)
  const synced = syncText(reference, formatDate)
  return (
    <li className="flex items-center gap-2 px-3 py-2">
      <div className="min-w-0 flex-1">
        <Badge variant="secondary" className="mr-2">
          {RELATION_LABELS[reference.relation]}
        </Badge>
        {/^https?:\/\//i.test(reference.url) ? (
          <a
            href={reference.url}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all text-primary underline-offset-4 hover:underline"
          >
            {label}
            <ExternalLink className="ml-1 inline h-3 w-3" />
          </a>
        ) : (
          <span className="break-all">{label}</span>
        )}
        {synced && <p className="text-xs text-muted-foreground">{synced}</p>}
      </div>
      {canEdit && (
        <>
          <Button size="icon" variant="ghost" aria-label={t('referenceRow.edit', { label })} onClick={onEdit}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="ghost" aria-label={t('referenceRow.remove', { label })} onClick={onRemove}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </>
      )}
    </li>
  )
}
