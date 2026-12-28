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
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit {item.name}</DialogTitle>
          <DialogDescription>
            What you add applies to this item and every item below it. Changes here are saved at
            once.
          </DialogDescription>
        </DialogHeader>
        {onEditDetails && (
          <Button variant="outline" className="justify-self-start" onClick={onEditDetails}>
            <Pencil className="mr-2 h-4 w-4" />
            Name and details
          </Button>
        )}
        <ItemPacksList item={item} packType="components" />
        <ItemPacksFrameworks item={item} />
        <ItemPacksList item={item} packType="taxonomy" />
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
