import { useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, CircleDashed, Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { LinkedPackChoices } from './LinkedPackChoices'
import type { UnifiedPack } from './unified-pack'
import {
  collectLinkedPacks,
  collectPacksToImport,
  importButtonLabel,
  packContentsSummary,
  packSourceUrl,
  tickedAtTheStart,
  type CatalogSourceInfo,
} from './pack-list-helpers'

/** What comes along with a pack: those it needs, and the linked ones ticked here. */
export function ImportPackDialog({
  pack,
  allPacks,
  catalogSource = null,
  onClose,
  onConfirm,
}: {
  pack: UnifiedPack
  /** Every pack on the page, to walk the whole dependency chain. */
  allPacks: UnifiedPack[]
  /** Names where a catalog pack is downloaded from. */
  catalogSource?: CatalogSourceInfo | null
  onClose: () => void
  onConfirm: (pack: UnifiedPack, alsoImport: string[]) => void
}) {
  const { packs: packsToImport, unavailableDependencies } = useMemo(
    () => collectPacksToImport(pack, allPacks),
    [pack, allPacks]
  )
  const links = useMemo(() => collectLinkedPacks(pack, allPacks), [pack, allPacks])
  const [ticked, setTicked] = useState(() => tickedAtTheStart(links))
  const importedDirectDependencies = pack.dependsOn.filter((dependency) => dependency.isImported)
  const hasDependencySection =
    packsToImport.length > 0 ||
    importedDirectDependencies.length > 0 ||
    unavailableDependencies.length > 0

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {pack.isImported ? `Import ${pack.name} ${pack.version}` : `Import ${pack.name}`}
          </DialogTitle>
          <DialogDescription>
            {pack.isImported
              ? 'It is kept beside the version you have. Nothing changes until an item is switched to it.'
              : 'Nothing changes until it is set on an item.'}
          </DialogDescription>
        </DialogHeader>

        <p className="text-sm text-muted-foreground" data-testid="pack-contents-summary">
          {packContentsSummary(pack)}
        </p>
        {pack.source === 'catalog' && catalogSource && (
          <p className="text-xs text-muted-foreground" data-testid="pack-download-source">
            Downloaded from{' '}
            {packSourceUrl(catalogSource, pack.relativePath) ? (
              <a
                href={packSourceUrl(catalogSource, pack.relativePath)}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2"
              >
                {catalogSource.name}
              </a>
            ) : (
              catalogSource.name
            )}
            , release {catalogSource.release}.
          </p>
        )}

        {hasDependencySection && (
          <div className="space-y-2 py-2" data-testid="import-dependencies">
            <p className="text-sm font-medium">Needed</p>
            <div className="space-y-1.5">
              {importedDirectDependencies.map((dependency) => (
                <div key={dependency.slug} className="flex items-center gap-2 text-sm">
                  <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400" />
                  <span>{dependency.name}</span>
                  <span className="text-xs text-muted-foreground">already imported</span>
                </div>
              ))}
              {packsToImport.map((dependencyPack) => (
                <div key={dependencyPack.slug} className="flex items-center gap-2 text-sm">
                  <CircleDashed className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span>{dependencyPack.name}</span>
                  <span className="text-xs text-blue-700 dark:text-blue-300">comes along</span>
                </div>
              ))}
              {unavailableDependencies.map((dependencySlug) => (
                <div key={dependencySlug} className="flex items-center gap-2 text-sm">
                  <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <span>{dependencySlug}</span>
                  <span className="text-xs text-amber-600 dark:text-amber-400">not available</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <LinkedPackChoices links={links} ticked={ticked} onChange={setTicked} />

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onConfirm(pack, ticked)}>
            <Download className="mr-2 h-4 w-4" />
            {importButtonLabel(pack, packsToImport.length + ticked.length + 1)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
