import i18n from '@/i18n'
import { Document, HeadingLevel, ImageRun, Paragraph, Table, TextRun } from 'docx'
import {
  CONTENT_WIDTH,
  buildTable,
  createDocumentStyles,
  createNumberingConfig,
  createPageProperties,
  downloadDocx,
  h1,
  h2,
  h3,
  para,
  placeholder,
  spacer,
} from '../utils/wordHelpers'
import { cellText, type ReportBlock, type ReportPart } from './blocks'

function wordBlocks(
  block: ReportBlock,
  images: Map<string, Uint8Array>
): Array<Paragraph | Table> {
  if (block.kind === 'text') return [para(block.text), spacer()]
  if (block.kind === 'facts') {
    return [buildTable([3000, CONTENT_WIDTH - 3000], [i18n.t('reports:word.field'), i18n.t('reports:word.value')], block.facts), spacer()]
  }
  if (block.kind === 'diagram') {
    const image = images.get(block.key)
    return [
      h2(block.name),
      image
        ? new Paragraph({
            children: [
              new ImageRun({
                data: image,
                type: 'png',
                transformation: { width: 600, height: 360 },
              }),
            ],
          })
        : placeholder(i18n.t('reports:word.diagramUnavailable', { name: block.name })),
      spacer(),
    ]
  }
  const width = Math.floor(CONTENT_WIDTH / block.columns.length)
  return [
    ...(block.title ? [h3(block.title)] : []),
    buildTable(
      block.columns.map(() => width),
      block.columns,
      block.rows.map((row) => row.map(cellText))
    ),
    spacer(),
  ]
}

export async function exportReportWord({
  title,
  subtitle,
  parts,
  images,
  filename,
}: {
  title: string
  subtitle: string
  parts: ReportPart[]
  images: Map<string, Uint8Array>
  filename: string
}) {
  const children = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(title)] }),
    para(subtitle),
    spacer(),
    ...parts.flatMap((part) => [
      h1(part.title),
      ...part.blocks.flatMap((block) => wordBlocks(block, images)),
    ]),
  ]
  const wordDocument = new Document({
    styles: createDocumentStyles(),
    numbering: createNumberingConfig(),
    sections: [{ properties: createPageProperties(), children }],
  })
  await downloadDocx(wordDocument, `${filename}.docx`)
}
