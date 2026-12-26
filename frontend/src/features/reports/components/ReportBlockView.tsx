import { ReadOnlyDFDViewer } from '@/components/shared/ReadOnlyDFDViewer'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { isWebAddress } from '@/features/portfolio/lib/item-display'
import type { Cell, ReportBlock } from '../lib/blocks'

export function ReportBlockView({ block }: { block: ReportBlock }) {
  if (block.kind === 'text') {
    return <p className="whitespace-pre-wrap text-sm">{block.text}</p>
  }
  if (block.kind === 'facts') {
    return (
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[14rem_1fr]">
        {block.facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="whitespace-pre-wrap">{value || '-'}</dd>
          </div>
        ))}
      </dl>
    )
  }
  if (block.kind === 'diagram') {
    return (
      <div className="space-y-2">
        <h4 className="font-medium">{block.name}</h4>
        <ReadOnlyDFDViewer canvasData={block.canvasData} className="h-[500px] w-full rounded-lg border" />
      </div>
    )
  }
  return (
    <div className="space-y-2">
      {block.title && <h4 className="font-medium">{block.title}</h4>}
      <Table>
        <TableHeader>
          <TableRow>
            {block.columns.map((column) => (
              <TableHead key={column}>{column}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {block.rows.map((row, rowIndex) => (
            <TableRow key={rowIndex}>
              {row.map((cell, columnIndex) => (
                <TableCell
                  key={columnIndex}
                  className="min-w-24 whitespace-pre-wrap break-words align-top"
                >
                  <CellContent cell={cell} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function CellContent({ cell }: { cell: Cell }) {
  if (typeof cell === 'string') return cell || '-'
  if (cell.links.length === 0) return '-'
  return (
    <ul>
      {cell.links.map((link, index) => (
        <li key={index} className="break-all">
          {isWebAddress(link.url) ? (
            <a href={link.url} target="_blank" rel="noopener noreferrer" className="underline">
              {link.label || link.url}
            </a>
          ) : (
            link.label || link.url
          )}
        </li>
      ))}
    </ul>
  )
}
