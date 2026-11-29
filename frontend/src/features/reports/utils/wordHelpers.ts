import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableRow,
  TableCell,
  TextRun,
  HeadingLevel,
  AlignmentType,
  BorderStyle,
  WidthType,
  ShadingType,
  PageBreak,
  LevelFormat,
} from 'docx'
import type { IStylesOptions, INumberingOptions, ISectionPropertiesOptions } from 'docx'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// US Letter, 1" margins — content width 9360 DXA
export const CONTENT_WIDTH = 9360
export const CELL_MARGINS = { top: 80, bottom: 80, left: 120, right: 120 }
export type WordReportAppearance = 'light' | 'dark'

export const WORD_REPORT_COLORS = {
  light: {
    background: undefined,
    text: undefined,
    heading: '1F3864',
    subheading: '2E74B5',
    secondary: '444444',
    muted: '888888',
    metadata: '666666',
    tableHeader: 'D5E8F0',
    tableBody: undefined,
    tableBorder: 'CCCCCC',
  },
  dark: {
    background: '171B24',
    text: 'F1F4F9',
    heading: 'C5D8FF',
    subheading: '9FC8FF',
    secondary: 'D4DEEC',
    muted: 'AFBED1',
    metadata: 'C4CFDE',
    tableHeader: '304563',
    tableBody: '202A39',
    tableBorder: '576C87',
  },
} as const

// ---------------------------------------------------------------------------
// Download helper
// ---------------------------------------------------------------------------

export async function downloadDocx(doc: Document, filename: string): Promise<void> {
  const blob = await Packer.toBlob(doc)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function slugify(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')
}

// ---------------------------------------------------------------------------
// Primitive builders
// ---------------------------------------------------------------------------

export function h1(text: string): Paragraph {
  return new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(text)] })
}

export function h2(text: string): Paragraph {
  return new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(text)] })
}

export function h3(text: string): Paragraph {
  return new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun(text)] })
}

export function para(text: string, options?: { bold?: boolean; italic?: boolean; size?: number }): Paragraph {
  return new Paragraph({
    children: [
      new TextRun({
        text,
        bold: options?.bold,
        italics: options?.italic,
        size: options?.size,
      }),
    ],
  })
}

export function placeholder(text: string, appearance: WordReportAppearance): Paragraph {
  return new Paragraph({
    children: [
      new TextRun({
        text: `[${text}]`,
        italics: true,
        color: WORD_REPORT_COLORS[appearance].muted,
      }),
    ],
  })
}

export function spacer(): Paragraph {
  return new Paragraph({ children: [new TextRun('')] })
}

export function pageBreak(): Paragraph {
  return new Paragraph({ children: [new PageBreak()] })
}

// ---------------------------------------------------------------------------
// Table builders
// ---------------------------------------------------------------------------

export type WordTableBuilder = (columnWidths: number[], headers: string[], rows: string[][]) => Table

export function createWordTableBuilder(appearance: WordReportAppearance): WordTableBuilder {
  const colors = WORD_REPORT_COLORS[appearance]
  const border = { style: BorderStyle.SINGLE, size: 1, color: colors.tableBorder }
  const cellBorders = { top: border, bottom: border, left: border, right: border }

  function cell(text: string, width: number, header: boolean) {
    const fill = header ? colors.tableHeader : colors.tableBody
    const children = (text ?? '').split('\n').map((part, index) => new TextRun({
      text: part,
      bold: header || undefined,
      break: index > 0 ? 1 : undefined,
    }))
    return new TableCell({
      borders: cellBorders,
      width: { size: width, type: WidthType.DXA },
      shading: fill ? { fill, type: ShadingType.CLEAR } : undefined,
      margins: CELL_MARGINS,
      children: [new Paragraph({ children })],
    })
  }

  return (columnWidths, headers, rows) => new Table({
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    columnWidths,
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map((header, index) => cell(header, columnWidths[index], true)),
      }),
      ...rows.map((row) => new TableRow({
        children: row.map((text, index) => cell(text, columnWidths[index], false)),
      })),
    ],
  })
}

// ---------------------------------------------------------------------------
// Document config factories
// ---------------------------------------------------------------------------

export function createDocumentStyles(appearance: WordReportAppearance): IStylesOptions {
  const colors = WORD_REPORT_COLORS[appearance]
  return {
    default: {
      document: { run: { font: 'Arial', size: 22, color: colors.text } }, // 11pt
      title: colors.text ? { run: { size: 56, color: colors.text } } : undefined,
    },
    paragraphStyles: [
      {
        id: 'Heading1',
        name: 'Heading 1',
        basedOn: 'Normal',
        next: 'Normal',
        quickFormat: true,
        run: { size: 32, bold: true, font: 'Arial', color: colors.heading },
        paragraph: { spacing: { before: 360, after: 120 }, outlineLevel: 0 },
      },
      {
        id: 'Heading2',
        name: 'Heading 2',
        basedOn: 'Normal',
        next: 'Normal',
        quickFormat: true,
        run: { size: 26, bold: true, font: 'Arial', color: colors.subheading },
        paragraph: { spacing: { before: 240, after: 80 }, outlineLevel: 1 },
      },
      {
        id: 'Heading3',
        name: 'Heading 3',
        basedOn: 'Normal',
        next: 'Normal',
        quickFormat: true,
        run: { size: 24, bold: true, font: 'Arial', color: colors.secondary },
        paragraph: { spacing: { before: 180, after: 60 }, outlineLevel: 2 },
      },
    ],
  }
}

export function createNumberingConfig(): INumberingOptions {
  return {
    config: [
      {
        reference: 'bullets',
        levels: [
          {
            level: 0,
            format: LevelFormat.BULLET,
            text: '\u2022',
            alignment: AlignmentType.LEFT,
            style: { paragraph: { indent: { left: 720, hanging: 360 } } },
          },
        ],
      },
    ],
  }
}

export function createPageProperties(): ISectionPropertiesOptions {
  return {
    page: {
      size: { width: 12240, height: 15840 }, // US Letter
      margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 }, // 1" margins
    },
  }
}

/** Keep the original diagram colors readable on a dark document page. */
export function diagramShading(appearance: WordReportAppearance) {
  return appearance === 'dark' ? { fill: 'FFFFFF', type: ShadingType.CLEAR } : undefined
}
