/** One description of a report, which the screen, CSV and Word all read. */

import type { WebLink } from '@/features/portfolio/types/portfolio'
import type { ReportDiagram } from '@/features/reports/types/model-report'

export type Cell = string | { links: WebLink[] }

export type ReportBlock =
  | { kind: 'text'; text: string }
  | { kind: 'facts'; facts: Array<[string, string]> }
  | { kind: 'table'; title?: string; columns: string[]; rows: Cell[][] }
  | { kind: 'diagram'; key: string; name: string; canvasData: NonNullable<ReportDiagram['canvasData']> }

export interface ReportPart {
  title: string
  blocks: ReportBlock[]
}

export const table = (columns: string[], rows: Cell[][], title?: string): ReportBlock => ({
  kind: 'table',
  title,
  columns,
  rows,
})

/** A section with a table, or with a line saying there is nothing. */
export function tablePart(
  title: string,
  columns: string[],
  rows: Cell[][],
  empty: string
): ReportPart {
  return {
    title,
    blocks: [rows.length ? table(columns, rows) : { kind: 'text', text: empty }],
  }
}

export const cellText = (cell: Cell): string =>
  typeof cell === 'string'
    ? cell
    : cell.links.map((link) => [link.label, link.url].filter(Boolean).join(' ')).join('\n')
