import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { DiagramEdge, DiagramNode } from '../../types'
import { nameOfShape } from '../../lib/canvas-threats'

/** The side panel for someone who may only read the diagram. */
export function ShapePanel({
  shape,
  onClose,
  children,
}: {
  shape: DiagramNode | DiagramEdge
  onClose: () => void
  children?: ReactNode
}) {
  const { t } = useTranslation(['dfd-editor', 'common'])
  const description = (shape.data as { description?: string } | undefined)?.description
  return (
    <aside className="w-80 shrink-0 space-y-4 overflow-y-auto border-l bg-background p-4">
      <header className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 break-words font-semibold">{nameOfShape(shape)}</h2>
        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={t('common:close')} onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </header>
      {description && <p className="whitespace-pre-wrap text-sm">{description}</p>}
      {children}
    </aside>
  )
}
