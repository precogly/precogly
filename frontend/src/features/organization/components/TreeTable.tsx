import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRightLeft, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { treeRows, type TreeNode } from '@/lib/tree'

export interface TreeColumn<Node> {
  header: string
  cell: (node: Node) => ReactNode
}

/** A tree as a table: the name column is indented, the root can only be edited. */
export function TreeTable<Node extends TreeNode>({
  nameHeader,
  nodes,
  columns,
  addUnderLabel,
  canAddUnder,
  onAddUnder,
  onEdit,
  onMove,
  onDelete,
}: {
  nameHeader: string
  nodes: Node[]
  columns: TreeColumn<Node>[]
  addUnderLabel: (node: Node) => string
  canAddUnder: (node: Node) => boolean
  onAddUnder: (node: Node) => void
  onEdit: (node: Node) => void
  onMove: (node: Node) => void
  onDelete: (node: Node) => void
}) {
  const { t } = useTranslation(['organization', 'common'])
  return (
    <Card className="py-0">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">{nameHeader}</TableHead>
            {columns.map((column) => (
              <TableHead key={column.header}>{column.header}</TableHead>
            ))}
            <TableHead>{t('common:actions')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {treeRows(nodes).map(({ node, depth }) => (
            <TableRow key={node.id}>
              <TableCell className="pl-4 font-medium">
                <span style={{ paddingLeft: `${depth * 1.25}rem` }}>
                  {depth > 0 && <span className="text-muted-foreground mr-1">└</span>}
                  {node.name}
                </span>
              </TableCell>
              {columns.map((column) => (
                <TableCell key={column.header} className="whitespace-normal">
                  {column.cell(node)}
                </TableCell>
              ))}
              <TableCell className="whitespace-nowrap">
                {/* The space stays without it, so the other icons line up. */}
                <Button
                  variant="ghost"
                  size="icon"
                  className={canAddUnder(node) ? undefined : 'invisible'}
                  aria-label={addUnderLabel(node)}
                  title={addUnderLabel(node)}
                  onClick={() => onAddUnder(node)}
                >
                  <Plus className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t('treeTable.edit', { name: node.name })}
                  title={t('common:edit')}
                  onClick={() => onEdit(node)}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                {node.parent !== null && (
                  <>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('treeTable.move', { name: node.name })}
                      title={t('treeTable.moveButton')}
                      onClick={() => onMove(node)}
                    >
                      <ArrowRightLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('treeTable.delete', { name: node.name })}
                      title={t('common:delete')}
                      onClick={() => onDelete(node)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  )
}
