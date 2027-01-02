import { useTranslation } from 'react-i18next'
import {
  useRemovalPreview,
  useRemoveItemFramework,
  useRemoveItemPack,
} from '@/features/libraries/api/item-packs'
import { removalLines, type RemovableKind } from '@/features/organization/lib/removal-lines'
import { ConfirmDialog } from './ConfirmDialog'
import { ListState } from './ListState'

/** Asked before a pack or requirement set is taken off the item it is set on. */
export function ItemPacksRemove({
  kind,
  row,
  itemName,
  onClose,
}: {
  kind: RemovableKind
  row: { id: number; name: string }
  itemName: string
  onClose: () => void
}) {
  const { t } = useTranslation(['organization', 'common'])
  const isRequirements = kind === 'requirements'
  const preview = useRemovalPreview(isRequirements ? 'item-frameworks' : 'item-packs', row.id)
  const removePack = useRemoveItemPack()
  const removeFramework = useRemoveItemFramework()
  const remove = isRequirements ? removeFramework : removePack

  return (
    <ConfirmDialog
      title={t('itemPacksRemove.removeFrom', { name: row.name, itemName })}
      description={t('itemPacksRemove.itStaysInPrecoglyAndOther')}
      confirmLabel={t('common:remove')}
      canConfirm={preview.data !== undefined && !preview.data.refusal}
      isPending={remove.isPending}
      error={remove.error ?? preview.error}
      // Not mutate's callbacks: the row, and this dialog, can be gone first.
      onConfirm={() => remove.mutateAsync(row.id).then(onClose, () => {})}
      onClose={onClose}
    >
      {preview.data ? (
        <div className="space-y-1 text-sm">
          {removalLines(kind, preview.data).map((line) => (
            <p key={line}>{line}</p>
          ))}
          {preview.data.refusal && (
            <p role="alert" className="text-destructive">
              {preview.data.refusal}
            </p>
          )}
        </div>
      ) : (
        !preview.error && <ListState />
      )}
    </ConfirmDialog>
  )
}
