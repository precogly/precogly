import { Checkbox } from '@/components/ui/checkbox'
import type { TreeNode, TreeRow } from '@/lib/tree'

export function ItemTreeChoices({
  rows,
  selected,
  onChange,
  disabledIds,
}: {
  rows: TreeRow<TreeNode>[]
  selected: number[]
  onChange: (selected: number[]) => void
  disabledIds: number[]
}) {
  return (
    <div className="max-h-52 overflow-y-auto rounded-md border p-2 space-y-1.5">
      {rows.map(({ node, depth }) => (
        <label
          key={node.id}
          className="flex items-center gap-2 text-sm"
          style={{ paddingLeft: `${depth * 1.25}rem` }}
        >
          <Checkbox
            checked={selected.includes(node.id)}
            disabled={disabledIds.includes(node.id)}
            onCheckedChange={(checked) =>
              onChange(
                checked ? [...selected, node.id] : selected.filter((itemId) => itemId !== node.id)
              )
            }
          />
          {node.name}
        </label>
      ))}
    </div>
  )
}
