import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { downloadFile } from '@/features/risks/api/download'
import { errorMessage } from '@/lib/error-message'
import type { CsvTree } from '../api/tree-csv'
import { ImportTreeDialog } from './ImportTreeDialog'

/** Import and Export at the top of a tree page. */
export function TreeCsvButtons({ tree, hasNodes }: { tree: CsvTree; hasNodes: boolean }) {
  const { t } = useTranslation('organization')
  const [isImporting, setIsImporting] = useState(false)
  return (
    <>
      <Button variant="outline" onClick={() => setIsImporting(true)}>
        <Upload className="mr-1 h-4 w-4" />
        {t('treeCsv.import')}
      </Button>
      {hasNodes && (
        <Button
          variant="outline"
          onClick={() =>
            downloadFile(`/${tree}/export-csv/`, `${tree}.csv`).catch((error) =>
              toast.error(errorMessage(error))
            )
          }
        >
          <Download className="mr-1 h-4 w-4" />
          {t('treeCsv.export')}
        </Button>
      )}
      {isImporting && <ImportTreeDialog tree={tree} onClose={() => setIsImporting(false)} />}
    </>
  )
}
