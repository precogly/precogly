import { useTranslation } from 'react-i18next'
import type { TreeImport } from '../api/tree-csv'

/** What the chosen file will do, or what is wrong with it. */
export function TreeImportPreview({ found }: { found: TreeImport }) {
  const { t } = useTranslation('organization')
  return (
    <div className="space-y-2 text-sm">
      <p className="font-medium">
        {t('treeCsv.counts', {
          added: found.added.length,
          changed: found.changed.length,
          unchanged: found.unchanged,
        })}
      </p>
      {found.ignoredColumns.length > 0 && (
        <p className="text-amber-700 dark:text-amber-300">
          {t('treeCsv.ignoredColumns', { columns: found.ignoredColumns.join(', ') })}
        </p>
      )}
      {found.errors.length > 0 ? (
        <div className="text-destructive">
          <p>{t('treeCsv.nothingSaved')}</p>
          <ul>
            {found.errors.map(({ row, message }) => (
              <li key={row}>{t('treeCsv.rowError', { row, message })}</li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          {found.newTypes.length > 0 && (
            <p>{t('treeCsv.newTypes', { types: found.newTypes.join(', ') })}</p>
          )}
          <Paths title={t('treeCsv.new')} paths={found.added} />
          <Paths title={t('treeCsv.changed')} paths={found.changed} />
        </>
      )}
    </div>
  )
}

function Paths({ title, paths }: { title: string; paths: string[] }) {
  if (paths.length === 0) return null
  return (
    <div>
      <p className="text-muted-foreground">{title}</p>
      <ul>
        {paths.map((path) => (
          <li key={path} className="break-words">
            {path}
          </li>
        ))}
      </ul>
    </div>
  )
}
