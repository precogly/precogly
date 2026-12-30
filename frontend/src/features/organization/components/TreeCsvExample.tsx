import { useTranslation } from 'react-i18next'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTreeCsvExample, type CsvTree } from '../api/tree-csv'
import { copyText } from './copy-text'

/** What a file looks like, with the organization's own types. */
export function TreeCsvExample({ tree }: { tree: CsvTree }) {
  const { t } = useTranslation(['organization', 'common'])
  const { data } = useTreeCsvExample(tree)
  if (!data) return null

  const [[parent], [path]] = data.rows
  const isNested = path.startsWith(`${parent}/`)

  // Tabs, so that a spreadsheet puts every value in its own cell.
  const copyExample = () =>
    copyText([data.columns, ...data.rows].map((cells) => cells.join('\t')).join('\n'), {
      copied: t('treeCsv.exampleCopied'),
      failed: t('treeCsv.couldNotCopy'),
    })

  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium">{t('treeCsv.makeAFile')}</p>
        <Button type="button" variant="ghost" size="sm" onClick={copyExample}>
          <Copy className="mr-1 h-4 w-4" />
          {t('common:copy')}
        </Button>
      </div>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full whitespace-nowrap text-left text-xs">
          <thead className="bg-muted">
            <tr>
              {data.columns.map((column) => (
                <th key={column} scope="col" className="px-3 py-1.5 font-mono font-medium">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((cells) => (
              <tr key={cells[0]} className="border-t">
                {cells.map((cell, index) => (
                  <td key={data.columns[index]} className="px-3 py-1.5">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-muted-foreground">
        {isNested &&
          `${t('treeCsv.pathMeans', { path, parent, child: path.slice(parent.length + 1) })} `}
        {tree === 'org-units' ? t('treeCsv.rulesOus') : t('treeCsv.rulesItems')}
      </p>
    </div>
  )
}
