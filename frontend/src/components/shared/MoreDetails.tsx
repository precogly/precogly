import { useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'

/** The optional part of a form. Its fields load only once it is opened. */
export function MoreDetails({ filledIn, children }: { filledIn: number; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex items-center gap-1 text-sm font-medium">
        <ChevronRight className={cn('h-4 w-4 transition-transform', open && 'rotate-90')} />
        More details
        <span className="font-normal text-muted-foreground">
          {filledIn > 0 ? `${filledIn} filled in` : 'optional'}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-3 space-y-4 border-l pl-4">{children}</CollapsibleContent>
    </Collapsible>
  )
}
