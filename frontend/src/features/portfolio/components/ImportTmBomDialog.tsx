import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertCircle, CheckCircle2, FileJson } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { errorMessage } from '@/lib/error-message'
import { cn } from '@/lib/utils'
import {
  useImportCycloneDx,
  type ImportCycloneDxResponse,
} from '@/features/threat-models/api/threat-models'

interface ImportTmBomDialogProps {
  portfolioItemId: number
  onClose: () => void
}

export function ImportTmBomDialog({ portfolioItemId, onClose }: ImportTmBomDialogProps) {
  const importMutation = useImportCycloneDx()
  const [fileProblem, setFileProblem] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const importFile = (file: File | undefined) => {
    if (!file) return
    if (!file.name.endsWith('.json')) {
      setFileProblem('Only .json or .cdx.json files are accepted.')
      return
    }
    setFileProblem(null)
    importMutation.mutate({ file, portfolioItemId })
  }

  const problem =
    fileProblem ??
    (importMutation.isError ? errorMessage(importMutation.error, 'Import failed') : null)

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Import TM-BOM</DialogTitle>
          <DialogDescription>CycloneDX 2.0 TM-BOM (.cdx.json)</DialogDescription>
        </DialogHeader>

        {importMutation.data ? (
          <ImportResult result={importMutation.data} />
        ) : (
          <div className="space-y-4">
            <button
              type="button"
              className={cn(
                'w-full rounded-lg border-2 border-dashed p-8 text-center transition-colors',
                isDragging
                  ? 'border-primary bg-primary/5'
                  : 'border-muted-foreground/25 hover:border-primary/50'
              )}
              onDragOver={(event) => {
                event.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(event) => {
                event.preventDefault()
                setIsDragging(false)
                importFile(event.dataTransfer.files[0])
              }}
              onClick={() => fileInputRef.current?.click()}
            >
              <FileJson className="mx-auto mb-2 h-10 w-10 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">
                Drop a .json or .cdx.json file here or click to browse
              </span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.cdx.json"
              className="hidden"
              onChange={(event) => {
                importFile(event.target.files?.[0])
                // So the same file can be picked again.
                event.target.value = ''
              }}
            />
            {importMutation.isPending && (
              <p className="text-center text-sm text-muted-foreground">Importing...</p>
            )}
            {problem && (
              <div className="flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{problem}</span>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function ImportResult({ result }: { result: ImportCycloneDxResponse }) {
  const navigate = useNavigate()
  const counts = Object.entries(result.summary).filter(
    ([, value]) => typeof value === 'number' && value > 0
  )
  const warnings = result.summary.warnings ?? []

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-md bg-green-50 p-3 text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="font-medium">Import successful</p>
          <p className="mt-1">Created "{result.threatModel.name}"</p>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs">
        {counts.map(([key, value]) => (
          <div key={key} className="rounded bg-muted p-2 text-center">
            <div className="font-semibold">{String(value)}</div>
            <div className="text-muted-foreground">{key.replace(/([A-Z])/g, ' $1').trim()}</div>
          </div>
        ))}
      </div>
      {warnings.length > 0 && (
        <div className="max-h-40 space-y-1 overflow-y-auto rounded-md bg-yellow-50 p-3 text-xs text-yellow-700 dark:bg-yellow-950 dark:text-yellow-300">
          <p className="font-medium">Warnings:</p>
          {warnings.map((warning, index) => (
            <p key={index}>{warning}</p>
          ))}
        </div>
      )}
      <Button className="w-full" onClick={() => navigate(`/threat-models/${result.threatModel.id}`)}>
        Open Threat Model
      </Button>
    </div>
  )
}
