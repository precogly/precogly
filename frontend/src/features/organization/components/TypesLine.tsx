import { Button } from '@/components/ui/button'
import type { NodeType } from '@/features/organization/types/organization'

/** "Types in order: ..." above a tree, with the way into "Edit types". */
export function TypesLine({ types, onEdit }: { types: NodeType[]; onEdit: () => void }) {
  const names = types.map((type) => (type.canNest ? `${type.name} (can nest)` : type.name))
  return (
    <p>
      Types in order: {names.join(' · ') || 'none yet'}
      <Button variant="link" size="sm" className="px-2" onClick={onEdit}>
        Edit types
      </Button>
    </p>
  )
}
