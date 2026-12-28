import { useState } from 'react'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { FormDialog } from '@/features/organization/components/FormDialog'
import {
  useImportUpload,
  usePreviewUpload,
  type ImportResult,
  type UploadPreview,
} from '@/features/libraries/api/packs'
import type { ValidationResult } from '@/features/libraries/types/packs'
import { LinkedPackChoices } from './LinkedPackChoices'
import { tickedAtTheStart } from './pack-list-helpers'

function UploadedContents({ found }: { found: UploadPreview }) {
  const { preview, validation, dependenciesToImport } = found
  const counts = [
    ['components', preview.components.length],
    ['threats', preview.threats.length],
    ['countermeasures', preview.countermeasures.length],
    ['requirements', preview.requirements.length],
  ] as const
  return (
    <div className="max-h-64 space-y-2 overflow-y-auto text-sm">
      <p className="font-medium">
        {preview.pack.name} {preview.pack.version}
      </p>
      <p className="text-muted-foreground">
        {counts.map(([name, count]) => `${count} ${name}`).join(', ')}
      </p>
      {dependenciesToImport.length > 0 && (
        <p className="text-muted-foreground">
          Needed, and comes along from the catalog: {dependenciesToImport.join(', ')}
        </p>
      )}
      <ValidationLines validation={validation} />
    </div>
  )
}

function ValidationLines({ validation }: { validation: ValidationResult }) {
  return (
    <>
      {validation.errors.map((error, index) => (
        <p key={`error-${index}`} className="text-destructive">
          {error.file}: {error.message}
        </p>
      ))}
      {validation.warnings.map((warning, index) => (
        <p key={`warning-${index}`} className="text-amber-700 dark:text-amber-300">
          {warning.file}: {warning.message} {warning.suggestion}
        </p>
      ))}
    </>
  )
}

/** A pack the organization wrote itself: looked into first, saved on Import. */
export function UploadPackDialog({
  onImported,
  onClose,
}: {
  onImported: (result: ImportResult) => void
  onClose: () => void
}) {
  const [file, setFile] = useState<File | null>(null)
  const [alsoImport, setAlsoImport] = useState<string[]>([])
  const previewUpload = usePreviewUpload()
  const importUpload = useImportUpload()
  const found = previewUpload.data
  const blocked = Boolean(found && found.validation.errorCount > 0)
  const hasWarnings = Boolean(found && found.validation.warningCount > 0)

  const choose = (chosen: File | null) => {
    setFile(chosen)
    importUpload.reset()
    previewUpload.reset()
    if (chosen) {
      previewUpload.mutate(chosen, {
        onSuccess: (preview) => setAlsoImport(tickedAtTheStart(preview.linksTo)),
      })
    }
  }

  return (
    <FormDialog
      title="Upload pack"
      description="A .tar.gz file in the library-packs format. It stays on this installation."
      submitLabel={hasWarnings && !blocked ? 'Import anyway' : 'Import'}
      isPending={previewUpload.isPending || importUpload.isPending}
      canSubmit={Boolean(file && found) && !blocked}
      error={previewUpload.error ?? importUpload.error}
      onSubmit={() =>
        file &&
        importUpload.mutate(
          { file, acceptWarnings: hasWarnings, alsoImport },
          {
            onSuccess: (result) => {
              toast.success(`Imported ${result.packName} ${result.version}`)
              onClose()
              onImported(result)
            },
          }
        )
      }
      onClose={onClose}
    >
      <div className="space-y-2">
        <Label htmlFor="pack-file">Pack file</Label>
        <Input
          id="pack-file"
          type="file"
          accept=".tar.gz,.tgz"
          onChange={(event) => choose(event.target.files?.[0] ?? null)}
        />
      </div>
      {found && <UploadedContents found={found} />}
      {found && !blocked && (
        <LinkedPackChoices links={found.linksTo} ticked={alsoImport} onChange={setAlsoImport} />
      )}
    </FormDialog>
  )
}
