import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { ReadOnlyDFDViewer, type ReadOnlyDFDViewerHandle } from '@/components/shared/ReadOnlyDFDViewer'
import { Button } from '@/components/ui/button'
import { downloadCsv, reportCsv } from '../lib/csv'
import type { ReportPart } from '../lib/blocks'
import { exportReportWord } from '../lib/word'
import { ReportSection } from '../ReportSection'
import { slugify } from '../utils/wordHelpers'
import { ReportBlockView } from './ReportBlockView'

interface ReportDocumentProps {
  title: string
  /** Says what the report is and of which day; it heads the Word file. */
  subtitle: string
  fileName: string
  parts: ReportPart[]
  /** The pickers next to the export buttons. */
  children?: ReactNode
}

export function ReportDocument({
  title,
  subtitle,
  fileName,
  parts,
  children,
}: ReportDocumentProps) {
  const { t } = useTranslation('reports')
  const [isExporting, setIsExporting] = useState(false)
  const viewers = useRef(new Map<string, ReadOnlyDFDViewerHandle>())
  const diagrams = parts.flatMap((part) =>
    part.blocks.flatMap((block) => (block.kind === 'diagram' ? [block] : []))
  )
  const slug = slugify(fileName)

  const exportWord = async () => {
    setIsExporting(true)
    try {
      // The diagrams are drawn off screen; wait until they are measured and fitted.
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      )
      const images = new Map<string, Uint8Array>()
      for (const diagram of diagrams) {
        const viewer = viewers.current.get(diagram.key)
        if (viewer) images.set(diagram.key, await viewer.captureImage())
      }
      await exportReportWord({ title, subtitle, parts, images, filename: slug })
    } catch {
      toast.error(t('reportDocument.couldNotMakeTheWordFile'))
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold" data-testid="report-title" title={title}>
            {title}
          </h2>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        {children}
        <Button
          variant="outline"
          size="sm"
          onClick={() => downloadCsv(`${slug}.csv`, reportCsv(parts))}
        >
          <Download className="mr-2 h-4 w-4" />
          {t('reportDocument.exportCsv')}
        </Button>
        <Button variant="outline" size="sm" onClick={exportWord} disabled={isExporting}>
          {isExporting ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Download className="mr-2 h-4 w-4" />
          )}
          {t('reportDocument.exportWord')}
        </Button>
      </div>

      {parts.map((part) => (
        <ReportSection key={part.title} title={part.title}>
          <div className="space-y-4">
            {part.blocks.map((block, index) => (
              <ReportBlockView key={index} block={block} />
            ))}
          </div>
        </ReportSection>
      ))}

      {isExporting && (
        <div aria-hidden="true" className="pointer-events-none fixed left-[-100000px] top-0 w-[1200px]">
          {diagrams.map((diagram) => (
            <ReadOnlyDFDViewer
              key={diagram.key}
              ref={(viewer) => {
                if (viewer) viewers.current.set(diagram.key, viewer)
                else viewers.current.delete(diagram.key)
              }}
              canvasData={diagram.canvasData}
              className="h-[700px] w-[1200px]"
            />
          ))}
        </div>
      )}
    </div>
  )
}
