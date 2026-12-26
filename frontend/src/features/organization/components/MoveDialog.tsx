import { useState } from 'react'
import { toast } from 'sonner'
import type { NodeType } from '@/features/organization/types/organization'
import { parentChoices, type TypedNode } from '@/features/organization/lib/tree-choices'
import { ChoiceField } from './ChoiceField'
import { FormDialog } from './FormDialog'

export function MoveDialog({
  node,
  nodes,
  types,
  move,
  onClose,
}: {
  node: TypedNode
  nodes: TypedNode[]
  types: NodeType[]
  move: {
    mutate: (
      change: { id: number; data: { parent: number } },
      options: { onSuccess: () => void }
    ) => void
    isPending: boolean
    error: unknown
  }
  onClose: () => void
}) {
  const [parentId, setParentId] = useState(String(node.parent))
  const choices = parentChoices(nodes, types, node).map(({ node: parent, depth }) => ({
    value: String(parent.id),
    label: parent.name,
    depth,
  }))

  const submit = () =>
    move.mutate(
      { id: node.id, data: { parent: Number(parentId) } },
      {
        onSuccess: () => {
          toast.success(`Moved ${node.name}`)
          onClose()
        },
      }
    )

  return (
    <FormDialog
      title={`Move ${node.name}`}
      description="What is below it moves with it."
      submitLabel="Move"
      isPending={move.isPending}
      canSubmit={parentId !== String(node.parent)}
      error={move.error}
      onSubmit={submit}
      onClose={onClose}
    >
      <ChoiceField label="New parent" value={parentId} choices={choices} onChange={setParentId} />
    </FormDialog>
  )
}
