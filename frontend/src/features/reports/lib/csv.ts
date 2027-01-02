import { cellText, type ReportPart } from './blocks'

/** A spreadsheet must not run a cell that somebody typed as a formula. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value
  return `"${safe.replace(/"/g, '""')}"`
}

/** The whole report as one sheet: a title line per section, then its tables. */
export function reportCsv(parts: ReportPart[]): string {
  const lines: string[][] = []
  for (const part of parts) {
    lines.push([part.title])
    for (const block of part.blocks) {
      if (block.kind === 'text') lines.push([block.text])
      if (block.kind === 'facts') lines.push(...block.facts)
      if (block.kind === 'table') {
        if (block.title) lines.push([block.title])
        lines.push(block.columns, ...block.rows.map((row) => row.map(cellText)))
      }
    }
    lines.push([])
  }
  return lines.map((line) => line.map(csvCell).join(',')).join('\n')
}

export function downloadCsv(filename: string, content: string): void {
  // The mark at the start makes Excel read the file as UTF-8.
  const blob = new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
