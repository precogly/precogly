import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useImportTree, usePreviewTreeImport, type CsvTree } from '../api/tree-csv'
import { FormDialog } from './FormDialog'
import { TreeCsvExample } from './TreeCsvExample'
import { TreeImportPreview } from './TreeImportPreview'

/** A CSV file of a tree: looked into first, saved on Import. */
export function ImportTreeDialog({ tree, onClose }: { tree: CsvTree; onClose: () => void }) {
  const { t } = useTranslation('organization')
  const [file, setFile] = useState<File | null>(null)
  const preview = usePreviewTreeImport(tree)
  const importTree = useImportTree(tree)
  // Somebody may have changed the tree since the preview, so an import can fail too.
  const found = importTree.data ?? preview.data
  const hasWork = Boolean(
    found && found.errors.length === 0 && found.added.length + found.changed.length > 0
  )

  const choose = (chosen: File | null) => {
    setFile(chosen)
    importTree.reset()
    preview.reset()
    if (chosen) preview.mutate(chosen)
  }

  return (
    <FormDialog
      title={tree === 'org-units' ? t('treeCsv.importOus') : t('treeCsv.importItems')}
      description={tree === 'org-units' ? t('treeCsv.aboutOus') : t('treeCsv.aboutItems')}
      submitLabel={t('treeCsv.import')}
      isPending={preview.isPending || importTree.isPending}
      canSubmit={Boolean(file) && hasWork}
      error={preview.error ?? importTree.error}
      onSubmit={() =>
        file &&
        importTree.mutate(file, {
          onSuccess: (result) => {
            if (!result.saved) return
            toast.success(
              t('treeCsv.imported', {
                added: result.added.length,
                changed: result.changed.length,
              })
            )
            onClose()
          },
        })
      }
      onClose={onClose}
      className={tree === 'portfolio-items' ? 'sm:max-w-3xl' : undefined}
    >
      {!found && <TreeCsvExample tree={tree} />}
      <div className="space-y-2">
        <Label htmlFor="tree-csv-file">{found ? t('treeCsv.file') : t('treeCsv.chooseYourFile')}</Label>
        <Input
          id="tree-csv-file"
          type="file"
          accept=".csv,text/csv"
          onChange={(event) => choose(event.target.files?.[0] ?? null)}
        />
      </div>
      {found && <TreeImportPreview found={found} />}
    </FormDialog>
  )
}
