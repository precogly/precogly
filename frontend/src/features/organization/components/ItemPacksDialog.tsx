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

/** Editing an item: its library packs and frameworks, and the way to its details. */
export function ItemPacksDialog({
  item,
  onEditDetails,
  onClose,
}: {
  item: PortfolioItem
  onEditDetails: () => void
  onClose: () => void
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit {item.name}</DialogTitle>
          <DialogDescription>
            Packs and frameworks apply to this item and every item below it. Changes here are saved
            at once.
          </DialogDescription>
        </DialogHeader>
        <Button variant="outline" className="justify-self-start" onClick={onEditDetails}>
          <Pencil className="mr-2 h-4 w-4" />
          Name and details
        </Button>
        <ItemPacksList item={item} />
        <ItemPacksFrameworks item={item} />
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
