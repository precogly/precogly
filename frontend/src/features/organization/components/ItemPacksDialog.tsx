import { useTranslation } from 'react-i18next'
import { Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { ItemPacksFrameworks } from './ItemPacksFrameworks'
import { ItemPacksList } from './ItemPacksList'

/** What applies to an item: its components, requirements and taxonomies. */
export function ItemPacksDialog({
  item,
  onEditDetails,
  onClose,
}: {
  item: PortfolioItem
  /** The way to its name and details, for Admins in Settings. */
  onEditDetails?: () => void
  onClose: () => void
}) {
  const { t } = useTranslation(['organization', 'common'])
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('itemPacksDialog.edit', { name: item.name })}</DialogTitle>
          <DialogDescription>
            {t('itemPacksDialog.whatYouAddAppliesToThis')}
          </DialogDescription>
        </DialogHeader>
        {onEditDetails && (
          <Button variant="outline" className="justify-self-start" onClick={onEditDetails}>
            <Pencil className="mr-2 h-4 w-4" />
            {t('itemPacksDialog.nameAndDetails')}
          </Button>
        )}
        <ItemPacksList item={item} packType="components" />
        <ItemPacksFrameworks item={item} />
        <ItemPacksList item={item} packType="taxonomy" />
        <DialogFooter>
          <Button onClick={onClose}>{t('common:done')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
